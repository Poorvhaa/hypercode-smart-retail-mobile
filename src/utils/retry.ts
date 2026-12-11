export type RetryClassification = 'RETRYABLE' | 'PERMANENT_FAILURE' | 'CONFLICT' | 'AUTH_EXPIRED';

export function classifySyncError(statusCode?: number, errorCode?: string): RetryClassification {
  if (statusCode === 401) return 'AUTH_EXPIRED';
  if (statusCode === 409 || errorCode === 'CONFLICT') return 'CONFLICT';
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500 && statusCode !== 408 && statusCode !== 429) {
    return 'PERMANENT_FAILURE';
  }
  return 'RETRYABLE';
}

export function calculateBackoffWithJitterMs(
  attemptCount: number,
  baseMs = 2000,
  maxMs = 300000,
  randomFn: () => number = Math.random,
): number {
  const exponent = Math.max(0, attemptCount - 1);
  const exponential = Math.min(maxMs, baseMs * Math.pow(2, exponent));
  const jitter = Math.floor(exponential * 0.25 * randomFn());
  return Math.min(maxMs, exponential + jitter);
}
