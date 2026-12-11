import { Platform } from 'react-native';
import { isNativeThermalPrinterLoaded } from '../../modules/hypercode-thermal-printer/src';

export type SupportedPlatformOS = 'android' | 'ios' | 'web' | 'other';

export interface ThermalPrintingCapability {
  bluetoothClassicSppAvailable: boolean;
  bleThermalDiscoveryAvailable: boolean;
  mfiThermalAvailable: boolean;
  airPrintAvailable: boolean;
  systemPrintAvailable: boolean;
  pdfSharingAvailable: boolean;
  recommendedTransport: 'BLUETOOTH_CLASSIC' | 'AIRPRINT' | 'PDF_SHARE';
  statusMessage: string;
}

export interface BarcodeInputCapability {
  cameraScannerAvailable: boolean;
  hidKeyboardWedgeSupported: boolean;
  manualFallbackAvailable: boolean;
}

export interface ReceiptExportCapability {
  pdfGenerationAvailable: boolean;
  systemPrintAvailable: boolean;
  airPrintAvailable: boolean;
  shareSheetAvailable: boolean;
}

export interface SecureStorageCapability {
  backend: 'ANDROID_KEYSTORE' | 'IOS_KEYCHAIN' | 'UNSUPPORTED';
  persistsAcrossAppUpdate: boolean;
  mayPersistAcrossReinstallOnIOS: boolean;
}

export interface PaymentCheckoutCapability {
  hostedBrowserCheckoutSupported: boolean;
  callbackScheme: string;
  offlineGatewayBlocked: boolean;
}

export interface PlatformCapabilities {
  os: SupportedPlatformOS;
  isAndroid: boolean;
  isIOS: boolean;
  printing: ThermalPrintingCapability;
  barcode: BarcodeInputCapability;
  receipts: ReceiptExportCapability;
  secureStorage: SecureStorageCapability;
  payments: PaymentCheckoutCapability;
}

export function getSupportedPlatformOS(rawOs: string = Platform.OS): SupportedPlatformOS {
  if (rawOs === 'android') return 'android';
  if (rawOs === 'ios') return 'ios';
  if (rawOs === 'web') return 'web';
  return 'other';
}

export function getPlatformCapabilities(
  osOverride?: SupportedPlatformOS,
  nativeThermalOverride?: boolean,
): PlatformCapabilities {
  const os = osOverride ?? getSupportedPlatformOS();
  const isAndroid = os === 'android';
  const isIOS = os === 'ios';
  const nativeSpp =
    nativeThermalOverride !== undefined
      ? nativeThermalOverride && isAndroid
      : isAndroid && isNativeThermalPrinterLoaded();

  const printing: ThermalPrintingCapability = isAndroid
    ? {
        bluetoothClassicSppAvailable: nativeSpp,
        bleThermalDiscoveryAvailable: false,
        mfiThermalAvailable: false,
        airPrintAvailable: false,
        systemPrintAvailable: true,
        pdfSharingAvailable: true,
        recommendedTransport: nativeSpp ? 'BLUETOOTH_CLASSIC' : 'PDF_SHARE',
        statusMessage: nativeSpp
          ? 'Android Native Bluetooth Classic (SPP) 58mm/80mm thermal printing available.'
          : 'Native Bluetooth SPP driver inactive in this runtime. System PDF print/share available.',
      }
    : isIOS
      ? {
          bluetoothClassicSppAvailable: false,
          bleThermalDiscoveryAvailable: false,
          mfiThermalAvailable: false,
          airPrintAvailable: true,
          systemPrintAvailable: true,
          pdfSharingAvailable: true,
          recommendedTransport: 'AIRPRINT',
          statusMessage:
            'iOS/iPadOS AirPrint and PDF Share Sheet available. Bluetooth Classic SPP thermal printers are not supported on iOS without MFi certification.',
        }
      : {
          bluetoothClassicSppAvailable: false,
          bleThermalDiscoveryAvailable: false,
          mfiThermalAvailable: false,
          airPrintAvailable: false,
          systemPrintAvailable: false,
          pdfSharingAvailable: false,
          recommendedTransport: 'PDF_SHARE',
          statusMessage: 'Printing unavailable in this runtime. Share receipt instead.',
        };

  return {
    os,
    isAndroid,
    isIOS,
    printing,
    barcode: {
      cameraScannerAvailable: isAndroid || isIOS,
      hidKeyboardWedgeSupported: isAndroid || isIOS,
      manualFallbackAvailable: true,
    },
    receipts: {
      pdfGenerationAvailable: isAndroid || isIOS,
      systemPrintAvailable: isAndroid || isIOS,
      airPrintAvailable: isIOS,
      shareSheetAvailable: isAndroid || isIOS,
    },
    secureStorage: {
      backend: isAndroid ? 'ANDROID_KEYSTORE' : isIOS ? 'IOS_KEYCHAIN' : 'UNSUPPORTED',
      persistsAcrossAppUpdate: true,
      mayPersistAcrossReinstallOnIOS: isIOS,
    },
    payments: {
      hostedBrowserCheckoutSupported: isAndroid || isIOS,
      callbackScheme: 'hypercode-pos://razorpay-callback',
      offlineGatewayBlocked: true,
    },
  };
}
