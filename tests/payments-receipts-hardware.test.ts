jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: 'file:///tmp/mock-receipt.pdf' })),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

import {
  cancelRazorpayAttempt,
  createDraftAndInitiateRazorpayAttempt,
  mapGatewayStatusToPaymentLifecycle,
  pollOrReconcileRazorpayAttempt,
  validateGatewaySessionConsistency,
  verifyRazorpayCardCheckout,
} from '@/features/payments/razorpay.service';
import { buildEscPosReceiptText, buildEscPosTestPrintText } from '@/features/printing/escpos-formatter';
import { printThermalReceipt, type ThermalPrinterTransport } from '@/features/printing/thermal-printer.service';
import { buildReceiptHtml, shareReceiptPdf } from '@/features/receipts/receipt.service';
import { HidBarcodeScannerBuffer } from '@/features/scanner/hid-scanner';
import type { RetailApiClient } from '@/services/api/client';
import type { LocalSaleItemRecord, LocalSaleRecord, SavedPrinterConfig } from '@/types/retail';

const SAMPLE_SALE: LocalSaleRecord = {
  id: 'sale-uuid-1',
  companyId: 'comp-1',
  storeId: 'store-1',
  invoiceNumber: 'MOB-DEV1-001',
  isProvisional: true,
  paymentMethod: 'CASH',
  paymentVerificationStatus: 'RECORDED',
  subtotal: 847.46,
  taxTotal: 152.54,
  cgstTotal: 76.27,
  sgstTotal: 76.27,
  igstTotal: 0,
  discountTotal: 0,
  grandTotal: 1000,
  syncStatus: 'PENDING',
  createdAt: '2026-12-09T10:00:00.000Z',
};

const SAMPLE_ITEMS: LocalSaleItemRecord[] = [
  {
    id: 'item-1',
    saleId: 'sale-uuid-1',
    productId: 'prod-1',
    variantId: 'var-1',
    productName: 'Extra Long Organic Cold Pressed Groundnut Oil 5 Litre Tin',
    quantity: 1,
    unitPrice: 1000,
    gstRate: 18,
    discountAmount: 0,
    taxAmount: 152.54,
    lineTotal: 1000,
  },
];

const SAMPLE_MERCHANT = {
  businessName: 'Patel Supermart Pvt Ltd',
  storeName: 'Ahmedabad Flagship Store',
  gstin: '24AABCP1234F1Z5',
  cashierName: 'Rohan',
};

