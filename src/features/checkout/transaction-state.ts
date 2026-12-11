import type { PaymentLifecycleState, TransactionLifecycleState } from '@/types/retail';

const VALID_TX_TRANSITIONS: Record<TransactionLifecycleState, readonly TransactionLifecycleState[]> = {
  DRAFT: ['LOCALLY_SAVED', 'PENDING_SYNC', 'SERVER_CONFIRMED'],
  LOCALLY_SAVED: ['PENDING_SYNC', 'SYNCING', 'ACKNOWLEDGEMENT_UNCERTAIN', 'SERVER_CONFIRMED'],
  PENDING_SYNC: ['SYNCING', 'ACKNOWLEDGEMENT_UNCERTAIN', 'SERVER_CONFIRMED', 'CONFLICT', 'FAILED_RETRYABLE', 'FAILED_PERMANENT'],
  SYNCING: ['SERVER_CONFIRMED', 'ACKNOWLEDGEMENT_UNCERTAIN', 'CONFLICT', 'FAILED_RETRYABLE', 'FAILED_PERMANENT', 'PENDING_SYNC'],
  ACKNOWLEDGEMENT_UNCERTAIN: ['SYNCING', 'SERVER_CONFIRMED', 'CONFLICT', 'FAILED_RETRYABLE', 'FAILED_PERMANENT'],
  SERVER_CONFIRMED: [],
  CONFLICT: ['PENDING_SYNC', 'SERVER_CONFIRMED', 'FAILED_PERMANENT'],
  FAILED_RETRYABLE: ['PENDING_SYNC', 'SYNCING', 'ACKNOWLEDGEMENT_UNCERTAIN', 'SERVER_CONFIRMED', 'CONFLICT', 'FAILED_PERMANENT'],
  FAILED_PERMANENT: ['PENDING_SYNC'],
};

const VALID_PAYMENT_TRANSITIONS: Record<PaymentLifecycleState, readonly PaymentLifecycleState[]> = {
  UNPAID: ['PENDING_GATEWAY', 'MANUALLY_RECORDED', 'CANCELLED', 'FAILED'],
  PENDING_GATEWAY: ['VERIFICATION_PENDING', 'PROVIDER_VERIFIED', 'FAILED', 'CANCELLED', 'EXPIRED'],
  VERIFICATION_PENDING: ['PROVIDER_VERIFIED', 'FAILED', 'CANCELLED', 'EXPIRED'],
  PROVIDER_VERIFIED: ['REFUNDED'],
  MANUALLY_RECORDED: ['REFUNDED'],
  FAILED: ['PENDING_GATEWAY', 'MANUALLY_RECORDED', 'CANCELLED'],
  CANCELLED: ['PENDING_GATEWAY'],
  EXPIRED: ['PENDING_GATEWAY'],
  REFUNDED: [],
};

export function canTransitionTransactionState(
  from: TransactionLifecycleState,
  to: TransactionLifecycleState,
): boolean {
  if (from === to) return true;
  return VALID_TX_TRANSITIONS[from]?.includes(to) ?? false;
}

export function transitionTransactionState(
  from: TransactionLifecycleState,
  to: TransactionLifecycleState,
): TransactionLifecycleState {
  if (!canTransitionTransactionState(from, to)) {
    throw new Error(`Invalid transaction lifecycle transition: ${from} -> ${to}`);
  }
  return to;
}

export function canTransitionPaymentState(
  from: PaymentLifecycleState,
  to: PaymentLifecycleState,
): boolean {
  if (from === to) return true;
  return VALID_PAYMENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function transitionPaymentState(
  from: PaymentLifecycleState,
  to: PaymentLifecycleState,
): PaymentLifecycleState {
  if (!canTransitionPaymentState(from, to)) {
    throw new Error(`Invalid payment lifecycle transition: ${from} -> ${to}`);
  }
  return to;
}

export interface RetailFriendlyStatus {
  label: string;
  tone: 'success' | 'info' | 'warning' | 'danger';
  needsManagerAttention: boolean;
}

export function getRetailFriendlyTransactionStatus(
  state: TransactionLifecycleState,
  hasInternet: boolean,
): RetailFriendlyStatus {
  switch (state) {
    case 'SERVER_CONFIRMED':
      return { label: 'Successfully synchronized', tone: 'success', needsManagerAttention: false };
    case 'SYNCING':
      return { label: 'Sending to server', tone: 'info', needsManagerAttention: false };
    case 'ACKNOWLEDGEMENT_UNCERTAIN':
      return {
        label: 'Checking server confirmation',
        tone: 'warning',
        needsManagerAttention: true,
      };
    case 'CONFLICT':
    case 'FAILED_PERMANENT':
      return { label: 'Needs manager attention', tone: 'danger', needsManagerAttention: true };
    case 'FAILED_RETRYABLE':
      return {
        label: hasInternet ? 'Saved on this device (retrying)' : 'Waiting for internet',
        tone: 'warning',
        needsManagerAttention: false,
      };
    case 'LOCALLY_SAVED':
    case 'PENDING_SYNC':
      return {
        label: hasInternet ? 'Saved on this device' : 'Waiting for internet',
        tone: 'info',
        needsManagerAttention: false,
      };
    case 'DRAFT':
    default:
      return { label: 'Draft', tone: 'info', needsManagerAttention: false };
  }
}
