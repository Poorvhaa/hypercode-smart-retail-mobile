import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
  createReturnOnline,
  getSaleReturnEligibilityOnline,
  listReturnsOnline,
  processReturnRefundOnline,
  type RefundMethod,
  type ReturnDetailView,
  type ReturnItemCondition,
  type SaleReturnEligibilityView,
} from '@/features/returns/returns.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

export default function ReturnsScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  const [returnsList, setReturnsList] = useState<ReturnDetailView[]>([]);
  const [loading, setLoading] = useState(false);
  const [saleLookupId, setSaleLookupId] = useState('');
  const [eligibility, setEligibility] = useState<SaleReturnEligibilityView | null>(null);
  const [returnReason, setReturnReason] = useState('Customer returned item');
  const [condition, setCondition] = useState<ReturnItemCondition>('RESELLABLE');
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('CASH');
  const [qtyMap, setQtyMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const loadReturns = useCallback(async () => {
    if (isDemo || !isOnline) return;
    setLoading(true);
    try {
      const list = await listReturnsOnline(storeId);
      setReturnsList(list);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to load returns.');
    } finally {
      setLoading(false);
    }
  }, [isDemo, isOnline, storeId]);

  useEffect(() => {
    void loadReturns();
  }, [loadReturns]);

  const handleLookupSale = async () => {
    if (isDemo || !isOnline) {
      Alert.alert('Online Required', t(locale, 'onlineOnlyNotice'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await getSaleReturnEligibilityOnline(saleLookupId);
      setEligibility(res);
      const init: Record<string, string> = {};
      for (const l of res.lines) init[l.saleLineId] = '0';
      setQtyMap(init);
    } catch (err) {
      Alert.alert('Lookup Failed', err instanceof Error ? err.message : 'Sale not found.');
      setEligibility(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReturn = async () => {
    if (!eligibility) return;
    const selectedLines = eligibility.lines
      .map((l) => ({
        saleLineId: l.saleLineId,
        variantId: l.variantId,
        quantity: Number(qtyMap[l.saleLineId] || 0),
        maxAvailable: l.availableForReturn,
        condition,
      }))
      .filter((l) => l.quantity > 0);

    setSubmitting(true);
    try {
      const created = await createReturnOnline({
        saleId: eligibility.saleId,
        storeId,
        returnReason,
        refundMethod,
        lines: selectedLines,
      });
      setEligibility(null);
      setSaleLookupId('');
      await loadReturns();
      Alert.alert(
        'Return Created',
        `Return ${created.returnNumber} recorded (Amount: ₹${created.totalReturnAmount.toFixed(2)}).`,
      );
    } catch (err) {
      Alert.alert('Return Failed', err instanceof Error ? err.message : 'Unable to submit return.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcessRefund = async (ret: ReturnDetailView) => {
    if (!perms.canProcessRefunds) {
      Alert.alert('Restricted', 'Only Owner or Manager can process refunds.');
      return;
    }
    setSubmitting(true);
    try {
      const refund = await processReturnRefundOnline({
        returnId: ret.id,
        refundMethod: 'CASH',
        amount: ret.totalReturnAmount,
      });
      await loadReturns();
      Alert.alert('Refund Status', `Refund ${refund.refundNumber}: ${refund.processingStatus}`);
    } catch (err) {
      Alert.alert('Refund Failed', err instanceof Error ? err.message : 'Unable to refund.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'returns')}
        subtitle="/api/v1/returns (Online-only)"
        showBack
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadReturns()} />}
      >
        {isDemo || !isOnline ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              {isDemo
                ? 'Returns & Refunds require a live Staging/Production backend to prevent unverified stock/refunds.'
                : t(locale, 'onlineOnlyNotice')}
            </Text>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.title}>Lookup Sale for Return</Text>
            <View style={styles.row}>
              <TextInput
                value={saleLookupId}
                onChangeText={setSaleLookupId}
                placeholder="Enter Sale UUID"
                style={[styles.input, { flex: 1 }]}
              />
              <Pressable onPress={() => void handleLookupSale()} style={styles.lookupBtn}>
                <Text style={styles.btnText}>Lookup</Text>
              </Pressable>
            </View>

            {eligibility ? (
              <View style={styles.eligibilityBox}>
                <Text style={styles.title}>
                  Invoice {eligibility.saleNumber} • ₹{eligibility.totalAmount.toFixed(2)}
                </Text>
                {eligibility.lines.map((l) => (
                  <View key={l.saleLineId} style={styles.lineRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lineName}>{l.variantName}</Text>
                      <Text style={styles.meta}>
                        Eligible: {l.availableForReturn} / {l.soldQuantity} @ ₹{l.unitPrice}
                      </Text>
                    </View>
                    <TextInput
                      value={qtyMap[l.saleLineId] ?? '0'}
                      onChangeText={(v) => setQtyMap((prev) => ({ ...prev, [l.saleLineId]: v }))}
                      keyboardType="decimal-pad"
                      style={styles.qtyInput}
                    />
                  </View>
                ))}
                <View style={styles.row}>
                  {(['RESELLABLE', 'DAMAGED'] as ReturnItemCondition[]).map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setCondition(c)}
                      style={[styles.chip, condition === c && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, condition === c && styles.chipTextActive]}>
                        {c}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.row}>
                  {(['CASH', 'ORIGINAL_PAYMENT_METHOD', 'STORE_CREDIT'] as RefundMethod[]).map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => setRefundMethod(m)}
                      style={[styles.chip, refundMethod === m && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, refundMethod === m && styles.chipTextActive]}>
                        {m.replace(/_/g, ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  value={returnReason}
                  onChangeText={setReturnReason}
                  placeholder="Return reason *"
                  style={styles.input}
                />
                <Pressable
                  onPress={() => void handleSubmitReturn()}
                  disabled={submitting}
                  style={styles.submitBtn}
                >
                  {submitting ? (
                    <ActivityIndicator color={COLORS.white} />
                  ) : (
                    <Text style={styles.btnText}>Submit Return</Text>
                  )}
                </Pressable>
              </View>
            ) : null}
          </View>
        )}

        <Text style={styles.sectionTitle}>Previous Returns</Text>
        <FlatList
          data={returnsList}
          scrollEnabled={false}
          keyExtractor={(r) => r.id}
          renderItem={({ item: r }) => (
            <View style={styles.card}>
              <Text style={styles.title}>
                {r.returnNumber} • ₹{Number(r.totalReturnAmount).toFixed(2)}
              </Text>
              <Text style={styles.meta}>
                Sale: {r.saleNumber} • Status: {r.status}
              </Text>
              <Text style={styles.meta}>
                Refund: {r.refund ? `${r.refund.refundMethod} (${r.refund.processingStatus})` : 'Pending'}
              </Text>
              {!r.refund && perms.canProcessRefunds ? (
                <Pressable
                  onPress={() => void handleProcessRefund(r)}
                  style={[styles.submitBtn, { backgroundColor: COLORS.primary }]}
                >
                  <Text style={styles.btnText}>Record Cash Refund</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          ListEmptyComponent={<Text style={styles.emptyText}>{t(locale, 'noRecordsFound')}</Text>}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  warnBanner: { backgroundColor: COLORS.warningSoft, padding: SPACING.md, borderRadius: RADII.md },
  warnText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  title: { fontSize: 15, fontWeight: '800', color: COLORS.primary },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  meta: { fontSize: 12, color: COLORS.textSecondary },
  row: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap', alignItems: 'center' },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.background,
  },
  lookupBtn: {
    height: 44,
    paddingHorizontal: SPACING.lg,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    justifyContent: 'center',
  },
  btnText: { color: COLORS.white, fontWeight: '800', fontSize: 13 },
  eligibilityBox: { gap: SPACING.sm, paddingTop: SPACING.xs },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  lineName: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary },
  qtyInput: {
    width: 68,
    height: 40,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    textAlign: 'center',
    fontWeight: '700',
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  submitBtn: {
    height: 44,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { textAlign: 'center', color: COLORS.textMuted, marginTop: SPACING.md },
});
