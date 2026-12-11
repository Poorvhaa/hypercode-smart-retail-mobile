import * as SecureStore from 'expo-secure-store';
import { PermissionsAndroid, Platform } from 'react-native';
import type {
  LocalSaleItemRecord,
  LocalSaleRecord,
  PrinterPaperWidth,
  SavedPrinterConfig,
} from '@/types/retail';
import type { ReceiptMerchantInfo } from '@/features/receipts/receipt.service';
import { getPlatformCapabilities, type SupportedPlatformOS } from '@/platform/capabilities';
import {
  getPairedBluetoothPrinters,
  isNativeThermalPrinterLoaded,
  printEscPosBytesNative,
  testBluetoothPrinterConnection,
  type PairedBluetoothPrinter,
} from '../../../modules/hypercode-thermal-printer/src';
import {
  buildEscPosBinaryPayload,
  buildEscPosReceiptText,
  buildEscPosTestPrintText,
  uint8ArrayToBase64,
} from './escpos-formatter';

const PRINTER_CONFIG_KEY = 'hypercode_pos_saved_printer_v1';

export type { PairedBluetoothPrinter };

export interface ThermalPrintResult {
  printed: boolean;
  simulated: boolean;
  bytesSent: number;
  paperWidth: PrinterPaperWidth;
  previewText: string;
  error?: string;
}

export interface ThermalPrinterTransport {
  isNativeAvailable(): boolean;
  printRawText(printer: SavedPrinterConfig, text: string): Promise<number>;
}

const simulatedTransport: ThermalPrinterTransport = {
  isNativeAvailable: () => false,
  async printRawText(_printer, text) {
    return buildEscPosBinaryPayload(text).length;
  },
};

export function createNativeBluetoothTransport(timeoutMs = 8000): ThermalPrinterTransport {
  return {
    isNativeAvailable: () => isNativeThermalPrinterLoaded(),
    async printRawText(printer: SavedPrinterConfig, text: string): Promise<number> {
      if (printer.connectionType === 'BLE') {
        throw new Error(
          'BLE GATT thermal printing is not supported by this Bluetooth Classic SPP driver. Select BT Classic or use a SPP-compatible printer.',
        );
      }
      const perm = await requestAndroidBluetoothPermissions();
      if (!perm.granted) {
        throw new Error(perm.reason || 'Bluetooth permission denied.');
      }
      const bytes = buildEscPosBinaryPayload(text);
      const base64 = uint8ArrayToBase64(bytes);
      return printEscPosBytesNative(printer.address, base64, timeoutMs);
    },
  };
}

export function isNativeThermalTransportAvailable(): boolean {
  return Platform.OS === 'android' && isNativeThermalPrinterLoaded();
}

export function isPrinterCompatibleWithPlatform(
  connectionType: SavedPrinterConfig['connectionType'],
  os: SupportedPlatformOS = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other',
): { compatible: boolean; message?: string } {
  if (connectionType === 'SIMULATED') {
    return { compatible: true };
  }
  if (connectionType === 'AIRPRINT') {
    if (os === 'ios' || os === 'android') {
      return { compatible: true };
    }
    return { compatible: false, message: 'Printing unavailable. Share receipt instead.' };
  }
  if (connectionType === 'BLE') {
    return {
      compatible: false,
      message: 'This printer is not compatible with your device. BLE thermal printing requires model-specific GATT verification.',
    };
  }
  if (connectionType === 'BLUETOOTH_CLASSIC' && os !== 'android') {
    return {
      compatible: false,
      message: 'This printer is not compatible with your device. Bluetooth Classic SPP is only supported on Android; use AirPrint or share receipt instead.',
    };
  }
  return { compatible: true };
}

export function resolveThermalTransport(
  printer: SavedPrinterConfig | null,
  explicitTransport?: ThermalPrinterTransport,
): ThermalPrinterTransport {
  if (explicitTransport) {
    return explicitTransport;
  }
  if (printer?.connectionType === 'SIMULATED') {
    return simulatedTransport;
  }
  if (isNativeThermalTransportAvailable()) {
    return createNativeBluetoothTransport();
  }
  return simulatedTransport;
}

export async function discoverPairedBluetoothPrinters(): Promise<{
  nativeAvailable: boolean;
  printers: PairedBluetoothPrinter[];
  error?: string;
}> {
  const caps = getPlatformCapabilities();
  if (caps.isIOS) {
    return {
      nativeAvailable: false,
      printers: [],
      error:
        'This printer is not compatible with your device. iOS/iPadOS does not support Bluetooth Classic SPP; use AirPrint or PDF receipt sharing.',
    };
  }
  const perm = await requestAndroidBluetoothPermissions();
  if (!perm.granted) {
    return {
      nativeAvailable: isNativeThermalTransportAvailable(),
      printers: [],
      error: perm.reason || 'Bluetooth permission required.',
    };
  }
  if (!isNativeThermalTransportAvailable()) {
    return {
      nativeAvailable: false,
      printers: [],
      error: 'Native Bluetooth SPP module is only available in standalone Android builds (not Expo Go/Jest).',
    };
  }
  try {
    const printers = await getPairedPrintersSafe();
    return { nativeAvailable: true, printers };
  } catch (err) {
    return {
      nativeAvailable: true,
      printers: [],
      error: err instanceof Error ? err.message : 'Failed to list paired Bluetooth printers.',
    };
  }
}

