import type { SqliteAdapter } from '@/database/client';
import { evaluatePaymentMethodEligibility } from '@/features/payments/payment-safety';
import { calculateCartTotals } from '@/features/tax/gst-calculator';
import {
  createAtomicLocalSaleAndOutbox,
  recordOnlineConfirmedSale,
} from '@/repositories/sales.repository';
import { isOfflineRealTransactionAllowed } from '@/security/secure-storage';
import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient } from '@/services/api/retail-api';
import type {
  AuthSession,
  CartItem,
  LocalSaleRecord,
  PaymentMethod,
} from '@/types/retail';
import { generateUuid } from '@/utils/id';

export interface CheckoutInput {
  session: AuthSession | null;
  companyId: string;
  storeId: string;
  userId?: string;
  deviceId: string;
  items: CartItem[];
  invoiceDiscountAmount?: number;
  paymentMethod: PaymentMethod;
  hasInternet: boolean;
  backendReachable: boolean;
  gatewayVerified?: boolean;
  gatewayAttemptId?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  isManualDeclaration?: boolean;
  paymentReferenceNumber?: string;
  clientTransactionId?: string;
  idempotencyKey?: string;
  allowRealOfflineSales?: boolean;
  apiClient?: RetailApiClient;
  dbAdapter?: SqliteAdapter;
}

export interface CheckoutResult {
  mode: 'ONLINE_CONFIRMED' | 'OFFLINE_QUEUED' | 'TIMEOUT_UNCERTAIN_QUEUED';
  sale: LocalSaleRecord;
  outboxId?: string;
  idempotencyKey: string;
  message: string;
}

interface BackendCompleteSaleResponse {
  id: string;
  saleNumber: string;
  invoiceNumber?: string;
  createdAt?: string;
}

