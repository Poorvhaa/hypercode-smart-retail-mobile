import React, { useCallback, useEffect, useState } from 'react';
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
  confirmPurchaseReceipt,
  createPurchaseDraft,
  listPurchaseReceipts,
  type PurchaseReceiptDetail,
} from '@/features/inventory/inventory.service';
import { listSuppliers, type SupplierRecord } from '@/features/suppliers/suppliers.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

export default function PurchasesScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const products = useAppStore((s) => s.products);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  const [receipts, setReceipts] = useState<PurchaseReceiptDetail[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);

  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [qty, setQty] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (isDemo || !isOnline) return;
    setLoading(true);
    try {
      const [recList, supList] = await Promise.all([
        listPurchaseReceipts(storeId),
        listSuppliers({ isDemo: false, companyId }),
      ]);
      setReceipts(recList);
      setSuppliers(supList);
      if (supList[0] && !selectedSupplierId) setSelectedSupplierId(supList[0].id);
      if (products[0] && !selectedVariantId) setSelectedVariantId(products[0].variantId);
    } catch (err) {
      Alert.alert('Load Failed', err instanceof Error ? err.message : 'Unable to load purchases.');
    } finally {
      setLoading(false);
    }
  }, [companyId, isDemo, isOnline, products, selectedSupplierId, selectedVariantId, storeId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateDraft = async () => {
    if (!perms.canManagePurchases) return;
    const q = Number(qty);
    const cost = Number(unitCost);
    if (!selectedSupplierId || !selectedVariantId || !invoiceNumber.trim() || q <= 0 || cost < 0) {
      Alert.alert('Validation', 'Select supplier, product, invoice number, quantity > 0, and cost >= 0.');
      return;
    }
    setSubmitting(true);
    try {
      const draft = await createPurchaseDraft({
        storeId,
        supplierId: selectedSupplierId,
        receiptNumber: invoiceNumber.trim(),
        lines: [{ variantId: selectedVariantId, quantity: q, unitCost: cost }],
      });
      setReceipts((prev) => [draft, ...prev]);
      setDraftOpen(false);
      setInvoiceNumber('');
      setQty('');
      setUnitCost('');
      Alert.alert(
        'Draft Created',
        'Purchase draft saved. Inventory will only increment after you confirm receipt.',
      );
    } catch (err) {
      Alert.alert('Draft Failed', err instanceof Error ? err.message : 'Error creating draft.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async (receiptId: string) => {
    setSubmitting(true);
    try {
      const res = await confirmPurchaseReceipt(receiptId);
      await syncStoreInventoryFromBackend({ companyId, storeId });
      await loadData();
      Alert.alert(
        'Stock Received',
        `Receipt ${res.receiptNumber} confirmed (${res.movementsRecorded} movement(s) recorded).`,
      );
    } catch (err) {
      Alert.alert('Confirm Failed', err instanceof Error ? err.message : 'Error confirming receipt.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'purchasing')}
        subtitle="/api/v1/inventory/receiving (Online-only)"
        showBack
      />
      <View style={styles.body}>
        {isDemo || !isOnline ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              {isDemo
                ? 'Purchasing & Supplier Bills require a live Staging/Production backend.'
                : t(locale, 'onlineOnlyNotice')}
            </Text>
          </View>
        ) : perms.canManagePurchases ? (
          <Pressable onPress={() => setDraftOpen(true)} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>+ Create Purchase Draft</Text>
          </Pressable>
        ) : (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>Role ({role}) cannot create or confirm purchases.</Text>
          </View>
        )}

        <FlatList
          data={receipts}
          keyExtractor={(r) => r.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadData()} />}
          contentContainerStyle={styles.listContent}
          renderItem={({ item: r }) => (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>{r.receiptNumber}</Text>
                <Text
                  style={[
                    styles.statusBadge,
                    r.status === 'CONFIRMED' ? styles.confirmed : styles.draft,
                  ]}
                >
                  {r.status}
                </Text>
              </View>
              <Text style={styles.meta}>Supplier: {r.supplierName || r.supplierId}</Text>
              <Text style={styles.meta}>
                Lines: {r.lines?.length ?? 0} • Total Cost: ₹{Number(r.totalCost).toFixed(2)}
              </Text>
              {r.status === 'DRAFT' && perms.canManagePurchases ? (
                <Pressable
                  onPress={() => void handleConfirm(r.id)}
                  disabled={submitting}
                  style={styles.confirmBtn}
                >
                  <Text style={styles.primaryBtnText}>Confirm & Receive Stock</Text>
                </Pressable>
              ) : null}
            </View>
          )}
          ListEmptyComponent={<Text style={styles.emptyText}>{t(locale, 'noRecordsFound')}</Text>}
        />
      </View>

      <Modal visible={draftOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>New Purchase Draft</Text>
            <Text style={styles.label}>
              Supplier: {suppliers.find((s) => s.id === selectedSupplierId)?.name || 'None'}
            </Text>
            <Text style={styles.label}>
              Product: {products.find((p) => p.variantId === selectedVariantId)?.name || 'None'}
            </Text>
            <TextInput
              value={invoiceNumber}
              onChangeText={setInvoiceNumber}
              placeholder="Supplier Invoice / Receipt No *"
              style={styles.input}
            />
            <TextInput
              value={qty}
              onChangeText={setQty}
              keyboardType="decimal-pad"
              placeholder="Quantity *"
              style={styles.input}
            />
            <TextInput
              value={unitCost}
              onChangeText={setUnitCost}
              keyboardType="decimal-pad"
              placeholder="Unit Cost (₹) *"
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => void handleCreateDraft()}
                disabled={submitting}
                style={[styles.primaryBtn, { flex: 1 }]}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.primaryBtnText}>Save Draft</Text>
                )}
              </Pressable>
              <Pressable onPress={() => setDraftOpen(false)} style={styles.closeBtn}>
                <Text style={styles.closeBtnText}>{t(locale, 'cancel')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1, padding: SPACING.lg, gap: SPACING.sm },
  warnBanner: { backgroundColor: COLORS.warningSoft, padding: SPACING.md, borderRadius: RADII.md },
  warnText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  primaryBtn: {
    height: 46,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontWeight: '800' },
  listContent: { gap: SPACING.sm, paddingBottom: SPACING.xl },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  meta: { fontSize: 12, color: COLORS.textSecondary },
  statusBadge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  confirmed: { backgroundColor: COLORS.accentSoft, color: COLORS.accent },
  draft: { backgroundColor: COLORS.warningSoft, color: COLORS.warning },
  confirmBtn: {
    marginTop: SPACING.xs,
    height: 40,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { textAlign: 'center', color: COLORS.textMuted, marginTop: SPACING.xl },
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
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.primary },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.background,
  },
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  closeBtn: {
    height: 46,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { fontWeight: '700', color: COLORS.textSecondary },
});
