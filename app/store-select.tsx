import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionCard } from '@/components/ActionCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, SPACING } from '@/constants/theme';
import { fetchAuthorizedStores } from '@/features/auth/auth.service';
import { countPendingOutboxItems } from '@/repositories/outbox.repository';
import { saveTenantSelection } from '@/security/secure-storage';
import { useAppStore } from '@/store/app-store';
import type { AuthorizedStore } from '@/types/retail';

export default function StoreSelectScreen() {
  const router = useRouter();
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId);
  const currentStoreId = useAppStore((s) => s.storeId);
  const hasInternet = useAppStore((s) => s.hasInternet);
  const setTenant = useAppStore((s) => s.setTenant);
  const clearCart = useAppStore((s) => s.clearCart);
  const setProducts = useAppStore((s) => s.setProducts);

  const membershipStores: AuthorizedStore[] = (session?.memberships ?? [])
    .filter((m) => m.isActive && (!companyId || m.companyId === companyId) && m.storeId)
    .map((m) => ({
      id: m.storeId!,
      companyId: m.companyId,
      name: m.storeName || `Store ${m.storeId}`,
      code: m.storeCode,
      isActive: m.isActive,
    }));

  const [stores, setStores] = useState<AuthorizedStore[]>(membershipStores);
  const [loading, setLoading] = useState(false);

  const proceedSelectStore = async (store: AuthorizedStore) => {
    if (currentStoreId && currentStoreId !== store.id) {
      clearCart();
      setProducts([]);
    }
    setTenant(companyId, store.id, undefined, store.name);
    await saveTenantSelection(companyId, store.id);
    router.replace('/(tabs)');
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (companyId && session && !session.isDemo && hasInternet) {
        setLoading(true);
        try {
          const remote = await fetchAuthorizedStores(companyId);
          if (mounted && remote.length > 0) {
            const allowedIds = new Set(membershipStores.map((m) => m.id));
            const filtered =
              allowedIds.size > 0 ? remote.filter((r) => allowedIds.has(r.id)) : remote;
            setStores(filtered);
            if (filtered.length === 1 && !currentStoreId) {
              await proceedSelectStore(filtered[0]!);
            }
          }
        } catch {
          // Keep membership-derived store list when offline/unreachable
        } finally {
          if (mounted) setLoading(false);
        }
      } else if (membershipStores.length === 1 && !currentStoreId) {
        await proceedSelectStore(membershipStores[0]!);
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  const handleSelectStore = async (store: AuthorizedStore) => {
    if (companyId && currentStoreId && currentStoreId !== store.id) {
      const pending = await countPendingOutboxItems(companyId, currentStoreId);
      if (pending > 0) {
        Alert.alert(
          'Unsynchronized Store Transactions',
          `This store has ${pending} pending/failed outbox transaction(s). They will remain preserved in their original store context and never transferred. Switch store anyway?`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Switch Store', onPress: () => void proceedSelectStore(store) },
          ],
        );
        return;
      }
    }
    await proceedSelectStore(store);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Select Store" subtitle="Choose active branch terminal" showBack />
      <ScrollView contentContainerStyle={styles.content}>
        {loading ? <ActivityIndicator size="small" color={COLORS.primary} /> : null}
        {stores.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No authorized stores found for this company.</Text>
          </View>
        ) : (
          stores.map((s) => {
            const mem = session?.memberships.find((m) => m.storeId === s.id);
            return (
              <ActionCard
                key={s.id}
                title={s.name}
                subtitle={`Role: ${mem?.role || 'CASHIER'}${s.code ? ` • Code: ${s.code}` : ''}`}
                icon="storefront"
                color={COLORS.accent}
                onPress={() => void handleSelectStore(s)}
              />
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  empty: { padding: SPACING.xl, alignItems: 'center' },
  emptyText: { color: COLORS.textSecondary, fontSize: 15 },
});
