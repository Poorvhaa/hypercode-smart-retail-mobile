import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { lookupBarcodeOnlineFallback } from '@/features/catalogue/catalogue.service';
import { findProductByBarcode } from '@/repositories/product.repository';
import { useAppStore } from '@/store/app-store';

export default function BarcodeScannerScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [manualCode, setManualCode] = useState('');
  const [scanned, setScanned] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const active = nextState === 'active';
      setIsAppActive(active);
      if (!active) {
        setTorchOn(false);
      }
    });
    return () => sub.remove();
  }, []);

  const environment = useAppStore((s) => s.environment);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const addToCart = useAppStore((s) => s.addToCart);

  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);

  useEffect(() => {
    if (!isFocused) {
      setTorchOn(false);
    }
  }, [isFocused]);

  const handleLookup = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;

    let product = await findProductByBarcode(companyId, storeId, trimmed);
    if (!product && !isDemo && hasInternet && backendReachable) {
      try {
        product = await lookupBarcodeOnlineFallback({ companyId, storeId, barcode: trimmed });
      } catch {
        // Fallback failed or not found
      }
    }

    if (!product) {
      Alert.alert('Not Found', `No product matched barcode "${trimmed}".`, [
        { text: 'Scan Again', onPress: () => setScanned(false) },
      ]);
      return;
    }

    addToCart(product);
    Alert.alert('Added to POS Cart', `${product.name} (₹${product.sellingPrice.toFixed(2)})`, [
      { text: 'Go to POS', onPress: () => router.replace('/(tabs)/pos') },
      { text: 'Scan Next', onPress: () => setScanned(false) },
    ]);
  };

  const handleCameraScan = ({ data }: { data: string }) => {
    const now = Date.now();
    if (
      scanned ||
      (lastScanRef.current.code === data && now - lastScanRef.current.time < 1500)
    ) {
      return;
    }
    lastScanRef.current = { code: data, time: now };
    setScanned(true);
    void handleLookup(data);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Barcode Scanner" subtitle="Camera + offline SQLite lookup" showBack />
      <View style={styles.body}>
        {permission?.granted && isFocused && isAppActive ? (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFillObject}
              enableTorch={torchOn}
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'],
              }}
              onBarcodeScanned={scanned ? undefined : handleCameraScan}
            />
            <View style={styles.torchBar}>
              <Pressable onPress={() => setTorchOn((v) => !v)} style={styles.torchBtn}>
                <Text style={styles.torchText}>{torchOn ? 'Flash: ON' : 'Flash: OFF'}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.permCard}>
            <Text style={styles.permText}>
              {permission?.canAskAgain === false
                ? 'Camera permission denied. Enable camera access in device settings or use manual barcode entry below.'
                : 'Camera permission is needed to scan product barcodes.'}
            </Text>
            {permission?.canAskAgain !== false ? (
              <Pressable onPress={() => void requestPermission()} style={styles.btn}>
                <Text style={styles.btnText}>Grant Camera Permission</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        <View style={styles.manualCard}>
          <Text style={styles.label}>Manual Barcode Entry (Fallback)</Text>
          <View style={styles.row}>
            <TextInput
              value={manualCode}
              onChangeText={setManualCode}
              placeholder="e.g. 8901001001011"
              style={styles.input}
            />
            <Pressable onPress={() => void handleLookup(manualCode)} style={styles.goBtn}>
              <Text style={styles.btnText}>Lookup</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1, padding: SPACING.lg, gap: SPACING.lg },
  cameraWrap: {
    height: 290,
    borderRadius: RADII.xl,
    overflow: 'hidden',
    backgroundColor: '#000',
    justifyContent: 'flex-end',
  },
  torchBar: {
    padding: SPACING.md,
    alignItems: 'flex-end',
  },
  torchBtn: {
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
  },
  torchText: { color: COLORS.white, fontSize: 12, fontWeight: '800' },
  permCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.xl,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md,
    alignItems: 'center',
  },
  permText: { fontSize: 14, color: COLORS.textSecondary, textAlign: 'center' },
  btn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADII.md,
  },
  btnText: { color: COLORS.white, fontWeight: '800' },
  manualCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  row: { flexDirection: 'row', gap: SPACING.sm },
  input: {
    flex: 1,
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.background,
  },
  goBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    justifyContent: 'center',
  },
});
