import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient } from '@/services/api/retail-api';
import type { CartItem, PaymentLifecycleState } from '@/types/retail';
import { generateUuid } from '@/utils/id';

export type GatewayChannel = 'UPI_DYNAMIC_QR' | 'CARD_CHECKOUT';

export type GatewayAttemptStatus =
  | 'CREATED'
  | 'PENDING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'RECONCILIATION_NEEDED';

export interface PosAvailablePaymentMethods {
  cashEnabled: boolean;
  upiQrEnabled: boolean;
  cardCheckoutEnabled: boolean;
  provider?: 'RAZORPAY';
  sandboxMode: boolean;
  onboardingStatus: string;
}

export interface RazorpayPaymentSession {
  attemptId: string;
  saleId: string;
  companyId: string;
  storeId: string;
  provider: 'RAZORPAY';
  channel: GatewayChannel;
  status: GatewayAttemptStatus;
  amount: number;
  currency: string;
  merchantName: string;
  sandboxMode: boolean;
  providerOrderId?: string;
  providerQrId?: string;
  providerPaymentId?: string;
  qrImageUrl?: string;
  qrPayload?: string;
  checkoutUrl?: string;
  publicKeyId?: string;
  expiresAt?: string;
  failureReason?: string;
  reconciliationNeeded?: boolean;
  saleCompleted: boolean;
  saleNumber?: string;
}

export interface VerifyCardCallbackPayload {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export function mapGatewayStatusToPaymentLifecycle(
  status: GatewayAttemptStatus,
): PaymentLifecycleState {
  switch (status) {
    case 'SUCCEEDED':
      return 'PROVIDER_VERIFIED';
    case 'FAILED':
      return 'FAILED';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'EXPIRED':
      return 'EXPIRED';
    case 'REFUNDED':
      return 'REFUNDED';
    case 'RECONCILIATION_NEEDED':
      return 'VERIFICATION_PENDING';
    case 'CREATED':
    case 'PENDING':
    case 'REFUND_PENDING':
    default:
      return 'PENDING_GATEWAY';
  }
}

export function validateGatewaySessionConsistency(params: {
  session: RazorpayPaymentSession;
  expectedAmount: number;
  expectedCurrency?: string;
  expectedCompanyId?: string;
  expectedStoreId?: string;
}): { valid: boolean; reason?: string } {
  const expectedCurrency = (params.expectedCurrency ?? 'INR').toUpperCase();
  if (params.expectedCompanyId && params.session.companyId && params.session.companyId !== params.expectedCompanyId) {
    return {
      valid: false,
      reason: 'Merchant company context mismatch for Razorpay session.',
    };
  }
  if (params.expectedStoreId && params.session.storeId && params.session.storeId !== params.expectedStoreId) {
    return {
      valid: false,
      reason: 'Merchant store context mismatch for Razorpay session.',
    };
  }
  if (params.session.currency && params.session.currency.toUpperCase() !== expectedCurrency) {
    return {
      valid: false,
      reason: `Currency mismatch: expected ${expectedCurrency}, got ${params.session.currency}.`,
    };
  }
  if (Math.abs(Number(params.session.amount) - params.expectedAmount) > 0.05) {
    return {
      valid: false,
      reason: `Amount mismatch: expected ₹${params.expectedAmount.toFixed(2)}, got ₹${Number(params.session.amount).toFixed(2)}.`,
    };
  }
  if (params.session.status === 'EXPIRED') {
    return { valid: false, reason: 'Razorpay order expired. Please start a fresh attempt.' };
  }
  return { valid: true };
}

export async function fetchPosPaymentMethods(
  apiClient: RetailApiClient = createStoreApiClient(),
): Promise<PosAvailablePaymentMethods> {
  const res = await apiClient.request<PosAvailablePaymentMethods>('/payments/pos-methods', {
    method: 'GET',
  });
  if (!res.data) {
    return {
      cashEnabled: true,
      upiQrEnabled: false,
      cardCheckoutEnabled: false,
      sandboxMode: true,
      onboardingStatus: 'NOT_CONFIGURED',
    };
  }
  return res.data;
}

export async function createDraftAndInitiateRazorpayAttempt(params: {
  storeId: string;
  items: CartItem[];
  channel: GatewayChannel;
  idempotencyKey?: string;
  apiClient?: RetailApiClient;
}): Promise<RazorpayPaymentSession> {
  const client = params.apiClient ?? createStoreApiClient();
  const idempotencyKey = params.idempotencyKey ?? generateUuid();

  const draftRes = await client.request<{ id: string }>('/sales/draft', {
    method: 'POST',
    idempotencyKey: `draft-${idempotencyKey}`,
    body: {
      storeId: params.storeId,
      lines: params.items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount,
      })),
    },
  });

  if (!draftRes.data?.id) {
    throw new ApiClientError({
      message: 'Failed to create draft sale for Razorpay checkout.',
      code: 'DRAFT_CREATE_FAILED',
    });
  }

  const attemptRes = await client.request<RazorpayPaymentSession>('/payments/attempts', {
    method: 'POST',
    idempotencyKey,
    body: {
      saleId: draftRes.data.id,
      channel: params.channel,
    },
  });

  if (!attemptRes.data?.attemptId) {
    throw new ApiClientError({
      message: 'Backend did not return a valid Razorpay payment session.',
      code: 'PAYMENT_SESSION_INVALID',
    });
  }

  return attemptRes.data;
}

