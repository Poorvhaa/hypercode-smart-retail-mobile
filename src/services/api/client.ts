import { APP_CONFIG } from '@/constants/config';
import type { ApiResponse, AppEnvironment } from '@/types/retail';
import { ApiClientError } from './errors';

export interface ApiClientConfigProvider {
  getBaseUrl: () => string;
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  getCompanyId: () => string | null;
  getStoreId: () => string | null;
  getEnvironment?: () => AppEnvironment;
  isDemoSession?: () => boolean;
  onTokensRotated: (tokens: { accessToken: string; refreshToken: string; expiresAt?: number }) => Promise<void>;
  onUnauthorized: () => Promise<void>;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  skipAuth?: boolean;
  skipTenantHeaders?: boolean;
}

export class RetailApiClient {
  private refreshInFlight: Promise<string | null> | null = null;

  constructor(private readonly provider: ApiClientConfigProvider) {}

  async request<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const method = options.method ?? 'GET';
    const isIdempotent = method === 'GET' || Boolean(options.idempotencyKey);

    try {
      return await this.executeRequest<T>(path, options, false);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401 && !options.skipAuth) {
        const newToken = await this.refreshAccessTokenLocked();
        if (newToken) {
          return this.executeRequest<T>(path, options, true);
        }
        await this.provider.onUnauthorized();
      }
      // Never auto-retry non-idempotent write operations on network/server failure
      if (!isIdempotent) {
        throw err;
      }
      throw err;
    }
  }

  private async executeRequest<T>(
    path: string,
    options: RequestOptions,
    isRetryAfterRefresh: boolean,
  ): Promise<ApiResponse<T>> {
    if (this.provider.getEnvironment?.() === 'DEMO' || this.provider.isDemoSession?.()) {
      throw new ApiClientError({
        message: 'Demo mode is isolated and cannot communicate with real backend APIs.',
        code: 'DEMO_NETWORK_BLOCKED',
      });
    }

    const rawBaseUrl = this.provider.getBaseUrl().trim();
    if (!rawBaseUrl || !/^https?:\/\/.+/i.test(rawBaseUrl)) {
      throw new ApiClientError({
        message: 'API base URL is missing or invalid for the selected environment.',
        code: 'MISSING_CONFIG',
      });
    }

    const baseUrl = rawBaseUrl.replace(/\/+$/, '');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${baseUrl}${normalizedPath}`;

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    };

    if (!options.skipAuth) {
      const token = this.provider.getAccessToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    if (!options.skipTenantHeaders) {
      const companyId = this.provider.getCompanyId();
      const storeId = this.provider.getStoreId();
      if (companyId) headers['X-Company-Id'] = companyId;
      if (storeId) headers['X-Store-Id'] = storeId;
    }

    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
      headers['X-Idempotency-Key'] = options.idempotencyKey;
    }

    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? APP_CONFIG.apiTimeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        throw new ApiClientError({ message: 'Request cancelled', code: 'REQUEST_CANCELLED' });
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const text = await response.text();
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = { message: text };
      }

      if (!response.ok) {
        throw new ApiClientError({
          message: parsed?.message || `HTTP ${response.status}`,
          statusCode: response.status,
          code: isRetryAfterRefresh && response.status === 401 ? 'AUTH_EXPIRED' : parsed?.code || 'HTTP_ERROR',
          details: parsed,
        });
      }

      if (parsed && typeof parsed === 'object' && 'success' in parsed) {
        return parsed as ApiResponse<T>;
      }
      return { success: true, data: parsed as T };
    } catch (error) {
      if (error instanceof ApiClientError) {
        throw error;
      }
      const isAbort = error instanceof Error && error.name === 'AbortError';
      throw new ApiClientError({
        message: isAbort ? 'Request timed out or cancelled' : error instanceof Error ? error.message : 'Network error',
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        isNetworkError: !isAbort,
        isTimeout: isAbort,
      });
    } finally {
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  private async refreshAccessTokenLocked(): Promise<string | null> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = (async () => {
      const refreshToken = this.provider.getRefreshToken();
      if (!refreshToken) return null;

      try {
        const res = await this.executeRequest<{
          accessToken: string;
          refreshToken: string;
          expiresAt?: number;
        }>('/auth/refresh', {
          method: 'POST',
          body: { refreshToken },
          skipAuth: true,
          skipTenantHeaders: true,
        }, false);

        const data = res.data;
        if (!data?.accessToken || !data?.refreshToken) {
          return null;
        }
        await this.provider.onTokensRotated(data);
        return data.accessToken;
      } catch {
        return null;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }
}
