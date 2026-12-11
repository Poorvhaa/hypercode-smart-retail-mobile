import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionCard } from '@/components/ActionCard';
import { BrandMark } from '@/components/BrandMark';
import { StatusBanner } from '@/components/StatusBanner';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import {
  getLastCatalogueSyncTimestamp,
  syncProductCatalogueFromBackend,
  syncStoreInventoryFromBackend,
} from '@/features/catalogue/catalogue.service';
import { DEMO_PRODUCTS } from '@/features/dashboard/mock-data';
import { t } from '@/i18n';
import { listOutboxItems } from '@/repositories/outbox.repository';
import { queryCachedProducts, upsertProductsCache } from '@/repositories/product.repository';
import { listLocalSales } from '@/repositories/sales.repository';
import { useAppStore } from '@/store/app-store';

export default function DashboardScreen() {
  const router = useRouter();
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const companyName = useAppStore((s) => s.companyName);
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const storeName = useAppStore((s) => s.storeName);
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const products = useAppStore((s) => s.products);
  const pendingCount = useAppStore((s) => s.pendingCount);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const lastCatalogueSyncedAt = useAppStore((s) => s.lastCatalogueSyncedAt);
  const setProducts = useAppStore((s) => s.setProducts);
  const setSyncStats = useAppStore((s) => s.setSyncStats);

  const [todaySalesTotal, setTodaySalesTotal] = useState(0);
  const [todayTxCount, setTodayTxCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);

  const loadDashboardData = useCallback(
    async (tryRemoteSync: boolean) => {
      let cached = await queryCachedProducts(companyId, storeId, { limit: 500 });
      if (cached.length === 0 && isDemo) {
        const seeded = DEMO_PRODUCTS.map((p) => ({ ...p, companyId }));
        await upsertProductsCache(seeded, storeId);
        cached = await queryCachedProducts(companyId, storeId, { limit: 500 });
      }

      if (tryRemoteSync && !isDemo && hasInternet && backendReachable) {
        try {
          const res = await syncProductCatalogueFromBackend({ companyId, storeId });
          await syncStoreInventoryFromBackend({ companyId, storeId });
          cached = res.products;
          setSyncStats({ lastCatalogueSyncedAt: res.syncedAt });
        } catch {
          // Keep local cached products if remote refresh fails
        }
      }

      setProducts(cached);

      const [outbox, sales, catSynced] = await Promise.all([
        listOutboxItems(companyId, storeId),
        listLocalSales(companyId, storeId),
        getLastCatalogueSyncTimestamp(companyId, storeId),
      ]);

      const todayPrefix = new Date().toISOString().slice(0, 10);
      const todaySales = sales.filter((s) => s.createdAt.startsWith(todayPrefix));
      setTodayTxCount(todaySales.length);
      setTodaySalesTotal(todaySales.reduce((sum, s) => sum + s.grandTotal, 0));

      setSyncStats({
        pendingCount: outbox.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING').length,
        failedOrConflictCount: outbox.filter((i) => i.status === 'FAILED' || i.status === 'CONFLICT')
          .length,
        lastCatalogueSyncedAt: catSynced ?? lastCatalogueSyncedAt,
      });
    },
    [
      backendReachable,
      companyId,
      hasInternet,
      isDemo,
      lastCatalogueSyncedAt,
      setProducts,
      setSyncStats,
      storeId,
    ],
  );

  useEffect(() => {
    void loadDashboardData(true);
  }, [loadDashboardData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDashboardData(true);
    setRefreshing(false);
  };

  const lowStockCount = products.filter(
    (p) => p.stockQuantity <= (p.lowStockThreshold ?? 5),
  ).length;
  const isOffline = !hasInternet || !backendReachable;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
      >
        <View style={styles.topBar}>
          <BrandMark compact />
          <View style={styles.badges}>
            <View style={[styles.envPill, isDemo ? styles.demoPill : styles.stagingPill]}>
              <Text style={styles.envText}>{environment}</Text>
            </View>
            <View style={styles.rolePill}>
              <Text style={styles.roleText}>{role}</Text>
            </View>
          </View>
        </View>

        <View style={styles.storeBanner}>
          <Text style={styles.storeTitle}>{storeName || storeId}</Text>
          <Text style={styles.storeSub}>
            {companyName || companyId} •{' '}
            {lastSyncedAt
              ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
              : lastCatalogueSyncedAt
                ? `Catalogue ${new Date(lastCatalogueSyncedAt).toLocaleTimeString()}`
                : 'Not synced yet'}
          </Text>
        </View>

        <StatusBanner />

        <View style={styles.storeBanner}>
          <Text style={styles.kpiLabel}>{t(locale, 'businessContinuity')}</Text>
          <Text style={styles.storeSub}>
            {isDemo
              ? 'Demo Sandbox — Local catalogue & offline test billing active (network isolated)'
              : !hasInternet
                ? 'Offline — Using saved products & estimated stock'
                : !backendReachable
                  ? 'Backend unavailable — Permitted transactions saved locally'
                  : 'Online — Connected to central POS'}
          </Text>
        </View>

        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>
              Today&apos;s Sales {isOffline && !isDemo ? '(Cached)' : ''}
            </Text>
            <Text style={[styles.kpiValue, { color: COLORS.accent }]}>
              ₹{todaySalesTotal.toFixed(0)}
            </Text>
            <Text style={styles.kpiSub}>{todayTxCount} txns</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Available Products</Text>
            <Text style={styles.kpiValue}>{products.length}</Text>
            <Text style={styles.kpiSub}>
              {lowStockCount} {t(locale, 'lowStock').toLowerCase()}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Pending Sync</Text>
            <Text style={[styles.kpiValue, pendingCount > 0 && { color: COLORS.warning }]}>
              {pendingCount}
            </Text>
            <Text style={styles.kpiSub}>outbox</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Quick Operations</Text>
        <ActionCard
          title={t(locale, 'posBilling')}
          subtitle="Touch checkout, GST & receipts"
          icon="cart"
          color={COLORS.accent}
          onPress={() => router.push('/(tabs)/pos')}
        />
        <ActionCard
          title="Barcode Scanner"
          subtitle="Scan product barcodes into POS"
          icon="barcode"
          onPress={() => router.push('/barcode-scanner')}
        />
        <ActionCard
          title={t(locale, 'salesHistory')}
          subtitle="View local & synced receipts"
          icon="receipt"
          onPress={() => router.push('/sales')}
        />
        <ActionCard
          title={t(locale, 'printerSettings')}
          subtitle="Bluetooth 58mm / 80mm thermal printer"
          icon="print"
          onPress={() => router.push('/printer-settings')}
        />
        <ActionCard
          title={t(locale, 'syncCenter')}
          subtitle="Durable outbox & conflict resolution"
          icon="sync"
          color={COLORS.primary}
          onPress={() => router.push('/sync-center')}
        />
        <ActionCard
          title={t(locale, 'returns')}
          subtitle="Process customer returns & refunds"
          icon="return-down-back"
          onPress={() => router.push('/returns')}
        />
        {perms.canManageSuppliers ? (
          <ActionCard
            title={t(locale, 'suppliers')}
            subtitle="Supplier directory & GSTIN"
            icon="people"
            onPress={() => router.push('/suppliers')}
          />
        ) : null}
        {perms.canManagePurchases ? (
          <ActionCard
            title={t(locale, 'purchasing')}
            subtitle="Purchase drafts & stock receiving"
            icon="cube"
            onPress={() => router.push('/purchases')}
          />
        ) : null}
        {perms.canManageExpenses ? (
          <ActionCard
            title={t(locale, 'expenses')}
            subtitle="Store expenses & summaries"
            icon="wallet"
            onPress={() => router.push('/expenses')}
          />
        ) : null}
        {perms.canViewReports ? (
          <ActionCard
            title={t(locale, 'reports')}
            subtitle="Daily summary, stock & receiving"
            icon="bar-chart"
            onPress={() => router.push('/reports')}
          />
        ) : null}
        {perms.canManageTax ? (
          <ActionCard
            title={t(locale, 'taxCompliance')}
            subtitle="GST profile, ITC & ITR summary"
            icon="document-text"
            onPress={() => router.push('/tax-compliance')}
          />
        ) : null}
        {perms.canManageStaff ? (
          <ActionCard
            title={t(locale, 'staffManagement')}
            subtitle="Store roles & access control"
            icon="shield-checkmark"
            onPress={() => router.push('/staff')}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  badges: { flexDirection: 'row', gap: SPACING.xs },
  envPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  demoPill: { backgroundColor: COLORS.accentSoft },
  stagingPill: { backgroundColor: COLORS.warningSoft },
  envText: { fontSize: 10, fontWeight: '800', color: COLORS.textPrimary },
  rolePill: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  roleText: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  storeBanner: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  storeTitle: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  storeSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  kpiRow: { flexDirection: 'row', gap: SPACING.sm },
  kpiCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kpiLabel: { fontSize: 11, color: COLORS.textSecondary, fontWeight: '700' },
  kpiValue: { fontSize: 20, fontWeight: '800', color: COLORS.primary, marginTop: 4 },
  kpiSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
  },
});