export async function verifyRazorpayCardCheckout(params: {
  attemptId: string;
  payload: VerifyCardCallbackPayload;
  apiClient?: RetailApiClient;
}): Promise<RazorpayPaymentSession> {
  const client = params.apiClient ?? createStoreApiClient();
  const res = await client.request<RazorpayPaymentSession>(
    `/payments/attempts/${encodeURIComponent(params.attemptId)}/verify-card`,
    {
      method: 'POST',
      body: params.payload,
    },
  );
  if (!res.data) {
    throw new ApiClientError({
      message: 'Payment verification pending — server did not return attempt status.',
      code: 'VERIFICATION_PENDING',
    });
  }
  return res.data;
}

export async function pollOrReconcileRazorpayAttempt(params: {
  attemptId: string;
  forceReconcile?: boolean;
  apiClient?: RetailApiClient;
}): Promise<RazorpayPaymentSession> {
  const client = params.apiClient ?? createStoreApiClient();
  const path = params.forceReconcile
    ? `/payments/attempts/${encodeURIComponent(params.attemptId)}/reconcile`
    : `/payments/attempts/${encodeURIComponent(params.attemptId)}`;
  const res = await client.request<RazorpayPaymentSession>(path, {
    method: params.forceReconcile ? 'POST' : 'GET',
  });
  if (!res.data) {
    throw new ApiClientError({
      message: 'Payment verification pending — unable to retrieve status.',
      code: 'VERIFICATION_PENDING',
    });
  }
  return res.data;
}

export async function cancelRazorpayAttempt(params: {
  attemptId: string;
  apiClient?: RetailApiClient;
}): Promise<RazorpayPaymentSession> {
  const client = params.apiClient ?? createStoreApiClient();
  const res = await client.request<RazorpayPaymentSession>(
    `/payments/attempts/${encodeURIComponent(params.attemptId)}/cancel`,
    { method: 'POST' },
  );
  if (!res.data) {
    throw new ApiClientError({
      message: 'Unable to cancel Razorpay attempt.',
      code: 'CANCEL_FAILED',
    });
  }
  return res.data;
}

const PENDING_RAZORPAY_ATTEMPT_KEY = 'hypercode_pos_pending_razorpay_v1';
const completedAttemptGuard = new Set<string>();

export interface PersistedPendingRazorpayAttempt {
  attemptId: string;
  saleId: string;
  companyId: string;
  storeId: string;
  providerOrderId?: string;
  amount: number;
  currency: string;
  idempotencyKey: string;
  createdAt: string;
}

export async function savePendingRazorpayAttempt(
  attempt: PersistedPendingRazorpayAttempt,
): Promise<void> {
  await SecureStore.setItemAsync(PENDING_RAZORPAY_ATTEMPT_KEY, JSON.stringify(attempt));
}

export async function loadPendingRazorpayAttempt(): Promise<PersistedPendingRazorpayAttempt | null> {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_RAZORPAY_ATTEMPT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedPendingRazorpayAttempt;
  } catch {
    return null;
  }
}

export async function clearPendingRazorpayAttempt(): Promise<void> {
  await SecureStore.deleteItemAsync(PENDING_RAZORPAY_ATTEMPT_KEY);
}