export async function executePosCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  if (input.items.length === 0) {
    throw new Error('Cart is empty. Add at least one item before checkout.');
  }

  const calc = calculateCartTotals(input.items, {
    invoiceDiscountAmount: input.invoiceDiscountAmount ?? 0,
  });
  if (!calc.valid) {
    throw new Error(calc.error || 'Unable to compute GST and totals for this cart.');
  }

  const useGateway = input.paymentMethod === 'CARD';
  const eligibility = evaluatePaymentMethodEligibility({
    method: input.paymentMethod,
    isOnline: input.hasInternet,
    backendReachable: input.backendReachable,
    useRazorpayGateway: useGateway,
    gatewayVerified: Boolean(input.gatewayVerified),
  });
  if (!eligibility.allowed) {
    throw new Error(eligibility.reason || 'Selected payment method is not permitted.');
  }

  const isDemo = Boolean(input.session?.isDemo || input.session?.environment === 'DEMO');
  const canTryOnline = !isDemo && input.hasInternet && input.backendReachable;

  const clientTransactionId = input.clientTransactionId || generateUuid();
  const idempotencyKey = input.idempotencyKey || generateUuid();

  if (canTryOnline) {
    const client = input.apiClient ?? createStoreApiClient();
    const backendMethod =
      input.paymentMethod === 'CREDIT_KHATA' ? 'STORE_CREDIT' : input.paymentMethod;

    try {
      const res = await client.request<BackendCompleteSaleResponse>('/sales/complete', {
        method: 'POST',
        idempotencyKey,
        body: {
          storeId: input.storeId,
          paymentMethod: backendMethod,
          completionPolicy: 'FULL_PAYMENT_REQUIRED',
          notes: `Mobile POS (${clientTransactionId})`,
          lines: calc.lines.map((l) => ({
            variantId: l.variantId,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            discountAmount: l.lineDiscount + l.invoiceDiscountShare,
            taxAmount: l.taxAmount,
          })),
          payments: [
            {
              paymentMethod: backendMethod,
              amount: calc.grandTotal,
              referenceNumber: input.gatewayAttemptId,
            },
          ],
        },
      });

      if (res.data?.id && res.data?.saleNumber) {
        const sale = await recordOnlineConfirmedSale(
          {
            companyId: input.companyId,
            storeId: input.storeId,
            clientTransactionId,
            serverSaleId: res.data.id,
            serverSaleNumber: res.data.saleNumber,
            items: input.items,
            invoiceDiscountAmount: input.invoiceDiscountAmount,
            paymentMethod: input.paymentMethod,
            paymentVerificationStatus: eligibility.initialVerificationStatus,
            createdAt: res.data.createdAt,
          },
          input.dbAdapter,
        );

        return {
          mode: 'ONLINE_CONFIRMED',
          sale,
          idempotencyKey,
          message: `Sale ${sale.invoiceNumber} confirmed on server.`,
        };
      }
      throw new ApiClientError({
        message: 'Server returned incomplete sale confirmation.',
        code: 'INVALID_RESPONSE',
      });
    } catch (err) {
      // Timeout or lost response after transmission: NEVER blindly create a second sale!
      // Persist locally with the SAME clientTransactionId & idempotencyKey for reconciliation.
      if (err instanceof ApiClientError && (err.isTimeout || err.isNetworkError)) {
        const { sale, outboxId } = await createAtomicLocalSaleAndOutbox(
          {
            companyId: input.companyId,
            storeId: input.storeId,
            userId: input.userId ?? input.session?.user?.id,
            deviceId: input.deviceId,
            items: input.items,
            invoiceDiscountAmount: input.invoiceDiscountAmount,
            paymentMethod: input.paymentMethod,
            paymentVerificationStatus: eligibility.initialVerificationStatus,
            isManualDeclaration: input.isManualDeclaration,
            paymentReferenceNumber: input.paymentReferenceNumber,
            gatewayAttemptId: input.gatewayAttemptId,
            gatewayOrderId: input.gatewayOrderId,
            gatewayPaymentId: input.gatewayPaymentId,
            clientTransactionId,
            idempotencyKey,
            initialOutboxStatus: 'PENDING',
            initialLifecycleState: 'ACKNOWLEDGEMENT_UNCERTAIN',
            lastError: err.isTimeout
              ? 'Server request timed out; status uncertain — queued for idempotent reconciliation.'
              : 'Network interrupted during checkout; queued for idempotent sync.',
          },
          input.dbAdapter,
        );

        return {
          mode: 'TIMEOUT_UNCERTAIN_QUEUED',
          sale,
          outboxId,
          idempotencyKey,
          message:
            'Connection timed out after submission. Saved locally with the same idempotency key for safe reconciliation.',
        };
      }
      throw err;
    }
  }

  // Offline checkout path
  if (
    !isOfflineRealTransactionAllowed(input.session, input.allowRealOfflineSales)
  ) {
    throw new Error(
      'Offline sales for real accounts are disabled until backend idempotency and offline invoice policies are approved. Switch to DEMO mode for offline testing.',
    );
  }

  const { sale, outboxId } = await createAtomicLocalSaleAndOutbox(
    {
      companyId: input.companyId,
      storeId: input.storeId,
      userId: input.userId ?? input.session?.user?.id,
      deviceId: input.deviceId,
      items: input.items,
      invoiceDiscountAmount: input.invoiceDiscountAmount,
      paymentMethod: input.paymentMethod,
      paymentVerificationStatus: eligibility.initialVerificationStatus,
      isManualDeclaration: input.isManualDeclaration,
      paymentReferenceNumber: input.paymentReferenceNumber,
      gatewayAttemptId: input.gatewayAttemptId,
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
      clientTransactionId,
      idempotencyKey,
      initialLifecycleState: 'PENDING_SYNC',
    },
    input.dbAdapter,
  );

  return {
    mode: 'OFFLINE_QUEUED',
    sale,
    outboxId,
    idempotencyKey,
    message: `Provisional receipt ${sale.invoiceNumber} saved locally and queued for sync.`,
  };
}
