import React, { useEffect } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionCard } from '@/components/ActionCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, SPACING } from '@/constants/theme';
import { countPendingOutboxItems } from '@/repositories/outbox.repository';
import { saveTenantSelection } from '@/security/secure-storage';
import { useAppStore } from '@/store/app-store';

export default function CompanySelectScreen() {
  const router = useRouter();
  const session = useAppStore((s) => s.session);
  const currentCompanyId = useAppStore((s) => s.companyId);
  const currentStoreId = useAppStore((s) => s.storeId);
  const setTenant = useAppStore((s) => s.setTenant);
  const clearCart = useAppStore((s) => s.clearCart);
  const setProducts = useAppStore((s) => s.setProducts);

  const companies = Array.from(
    new Map(
      (session?.memberships ?? [])
        .filter((m) => m.isActive)
        .map((m) => [
          m.companyId,
          { id: m.companyId, name: m.companyName || `Company ${m.companyId.slice(0, 8)}` },
        ]),
    ).values(),
  );

  const proceedSelectCompany = async (companyId: string, companyName: string) => {
    if (currentCompanyId && currentCompanyId !== companyId) {
      clearCart();
      setProducts([]);
    }
    setTenant(companyId, null, companyName, null);
    await saveTenantSelection(companyId, null);
    router.replace('/store-select');
  };

  useEffect(() => {
    if (companies.length === 1 && !currentCompanyId) {
      const only = companies[0]!;
      void proceedSelectCompany(only.id, only.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companies.length, currentCompanyId]);

  const handleSelectCompany = async (companyId: string, companyName: string) => {
    if (currentCompanyId && currentStoreId && currentCompanyId !== companyId) {
      const pending = await countPendingOutboxItems(currentCompanyId, currentStoreId);
      if (pending > 0) {
        Alert.alert(
          'Unsynchronized Transactions',
          `The current store has ${pending} unsynchronized transaction(s). They will remain safely isolated in their original store context. Switch company anyway?`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Switch Company', onPress: () => void proceedSelectCompany(companyId, companyName) },
          ],
        );
        return;
      }
    }
    await proceedSelectCompany(companyId, companyName);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Select Company" subtitle="Multi-tenant workspace selection" />
      <ScrollView contentContainerStyle={styles.content}>
        {companies.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No active company memberships found.</Text>
          </View>
        ) : (
          companies.map((c) => (
            <ActionCard
              key={c.id}
              title={c.name}
              subtitle={`Tenant ID: ${c.id}`}
              icon="business"
              onPress={() => void handleSelectCompany(c.id, c.name)}
            />
          ))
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
