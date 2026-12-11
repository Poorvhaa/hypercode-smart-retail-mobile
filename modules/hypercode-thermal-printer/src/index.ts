import { requireOptionalNativeModule } from 'expo-modules-core';

export interface PairedBluetoothPrinter {
  name: string;
  address: string;
  type: 'BLUETOOTH_CLASSIC' | 'BLE' | 'DUAL' | 'UNKNOWN';
}

interface NativeThermalPrinterModule {
  isNativeAvailable(): boolean;
  getPairedPrinters(): Promise<PairedBluetoothPrinter[]>;
  testConnection(address: string, timeoutMs: number): Promise<boolean>;
  printBytes(address: string, base64Bytes: string, timeoutMs: number): Promise<number>;
}

const NativeModule = requireOptionalNativeModule<NativeThermalPrinterModule>(
  'HyperCodeThermalPrinter',
);

export function isNativeThermalPrinterLoaded(): boolean {
  try {
    return Boolean(NativeModule?.isNativeAvailable());
  } catch {
    return false;
  }
}

export async function getPairedBluetoothPrinters(): Promise<PairedBluetoothPrinter[]> {
  if (!NativeModule) {
    return [];
  }
  return NativeModule.getPairedPrinters();
}

export async function testBluetoothPrinterConnection(
  address: string,
  timeoutMs = 8000,
): Promise<boolean> {
  if (!NativeModule) {
    throw new Error('Native Bluetooth thermal printer module is not available in this runtime.');
  }
  return NativeModule.testConnection(address, timeoutMs);
}

export async function printEscPosBytesNative(
  address: string,
  base64Bytes: string,
  timeoutMs = 8000,
): Promise<number> {
  if (!NativeModule) {
    throw new Error('Native Bluetooth thermal printer module is not available in this runtime.');
  }
  return NativeModule.printBytes(address, base64Bytes, timeoutMs);
}
