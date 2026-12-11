import { Platform, PermissionsAndroid } from 'react-native';
import { runMobileMigrations } from '@/database/migrations/runner';
import {
  buildEscPosBinaryPayload,
  uint8ArrayToBase64,
} from '@/features/printing/escpos-formatter';
import {
  isNativeThermalTransportAvailable,
  printThermalReceipt,
  requestAndroidBluetoothPermissions,
  type ThermalPrinterTransport,
} from '@/features/printing/thermal-printer.service';
import {
  handleRazorpayCallbackAndReconcile,
  resetRazorpayCallbackGuardForTests,
  type RazorpayPaymentSession,
} from '@/features/payments/razorpay.service';
import { listOutboxItems } from '@/repositories/outbox.repository';
import { queryCachedProducts, upsertProductsCache } from '@/repositories/product.repository';
import {
  createAtomicLocalSaleAndOutbox,
  getLocalSaleWithItems,
} from '@/repositories/sales.repository';
import type { RetailApiClient } from '@/services/api/client';
import type { SavedPrinterConfig } from '@/types/retail';
import { createInMemorySqliteAdapter } from './helpers/in-memory-sqlite';

describe('Native Bluetooth Thermal Printing, Razorpay Recovery & Update Safety', () => {
  beforeEach(() => {
    resetRazorpayCallbackGuardForTests();
    jest.restoreAllMocks();
  });

  it('accurately reports native thermal printer transport as unavailable in Jest/Expo Go', () => {
    expect(isNativeThermalTransportAvailable()).toBe(false);
  });

  it('requests Android 12+ BLUETOOTH_CONNECT and BLUETOOTH_SCAN permissions and handles denial', async () => {
    const originalOs = Platform.OS;
    const originalVersion = Platform.Version;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(Platform, 'Version', { value: 33, configurable: true });

    const reqSpy = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValueOnce(PermissionsAndroid.RESULTS.GRANTED)
      .mockResolvedValueOnce(PermissionsAndroid.RESULTS.DENIED);

    const denied = await requestAndroidBluetoothPermissions();
    expect(denied.granted).toBe(false);
    expect(denied.reason).toContain('Bluetooth Connect and Scan');
    expect(reqSpy).toHaveBeenCalledTimes(2);

    reqSpy
      .mockResolvedValueOnce(PermissionsAndroid.RESULTS.GRANTED)
      .mockResolvedValueOnce(PermissionsAndroid.RESULTS.GRANTED);
    const granted = await requestAndroidBluetoothPermissions();
    expect(granted.granted).toBe(true);

    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
    Object.defineProperty(Platform, 'Version', { value: originalVersion, configurable: true });
  });

  it('encodes ESC/POS binary bytes with init & cut commands and handles printer disconnect without mutating sales', async () => {
    const payload = buildEscPosBinaryPayload('TEST RECEIPT\nRs.100.00');
    expect(payload[0]).toBe(0x1b);
    expect(payload[1]).toBe(0x40);
    expect(payload.slice(-4)).toEqual(new Uint8Array([0x1d, 0x56, 0x42, 0x00]));
    expect(uint8ArrayToBase64(new Uint8Array([0x1b, 0x40])).length).toBeGreaterThan(0);

    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);
    await upsertProductsCache(
      [
        {
          id: 'prod-1',
          variantId: 'var-1',
          companyId: 'comp-1',
          name: 'Basmati Rice 1kg',
          sku: 'RICE-1',
          sellingPrice: 100,
          mrp: 110,
          gstRate: 5,
          isTaxInclusive: true,
          stockQuantity: 10,
          confirmedStock: 10,
          pendingDeduction: 0,
          isActive: true,
          updatedAt: new Date().toISOString(),
        },
      ],
      'store-1',
      db,
    );

    const { sale } = await createAtomicLocalSaleAndOutbox(
      {
        companyId: 'comp-1',
        storeId: 'store-1',
        deviceId: 'dev-1',
        items: [
          {
            productId: 'prod-1',
            variantId: 'var-1',
            name: 'Basmati Rice 1kg',
            sku: 'RICE-1',
            unitPrice: 100,
            quantity: 2,
            gstRate: 5,
            isTaxInclusive: true,
            discountAmount: 0,
            lineTotal: 200,
          },
        ],
        paymentMethod: 'CASH',
        paymentVerificationStatus: 'RECORDED',
        clientTransactionId: 'tx-print-001',
        idempotencyKey: 'tx-print-001',
      },
      db,
    );

    const { items } = await getLocalSaleWithItems(sale.id, 'comp-1', 'store-1', db);
    const printer: SavedPrinterConfig = {
      id: 'p1',
      name: 'Rugtek RP58',
      address: '00:11:22:33:44:55',
      connectionType: 'BLUETOOTH_CLASSIC',
      paperWidth: 58,
      autoPrintReceipt: false,
      updatedAt: new Date().toISOString(),
    };

    const failingTransport: ThermalPrinterTransport = {
      isNativeAvailable: () => true,
      async printRawText() {
        throw new Error('Printer disconnected during transmission');
      },
    };

    const failedPrint = await printThermalReceipt({
      sale,
      items,
      merchant: { businessName: 'HyperCode Store', storeName: 'Main' },
      printer,
      transport: failingTransport,
    });
    expect(failedPrint.printed).toBe(false);
    expect(failedPrint.simulated).toBe(false);
    expect(failedPrint.error).toContain('disconnected');

    let printCalls = 0;
    const workingTransport: ThermalPrinterTransport = {
      isNativeAvailable: () => true,
      async printRawText(_p, text) {
        printCalls += 1;
        return buildEscPosBinaryPayload(text).length;
      },
    };

    const reprint1 = await printThermalReceipt({
      sale,
      items,
      merchant: { businessName: 'HyperCode Store', storeName: 'Main' },
      printer,
      transport: workingTransport,
    });
    const reprint2 = await printThermalReceipt({
      sale,
      items,
      merchant: { businessName: 'HyperCode Store', storeName: 'Main' },
      printer,
      transport: workingTransport,
    });

    expect(reprint1.printed).toBe(true);
    expect(reprint1.simulated).toBe(false);
    expect(reprint1.bytesSent).toBeGreaterThan(20);
    expect(reprint2.printed).toBe(true);
    expect(printCalls).toBe(2);

    // Reprinting must never mutate stock or create duplicate outbox entries
    const productsAfter = await queryCachedProducts('comp-1', 'store-1', {}, db);
    expect(productsAfter[0]?.stockQuantity).toBe(8);
    const outboxAfter = await listOutboxItems('comp-1', 'store-1', db);
    expect(outboxAfter).toHaveLength(1);
  });

  it('handles Razorpay cancellation, uncertain network failure, backend verification, and duplicate callback suppression', async () => {
    const baseSession: RazorpayPaymentSession = {
      attemptId: 'att-100',
      saleId: 'sale-100',
      companyId: 'comp-1',
      storeId: 'store-1',
      provider: 'RAZORPAY',
      channel: 'CARD_CHECKOUT',
      status: 'CREATED',
      amount: 500,
      currency: 'INR',
      merchantName: 'HyperCode Store',
      sandboxMode: true,
      providerOrderId: 'order_123',
      saleCompleted: false,
    };

    // 1. User cancellation -> backend /cancel
    const cancelClient = {
      request: jest.fn(async () => ({
        success: true,
        data: { ...baseSession, status: 'CANCELLED' },
      })),
    } as unknown as RetailApiClient;

    const cancelled = await handleRazorpayCallbackAndReconcile({
      attemptId: 'att-100',
      cancelledByUser: true,
      apiClient: cancelClient,
    });
    expect(cancelled.outcome).toBe('CANCELLED');
    expect(cancelled.lifecycleState).toBe('CANCELLED');

    // 2. Network interruption during verify -> VERIFICATION_PENDING (no duplicate charge)
    const failingClient = {
      request: jest.fn(async () => {
        throw new Error('Network timeout');
      }),
    } as unknown as RetailApiClient;

    const uncertain = await handleRazorpayCallbackAndReconcile({
      attemptId: 'att-100',
      callbackParams: {
        razorpayOrderId: 'order_123',
        razorpayPaymentId: 'pay_123',
        razorpaySignature: 'sig_123',
      },
      apiClient: failingClient,
    });
    expect(uncertain.outcome).toBe('VERIFICATION_PENDING');
    expect(uncertain.lifecycleState).toBe('VERIFICATION_PENDING');

    // 3. Backend verifies signature -> VERIFIED, and duplicate callback is ignored
    const verifyClient = {
      request: jest.fn(async (path: string) => {
        if (path.endsWith('/verify-card')) {
          return {
            success: true,
            data: {
              ...baseSession,
              status: 'SUCCEEDED',
              providerPaymentId: 'pay_123',
              saleCompleted: true,
            },
          };
        }
        return {
          success: true,
          data: {
            ...baseSession,
            status: 'SUCCEEDED',
            providerPaymentId: 'pay_123',
            saleCompleted: true,
          },
        };
      }),
    } as unknown as RetailApiClient;

    const firstVerify = await handleRazorpayCallbackAndReconcile({
      attemptId: 'att-100',
      callbackParams: {
        razorpayOrderId: 'order_123',
        razorpayPaymentId: 'pay_123',
        razorpaySignature: 'sig_123',
      },
      apiClient: verifyClient,
    });
    expect(firstVerify.outcome).toBe('VERIFIED');
    expect(firstVerify.lifecycleState).toBe('PROVIDER_VERIFIED');
    expect(firstVerify.duplicateCallbackIgnored).toBeUndefined();

    const duplicateVerify = await handleRazorpayCallbackAndReconcile({
      attemptId: 'att-100',
      callbackParams: {
        razorpayOrderId: 'order_123',
        razorpayPaymentId: 'pay_123',
        razorpaySignature: 'sig_123',
      },
      apiClient: verifyClient,
    });
    expect(duplicateVerify.outcome).toBe('VERIFIED');
    expect(duplicateVerify.duplicateCallbackIgnored).toBe(true);
    // Should only call GET /attempts/att-100, NOT /verify-card a second time
    expect((verifyClient.request as jest.Mock).mock.calls[1]?.[0]).toBe('/payments/attempts/att-100');
  });

  it('preserves local sales, payments, and outbox across idempotent migration runs (update safety)', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);

    const saleInput = {
      companyId: 'comp-1',
      storeId: 'store-1',
      deviceId: 'dev-1',
      items: [
        {
          productId: 'prod-1',
          variantId: 'var-1',
          name: 'Sugar 1kg',
          sku: 'SUG-1',
          unitPrice: 48,
          quantity: 1,
          gstRate: 5,
          isTaxInclusive: true,
          discountAmount: 0,
          lineTotal: 48,
        },
      ],
      paymentMethod: 'CASH' as const,
      paymentVerificationStatus: 'RECORDED' as const,
      clientTransactionId: 'tx-upgrade-1',
      idempotencyKey: 'tx-upgrade-1',
    };

    const { sale } = await createAtomicLocalSaleAndOutbox(saleInput, db);

    // Re-run migrations as if upgrading app version
    const secondRun = await runMobileMigrations(db);
    expect(secondRun).toEqual([]);

    const loaded = await getLocalSaleWithItems(sale.id, 'comp-1', 'store-1', db);
    expect(loaded.sale?.id).toBe(sale.id);
    expect(loaded.items).toHaveLength(1);
    const outbox = await listOutboxItems('comp-1', 'store-1', db);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.idempotencyKey).toBe('tx-upgrade-1');
  });
});
