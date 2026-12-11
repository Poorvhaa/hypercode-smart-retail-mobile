import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { loadPrinterPreference, printThermalReceipt } from '@/features/printing/thermal-printer.service';
import { printReceiptViaSystemPrint, shareReceiptPdf } from '@/features/receipts/receipt.service';
import { t } from '@/i18n';
import { getLocalSaleWithItems } from '@/repositories/sales.repository';
import { useAppStore } from '@/store/app-store';
import type { LocalSaleItemRecord, LocalSaleRecord } from '@/types/retail';

export default function InvoiceDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const locale = useAppStore((s) => s.locale);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const companyName = useAppStore((s) => s.companyName);
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const storeName = useAppStore((s) => s.storeName);
  const cashierName = useAppStore((s) => s.session?.user?.fullName || s.session?.user?.email);

  const [sale, setSale] = useState<LocalSaleRecord | null>(null);
  const [items, setItems] = useState<LocalSaleItemRecord[]>([]);
  const [thermalPreview, setThermalPreview] = useState<string>('');
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!id) return;
    void getLocalSaleWithItems(id, companyId, storeId).then(({ sale: s, items: rows }) => {
      setSale(s);
      setItems(rows);
    });
  }, [companyId, id, storeId]);

  const handleShareReceipt = async () => {
    if (!sale) return;
    const header = sale.isProvisional ? t(locale, 'provisionalReceipt') : t(locale, 'confirmedReceipt');
    const linesText = items
      .map((i) => `${i.productName} x${i.quantity}  ₹${i.lineTotal.toFixed(2)}`)
      .join('\n');
    const body = [
      `${companyName || 'HyperCode Smart Retail OS'} (${storeName || storeId})`,
      header,
      `Ref: ${sale.invoiceNumber}`,
      `Date: ${new Date(sale.createdAt).toLocaleString()}`,
      '--------------------------------',
      linesText,
      '--------------------------------',
      `Subtotal: ₹${sale.subtotal.toFixed(2)}`,
      `Discount: ₹${sale.discountTotal.toFixed(2)}`,
      `GST (CGST+SGST): ₹${sale.taxTotal.toFixed(2)}`,
      `Grand Total: ₹${sale.grandTotal.toFixed(2)}`,
      `Payment: ${sale.paymentMethod} (${sale.paymentVerificationStatus})`,
      'WE SOLVE. WE BUILD. YOU GROW.',
    ].join('\n');
    await Share.share({ message: body });
  };

  const merchantInfo = {
    businessName: companyName || 'Retail Store',
    storeName: storeName || storeId,
    cashierName: cashierName ?? undefined,
  };

  const handleSharePdf = async () => {
    if (!sale) return;
    try {
      const res = await shareReceiptPdf(sale, items, merchantInfo);
      if (!res.shared) {
        Alert.alert('PDF Generated', `Saved at ${res.uri}`);
      }
    } catch (err) {
      Alert.alert('PDF Export Failed', err instanceof Error ? err.message : 'Unable to export PDF.');
    }
  };

  const handleSystemPrint = async () => {
    if (!sale) return;
    setPrinting(true);
    try {
      await printReceiptViaSystemPrint(sale, items, merchantInfo);
    } catch (err) {
      Alert.alert(
        'Printing Unavailable',
        err instanceof Error
          ? `${err.message} Share receipt instead.`
          : 'Printing unavailable. Share receipt instead.',
      );
    } finally {
      setPrinting(false);
    }
  };

  const handleThermalPrint = async () => {
    if (!sale) return;
    setPrinting(true);
    try {
      const printer = await loadPrinterPreference();
      if (printer?.connectionType === 'AIRPRINT') {
        await printReceiptViaSystemPrint(sale, items, merchantInfo);
        return;
      }
      const res = await printThermalReceipt({
        sale,
        items,
        merchant: merchantInfo,
        printer,
      });
      setThermalPreview(res.previewText);
      if (!res.printed) {
        Alert.alert('Printer Not Ready', res.error || 'Configure a printer in Printer Settings.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Printer Settings', onPress: () => router.push('/printer-settings') },
        ]);
      } else if (res.simulated) {
        Alert.alert(
          'Simulated Preview Only',
          `Formatted ${res.paperWidth}mm receipt preview. Physical printing did NOT occur (no native Bluetooth SPP driver active or SIMULATED mode selected).`,
        );
      } else {
        Alert.alert('Printed', `Sent ${res.bytesSent} bytes to thermal printer.`);
      }
    } finally {
      setPrinting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Receipt Details" subtitle={sale?.invoiceNumber || 'Loading...'} showBack />
      <ScrollView contentContainerStyle={styles.content}>
        {sale ? (
          <>
            <View
              style={[
                styles.statusBanner,
                sale.isProvisional ? styles.provisionalBanner : styles.confirmedBanner,
              ]}
            >
              <Text
                style={[
                  styles.statusBannerText,
                  sale.isProvisional ? styles.provisionalText : styles.confirmedText,
                ]}
              >
                {sale.isProvisional ? t(locale, 'provisionalReceipt') : t(locale, 'confirmedReceipt')}
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.title}>Ref #{sale.invoiceNumber}</Text>
              <Text style={styles.meta}>Store: {storeName || sale.storeId}</Text>
              <Text style={styles.meta}>
                Payment: {sale.paymentMethod} ({sale.paymentVerificationStatus})
              </Text>
              <Text style={styles.meta}>Sync Status: {sale.syncStatus}</Text>
              {sale.serverSaleId ? (
                <Text style={styles.meta}>Server Sale ID: {sale.serverSaleId}</Text>
              ) : null}
              <Text style={styles.meta}>Date: {new Date(sale.createdAt).toLocaleString()}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.section}>Line Items</Text>
              {items.map((item) => (
                <View key={item.id} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>
                      {item.productName} × {item.quantity}
                    </Text>
                    <Text style={styles.itemSub}>
                      ₹{item.unitPrice.toFixed(2)} • GST {item.gstRate}% (₹{item.taxAmount.toFixed(2)})
                    </Text>
                  </View>
                  <Text style={styles.itemPrice}>₹{item.lineTotal.toFixed(2)}</Text>
                </View>
              ))}
              <View style={styles.divider} />
              <Text style={styles.meta}>Subtotal: ₹{sale.subtotal.toFixed(2)}</Text>
              {sale.discountTotal > 0 ? (
                <Text style={styles.meta}>Discount: -₹{sale.discountTotal.toFixed(2)}</Text>
              ) : null}
              <Text style={styles.meta}>
                GST Included: ₹{sale.taxTotal.toFixed(2)} (CGST ₹{(sale.cgstTotal ?? 0).toFixed(2)} +
                SGST ₹{(sale.sgstTotal ?? 0).toFixed(2)})
              </Text>
              <Text style={styles.total}>Total Payable: ₹{sale.grandTotal.toFixed(2)}</Text>
            </View>

            <Pressable onPress={() => void handleSharePdf()} style={styles.shareBtn}>
              <Text style={styles.shareBtnText}>{t(locale, 'sharePdfReceipt')}</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleSystemPrint()}
              disabled={printing}
              style={[styles.shareBtn, { backgroundColor: COLORS.primaryLight }]}
            >
              <Text style={styles.shareBtnText}>
                {printing ? 'Printing...' : 'Print via AirPrint / System Print'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleThermalPrint()}
              disabled={printing}
              style={[styles.shareBtn, { backgroundColor: COLORS.accent }]}
            >
              <Text style={styles.shareBtnText}>
                {printing ? 'Printing...' : t(locale, 'reprintReceipt')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleShareReceipt()}
              style={[styles.shareBtn, { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.primary }]}
            >
              <Text style={[styles.shareBtnText, { color: COLORS.primary }]}>
                Share Text Summary
              </Text>
            </Pressable>
            {thermalPreview ? (
              <View style={styles.card}>
                <Text style={styles.section}>Thermal Receipt Preview</Text>
                <Text style={{ fontFamily: 'monospace', fontSize: 11, color: COLORS.textPrimary }}>
                  {thermalPreview}
                </Text>
              </View>
            ) : null}
          </>
        ) : (
          <Text style={styles.meta}>Receipt record not found in local cache.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  statusBanner: {
    padding: SPACING.md,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  provisionalBanner: { backgroundColor: COLORS.warningSoft },
  confirmedBanner: { backgroundColor: COLORS.accentSoft },
  statusBannerText: { fontSize: 12, fontWeight: '800' },
  provisionalText: { color: COLORS.warning },
  confirmedText: { color: COLORS.accent },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  title: { fontSize: 17, fontWeight: '800', color: COLORS.primary },
  section: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary, marginBottom: 4 },
  meta: { fontSize: 13, color: COLORS.textSecondary },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  itemName: { fontSize: 13, fontWeight: '600', color: COLORS.textPrimary },
  itemSub: { fontSize: 11, color: COLORS.textMuted },
  itemPrice: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.sm },
  total: { fontSize: 18, fontWeight: '800', color: COLORS.accent, marginTop: 4 },
  shareBtn: {
    height: 48,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
});
