import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import { createProductOnlineOrDemo } from '@/features/products/products.service';
import { t } from '@/i18n';
import { queryCachedProducts } from '@/repositories/product.repository';
import { useAppStore } from '@/store/app-store';

const COMMON_UNITS = ['PCS', 'SQFT', 'BOX', 'BAG', 'KG', 'LTR'];
const COMMON_GST = [0, 5, 12, 18, 28];

export default function AddProductScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ scannedBarcode?: string }>();
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const setProducts = useAppStore((s) => s.setProducts);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;
  const canWrite = perms.canManageProducts && (isDemo || isOnline);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState(params.scannedBarcode ?? '');
  const [category, setCategory] = useState('General');
  const [unitCode, setUnitCode] = useState('PCS');
  const [hsnCode, setHsnCode] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [minStock, setMinStock] = useState('5');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!perms.canManageProducts) {
      Alert.alert('Access Restricted', 'Only Owner or Manager can add products.');
      return;
    }
    if (!isDemo && !isOnline) {
      Alert.alert('Online Required', t(locale, 'onlineOnlyNotice'));
      return;
    }

    const numRetail = Number(retailPrice);
    const numCost = costPrice.trim() ? Number(costPrice) : 0;
    const numMrp = mrp.trim() ? Number(mrp) : numRetail;
    const numGst = Number(gstRate);
    const numMinStock = Number(minStock);

    if (!name.trim() || !sku.trim()) {
      Alert.alert('Validation', 'Product name and SKU are required.');
      return;
    }
    if (!Number.isFinite(numRetail) || numRetail <= 0) {
      Alert.alert('Validation', 'Enter a valid selling price greater than 0.');
      return;
    }
    if (!Number.isFinite(numCost) || numCost < 0) {
      Alert.alert('Validation', 'Cost/purchase price cannot be negative.');
      return;
    }

    setSaving(true);
    try {
      await createProductOnlineOrDemo({
        companyId,
        storeId,
        name: name.trim(),
        sku: sku.trim(),
        barcode: barcode.trim() || undefined,
        category: category.trim() || 'General',
        unitCode,
        hsnCode: hsnCode.trim() || undefined,
        gstRate: Number.isFinite(numGst) ? numGst : 18,
        costPrice: numCost,
        retailPrice: numRetail,
        mrp: Number.isFinite(numMrp) && numMrp > 0 ? numMrp : numRetail,
        minStockThreshold: Number.isFinite(numMinStock) && numMinStock >= 0 ? numMinStock : 5,
        isDemo,
      });

      const refreshed = await queryCachedProducts(companyId, storeId, { limit: 1000 });
      setProducts(refreshed);
      Alert.alert(
        isDemo ? 'Saved in Demo Sandbox' : 'Product Created',
        `${name.trim()} has been added to ${isDemo ? 'local demo cache' : 'the central catalogue'}.`,
      );
      router.back();
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'smartAddProduct')}
        subtitle={isDemo ? t(locale, 'demoSandboxNotice') : 'POST /api/v1/products (Online-only)'}
        showBack
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!perms.canManageProducts ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              Role ({role}) is read-only. Product creation requires OWNER or MANAGER.
            </Text>
          </View>
        ) : !isDemo && !isOnline ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>{t(locale, 'onlineOnlyNotice')}</Text>
          </View>
        ) : null}

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>Smart Add Methods</Text>
          <Text style={styles.infoText}>
            • Camera barcode scan + duplicate SKU/barcode check active.{'\n'}
            • Voice & OCR bill/product extraction require online backend connectivity; bulk CSV/XLSX spreadsheet import is available in the Web POS.
          </Text>
        </View>

        <Text style={styles.label}>Product Name *</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="e.g. White Statuario Slab"
          style={styles.input}
        />

        <Text style={styles.label}>SKU *</Text>
        <TextInput value={sku} onChangeText={setSku} placeholder="MRB-STAT-01" style={styles.input} />

        <Text style={styles.label}>Barcode</Text>
        <View style={styles.row}>
          <TextInput
            value={barcode}
            onChangeText={setBarcode}
            placeholder="8901001001999"
            style={[styles.input, { flex: 1 }]}
          />
          <Pressable
            onPress={() => router.push('/barcode-scanner')}
            style={styles.scanBtn}
          >
            <Text style={styles.scanBtnText}>{t(locale, 'scanBarcode')}</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>Category</Text>
        <TextInput value={category} onChangeText={setCategory} placeholder="General" style={styles.input} />

        <Text style={styles.label}>Unit of Measurement</Text>
        <View style={styles.chipRow}>
          {COMMON_UNITS.map((u) => (
            <Pressable
              key={u}
              onPress={() => setUnitCode(u)}
              style={[styles.chip, unitCode === u && styles.chipActive]}
            >
              <Text style={[styles.chipText, unitCode === u && styles.chipTextActive]}>{u}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Selling Price (₹) *</Text>
            <TextInput
              value={retailPrice}
              onChangeText={setRetailPrice}
              keyboardType="decimal-pad"
              placeholder="250"
              style={styles.input}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Purchase / Cost (₹)</Text>
            <TextInput
              value={costPrice}
              onChangeText={setCostPrice}
              keyboardType="decimal-pad"
              placeholder="180"
              style={styles.input}
            />
          </View>
        </View>

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>MRP (₹)</Text>
            <TextInput
              value={mrp}
              onChangeText={setMrp}
              keyboardType="decimal-pad"
              placeholder="280"
              style={styles.input}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>HSN Code</Text>
            <TextInput value={hsnCode} onChangeText={setHsnCode} placeholder="68022110" style={styles.input} />
          </View>
        </View>

        <Text style={styles.label}>GST Rate (%)</Text>
        <View style={styles.chipRow}>
          {COMMON_GST.map((rate) => (
            <Pressable
              key={rate}
              onPress={() => setGstRate(String(rate))}
              style={[styles.chip, Number(gstRate) === rate && styles.chipActive]}
            >
              <Text style={[styles.chipText, Number(gstRate) === rate && styles.chipTextActive]}>
                {rate}%
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Low-Stock Threshold</Text>
        <TextInput
          value={minStock}
          onChangeText={setMinStock}
          keyboardType="numeric"
          placeholder="5"
          style={styles.input}
        />

        <Pressable
          onPress={() => void handleSave()}
          disabled={!canWrite || saving}
          style={[styles.btn, (!canWrite || saving) && styles.btnDisabled]}
        >
          {saving ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.btnText}>{t(locale, 'save')} Product</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.xxl },
  warnBanner: {
    backgroundColor: COLORS.warningSoft,
    padding: SPACING.md,
    borderRadius: RADII.md,
  },
  warnText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  infoBox: {
    backgroundColor: COLORS.infoSoft,
    padding: SPACING.md,
    borderRadius: RADII.md,
    gap: 4,
  },
  infoTitle: { fontSize: 13, fontWeight: '800', color: COLORS.primary },
  infoText: { fontSize: 12, color: COLORS.textSecondary, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary, marginTop: SPACING.xs },
  row: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  input: {
    height: 48,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    color: COLORS.textPrimary,
  },
  scanBtn: {
    height: 48,
    paddingHorizontal: SPACING.lg,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanBtnText: { color: COLORS.white, fontWeight: '800', fontSize: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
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
  btn: {
    height: 52,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.lg,
  },
  btnDisabled: { opacity: 0.45 },
  btnText: { color: COLORS.white, fontSize: 16, fontWeight: '800' },
});