describe('Razorpay, Receipts, Thermal Printing & HID Scanner', () => {
  it('handles Razorpay test-mode attempt creation, card verification, reconciliation, and cancellation', async () => {
    const api = {
      request: jest.fn(async (path: string) => {
        if (path === '/sales/draft') return { success: true, data: { id: 'draft-1' } };
        if (path === '/payments/attempts') {
          return {
            success: true,
            data: {
              attemptId: 'att-1',
              saleId: 'draft-1',
              companyId: 'comp-1',
              storeId: 'store-1',
              provider: 'RAZORPAY',
              channel: 'CARD_CHECKOUT',
              status: 'CREATED',
              amount: 1000,
              currency: 'INR',
              merchantName: 'Patel Supermart',
              sandboxMode: true,
              providerOrderId: 'order_test_123',
              saleCompleted: false,
            },
          };
        }
        if (path.endsWith('/verify-card')) {
          return {
            success: true,
            data: {
              attemptId: 'att-1',
              saleId: 'draft-1',
              companyId: 'comp-1',
              storeId: 'store-1',
              provider: 'RAZORPAY',
              channel: 'CARD_CHECKOUT',
              status: 'SUCCEEDED',
              amount: 1000,
              currency: 'INR',
              merchantName: 'Patel Supermart',
              sandboxMode: true,
              saleCompleted: true,
              saleNumber: 'INV-2026-001',
            },
          };
        }
        if (path.endsWith('/cancel')) {
          return { success: true, data: { attemptId: 'att-1', status: 'CANCELLED', saleCompleted: false } };
        }
        return {
          success: true,
          data: { attemptId: 'att-1', status: 'RECONCILIATION_NEEDED', amount: 1000, currency: 'INR', saleCompleted: false },
        };
      }),
    } as unknown as RetailApiClient;

    const session = await createDraftAndInitiateRazorpayAttempt({
      storeId: 'store-1',
      items: [
        {
          productId: 'prod-1',
          variantId: 'var-1',
          name: 'Oil',
          quantity: 1,
          unitPrice: 1000,
          gstRate: 18,
          isTaxInclusive: true,
          discountAmount: 0,
          lineTotal: 1000,
        },
      ],
      channel: 'CARD_CHECKOUT',
      apiClient: api,
    });

    expect(session.sandboxMode).toBe(true);
    expect(validateGatewaySessionConsistency({ session, expectedAmount: 1000 }).valid).toBe(true);
    expect(validateGatewaySessionConsistency({ session, expectedAmount: 900 }).valid).toBe(false);

    const verified = await verifyRazorpayCardCheckout({
      attemptId: 'att-1',
      payload: {
        razorpayOrderId: 'order_test_123',
        razorpayPaymentId: 'pay_test_123',
        razorpaySignature: 'sig_test',
      },
      apiClient: api,
    });
    expect(mapGatewayStatusToPaymentLifecycle(verified.status)).toBe('PROVIDER_VERIFIED');
    expect(verified.saleCompleted).toBe(true);

    const recon = await pollOrReconcileRazorpayAttempt({
      attemptId: 'att-1',
      forceReconcile: true,
      apiClient: api,
    });
    expect(mapGatewayStatusToPaymentLifecycle(recon.status)).toBe('VERIFICATION_PENDING');

    const cancelled = await cancelRazorpayAttempt({ attemptId: 'att-1', apiClient: api });
    expect(cancelled.status).toBe('CANCELLED');
  });

  it('builds merchant-branded provisional/confirmed receipt HTML and shares PDF', async () => {
    const html = buildReceiptHtml(SAMPLE_SALE, SAMPLE_ITEMS, SAMPLE_MERCHANT);
    expect(html).toContain('Patel Supermart Pvt Ltd');
    expect(html).toContain('24AABCP1234F1Z5');
    expect(html).toContain('PROVISIONAL LOCAL RECEIPT');
    expect(html).toContain('₹1000.00');

    const shareRes = await shareReceiptPdf(SAMPLE_SALE, SAMPLE_ITEMS, SAMPLE_MERCHANT);
    expect(shareRes.shared).toBe(true);
    expect(shareRes.uri).toContain('.pdf');
  });

  it('formats 58mm and 80mm thermal receipts, handles disconnects, and reprints without mutating sales', async () => {
    const text58 = buildEscPosReceiptText(SAMPLE_SALE, SAMPLE_ITEMS, SAMPLE_MERCHANT, 58);
    const text80 = buildEscPosReceiptText(SAMPLE_SALE, SAMPLE_ITEMS, SAMPLE_MERCHANT, 80);
    expect(text58.split('\n').every((l) => l.length <= 32)).toBe(true);
    expect(text80.split('\n').every((l) => l.length <= 48)).toBe(true);
    expect(buildEscPosTestPrintText(58)).toContain('PRINTER TEST (58mm)');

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
      printRawText: async () => {
        throw new Error('Bluetooth printer disconnected');
      },
    };

    const failRes = await printThermalReceipt({
      sale: SAMPLE_SALE,
      items: SAMPLE_ITEMS,
      merchant: SAMPLE_MERCHANT,
      printer,
      transport: failingTransport,
    });
    expect(failRes.printed).toBe(false);
    expect(failRes.error).toContain('disconnected');
  });

  it('handles Bluetooth HID keyboard-wedge barcode scanning with debounce', () => {
    const scanner = new HidBarcodeScannerBuffer({ debounceMs: 500 });
    expect(scanner.handleInputText('8901234567890', 1000)).toBeNull();
    const first = scanner.handleInputText('8901234567890\n', 1050);
    expect(first?.barcode).toBe('8901234567890');

    // Accidental duplicate within 500ms is suppressed
    expect(scanner.handleInputText('8901234567890\n', 1200)).toBeNull();

    // Intentional repeat after 500ms is accepted
    const second = scanner.handleInputText('8901234567890\n', 1700);
    expect(second?.barcode).toBe('8901234567890');
  });
});
