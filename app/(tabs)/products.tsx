import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import { syncProductCatalogueFromBackend } from '@/features/catalogue/catalogue.service';
import {
  deleteOrArchiveProductOnlineOrDemo,
  updateProductOnlineOrDemo,
} from '@/features/products/products.service';
import { t } from '@/i18n';
import { queryCachedProducts } from '@/repositories/product.repository';
import { useAppStore } from '@/store/app-store';
import type { Product } from '@/types/retail';

type StockFilter = 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export default function ProductsCatalogueScreen() {
  const router = useRouter();
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const lastCatalogueSyncedAt = useAppStore((s) => s.lastCatalogueSyncedAt);
  const products = useAppStore((s) => s.products);
  const setProducts = useAppStore((s) => s.setProducts);
  const setSyncStats = useAppStore((s) => s.setSyncStats);
  const addToCart = useAppStore((s) => s.addToCart);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<StockFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [editingPrice, setEditingPrice] = useState('');
  const [editingName, setEditingName] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(50);

  const role = useAppStore((s) => s.role);
  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 150);
    return () => clearTimeout(timer);
  }, [search]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (stockFilter === 'IN_STOCK' && p.stockQuantity <= 0) return false;
      if (
        stockFilter === 'LOW_STOCK' &&
        (p.stockQuantity <= 0 || p.stockQuantity > (p.lowStockThreshold ?? 5))
      ) {
        return false;
      }
      if (stockFilter === 'OUT_OF_STOCK' && p.stockQuantity > 0) return false;
      if (!debouncedSearch) return true;
      return (
        p.name.toLowerCase().includes(debouncedSearch) ||
        p.sku?.toLowerCase().includes(debouncedSearch) ||
        p.barcode?.toLowerCase().includes(debouncedSearch)
      );
    });
  }, [products, categoryFilter, stockFilter, debouncedSearch]);

  const handleRefresh = useCallback(async () => {
    setErrorMsg(null);
    setRefreshing(true);
    try {
      if (!isDemo && hasInternet && backendReachable) {
        const res = await syncProductCatalogueFromBackend({ companyId, storeId });
        setProducts(res.products);
        setSyncStats({ lastCatalogueSyncedAt: res.syncedAt });
      } else {
        const cached = await queryCachedProducts(companyId, storeId, { limit: 1000 });
        setProducts(cached);
        if (!isDemo && (!hasInternet || !backendReachable)) {
          setErrorMsg('Offline: showing last synchronized local product catalogue.');
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Sync failed (cached products preserved): ${err.message}`
          : 'Unable to refresh catalogue; cached products preserved.',
      );
    } finally {
      setRefreshing(false);
    }
  }, [backendReachable, companyId, hasInternet, isDemo, setProducts, setSyncStats, storeId]);

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'catalogue')}
        subtitle={`${filtered.length} of ${products.length} products${
          lastCatalogueSyncedAt
            ? ` • Synced ${new Date(lastCatalogueSyncedAt).toLocaleTimeString()}`
            : ''
        }`}
      />
      <View style={styles.body}>
        <View style={styles.topActions}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t(locale, 'searchPlaceholder')}
            style={styles.input}
          />
          <Pressable onPress={() => router.push('/products/add')} style={styles.addBtn}>
            <Text style={styles.addBtnText}>+ Add</Text>
          </Pressable>
        </View>

        {errorMsg ? (
          <View style={styles.errBanner}>
            <Text style={styles.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
          {(['ALL', 'IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] as StockFilter[]).map((sf) => (
            <Pressable
              key={sf}
              onPress={() => setStockFilter(sf)}
              style={[styles.chip, stockFilter === sf && styles.chipActive]}
            >
              <Text style={[styles.chipText, stockFilter === sf && styles.chipTextActive]}>
                {sf.replace(/_/g, ' ')}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
          {categories.map((cat) => (
            <Pressable
              key={cat}
              onPress={() => setCategoryFilter(cat)}
              style={[styles.chip, categoryFilter === cat && styles.catChipActive]}
            >
              <Text style={[styles.chipText, categoryFilter === cat && styles.chipTextActive]}>
                {cat}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {refreshing && products.length === 0 ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={filtered.slice(0, visibleLimit)}
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
            }
            onEndReached={() => {
              if (visibleLimit < filtered.length) {
                setVisibleLimit((prev) => prev + 50);
              }
            }}
            onEndReachedThreshold={0.4}
            contentContainerStyle={styles.listContent}
            renderItem={({ item: p }) => (
              <Pressable onPress={() => setSelectedProduct(p)} style={styles.card}>
                <View style={styles.cardRow}>
                  {p.imageUrl ? <Image source={{ uri: p.imageUrl }} style={styles.thumb} /> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{p.name}</Text>
                    <Text style={styles.meta}>
                      SKU: {p.sku || '-'} • Barcode: {p.barcode || '-'}
                    </Text>
                    <Text style={styles.price}>
                      ₹{p.sellingPrice.toFixed(2)} (MRP ₹{p.mrp.toFixed(2)}) • GST {p.gstRate}% •{' '}
                      Stock {p.stockQuantity} {p.unit || 'PCS'}
                    </Text>
                  </View>
                </View>
              </Pressable>
            )}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No products match the current filters.</Text>
              </View>
            }
          />
        )}
      </View>

      <Modal visible={Boolean(selectedProduct)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedProduct ? (
              <>
                <Text style={styles.modalTitle}>{selectedProduct.name}</Text>
                <Text style={styles.meta}>Category: {selectedProduct.category || 'General'}</Text>
                <Text style={styles.meta}>SKU: {selectedProduct.sku || '-'}</Text>
                <Text style={styles.meta}>Barcode: {selectedProduct.barcode || '-'}</Text>
                <Text style={styles.meta}>HSN: {selectedProduct.hsnCode || '-'}</Text>
                <Text style={styles.meta}>
                  Selling Price: ₹{selectedProduct.sellingPrice.toFixed(2)} (GST{' '}
                  {selectedProduct.gstRate}% {selectedProduct.isTaxInclusive !== false ? 'Incl.' : 'Excl.'})
                </Text>
                <Text style={styles.meta}>
                  Estimated Local Stock: {selectedProduct.stockQuantity} {selectedProduct.unit || 'PCS'}{' '}
                  (Confirmed: {selectedProduct.confirmedStock}, Pending: {selectedProduct.pendingDeduction})
                </Text>
                <View style={styles.modalActions}>
                  <Pressable
                    onPress={() => {
                      addToCart(selectedProduct);
                      setSelectedProduct(null);
                      setIsEditing(false);
                      Alert.alert('Added to Cart', `${selectedProduct.name} added to POS cart.`);
                    }}
                    style={styles.modalPrimaryBtn}
                  >
                    <Text style={styles.addBtnText}>Add to POS Cart</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setSelectedProduct(null);
                      setIsEditing(false);
                    }}
                    style={styles.modalCloseBtn}
                  >
                    <Text style={styles.modalCloseText}>Close</Text>
                  </Pressable>
                </View>
                {perms.canManageProducts ? (
                  <View style={{ marginTop: SPACING.sm, gap: SPACING.xs }}>
                    {isEditing ? (
                      <>
                        <TextInput
                          value={editingName}
                          onChangeText={setEditingName}
                          placeholder="Product name"
                          style={[styles.input, { flex: 0 }]}
                        />
                        <TextInput
                          value={editingPrice}
                          onChangeText={setEditingPrice}
                          keyboardType="decimal-pad"
                          placeholder="Selling price"
                          style={[styles.input, { flex: 0 }]}
                        />
                        <Pressable
                          disabled={savingEdit || (!isDemo && !isOnline)}
                          onPress={async () => {
                            const priceNum = Number(editingPrice);
                            if (!editingName.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
                              Alert.alert('Validation', 'Valid name and price > 0 required.');
                              return;
                            }
                            setSavingEdit(true);
                            try {
                              await updateProductOnlineOrDemo({
                                productId: selectedProduct.id,
                                companyId,
                                storeId,
                                name: editingName.trim(),
                                retailPrice: priceNum,
                                isDemo,
                              });
                              const refreshed = await queryCachedProducts(companyId, storeId, { limit: 1000 });
                              setProducts(refreshed);
                              setIsEditing(false);
                              setSelectedProduct(null);
                              Alert.alert('Updated', 'Product updated.');
                            } catch (err) {
                              Alert.alert('Update Failed', err instanceof Error ? err.message : 'Error');
                            } finally {
                              setSavingEdit(false);
                            }
                          }}
                          style={[styles.modalPrimaryBtn, { backgroundColor: COLORS.primary }]}
                        >
                          <Text style={styles.addBtnText}>
                            {savingEdit ? 'Saving...' : 'Save Changes'}
                          </Text>
                        </Pressable>
                      </>
                    ) : (
                      <View style={styles.modalActions}>
                        <Pressable
                          onPress={() => {
                            setEditingName(selectedProduct.name);
                            setEditingPrice(String(selectedProduct.sellingPrice));
                            setIsEditing(true);
                          }}
                          style={styles.modalCloseBtn}
                        >
                          <Text style={styles.modalCloseText}>{t(locale, 'editProduct')}</Text>
                        </Pressable>
                        <Pressable
                          disabled={!isDemo && !isOnline}
                          onPress={() => {
                            Alert.alert(
                              'Archive / Delete Product',
                              `Deactivate or archive "${selectedProduct.name}"?`,
                              [
                                { text: t(locale, 'cancel'), style: 'cancel' },
                                {
                                  text: 'Confirm',
                                  style: 'destructive',
                                  onPress: async () => {
                                    try {
                                      await deleteOrArchiveProductOnlineOrDemo({
                                        productId: selectedProduct.id,
                                        companyId,
                                        storeId,
                                        isDemo,
                                      });
                                      const refreshed = await queryCachedProducts(companyId, storeId, { limit: 1000 });
                                      setProducts(refreshed);
                                      setSelectedProduct(null);
                                    } catch (err) {
                                      Alert.alert('Failed', err instanceof Error ? err.message : 'Error');
                                    }
                                  },
                                },
                              ],
                            );
                          }}
                          style={[styles.modalCloseBtn, { borderColor: COLORS.danger }]}
                        >
                          <Text style={[styles.modalCloseText, { color: COLORS.danger }]}>
                            Archive
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1, padding: SPACING.lg, gap: SPACING.sm },
  topActions: { flexDirection: 'row', gap: SPACING.sm },
  input: {
    flex: 1,
    height: 46,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  addBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    justifyContent: 'center',
  },
  addBtnText: { color: COLORS.white, fontWeight: '800' },
  errBanner: {
    backgroundColor: COLORS.warningSoft,
    padding: SPACING.sm,
    borderRadius: RADII.md,
  },
  errText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  chipScroll: { maxHeight: 36 },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: SPACING.xs,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  catChipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { fontSize: 11, fontWeight: '800', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  listContent: { gap: SPACING.sm, paddingBottom: SPACING.xl },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardRow: { flexDirection: 'row', gap: SPACING.md, alignItems: 'center' },
  thumb: { width: 48, height: 48, borderRadius: RADII.md },
  name: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  price: { fontSize: 13, fontWeight: '700', color: COLORS.primary, marginTop: 4 },
  emptyBox: { padding: SPACING.xl, alignItems: 'center' },
  emptyText: { color: COLORS.textMuted, fontSize: 14 },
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
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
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
});
