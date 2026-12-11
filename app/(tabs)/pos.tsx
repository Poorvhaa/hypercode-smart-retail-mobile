import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusBanner } from '@/components/StatusBanner';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { executePosCheckout } from '@/features/checkout/checkout.service';
import {
  clearPendingRazorpayAttempt,
  createDraftAndInitiateRazorpayAttempt,
  handleRazorpayCallbackAndReconcile,
  launchRazorpayHostedCheckout,
  loadPendingRazorpayAttempt,
} from '@/features/payments/razorpay.service';
import { HidBarcodeScannerBuffer } from '@/features/scanner/hid-scanner';
import { calculateCartTotals } from '@/features/tax/gst-calculator';
import { t } from '@/i18n';
import { listOutboxItems } from '@/repositories/outbox.repository';
import { queryCachedProducts } from '@/repositories/product.repository';
import { loadDraftCart, saveDraftCart } from '@/repositories/sales.repository';
import { getOrCreateDeviceId } from '@/security/secure-storage';
import { useAppStore } from '@/store/app-store';
import type { PaymentMethod, Product } from '@/types/retail';
import { getResponsiveLayoutMetrics } from '@/utils/responsive';

export default function PosBillingScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { isTablet, posGridColumns } = getResponsiveLayoutMetrics(width, height);

  const locale = useAppStore((s) => s.locale);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const products = useAppStore((s) => s.products);
  const setProducts = useAppStore((s) => s.setProducts);
  const cart = useAppStore((s) => s.cart);
  const invoiceDiscount = useAppStore((s) => s.invoiceDiscount);
  const setCart = useAppStore((s) => s.setCart);
  const addToCart = useAppStore((s) => s.addToCart);
  const updateCartQty = useAppStore((s) => s.updateCartQty);
  const removeFromCart = useAppStore((s) => s.removeFromCart);
  const setInvoiceDiscount = useAppStore((s) => s.setInvoiceDiscount);
  const clearCart = useAppStore((s) => s.clearCart);
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const setSyncStats = useAppStore((s) => s.setSyncStats);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [discountInput, setDiscountInput] = useState('');
  const checkoutLockRef = useRef(false);
  const hidScannerRef = useRef(new HidBarcodeScannerBuffer());

  const handleBarcodeSubmit = (rawText: string) => {
    const ev = hidScannerRef.current.submitManual(rawText);
    if (!ev) return;
    const match = products.find(
      (p) =>
        p.barcode?.toLowerCase() === ev.barcode.toLowerCase() ||
        p.sku?.toLowerCase() === ev.barcode.toLowerCase(),
    );
    if (match) {
      addToCart(match);
      setSearch('');
    } else {
      Alert.alert('Unknown Barcode', `No cached product found for barcode "${ev.barcode}".`);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 150);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    void loadDraftCart(companyId, storeId).then((saved) => {
      if (saved.length > 0 && cart.length === 0) {
        setCart(saved);
      }
    });
  }, [cart.length, companyId, setCart, storeId]);

  useEffect(() => {
    void saveDraftCart(companyId, storeId, cart);
  }, [cart, companyId, storeId]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (!debouncedSearch) return true;
      return (
        p.name.toLowerCase().includes(debouncedSearch) ||
        p.sku?.toLowerCase().includes(debouncedSearch) ||
        p.barcode?.toLowerCase().includes(debouncedSearch)
      );
    });
  }, [products, selectedCategory, debouncedSearch]);

  const totals = useMemo(
    () => calculateCartTotals(cart, { invoiceDiscountAmount: invoiceDiscount }),
    [cart, invoiceDiscount],
  );

  const handleClearCart = () => {
    if (cart.length === 0) return;
    Alert.alert(t(locale, 'clearCart'), t(locale, 'clearCartConfirm'), [
      { text: t(locale, 'cancel'), style: 'cancel' },
      {
        text: t(locale, 'confirm'),
        style: 'destructive',
        onPress: () => {
          clearCart();
          setDiscountInput('');
        },
      },
    ]);
  };

  const handleCheckout = async () => {
    if (checkoutLockRef.current || submitting) return;
    if (cart.length === 0) {
      Alert.alert('Empty Cart', t(locale, 'cartEmpty'));
      return;
    }

    const isDemoSession = Boolean(session?.isDemo || session?.environment === 'DEMO');
    if (paymentMethod === 'CARD' && (isDemoSession || !hasInternet || !backendReachable)) {
      Alert.alert(
        'Online Payment Unavailable',
        isDemoSession
          ? 'Razorpay online checkout is disabled in isolated DEMO mode.'
          : 'Razorpay online checkout requires an active internet connection and reachable backend.',
      );
      return;
    }

    checkoutLockRef.current = true;
    setSubmitting(true);
    try {
      const deviceId = await getOrCreateDeviceId();
      let gatewayMeta: {
        gatewayVerified?: boolean;
        gatewayAttemptId?: string;
        gatewayOrderId?: string;
        gatewayPaymentId?: string;
        idempotencyKey?: string;
      } = {};

      if (paymentMethod === 'CARD') {
        const pending = await loadPendingRazorpayAttempt();
        if (pending && pending.companyId === companyId && pending.storeId === storeId) {
          const reconciled = await handleRazorpayCallbackAndReconcile({
            attemptId: pending.attemptId,
          });
          if (reconciled.outcome !== 'VERIFIED') {
            Alert.alert('Pending Payment Recovery', reconciled.message);
            return;
          }
          gatewayMeta = {
            gatewayVerified: true,
            gatewayAttemptId: reconciled.session.attemptId,
            gatewayOrderId: reconciled.session.providerOrderId,
            gatewayPaymentId: reconciled.session.providerPaymentId,
            idempotencyKey: pending.idempotencyKey,
          };
        } else {
          const idempotencyKey = `rzp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const rzpSession = await createDraftAndInitiateRazorpayAttempt({
            storeId,
            items: cart,
            channel: 'CARD_CHECKOUT',
            idempotencyKey,
          });
          const execRes = await launchRazorpayHostedCheckout({
            session: rzpSession,
            expectedAmount: totals.grandTotal,
            expectedCurrency: 'INR',
            idempotencyKey,
          });
          if (execRes.outcome !== 'VERIFIED') {
            Alert.alert(
              execRes.outcome === 'CANCELLED' ? 'Payment Cancelled' : 'Payment Not Verified',
              execRes.message,
            );
            return;
          }
          gatewayMeta = {
            gatewayVerified: true,
            gatewayAttemptId: execRes.session.attemptId,
            gatewayOrderId: execRes.session.providerOrderId,
            gatewayPaymentId: execRes.session.providerPaymentId,
            idempotencyKey,
          };
        }
        await clearPendingRazorpayAttempt();
      }

      const result = await executePosCheckout({
        session,
        companyId,
        storeId,
        deviceId,
        items: cart,
        invoiceDiscountAmount: invoiceDiscount,
        paymentMethod,
        hasInternet,
        backendReachable,
        ...gatewayMeta,
      });

      clearCart();
      setDiscountInput('');

      const [outbox, refreshedProducts] = await Promise.all([
        listOutboxItems(companyId, storeId),
        queryCachedProducts(companyId, storeId, { limit: 500 }),
      ]);
      setProducts(refreshedProducts);
      setSyncStats({
        pendingCount: outbox.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING').length,
        failedOrConflictCount: outbox.filter((i) => i.status === 'FAILED' || i.status === 'CONFLICT')
          .length,
      });

      const title =
        result.mode === 'ONLINE_CONFIRMED'
          ? 'Sale Confirmed'
          : result.mode === 'TIMEOUT_UNCERTAIN_QUEUED'
            ? 'Timeout — Saved Safely'
            : 'Sale Saved Locally';

      Alert.alert(title, result.message, [
        { text: 'View Receipt', onPress: () => router.push(`/sales/${result.sale.id}`) },
        { text: 'New Bill' },
      ]);
    } catch (err) {
      Alert.alert('Checkout Error', err instanceof Error ? err.message : 'Unable to complete sale.');
    } finally {
      setSubmitting(false);
      checkoutLockRef.current = false;
    }
  };

  const renderProductCard = ({ item: p }: { item: Product }) => {
    const outOfStock = p.stockQuantity <= 0;
    return (
      <Pressable
        onPress={() => addToCart(p)}
        style={[
          styles.productRow,
          posGridColumns > 1 && { flex: 1 },
          outOfStock && styles.productOutOfStock,
        ]}
      >
        {p.imageUrl ? <Image source={{ uri: p.imageUrl }} style={styles.thumb} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.productName} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={styles.productMeta}>
            ₹{p.sellingPrice.toFixed(2)} • GST {p.gstRate}% • Stock {p.stockQuantity} {p.unit || 'PCS'}
          </Text>
        </View>
        <View style={styles.addChip}>
          <Text style={styles.addChipText}>+ ADD</Text>
        </View>
      </Pressable>
    );
  };

  const cataloguePane = (
    <View style={[styles.pane, isTablet && styles.tabletLeftPane]}>
      <View style={styles.searchRow}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => handleBarcodeSubmit(search)}
          returnKeyType="search"
          placeholder={t(locale, 'searchPlaceholder')}
          style={styles.searchInput}
        />
        <Pressable onPress={() => router.push('/barcode-scanner')} style={styles.scanBtn}>
          <Text style={styles.scanBtnText}>{t(locale, 'scanBarcode')}</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
        {categories.map((cat) => (
          <Pressable
            key={cat}
            onPress={() => setSelectedCategory(cat)}
            style={[styles.catChip, selectedCategory === cat && styles.catChipActive]}
          >
            <Text style={[styles.catText, selectedCategory === cat && styles.catTextActive]}>
              {cat}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <FlatList
        key={`pos-grid-${posGridColumns}`}
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderProductCard}
        numColumns={posGridColumns}
        columnWrapperStyle={posGridColumns > 1 ? { gap: SPACING.xs } : undefined}
        initialNumToRender={12}
        maxToRenderPerBatch={15}
        windowSize={7}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={<Text style={styles.emptyText}>No matching products found.</Text>}
      />
    </View>
  );

  const cartPane = (
    <View style={[styles.cartPane, isTablet && styles.tabletRightPane]}>
      <View style={styles.cartHeader}>
        <Text style={styles.sectionTitle}>Cart ({cart.length})</Text>
        {cart.length > 0 ? (
          <Pressable onPress={handleClearCart} style={styles.clearBtn}>
            <Text style={styles.clearBtnText}>{t(locale, 'clearCart')}</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView style={styles.cartScroll}>
        {cart.length === 0 ? (
          <Text style={styles.emptyText}>{t(locale, 'cartEmpty')}</Text>
        ) : (
          cart.map((item) => (
            <View key={`${item.productId}-${item.variantId}`} style={styles.cartRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.productName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.productMeta}>
                  ₹{item.unitPrice.toFixed(2)} × {item.quantity} = ₹{item.lineTotal.toFixed(2)}
                </Text>
              </View>
              <View style={styles.qtyGroup}>
                <Pressable onPress={() => updateCartQty(item.productId, -1)} style={styles.qtyBtn}>
                  <Text style={styles.qtyBtnText}>-</Text>
                </Pressable>
                <Text style={styles.qtyText}>{item.quantity}</Text>
                <Pressable onPress={() => updateCartQty(item.productId, 1)} style={styles.qtyBtn}>
                  <Text style={styles.qtyBtnText}>+</Text>
                </Pressable>
                <Pressable onPress={() => removeFromCart(item.productId)} style={styles.removeBtn}>
                  <Text style={styles.removeText}>✕</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <View style={styles.discountRow}>
        <Text style={styles.discountLabel}>{t(locale, 'discount')} (₹):</Text>
        <TextInput
          value={discountInput}
          onChangeText={(val) => {
            setDiscountInput(val);
            const num = parseFloat(val);
            setInvoiceDiscount(Number.isFinite(num) && num >= 0 ? num : 0);
          }}
          keyboardType="numeric"
          placeholder="0.00"
          style={styles.discountInput}
        />
      </View>

      <View style={styles.methodRow}>
        {(['CASH', 'UPI', 'CARD', 'CREDIT_KHATA'] as PaymentMethod[]).map((m) => {
          const disabledCard = m === 'CARD' && (!hasInternet || !backendReachable);
          return (
            <Pressable
              key={m}
              onPress={() => setPaymentMethod(m)}
              style={[
                styles.methodChip,
                paymentMethod === m && styles.methodChipActive,
                disabledCard && styles.methodChipDisabled,
              ]}
            >
              <Text style={[styles.methodText, paymentMethod === m && styles.methodTextActive]}>
                {m === 'CARD' ? 'CARD' : m === 'CREDIT_KHATA' ? 'KHATA' : m}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.summaryBar}>
        <View style={styles.summaryTotals}>
          <Text style={styles.summaryMeta}>
            {t(locale, 'subtotal')}: ₹{totals.subtotal.toFixed(2)} • {t(locale, 'gstTax')}: ₹
            {totals.taxTotal.toFixed(2)}
          </Text>
          <Text style={styles.totalLine}>
            {t(locale, 'grandTotal')}: ₹{totals.grandTotal.toFixed(2)}
          </Text>
        </View>
        <Pressable
          onPress={() => void handleCheckout()}
          disabled={submitting || cart.length === 0}
          style={[styles.checkoutBtn, (submitting || cart.length === 0) && styles.disabledBtn]}
        >
          <Text style={styles.checkoutText}>
            {submitting ? 'Saving...' : t(locale, 'completeSale')}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScreenHeader title={t(locale, 'posBilling')} subtitle="Touch checkout & GST billing" />
      <View style={styles.bannerWrap}>
        <StatusBanner />
      </View>
      <KeyboardAvoidingView
        style={[styles.body, isTablet && styles.tabletBody]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {cataloguePane}
        {cartPane}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  bannerWrap: { paddingHorizontal: SPACING.md, paddingTop: SPACING.xs },
  body: { flex: 1, padding: SPACING.md, gap: SPACING.sm },
  tabletBody: { flexDirection: 'row', gap: SPACING.md },
  pane: { flex: 1.2, gap: SPACING.xs },
  tabletLeftPane: { flex: 1.3 },
  tabletRightPane: { flex: 1, maxHeight: '100%' },
  searchRow: { flexDirection: 'row', gap: SPACING.sm },
  searchInput: {
    flex: 1,
    height: 46,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  scanBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    justifyContent: 'center',
  },
  scanBtnText: { color: COLORS.white, fontWeight: '800' },
  catScroll: { maxHeight: 38 },
  catChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: SPACING.xs,
    justifyContent: 'center',
  },
  catChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  catText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  catTextActive: { color: COLORS.white },
  listContent: { gap: SPACING.xs, paddingBottom: SPACING.sm },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  productOutOfStock: { opacity: 0.6 },
  thumb: { width: 40, height: 40, borderRadius: RADII.sm },
  productName: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
  productMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  addChip: {
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },
  addChipText: { color: COLORS.accent, fontWeight: '800', fontSize: 12 },
  cartPane: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  cartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: COLORS.textPrimary },
  clearBtn: { paddingHorizontal: SPACING.sm, paddingVertical: 4 },
  clearBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
  cartScroll: { flex: 1 },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    marginBottom: SPACING.xs,
  },
  qtyGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  qtyBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: { fontSize: 16, fontWeight: '800', color: COLORS.primary },
  qtyText: { fontSize: 14, fontWeight: '800', minWidth: 20, textAlign: 'center' },
  removeBtn: {
    width: 28,
    height: 28,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { fontSize: 12, fontWeight: '800', color: COLORS.danger },
  discountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  discountLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  discountInput: {
    width: 90,
    height: 34,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    textAlign: 'right',
    fontSize: 13,
  },
  methodRow: { flexDirection: 'row', gap: 6 },
  methodChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  methodChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  methodChipDisabled: { opacity: 0.45 },
  methodText: { fontSize: 11, fontWeight: '800', color: COLORS.textSecondary },
  methodTextActive: { color: COLORS.white },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
  },
  summaryTotals: { flex: 1 },
  summaryMeta: { fontSize: 11, color: COLORS.textSecondary, fontWeight: '600' },
  totalLine: { fontSize: 17, fontWeight: '800', color: COLORS.primary },
  checkoutBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.lg,
    height: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: { opacity: 0.5 },
  checkoutText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  emptyText: { textAlign: 'center', color: COLORS.textMuted, padding: SPACING.md, fontSize: 13 },
});
