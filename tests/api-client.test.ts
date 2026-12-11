import { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';

describe('RetailApiClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends Authorization, X-Company-Id, X-Store-Id, and Idempotency-Key headers', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, data: { id: 'sale-1' } }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const client = new RetailApiClient({
      getBaseUrl: () => 'https://staging-api.example.com/api/v1',
      getAccessToken: () => 'access-123',
      getRefreshToken: () => 'refresh-123',
      getCompanyId: () => 'comp-001',
      getStoreId: () => 'store-001',
      onTokensRotated: async () => undefined,
      onUnauthorized: async () => undefined,
    });

    await client.request('/sales/complete', {
      method: 'POST',
      idempotencyKey: 'idem-uuid-1',
      body: { amount: 100 },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://staging-api.example.com/api/v1/sales/complete');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer access-123');
    expect(headers['X-Company-Id']).toBe('comp-001');
    expect(headers['X-Store-Id']).toBe('store-001');
    expect(headers['Idempotency-Key']).toBe('idem-uuid-1');
  });

  it('coalesces concurrent 401 token refreshes into a single /auth/refresh call', async () => {
    let token = 'expired-token';
    let refreshCalls = 0;

    const fetchMock = jest.fn().mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              success: true,
              data: { accessToken: 'new-access', refreshToken: 'new-refresh' },
            }),
        };
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      if (auth === 'Bearer expired-token') {
        return { ok: false, status: 401, text: async () => JSON.stringify({ message: 'Expired' }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ success: true, data: [] }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const client = new RetailApiClient({
      getBaseUrl: () => 'https://staging-api.example.com/api/v1',
      getAccessToken: () => token,
      getRefreshToken: () => 'refresh-123',
      getCompanyId: () => 'comp-001',
      getStoreId: () => 'store-001',
      onTokensRotated: async (t) => {
        token = t.accessToken;
      },
      onUnauthorized: async () => undefined,
    });

    await Promise.all([client.request('/products'), client.request('/company/stores')]);
    expect(refreshCalls).toBe(1);
    expect(token).toBe('new-access');
  });

  it('does not auto-retry non-idempotent POST writes on 500 error', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => JSON.stringify({ message: 'Server error' }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const client = new RetailApiClient({
      getBaseUrl: () => 'https://staging-api.example.com/api/v1',
      getAccessToken: () => 'access-123',
      getRefreshToken: () => null,
      getCompanyId: () => 'comp-001',
      getStoreId: () => 'store-001',
      onTokensRotated: async () => undefined,
      onUnauthorized: async () => undefined,
    });

    await expect(client.request('/sales/complete', { method: 'POST', body: {} })).rejects.toThrow(
      ApiClientError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
