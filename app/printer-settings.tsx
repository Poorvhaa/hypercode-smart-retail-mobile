import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import {
  clearPrinterPreference,
  discoverPairedBluetoothPrinters,
  isNativeThermalTransportAvailable,
  isPrinterCompatibleWithPlatform,
  loadPrinterPreference,
  printThermalTestPage,
  requestAndroidBluetoothPermissions,
  savePrinterPreference,
  testThermalPrinterConnection,
  type PairedBluetoothPrinter,
} from '@/features/printing/thermal-printer.service';
import { printTestPageViaSystemPrint } from '@/features/receipts/receipt.service';
import { t } from '@/i18n';
import { getPlatformCapabilities } from '@/platform/capabilities';
import { useAppStore } from '@/store/app-store';
import type { PrinterConnectionType, PrinterPaperWidth, SavedPrinterConfig } from '@/types/retail';

export default function PrinterSettingsScreen() {
  const locale = useAppStore((s) => s.locale);
  const capabilities = getPlatformCapabilities();
  const [printerName, setPrinterName] = useState(
    capabilities.isIOS ? 'AirPrint System Printer' : 'POS-58 Thermal Printer',
  );
  const [printerAddress, setPrinterAddress] = useState(
    capabilities.isIOS ? 'airprint://system' : '00:11:22:33:44:55',
  );
  const [paperWidth, setPaperWidth] = useState<PrinterPaperWidth>(58);
  const [connectionType, setConnectionType] = useState<PrinterConnectionType>(
    capabilities.isIOS ? 'AIRPRINT' : 'BLUETOOTH_CLASSIC',
  );
  const [savedPrinter, setSavedPrinter] = useState<SavedPrinterConfig | null>(null);
  const [previewText, setPreviewText] = useState<string>('');
  const [permissionStatus, setPermissionStatus] = useState<string>(
    capabilities.isIOS ? 'iOS AirPrint Ready (Bluetooth SPP unsupported)' : 'Not checked',
  );
  const [pairedPrinters, setPairedPrinters] = useState<PairedBluetoothPrinter[]>([]);
  const [scanningPaired, setScanningPaired] = useState(false);
  const nativeAvailable = isNativeThermalTransportAvailable();

  useEffect(() => {
    void loadPrinterPreference().then((cfg) => {
      if (cfg) {
        setSavedPrinter(cfg);
        setPrinterName(cfg.name);
        setPrinterAddress(cfg.address);
        setPaperWidth(cfg.paperWidth);
        setConnectionType(cfg.connectionType);
      }
    });
  }, []);

  const handleRequestPermissions = async () => {
    const res = await requestAndroidBluetoothPermissions();
    setPermissionStatus(res.granted ? 'Granted' : res.reason || 'Denied');
    if (!res.granted) {
      Alert.alert(t(locale, 'bluetoothPermissionTitle'), res.reason || 'Permission denied');
    }
  };

  const handleDiscoverPaired = async () => {
    setScanningPaired(true);
    try {
      const res = await discoverPairedBluetoothPrinters();
      setPairedPrinters(res.printers);
      if (res.error) {
        Alert.alert('Bluetooth Discovery', res.error);
      } else if (res.printers.length === 0) {
        Alert.alert(
          'No Paired Devices Found',
          'Pair your 58mm/80mm thermal printer in Android Bluetooth Settings first, then tap Scan Paired Printers.',
        );
      }
    } finally {
      setScanningPaired(false);
    }
  };

  const handleTestConnection = async () => {
    const target: SavedPrinterConfig = savedPrinter ?? {
      id: `printer-${paperWidth}`,
      name: printerName.trim() || `POS-${paperWidth} Printer`,
      address: printerAddress.trim() || '00:00:00:00:00:00',
      connectionType,
      paperWidth,
      autoPrintReceipt: false,
      updatedAt: new Date().toISOString(),
    };
    const res = await testThermalPrinterConnection(target);
    if (res.connected && !res.simulated) {
      Alert.alert('Connected', `Successfully connected to ${target.name} (${target.address}).`);
    } else if (res.simulated) {
      Alert.alert(
        'Simulated Mode',
        res.error || 'Native Bluetooth SPP is not active in this runtime; connection test is simulated.',
      );
    } else {
      Alert.alert('Connection Failed', res.error || 'Could not reach printer.');
    }
  };

  const handleSave = async () => {
    const config: SavedPrinterConfig = {
      id: `printer-${paperWidth}`,
      name: printerName.trim() || `POS-${paperWidth} Printer`,
      address: printerAddress.trim() || '00:00:00:00:00:00',
      connectionType,
      paperWidth,
      autoPrintReceipt: false,
      updatedAt: new Date().toISOString(),
    };
    await savePrinterPreference(config);
    setSavedPrinter(config);
    Alert.alert('Saved', `${config.name} (${config.paperWidth}mm) saved.`);
  };

  const handleTestPrint = async () => {
    const target: SavedPrinterConfig = savedPrinter ?? {
      id: `printer-${paperWidth}`,
      name: printerName.trim() || `POS-${paperWidth} Printer`,
      address: printerAddress.trim() || '00:00:00:00:00:00',
      connectionType,
      paperWidth,
      autoPrintReceipt: false,
      updatedAt: new Date().toISOString(),
    };
    if (target.connectionType === 'AIRPRINT') {
      try {
        await printTestPageViaSystemPrint();
        Alert.alert('System Print Completed', 'AirPrint / system print dialog completed.');
      } catch (err) {
        Alert.alert(
          'Printing Unavailable',
          err instanceof Error
            ? `${err.message} Share receipt instead.`
            : 'Printing unavailable. Share receipt instead.',
        );
      }
      return;
    }
    const compat = isPrinterCompatibleWithPlatform(target.connectionType);
    if (!compat.compatible) {
      Alert.alert('Incompatible Printer', compat.message || 'This printer is not compatible with your device.');
      return;
    }
    const res = await printThermalTestPage({ printer: target });
    setPreviewText(res.previewText);
    if (!res.printed) {
      Alert.alert('Print Error', res.error || 'Unable to print test page.');
    } else if (res.simulated) {
      Alert.alert(
        'Simulated Preview Only',
        'Physical printing did NOT occur (no native Bluetooth SPP driver active or SIMULATED mode selected). ESC/POS preview generated below.',
      );
    } else {
      Alert.alert('Test Print Sent', `Sent ${res.bytesSent} bytes (${paperWidth}mm) to ${target.name}.`);
    }
  };

  const handleClear = async () => {
    await clearPrinterPreference();
    setSavedPrinter(null);
    Alert.alert('Cleared', 'Saved printer preference removed.');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title={t(locale, 'printerSettings')} subtitle="ESC/POS 58mm & 80mm" showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Platform Printing Capabilities</Text>
          <Text style={styles.meta}>
            {capabilities.printing.statusMessage}
          </Text>
          <Text style={styles.meta}>
            Native SPP Driver: {nativeAvailable ? 'Available (Android Native)' : capabilities.isIOS ? 'Not Supported on iOS (Use AirPrint / PDF)' : 'Unavailable (Simulated Preview Only)'}
          </Text>
          <Text style={styles.meta}>Status: {permissionStatus}</Text>
          {capabilities.isAndroid ? (
            <>
              <Pressable onPress={() => void handleRequestPermissions()} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Check / Request Bluetooth Permissions</Text>
              </Pressable>
              <Pressable onPress={() => void handleDiscoverPaired()} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>
                  {scanningPaired ? 'Scanning Paired Printers...' : 'Scan Paired Bluetooth Printers'}
                </Text>
              </Pressable>
            </>
          ) : null}
          {pairedPrinters.length > 0 ? (
            <View style={{ gap: 6, marginTop: 4 }}>
              <Text style={styles.label}>Tap a paired printer to select:</Text>
              {pairedPrinters.map((p) => (
                <Pressable
                  key={p.address}
                  onPress={() => {
                    setPrinterName(p.name);
                    setPrinterAddress(p.address);
                    setConnectionType(p.type === 'BLE' ? 'BLE' : 'BLUETOOTH_CLASSIC');
                  }}
                  style={styles.chip}
                >
                  <Text style={styles.chipText}>
                    {p.name} ({p.address}) [{p.type}]
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Printer Configuration</Text>
          <Text style={styles.label}>Printer Name</Text>
          <TextInput
            value={printerName}
            onChangeText={setPrinterName}
            style={styles.input}
            placeholder="e.g. Rugtek RP58 / Epson TM-P20"
          />

          <Text style={styles.label}>Bluetooth MAC / Device Address</Text>
          <TextInput
            value={printerAddress}
            onChangeText={setPrinterAddress}
            style={styles.input}
            placeholder="00:11:22:33:44:55"
          />

          <Text style={styles.label}>Paper Width</Text>
          <View style={styles.row}>
            {([58, 80] as PrinterPaperWidth[]).map((w) => (
              <Pressable
                key={w}
                onPress={() => setPaperWidth(w)}
                style={[styles.chip, paperWidth === w && styles.chipActive]}
              >
                <Text style={[styles.chipText, paperWidth === w && styles.chipTextActive]}>
                  {w} mm ({w === 58 ? '32 cols' : '48 cols'})
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Connection Mode</Text>
          <View style={styles.row}>
            {(
              (capabilities.isIOS
                ? ['AIRPRINT', 'BLUETOOTH_CLASSIC', 'BLE', 'SIMULATED']
                : ['BLUETOOTH_CLASSIC', 'AIRPRINT', 'BLE', 'SIMULATED']) as PrinterConnectionType[]
            ).map((mode) => (
              <Pressable
                key={mode}
                onPress={() => setConnectionType(mode)}
                style={[styles.chip, connectionType === mode && styles.chipActive]}
              >
                <Text style={[styles.chipText, connectionType === mode && styles.chipTextActive]}>
                  {mode === 'BLUETOOTH_CLASSIC'
                    ? 'BT Classic'
                    : mode === 'AIRPRINT'
                      ? 'AirPrint / System'
                      : mode}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.actions}>
            <Pressable onPress={() => void handleSave()} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Save Printer</Text>
            </Pressable>
            <Pressable onPress={() => void handleTestPrint()} style={styles.accentBtn}>
              <Text style={styles.primaryBtnText}>Test Print</Text>
            </Pressable>
          </View>
          <Pressable onPress={() => void handleTestConnection()} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Test Bluetooth Connection</Text>
          </Pressable>
          {savedPrinter ? (
            <Pressable onPress={() => void handleClear()} style={styles.clearBtn}>
              <Text style={styles.clearBtnText}>Forget Saved Printer</Text>
            </Pressable>
          ) : null}
        </View>

        {previewText ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>ESC/POS Output Preview ({paperWidth}mm)</Text>
            <Text style={styles.mono}>{previewText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.md, gap: SPACING.md, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary, marginTop: 4 },
  meta: { fontSize: 13, color: COLORS.textSecondary },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 12,
    backgroundColor: '#F9FAFB',
    color: COLORS.textPrimary,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#F3F4F6',
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.textPrimary },
  chipTextActive: { color: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  primaryBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    padding: 14,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  accentBtn: {
    flex: 1,
    backgroundColor: COLORS.accent,
    padding: 14,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    padding: 12,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.primary, fontWeight: '700' },
  clearBtn: { alignItems: 'center', paddingVertical: 8 },
  clearBtnText: { color: COLORS.danger, fontWeight: '600', fontSize: 13 },
  mono: { fontFamily: 'monospace', fontSize: 11, color: COLORS.textPrimary, lineHeight: 16 },
});
