jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: 'file:///tmp/ios-receipt.pdf' })),
  printAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

import { PermissionsAndroid, Platform } from 'react-native';
import * as Print from 'expo-print';
import { getDatabaseNameForEnvironment, validateEnvironmentConfig } from '@/constants/config';
import {
  validateGatewaySessionConsistency,
  validateRazorpayCallbackUrl,
  type RazorpayPaymentSession,
} from '@/features/payments/razorpay.service';
import {
  discoverPairedBluetoothPrinters,
  isNativeThermalTransportAvailable,
  isPrinterCompatibleWithPlatform,
  printThermalReceipt,
  requestAndroidBluetoothPermissions,
} from '@/features/printing/thermal-printer.service';
import {
  buildReceiptHtml,
  printReceiptViaSystemPrint,
  shareReceiptPdf,
} from '@/features/receipts/receipt.service';
import { getPlatformCapabilities } from '@/platform/capabilities';
import type { LocalSaleItemRecord, LocalSaleRecord, SavedPrinterConfig } from '@/types/retail';
import { getResponsiveLayoutMetrics } from '@/utils/responsive';

describe('Cross-Platform iOS, iPadOS & Android Compatibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('detects Android vs iOS printing capabilities accurately without crashing', () => {
    const iosCaps = getPlatformCapabilities('ios', false);
    expect(iosCaps.isIOS).toBe(true);
    expect(iosCaps.isAndroid).toBe(false);
    expect(iosCaps.printing.bluetoothClassicSppAvailable).toBe(false);
    expect(iosCaps.printing.airPrintAvailable).toBe(true);
    expect(iosCaps.printing.recommendedTransport).toBe('AIRPRINT');
    expect(iosCaps.secureStorage.backend).toBe('IOS_KEYCHAIN');
    expect(iosCaps.secureStorage.mayPersistAcrossReinstallOnIOS).toBe(true);

    const androidCaps = getPlatformCapabilities('android', true);
    expect(androidCaps.isAndroid).toBe(true);
    expect(androidCaps.printing.bluetoothClassicSppAvailable).toBe(true);
    expect(androidCaps.printing.recommendedTransport).toBe('BLUETOOTH_CLASSIC');
    expect(androidCaps.secureStorage.backend).toBe('ANDROID_KEYSTORE');
  });

  it('rejects incompatible Bluetooth Classic SPP printers on iOS without silent simulation', async () => {
    const originalOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });

    expect(isNativeThermalTransportAvailable()).toBe(false);

    const permSpy = jest.spyOn(PermissionsAndroid, 'request');
    const iosPerm = await requestAndroidBluetoothPermissions();
    expect(iosPerm.granted).toBe(true);
    expect(permSpy).not.toHaveBeenCalled();

    const discovery = await discoverPairedBluetoothPrinters();
    expect(discovery.nativeAvailable).toBe(false);
    expect(discovery.printers).toEqual([]);
    expect(discovery.error).toContain('not compatible with your device');

    const compat = isPrinterCompatibleWithPlatform('BLUETOOTH_CLASSIC', 'ios');
    expect(compat.compatible).toBe(false);
    expect(compat.message).toContain('not compatible with your device');

    const btPrinter: SavedPrinterConfig = {
      id: 'p-1',
      name: 'Rugtek RP58',
      address: '00:11:22:33:44:55',
      connectionType: 'BLUETOOTH_CLASSIC',
      paperWidth: 58,
      autoPrintReceipt: false,
      updatedAt: new Date().toISOString(),
    };

    const printResult = await printThermalReceipt({
      sale: {
        id: 's-1',
        companyId: 'c-1',
        storeId: 'st-1',
        invoiceNumber: 'MOB-1',
        isProvisional: true,
        paymentMethod: 'CASH',
        paymentVerificationStatus: 'RECORDED',
        subtotal: 100,
        taxTotal: 0,
        discountTotal: 0,
        grandTotal: 100,
        syncStatus: 'PENDING',
        createdAt: new Date().toISOString(),
      },
      items: [],
      merchant: { businessName: 'HyperCode Store', storeName: 'Main' },
      printer: btPrinter,
    });
    expect(printResult.printed).toBe(false);
    expect(printResult.simulated).toBe(false);
    expect(printResult.error).toContain('not compatible');

    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('validates Razorpay callback URLs, scheme, order ID, attempt ID, and merchant context', () => {
    const badScheme = validateRazorpayCallbackUrl({
      url: 'https://evil.example.com/razorpay-callback?razorpay_payment_id=pay_1',
      expectedAttemptId: 'att-1',
      expectedOrderId: 'order_1',
    });
    expect(badScheme.valid).toBe(false);

    const badAttempt = validateRazorpayCallbackUrl({
      url: 'hypercode-pos://razorpay-callback?attempt_id=att-other&razorpay_order_id=order_1',
      expectedAttemptId: 'att-1',
      expectedOrderId: 'order_1',
    });
    expect(badAttempt.valid).toBe(false);

    const badOrder = validateRazorpayCallbackUrl({
      url: 'hypercode-pos://razorpay-callback?razorpay_order_id=order_wrong',
      expectedAttemptId: 'att-1',
      expectedOrderId: 'order_1',
    });
    expect(badOrder.valid).toBe(false);

    const valid = validateRazorpayCallbackUrl({
      url: 'hypercode-pos://razorpay-callback?razorpay_order_id=order_1&razorpay_payment_id=pay_1&razorpay_signature=sig_1',
      expectedAttemptId: 'att-1',
      expectedOrderId: 'order_1',
    });
    expect(valid.valid).toBe(true);
    expect(valid.callbackParams?.razorpayPaymentId).toBe('pay_1');

    const session: RazorpayPaymentSession = {
      attemptId: 'att-1',
      saleId: 'sale-1',
      companyId: 'comp-A',
      storeId: 'store-A',
      provider: 'RAZORPAY',
      channel: 'CARD_CHECKOUT',
      status: 'CREATED',
      amount: 500,
      currency: 'INR',
      merchantName: 'Test Store',
      sandboxMode: true,
      saleCompleted: false,
    };
    const tenantMismatch = validateGatewaySessionConsistency({
      session,
      expectedAmount: 500,
      expectedCompanyId: 'comp-B',
      expectedStoreId: 'store-A',
    });
    expect(tenantMismatch.valid).toBe(false);
  });

  it('computes responsive layout metrics for compact iPhone, large iPhone, iPad portrait, and iPad landscape', () => {
    const compactIphone = getResponsiveLayoutMetrics(375, 667);
    expect(compactIphone.isCompactPhone).toBe(true);
    expect(compactIphone.isTablet).toBe(false);
    expect(compactIphone.posGridColumns).toBe(1);

    const largeIphone = getResponsiveLayoutMetrics(430, 932);
    expect(largeIphone.isCompactPhone).toBe(false);
    expect(largeIphone.isTablet).toBe(false);

    const ipadPortrait = getResponsiveLayoutMetrics(768, 1024);
    expect(ipadPortrait.isTablet).toBe(true);
    expect(ipadPortrait.isLandscape).toBe(false);
    expect(ipadPortrait.posGridColumns).toBe(2);

    const ipadProLandscape = getResponsiveLayoutMetrics(1366, 1024);
    expect(ipadProLandscape.isLargeTablet).toBe(true);
    expect(ipadProLandscape.isLandscape).toBe(true);
    expect(ipadProLandscape.posGridColumns).toBe(3);
    expect(ipadProLandscape.dashboardColumns).toBe(3);
  });

  it('generates multilingual (English/Hindi/Gujarati) HTML receipts and invokes AirPrint / PDF share', async () => {
    const sale: LocalSaleRecord = {
      id: 'sale-multi-1',
      companyId: 'comp-1',
      storeId: 'store-1',
      invoiceNumber: 'MOB-IOS-001',
      isProvisional: true,
      paymentMethod: 'CASH',
      paymentVerificationStatus: 'RECORDED',
      subtotal: 100,
      taxTotal: 18,
      cgstTotal: 9,
      sgstTotal: 9,
      igstTotal: 0,
      discountTotal: 0,
      grandTotal: 118,
      syncStatus: 'PENDING',
      createdAt: '2026-12-11T10:00:00.000Z',
    };
    const items: LocalSaleItemRecord[] = [
      {
        id: 'i-1',
        saleId: 'sale-multi-1',
        productId: 'p-1',
        variantId: 'v-1',
        productName: 'बासमती चावल / બાસમતી ચોખા Extra Long Grain 5kg',
        quantity: 1,
        unitPrice: 118,
        gstRate: 18,
        discountAmount: 0,
        taxAmount: 18,
        lineTotal: 118,
      },
    ];
    const html = buildReceiptHtml(sale, items, {
      businessName: 'HyperCode Store',
      storeName: 'Ahmedabad',
      gstin: '24AABCP1234F1Z5',
    });
    expect(html).toContain('बासमती चावल / બાસમતી ચોખા');
    expect(html).toContain('PROVISIONAL LOCAL RECEIPT');

    const sysPrint = await printReceiptViaSystemPrint(sale, items, {
      businessName: 'HyperCode Store',
      storeName: 'Ahmedabad',
    });
    expect(sysPrint.printed).toBe(true);
    expect(Print.printAsync).toHaveBeenCalledTimes(1);

    const shared = await shareReceiptPdf(sale, items, {
      businessName: 'HyperCode Store',
      storeName: 'Ahmedabad',
    });
    expect(shared.shared).toBe(true);
  });

  it('enforces environment database isolation and locks PRODUCTION by default', () => {
    expect(getDatabaseNameForEnvironment('DEMO')).toBe('hypercode_pos_demo.db');
    expect(getDatabaseNameForEnvironment('STAGING')).toBe('hypercode_pos_staging.db');
    expect(getDatabaseNameForEnvironment('PRODUCTION')).toBe('hypercode_pos_production.db');

    const prodCheck = validateEnvironmentConfig('PRODUCTION', 'https://api.hypercodeit.com/api/v1');
    expect(prodCheck.valid).toBe(false);
    expect(prodCheck.errorCode).toBe('PRODUCTION_DISABLED');
  });
});
