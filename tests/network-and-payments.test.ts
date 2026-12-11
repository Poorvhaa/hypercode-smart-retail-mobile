import { evaluatePaymentMethodEligibility } from '@/features/payments/payment-safety';
import { deriveSystemHealthStatus } from '@/sync/network-monitor';

describe('Network Monitor & Payment Safety', () => {
  it('derives fault-tolerance status banners in priority order', () => {
    expect(
      deriveSystemHealthStatus({
        hasInternet: true,
        backendReachable: true,
        authExpired: true,
        syncInProgress: false,
        pendingCount: 2,
        failedOrConflictCount: 0,
      }),
    ).toBe('AUTH_EXPIRED');

    expect(
      deriveSystemHealthStatus({
        hasInternet: false,
        backendReachable: false,
        authExpired: false,
        syncInProgress: false,
        pendingCount: 1,
        failedOrConflictCount: 0,
      }),
    ).toBe('NO_INTERNET');

    expect(
      deriveSystemHealthStatus({
        hasInternet: true,
        backendReachable: false,
        authExpired: false,
        syncInProgress: false,
        pendingCount: 0,
        failedOrConflictCount: 0,
      }),
    ).toBe('BACKEND_UNREACHABLE');

    expect(
      deriveSystemHealthStatus({
        hasInternet: true,
        backendReachable: true,
        authExpired: false,
        syncInProgress: false,
        pendingCount: 3,
        failedOrConflictCount: 0,
      }),
    ).toBe('PENDING_SYNC');
  });

  it('allows offline Cash sales but blocks unverified Razorpay gateway sales', () => {
    const cashOffline = evaluatePaymentMethodEligibility({
      method: 'CASH',
      isOnline: false,
      backendReachable: false,
    });
    expect(cashOffline.allowed).toBe(true);
    expect(cashOffline.initialVerificationStatus).toBe('RECORDED');

    const razorpayOffline = evaluatePaymentMethodEligibility({
      method: 'CARD',
      isOnline: false,
      backendReachable: false,
      useRazorpayGateway: true,
      gatewayVerified: false,
    });
    expect(razorpayOffline.allowed).toBe(false);
    expect(razorpayOffline.initialVerificationStatus).toBe('FAILED');
  });
});
