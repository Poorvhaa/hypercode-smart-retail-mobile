import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { t } from '@/i18n';
import { listLocalSales } from '@/repositories/sales.repository';
import { createStoreApiClient } from '@/services/api/retail-api';
import { useAppStore } from '@/store/app-store';
import type { LocalSaleRecord } from '@/types/retail';

type DateFilter = 'ALL' | 'TODAY' | 'LAST_7_DAYS';

export default function SalesHistoryScreen() {
  const router = useRouter();
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);

  const [sales, setSales] = useState<LocalSaleRecord[]>([]);
  const [dateFilter, setDateFilter] = useState<DateFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);

  const loadSales = useCallback(async () => {
    const local = await listLocalSales(companyId, storeId);
    if (isDemo || !hasInternet || !backendReachable) {
      setSales(local);
      return;
    }

    try {
      const client = createStoreApiClient();
      const res = await client.request<
        {
          id: string;
          saleNumber: string;
          totalAmount: number;
          taxAmount: number;
          discountAmount: number;
          subtotal: number;
          paymentMethod?: LocalSaleRecord['paymentMethod'];
          createdAt: string;
        }[]
      >(`/sales?storeId=${encodeURIComponent(storeId)}&limit=50`);

      const serverRows = res.data ?? [];
      const seenServerIds = new Set(local.map((l) => l.serverSaleId).filter(Boolean));
      const seenNumbers = new Set(local.map((l) => l.serverSaleNumber || l.invoiceNumber));

      const merged: LocalSaleRecord[] = [...local];
      for (const s of serverRows) {
        if (seenServerIds.has(s.id) || seenNumbers.has(s.saleNumber)) continue;
        merged.push({
          id: s.id,
          companyId,
          storeId,
          invoiceNumber: s.saleNumber,
          serverSaleId: s.id,
          serverSaleNumber: s.saleNumber,
          isProvisional: false,
          paymentMethod: s.paymentMethod ?? 'CASH',
          paymentVerificationStatus: 'RECORDED',
          subtotal: Number(s.subtotal),
          taxTotal: Number(s.taxAmount),
          discountTotal: Number(s.discountAmount),
          grandTotal: Number(s.totalAmount),
          syncStatus: 'SYNCED',
          createdAt: s.createdAt,
        });
      }
      merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setSales(merged);
    } catch {
      setSales(local);
    }
  }, [backendReachable, companyId, hasInternet, isDemo, storeId]);

  useEffect(() => {
    void loadSales();
  }, [loadSales]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    return sales.filter((s) => {
      if (dateFilter === 'TODAY') return s.createdAt.startsWith(todayPrefix);
      if (dateFilter === 'LAST_7_DAYS') {
        return now - new Date(s.createdAt).getTime() <= 7 * 24 * 60 * 60 * 1000;
      }
      return true;
    });
  }, [sales, dateFilter]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadSales();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'salesHistory')}
        subtitle="Local & server-confirmed receipts"
        showBack
      />
      <View style={styles.body}>
        <View style={styles.filterRow}>
          {(['ALL', 'TODAY', 'LAST_7_DAYS'] as DateFilter[]).map((df) => (
            <Pressable
              key={df}
              onPress={() => setDateFilter(df)}
              style={[styles.chip, dateFilter === df && styles.chipActive]}
            >
              <Text style={[styles.chipText, dateFilter === df && styles.chipTextActive]}>
                {df.replace(/_/g, ' ')}
              </Text>
            </Pressable>
          ))}
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item: s }) => (
            <Pressable onPress={() => router.push(`/sales/${s.id}`)} style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.inv}>{s.invoiceNumber}</Text>
                <Text style={styles.amount}>₹{s.grandTotal.toFixed(2)}</Text>
              </View>
              <Text style={styles.meta}>
                {s.paymentMethod} ({s.paymentVerificationStatus}) •{' '}
                {s.isProvisional ? 'Provisional Local' : 'Confirmed'} • Sync: {s.syncStatus}
              </Text>
              <Text style={styles.date}>{new Date(s.createdAt).toLocaleString()}</Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No sales recorded for the selected period.</Text>
            </View>
          }
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1, padding: SPACING.lg, gap: SPACING.sm },
  filterRow: { flexDirection: 'row', gap: SPACING.sm },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  listContent: { gap: SPACING.md, paddingBottom: SPACING.xl },
  empty: { padding: SPACING.xl, alignItems: 'center' },
  emptyText: { color: COLORS.textSecondary, textAlign: 'center' },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inv: { fontSize: 15, fontWeight: '800', color: COLORS.primary },
  amount: { fontSize: 16, fontWeight: '800', color: COLORS.accent },
  meta: { fontSize: 12, color: COLORS.textSecondary },
  date: { fontSize: 11, color: COLORS.textMuted },
});