async function getPairedPrintersSafe(): Promise<PairedBluetoothPrinter[]> {
  return getPairedBluetoothPrinters();
}

export async function testThermalPrinterConnection(
  printer: SavedPrinterConfig,
  timeoutMs = 8000,
): Promise<{ connected: boolean; simulated: boolean; error?: string }> {
  if (printer.connectionType === 'SIMULATED') {
    return { connected: true, simulated: true };
  }
  if (!isNativeThermalPrinterLoaded()) {
    return {
      connected: false,
      simulated: true,
      error: 'Native Bluetooth module is unavailable in this runtime.',
    };
  }
  const perm = await requestAndroidBluetoothPermissions();
  if (!perm.granted) {
    return { connected: false, simulated: false, error: perm.reason };
  }
  try {
    const ok = await testBluetoothPrinterConnection(printer.address, timeoutMs);
    return { connected: ok, simulated: false };
  } catch (err) {
    return {
      connected: false,
      simulated: false,
      error: err instanceof Error ? err.message : 'Printer connection failed.',
    };
  }
}

export async function requestAndroidBluetoothPermissions(): Promise<{
  granted: boolean;
  reason?: string;
}> {
  if (Platform.OS !== 'android') {
    return { granted: true };
  }

  const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);
  if (apiLevel >= 31) {
    const connect = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    );
    const scan = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
    );
    if (
      connect !== PermissionsAndroid.RESULTS.GRANTED ||
      scan !== PermissionsAndroid.RESULTS.GRANTED
    ) {
      return {
        granted: false,
        reason: 'Bluetooth Connect and Scan permissions are required to discover thermal printers.',
      };
    }
  }
  return { granted: true };
}

export async function savePrinterPreference(config: SavedPrinterConfig): Promise<void> {
  await SecureStore.setItemAsync(PRINTER_CONFIG_KEY, JSON.stringify(config));
}

export async function loadPrinterPreference(): Promise<SavedPrinterConfig | null> {
  try {
    const raw = await SecureStore.getItemAsync(PRINTER_CONFIG_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedPrinterConfig;
  } catch {
    return null;
  }
}

export async function clearPrinterPreference(): Promise<void> {
  await SecureStore.deleteItemAsync(PRINTER_CONFIG_KEY);
}

/**
 * Prints or reprints a receipt without creating any sale or deducting inventory.
 * Works completely offline once a sale is saved locally.
 */
export async function printThermalReceipt(params: {
  sale: LocalSaleRecord;
  items: LocalSaleItemRecord[];
  merchant: ReceiptMerchantInfo;
  printer: SavedPrinterConfig | null;
  transport?: ThermalPrinterTransport;
}): Promise<ThermalPrintResult> {
  const paperWidth: PrinterPaperWidth = params.printer?.paperWidth ?? 58;
  const text = buildEscPosReceiptText(params.sale, params.items, params.merchant, paperWidth);
  const transport = resolveThermalTransport(params.printer, params.transport);

  if (!params.printer) {
    return {
      printed: false,
      simulated: !transport.isNativeAvailable(),
      bytesSent: 0,
      paperWidth,
      previewText: text,
      error: 'No thermal printer configured. Open Printer Settings to pair or select a printer.',
    };
  }

  if (!params.transport && params.printer.connectionType !== 'SIMULATED') {
    const compat = isPrinterCompatibleWithPlatform(params.printer.connectionType);
    if (!compat.compatible) {
      return {
        printed: false,
        simulated: false,
        bytesSent: 0,
        paperWidth,
        previewText: text,
        error: compat.message || 'This printer is not compatible with your device.',
      };
    }
  }

  try {
    const bytesSent = await transport.printRawText(params.printer, text);
    return {
      printed: true,
      simulated: !transport.isNativeAvailable(),
      bytesSent,
      paperWidth,
      previewText: text,
    };
  } catch (err) {
    return {
      printed: false,
      simulated: !transport.isNativeAvailable(),
      bytesSent: 0,
      paperWidth,
      previewText: text,
      error: err instanceof Error ? err.message : 'Thermal printer disconnected during print.',
    };
  }
}

export async function printThermalTestPage(params: {
  printer: SavedPrinterConfig;
  transport?: ThermalPrinterTransport;
}): Promise<ThermalPrintResult> {
  const text = buildEscPosTestPrintText(params.printer.paperWidth);
  const transport = resolveThermalTransport(params.printer, params.transport);

  if (!params.transport && params.printer.connectionType !== 'SIMULATED') {
    const compat = isPrinterCompatibleWithPlatform(params.printer.connectionType);
    if (!compat.compatible) {
      return {
        printed: false,
        simulated: false,
        bytesSent: 0,
        paperWidth: params.printer.paperWidth,
        previewText: text,
        error: compat.message || 'This printer is not compatible with your device.',
      };
    }
  }

  try {
    const bytesSent = await transport.printRawText(params.printer, text);
    return {
      printed: true,
      simulated: !transport.isNativeAvailable(),
      bytesSent,
      paperWidth: params.printer.paperWidth,
      previewText: text,
    };
  } catch (err) {
    return {
      printed: false,
      simulated: !transport.isNativeAvailable(),
      bytesSent: 0,
      paperWidth: params.printer.paperWidth,
      previewText: text,
      error: err instanceof Error ? err.message : 'Test print failed.',
    };
  }
}