export function resetRazorpayCallbackGuardForTests(): void {
  completedAttemptGuard.clear();
}

export interface RazorpayCheckoutExecutionResult {
  outcome: 'VERIFIED' | 'CANCELLED' | 'FAILED' | 'VERIFICATION_PENDING';
  session: RazorpayPaymentSession;
  lifecycleState: PaymentLifecycleState;
  duplicateCallbackIgnored?: boolean;
  message: string;
}

/**
 * Processes a Razorpay callback or browser-dismissal safely:
 * - Never trusts mobile callback alone; always verifies/reconciles with backend.
 * - Deduplicates repeated callbacks for the same attemptId.
 * - Never initiates a second payment attempt on uncertain acknowledgement.
 */
export async function handleRazorpayCallbackAndReconcile(params: {
  attemptId: string;
  callbackParams?: Partial<VerifyCardCallbackPayload> | null;
  cancelledByUser?: boolean;
  apiClient?: RetailApiClient;
}): Promise<RazorpayCheckoutExecutionResult> {
  if (completedAttemptGuard.has(params.attemptId)) {
    const existing = await pollOrReconcileRazorpayAttempt({
      attemptId: params.attemptId,
      forceReconcile: false,
      apiClient: params.apiClient,
    });
    return {
      outcome: existing.status === 'SUCCEEDED' ? 'VERIFIED' : 'VERIFICATION_PENDING',
      session: existing,
      lifecycleState: mapGatewayStatusToPaymentLifecycle(existing.status),
      duplicateCallbackIgnored: true,
      message: 'Duplicate payment callback ignored; authoritative backend status preserved.',
    };
  }

  try {
    let latest: RazorpayPaymentSession;

    if (
      params.callbackParams?.razorpayOrderId &&
      params.callbackParams?.razorpayPaymentId &&
      params.callbackParams?.razorpaySignature
    ) {
      latest = await verifyRazorpayCardCheckout({
        attemptId: params.attemptId,
        payload: {
          razorpayOrderId: params.callbackParams.razorpayOrderId,
          razorpayPaymentId: params.callbackParams.razorpayPaymentId,
          razorpaySignature: params.callbackParams.razorpaySignature,
        },
        apiClient: params.apiClient,
      });
    } else if (params.cancelledByUser) {
      latest = await cancelRazorpayAttempt({
        attemptId: params.attemptId,
        apiClient: params.apiClient,
      });
    } else {
      latest = await pollOrReconcileRazorpayAttempt({
        attemptId: params.attemptId,
        forceReconcile: true,
        apiClient: params.apiClient,
      });
    }

    if (latest.status === 'SUCCEEDED') {
      completedAttemptGuard.add(params.attemptId);
      await clearPendingRazorpayAttempt();
      return {
        outcome: 'VERIFIED',
        session: latest,
        lifecycleState: 'PROVIDER_VERIFIED',
        message: `Payment verified by backend (${latest.providerPaymentId || latest.attemptId}).`,
      };
    }

    if (latest.status === 'CANCELLED') {
      await clearPendingRazorpayAttempt();
      return {
        outcome: 'CANCELLED',
        session: latest,
        lifecycleState: 'CANCELLED',
        message: 'Razorpay checkout was cancelled. No charge was confirmed.',
      };
    }

    if (latest.status === 'FAILED' || latest.status === 'EXPIRED') {
      await clearPendingRazorpayAttempt();
      return {
        outcome: 'FAILED',
        session: latest,
        lifecycleState: mapGatewayStatusToPaymentLifecycle(latest.status),
        message: latest.failureReason || `Payment ${latest.status.toLowerCase()}.`,
      };
    }

    return {
      outcome: 'VERIFICATION_PENDING',
      session: latest,
      lifecycleState: 'VERIFICATION_PENDING',
      message:
        'Payment status is pending verification. Reconcile status before retrying — do not charge again.',
    };
  } catch (err) {
    const fallbackSession: RazorpayPaymentSession = {
      attemptId: params.attemptId,
      saleId: '',
      companyId: '',
      storeId: '',
      provider: 'RAZORPAY',
      channel: 'CARD_CHECKOUT',
      status: 'RECONCILIATION_NEEDED',
      amount: 0,
      currency: 'INR',
      merchantName: '',
      sandboxMode: true,
      reconciliationNeeded: true,
      saleCompleted: false,
      failureReason: err instanceof Error ? err.message : 'Network failure during verification',
    };
    return {
      outcome: 'VERIFICATION_PENDING',
      session: fallbackSession,
      lifecycleState: 'VERIFICATION_PENDING',
      message:
        'Network interrupted while verifying payment. Attempt saved for reconciliation — do not initiate a duplicate charge.',
    };
  }
}

