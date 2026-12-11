import type { PaymentMethod, PaymentVerificationStatus } from '@/types/retail';

export interface PaymentEligibility {
  allowed: boolean;
  reason?: string;
  initialVerificationStatus: PaymentVerificationStatus;
}

/**
 * Enforces payment safety rules:
 * - Cash & manually recorded offline methods (UPI/Khata) can be recorded locally when offline billing is authorized.
 * - Razorpay online gateway checkout requires active internet + backend reachability + verified gateway confirmation.
 * - Unverified online payments are NEVER marked as PROVIDER_VERIFIED.
 */
export function evaluatePaymentMethodEligibility(params: {
  method: PaymentMethod;
  isOnline: boolean;
  backendReachable: boolean;
  useRazorpayGateway?: boolean;
  gatewayVerified?: boolean;
}): PaymentEligibility {
  if (params.useRazorpayGateway) {
    if (!params.isOnline || !params.backendReachable) {
      return {
        allowed: false,
        reason: 'Razorpay gateway requires active internet and backend connectivity.',
        initialVerificationStatus: 'FAILED',
      };
    }
    if (!params.gatewayVerified) {
      return {
        allowed: false,
        reason: 'Online payment must be verified by Razorpay before completing sale.',
        initialVerificationStatus: 'FAILED',
      };
    }
    return {
      allowed: true,
      initialVerificationStatus: 'PROVIDER_VERIFIED',
    };
  }

  return {
    allowed: true,
    initialVerificationStatus: 'RECORDED',
  };
}
