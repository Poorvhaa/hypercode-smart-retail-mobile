import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import { syncStoreInventoryFromBackend } from '@/features/catalogue/catalogue.service';
import {
  adjustStockOnline,
  fetchStockMovements,
  type AdjustmentType,
  type StockMovementRecord,
} from '@/features/inventory/inventory.service';
import { t } from '@/i18n';
import { queryCachedProducts } from '@/repositories/product.repository';
import { useAppStore } from '@/store/app-store';
import type { Product } from '@/types/retail';

type InvFilter = 'ALL' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export default function InventoryScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const storeName = useAppStore((s) => s.storeName);
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const products = useAppStore((s) => s.products);
  const setProducts = useAppStore((s) => s.setProducts);

  const [filter, setFilter] = useState<InvFilter>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<AdjustmentType>('ADD');
  const [adjQty, setAdjQty] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [submittingAdj, setSubmittingAdj] = useState(false);

  const [movementsModalVisible, setMovementsModalVisible] = useState(false);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(false);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOffline = !hasInternet || !backendReachable;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const thresh = p.lowStockThreshold ?? 5;
      if (filter === 'LOW_STOCK' && (p.stockQuantity <= 0 || p.stockQuantity > thresh)) return false;
      if (filter === 'OUT_OF_STOCK' && p.stockQuantity > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        p.barcode?.toLowerCase().includes(q)
      );
    });
  }, [products, filter, search]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setSyncNote(null);
    try {
      if (!isDemo && hasInternet && backendReachable) {
        const res = await syncStoreInventoryFromBackend({ companyId, storeId });
        const refreshed = await queryCachedProducts(companyId, storeId, { limit: 1000 });
        setProducts(refreshed);
        setSyncNote(
          `Reconciled ${res.updatedCount} item(s) at ${new Date(res.syncedAt).toLocaleTimeString()}`,
        );
      } else {
        const refreshed = await queryCachedProducts(companyId, storeId, { limit: 1000 });
        setProducts(refreshed);
        if (!isDemo) {
          setSyncNote('Offline: displaying last confirmed server stock minus local pending deductions.');
        }
      }
    } catch (err) {
      setSyncNote(err instanceof Error ? err.message : 'Inventory sync failed.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenMovements = async () => {
    setMovementsModalVisible(true);
    if (isDemo || isOffline) {
      setMovements([]);
      return;
    }
    setLoadingMovements(true);
    try {
      const list = await fetchStockMovements(storeId, undefined, 40);
      setMovements(list);
    } catch (err) {
      Alert.alert('Movements Error', err instanceof Error ? err.message : 'Failed to load movements.');
    } finally {
      setLoadingMovements(false);
    }
  };

  const handleSubmitAdjustment = async () => {
    if (!adjustTarget) return;
    if (!perms.canAdjustInventory) {
      Alert.alert('Restricted', 'Only Owner or Manager can adjust stock.');
      return;
    }
    if (isDemo) {
      Alert.alert('Demo Mode', 'Stock adjustments require a live staging/production backend.');
      return;
    }
    if (isOffline) {
      Alert.alert('Online Required', 'Stock adjustments are online-only to preserve audit integrity.');
      return;
    }
    const qtyNum = Number(adjQty);
    if (!Number.isFinite(qtyNum) || qtyNum < 0 || (adjType !== 'SET_COUNT' && qtyNum <= 0)) {
      Alert.alert('Validation', 'Enter a valid positive adjustment quantity.');
      return;
    }
    if (!adjReason.trim()) {
      Alert.alert('Validation', 'Enter an audit reason (e.g. Damaged, Stocktake).');
      return;
    }

    setSubmittingAdj(true);
    try {
      const result = await adjustStockOnline({
        storeId,
        variantId: adjustTarget.variantId,
        adjustmentType: adjType,
        quantity: qtyNum,
        reason: adjReason.trim(),
      });
      await syncStoreInventoryFromBackend({ companyId, storeId });
      const refreshed = await queryCachedProducts(companyId, storeId, { limit: 1000 });
      setProducts(refreshed);
      setAdjustTarget(null);
      setAdjQty('');
      setAdjReason('');
      Alert.alert(
        'Stock Adjusted',
        `New on-hand: ${result.newOnHand} (Delta: ${result.quantityDelta >= 0 ? '+' : ''}${result.quantityDelta})`,
      );
    } catch (err) {
      Alert.alert('Adjustment Failed', err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setSubmittingAdj(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'inventory')}
        subtitle={`${storeName || storeId} • ${isOffline ? 'Estimated Local Stock' : 'Store Inventory'}`}
      />
      <View style={styles.body}>
        <View style={styles.topRow}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t(locale, 'searchPlaceholder')}
            style={styles.searchInput}
          />
          <Pressable onPress={() => void handleOpenMovements()} style={styles.historyBtn}>
            <Text style={styles.historyBtnText}>Movements</Text>
          </Pressable>
        </View>

        <View style={styles.filterRow}>
          {(['ALL', 'LOW_STOCK', 'OUT_OF_STOCK'] as InvFilter[]).map((f) => (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              style={[styles.chip, filter === f && styles.chipActive]}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                {f.replace(/_/g, ' ')}
              </Text>
            </Pressable>
          ))}
        </View>

        {syncNote ? (
          <View style={styles.noteBox}>
            <Text style={styles.noteText}>{syncNote}</Text>
          </View>
        ) : null}

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item: p }) => {
            const isOut = p.stockQuantity <= 0;
            const isLow = !isOut && p.stockQuantity <= (p.lowStockThreshold ?? 5);
            return (
              <Pressable
                onPress={() => {
                  if (perms.canAdjustInventory) {
                    setAdjustTarget(p);
                    setAdjType('ADD');
                    setAdjQty('');
                    setAdjReason('');
                  }
                }}
                style={styles.card}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{p.name}</Text>
                  <Text style={styles.meta}>
                    Unit: {p.unit || 'PCS'} • Confirmed: {p.confirmedStock} • Pending Deduct:{' '}
                    {p.pendingDeduction}
                  </Text>
                  {perms.canAdjustInventory ? (
                    <Text style={styles.tapHint}>Tap to adjust stock (online)</Text>
                  ) : null}
                </View>
                <View
                  style={[
                    styles.badge,
                    isOut ? styles.outBadge : isLow ? styles.lowBadge : styles.okBadge,
                  ]}
                >
                  <Text style={styles.badgeText}>{p.stockQuantity}</Text>
                </View>
              </Pressable>
            );
          }}
        />
      </View>

      <Modal visible={Boolean(adjustTarget)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Adjust Stock — {adjustTarget?.name}</Text>
            <Text style={styles.meta}>
              Confirmed: {adjustTarget?.confirmedStock} • Pending Deduct:{' '}
              {adjustTarget?.pendingDeduction}
            </Text>
            <View style={styles.filterRow}>
              {(['ADD', 'REMOVE', 'SET_COUNT'] as AdjustmentType[]).map((type) => (
                <Pressable
                  key={type}
                  onPress={() => setAdjType(type)}
                  style={[styles.chip, adjType === type && styles.chipActive]}
                >
                  <Text style={[styles.chipText, adjType === type && styles.chipTextActive]}>
                    {type.replace('_', ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={adjQty}
              onChangeText={setAdjQty}
              keyboardType="decimal-pad"
              placeholder={adjType === 'SET_COUNT' ? 'Counted quantity' : 'Quantity'}
              style={styles.modalInput}
            />
            <TextInput
              value={adjReason}
              onChangeText={setAdjReason}
              placeholder="Audit reason (e.g. Damaged, Stocktake)"
              style={styles.modalInput}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => void handleSubmitAdjustment()}
                disabled={submittingAdj || isDemo || isOffline}
                style={[
                  styles.modalPrimaryBtn,
                  (submittingAdj || isDemo || isOffline) && { opacity: 0.45 },
                ]}
              >
                {submittingAdj ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.historyBtnText}>Apply Adjustment</Text>
                )}
              </Pressable>
              <Pressable onPress={() => setAdjustTarget(null)} style={styles.modalCloseBtn}>
                <Text style={styles.modalCloseText}>{t(locale, 'cancel')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={movementsModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: '75%' }]}>
            <Text style={styles.modalTitle}>Recent Stock Movements</Text>
            {isDemo || isOffline ? (
              <Text style={styles.meta}>
                Online connection to staging/production required to fetch central stock movements.
              </Text>
            ) : loadingMovements ? (
              <ActivityIndicator color={COLORS.primary} />
            ) : (
              <FlatList
                data={movements}
                keyExtractor={(m) => m.id}
                renderItem={({ item: m }) => (
                  <View style={styles.movementRow}>
                    <Text style={styles.movementType}>
                      {m.movementType} ({m.quantity >= 0 ? `+${m.quantity}` : m.quantity})
                    </Text>
                    <Text style={styles.meta}>
                      {new Date(m.createdAt).toLocaleString()} {m.notes ? `• ${m.notes}` : ''}
                    </Text>
                  </View>
                )}
                ListEmptyComponent={<Text style={styles.meta}>{t(locale, 'noRecordsFound')}</Text>}
              />
            )}
            <Pressable
              onPress={() => setMovementsModalVisible(false)}
              style={styles.modalCloseBtn}
            >
              <Text style={styles.modalCloseText}>{t(locale, 'close')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1, padding: SPACING.lg, gap: SPACING.sm },
  topRow: { flexDirection: 'row', gap: SPACING.sm },
  searchInput: {
    flex: 1,
    height: 44,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  historyBtn: {
    height: 44,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyBtnText: { color: COLORS.white, fontWeight: '800', fontSize: 12 },
  filterRow: { flexDirection: 'row', gap: SPACING.sm },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  noteBox: { backgroundColor: COLORS.infoSoft, padding: SPACING.sm, borderRadius: RADII.md },
  noteText: { color: COLORS.info, fontSize: 12, fontWeight: '700' },
  listContent: { gap: SPACING.sm, paddingBottom: SPACING.xl },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  name: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  tapHint: { fontSize: 11, color: COLORS.primary, fontWeight: '600', marginTop: 3 },
  badge: {
    minWidth: 48,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  okBadge: { backgroundColor: COLORS.accentSoft },
  lowBadge: { backgroundColor: COLORS.warningSoft },
  outBadge: { backgroundColor: COLORS.dangerSoft },
  badgeText: { fontWeight: '800', fontSize: 15, color: COLORS.textPrimary },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: COLORS.primary },
  modalInput: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.background,
  },
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  modalPrimaryBtn: {
    flex: 1,
    height: 44,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseBtn: {
    height: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: { fontWeight: '700', color: COLORS.textSecondary },
  movementRow: {
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  movementType: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary },
});
