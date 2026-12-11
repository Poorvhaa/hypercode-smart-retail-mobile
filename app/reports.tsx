import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import {
  fetchDailySummaryReport,
  fetchInventoryValuationReport,
  fetchLowStockReport,
  fetchSupplierReceivingReport,
  getLocalPendingReportSummary,
  type DailySummaryReport,
  type InventoryValuationReport,
  type LocalPendingReportSummary,
  type LowStockItemView,
  type SupplierReceivingSummaryReport,
} from '@/features/reports/reports.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

type ReportTab = 'DAILY' | 'INVENTORY' | 'LOW_STOCK' | 'SUPPLIER';

export default function ReportsScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  const [tab, setTab] = useState<ReportTab>('DAILY');
  const [dateStr, setDateStr] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);

  const [localPending, setLocalPending] = useState<LocalPendingReportSummary>({
    pendingCount: 0,
    pendingTotalAmount: 0,
    confirmedLocalCount: 0,
    confirmedLocalAmount: 0,
  });
  const [daily, setDaily] = useState<DailySummaryReport | null>(null);
  const [invReport, setInvReport] = useState<InventoryValuationReport | null>(null);
  const [lowStock, setLowStock] = useState<LowStockItemView[]>([]);
  const [supplierRec, setSupplierRec] = useState<SupplierReceivingSummaryReport | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const localSum = await getLocalPendingReportSummary(companyId, storeId, dateStr);
      setLocalPending(localSum);

      if (isDemo || !isOnline) {
        setDaily(null);
        setInvReport(null);
        setLowStock([]);
        setSupplierRec(null);
        return;
      }

      if (tab === 'DAILY') {
        setDaily(await fetchDailySummaryReport({ date: dateStr, storeId }));
      } else if (tab === 'INVENTORY' && perms.canViewReports) {
        setInvReport(await fetchInventoryValuationReport(storeId));
      } else if (tab === 'LOW_STOCK' && perms.canViewReports) {
        setLowStock(await fetchLowStockReport(storeId));
      } else if (tab === 'SUPPLIER' && perms.canViewReports) {
        setSupplierRec(await fetchSupplierReceivingReport(storeId));
      }
    } catch (err) {
      Alert.alert('Report Error', err instanceof Error ? err.message : 'Failed to fetch report.');
    } finally {
      setLoading(false);
    }
  }, [companyId, dateStr, isDemo, isOnline, perms.canViewReports, storeId, tab]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'reports')}
        subtitle="/api/v1/reports/* + Local Pending Split"
        showBack
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadReports()} />}
      >
        <View style={styles.tabRow}>
          {(
            [
              { id: 'DAILY', label: 'Daily' },
              { id: 'INVENTORY', label: 'Inventory' },
              { id: 'LOW_STOCK', label: 'Low Stock' },
              { id: 'SUPPLIER', label: 'Receiving' },
            ] as { id: ReportTab; label: string }[]
          ).map((item) => {
            const locked = item.id !== 'DAILY' && !perms.canViewReports;
            return (
              <Pressable
                key={item.id}
                disabled={locked}
                onPress={() => setTab(item.id)}
                style={[styles.chip, tab === item.id && styles.chipActive, locked && { opacity: 0.4 }]}
              >
                <Text style={[styles.chipText, tab === item.id && styles.chipTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'DAILY' ? (
          <View style={styles.row}>
            <TextInput
              value={dateStr}
              onChangeText={setDateStr}
              placeholder="YYYY-MM-DD"
              style={[styles.input, { flex: 1 }]}
            />
            <Pressable onPress={() => void loadReports()} style={styles.refreshBtn}>
              <Text style={styles.btnText}>Load</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.localCard}>
          <Text style={styles.cardTitle}>Device Local / Offline Sales ({dateStr})</Text>
          <Text style={styles.meta}>
            Pending Sync (Not yet on server): {localPending.pendingCount} sale(s) — ₹
            {localPending.pendingTotalAmount.toFixed(2)}
          </Text>
          <Text style={styles.meta}>
            Server-Confirmed on Device: {localPending.confirmedLocalCount} sale(s) — ₹
            {localPending.confirmedLocalAmount.toFixed(2)}
          </Text>
        </View>

        {isDemo || !isOnline ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              {isDemo
                ? 'Central financial reports require Staging/Production backend connectivity.'
                : 'Offline: showing local device figures only. Server reports are not fetched.'}
            </Text>
          </View>
        ) : loading ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: SPACING.lg }} />
        ) : tab === 'DAILY' && daily ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Server Daily Summary ({daily.date})</Text>
            <Text style={styles.meta}>
              Completed Sales: {daily.sales.completedTransactionCount} • Net Sales: ₹
              {daily.sales.netSales.toFixed(2)}
            </Text>
            <Text style={styles.meta}>
              Discounts: ₹{daily.sales.discounts.toFixed(2)} • Taxes: ₹{daily.sales.taxes.toFixed(2)}
            </Text>
            <Text style={styles.meta}>
              Total Collections: ₹{daily.collections.totalCollections.toFixed(2)} (Verified: ₹
              {daily.collections.providerVerifiedTotal.toFixed(2)})
            </Text>
            <Text style={styles.meta}>
              Returns: {daily.returns.returnTransactionCount} (₹
              {daily.returns.totalReturnedAmount.toFixed(2)})
            </Text>
            <Text style={styles.meta}>
              Expenses: {daily.expenses.expenseCount} (₹
              {daily.expenses.totalExpenseAmount.toFixed(2)})
            </Text>
            <Text style={styles.highlight}>Net Cash Flow: ₹{daily.netCashFlow.toFixed(2)}</Text>
          </View>
        ) : tab === 'INVENTORY' && invReport ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Inventory Valuation</Text>
            <Text style={styles.meta}>
              Products: {invReport.totalProducts} • Variants: {invReport.totalVariants}
            </Text>
            <Text style={styles.meta}>
              On-Hand Qty: {invReport.totalOnHandQuantity} • Available: {invReport.totalAvailableQuantity}
            </Text>
            <Text style={styles.meta}>
              Cost Valuation: ₹{invReport.totalCostValuation.toFixed(2)}
            </Text>
            <Text style={styles.meta}>
              Retail Valuation: ₹{invReport.totalRetailValuation.toFixed(2)}
            </Text>
            <Text style={styles.highlight}>Low Stock Items: {invReport.lowStockItemsCount}</Text>
          </View>
        ) : tab === 'LOW_STOCK' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Low Stock Report ({lowStock.length})</Text>
            {lowStock.length === 0 ? (
              <Text style={styles.meta}>{t(locale, 'noRecordsFound')}</Text>
            ) : (
              lowStock.map((item) => (
                <View key={item.variantId} style={styles.lineItem}>
                  <Text style={styles.lineTitle}>{item.productName}</Text>
                  <Text style={styles.meta}>
                    Avail: {item.availableQuantity} / Threshold: {item.threshold} • Reorder:{' '}
                    {item.suggestedReorderQuantity}
                  </Text>
                </View>
              ))
            )}
          </View>
        ) : tab === 'SUPPLIER' && supplierRec ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Supplier Receiving Summary</Text>
            <Text style={styles.meta}>
              Confirmed Receipts: {supplierRec.confirmedReceiptsCount} / {supplierRec.totalReceiptsCount}
            </Text>
            <Text style={styles.highlight}>
              Total Purchase Cost: ₹{supplierRec.totalPurchaseCost.toFixed(2)}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  tabRow: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '800', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  row: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  input: {
    height: 44,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  refreshBtn: {
    height: 44,
    paddingHorizontal: SPACING.lg,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    justifyContent: 'center',
  },
  btnText: { color: COLORS.white, fontWeight: '800' },
  localCard: {
    backgroundColor: COLORS.infoSoft,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    gap: 4,
  },
  warnBanner: { backgroundColor: COLORS.warningSoft, padding: SPACING.md, borderRadius: RADII.md },
  warnText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: COLORS.primary },
  meta: { fontSize: 13, color: COLORS.textSecondary },
  highlight: { fontSize: 15, fontWeight: '800', color: COLORS.accent, marginTop: 4 },
  lineItem: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  lineTitle: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary },
});