export function validateRazorpayCallbackUrl(params: {
  url: string;
  expectedAttemptId: string;
  expectedOrderId?: string;
}): {
  valid: boolean;
  reason?: string;
  callbackParams?: Partial<VerifyCardCallbackPayload>;
} {
  try {
    const parsed = Linking.parse(params.url);
    const scheme = (parsed.scheme ?? '').toLowerCase();
    const target = (parsed.hostname || parsed.path || '').replace(/^\/+/, '').toLowerCase();
    if (scheme && scheme !== 'hypercode-pos') {
      return { valid: false, reason: `Unexpected callback URL scheme "${scheme}".` };
    }
    if (target && !target.includes('razorpay-callback')) {
      return { valid: false, reason: `Unexpected callback path "${target}".` };
    }
    const qp = (parsed.queryParams ?? {}) as Record<string, string | undefined>;
    if (qp.attempt_id && qp.attempt_id !== params.expectedAttemptId) {
      return { valid: false, reason: 'Callback attempt_id does not match active payment attempt.' };
    }
    if (params.expectedOrderId && qp.razorpay_order_id && qp.razorpay_order_id !== params.expectedOrderId) {
      return { valid: false, reason: 'Callback razorpay_order_id does not match active Razorpay order.' };
    }
    return {
      valid: true,
      callbackParams: {
        razorpayOrderId: qp.razorpay_order_id ?? params.expectedOrderId,
        razorpayPaymentId: qp.razorpay_payment_id,
        razorpaySignature: qp.razorpay_signature,
      },
    };
  } catch {
    return { valid: false, reason: 'Malformed Razorpay callback URL.' };
  }
}

export async function launchRazorpayHostedCheckout(params: {
  session: RazorpayPaymentSession;
  expectedAmount: number;
  expectedCurrency?: string;
  idempotencyKey: string;
  apiClient?: RetailApiClient;
}): Promise<RazorpayCheckoutExecutionResult> {
  const consistency = validateGatewaySessionConsistency({
    session: params.session,
    expectedAmount: params.expectedAmount,
    expectedCurrency: params.expectedCurrency,
  });
  if (!consistency.valid) {
    throw new Error(consistency.reason || 'Invalid Razorpay session.');
  }

  if (!params.session.sandboxMode) {
    throw new Error(
      'Live Razorpay charges are blocked in this release candidate. Only Razorpay Test Mode is permitted.',
    );
  }

  if (!params.session.checkoutUrl) {
    throw new Error(
      'Backend did not provide a hosted checkoutUrl for this Razorpay attempt. Verify backend Razorpay test merchant configuration.',
    );
  }

  await savePendingRazorpayAttempt({
    attemptId: params.session.attemptId,
    saleId: params.session.saleId,
    companyId: params.session.companyId,
    storeId: params.session.storeId,
    providerOrderId: params.session.providerOrderId,
    amount: params.session.amount,
    currency: params.session.currency,
    idempotencyKey: params.idempotencyKey,
    createdAt: new Date().toISOString(),
  });

  const redirectUrl = Linking.createURL('razorpay-callback');
  const authResult = await WebBrowser.openAuthSessionAsync(params.session.checkoutUrl, redirectUrl);

  if (authResult.type === 'success' && authResult.url) {
    const validated = validateRazorpayCallbackUrl({
      url: authResult.url,
      expectedAttemptId: params.session.attemptId,
      expectedOrderId: params.session.providerOrderId,
    });
    return handleRazorpayCallbackAndReconcile({
      attemptId: params.session.attemptId,
      callbackParams: validated.valid ? validated.callbackParams : null,
      apiClient: params.apiClient,
    });
  }

  return handleRazorpayCallbackAndReconcile({
    attemptId: params.session.attemptId,
    cancelledByUser: authResult.type === 'cancel' || authResult.type === 'dismiss',
    apiClient: params.apiClient,
  });
}
