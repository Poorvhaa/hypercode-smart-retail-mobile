import type { AppEnvironment } from '@/types/retail';

const rawEnv = (process.env.EXPO_PUBLIC_APP_ENV || 'DEMO').toUpperCase();
const defaultEnvironment: AppEnvironment =
  rawEnv === 'STAGING' ? 'STAGING' : rawEnv === 'PRODUCTION' ? 'PRODUCTION' : 'DEMO';

export const APP_CONFIG = {
  defaultEnvironment,
  productionEnabled: process.env.EXPO_PUBLIC_PRODUCTION_ENABLED === 'true',
  allowRealOfflineSales: process.env.EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES === 'true',
  apiUrl: process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3001/api/v1',
  stagingApiUrl: process.env.EXPO_PUBLIC_STAGING_API_URL || process.env.EXPO_PUBLIC_API_URL || '',
  productionApiUrl: process.env.EXPO_PUBLIC_PRODUCTION_API_URL || '',
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
  apiTimeoutMs: Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS || 15000),
  offlineAuthMaxHours: Number(process.env.EXPO_PUBLIC_OFFLINE_AUTH_MAX_HOURS || 24),
  healthCheckIntervalMs: 30000,
} as const;

export interface EnvironmentValidationResult {
  valid: boolean;
  environment: AppEnvironment;
  apiUrl: string;
  dbName: string;
  errorCode?: 'PRODUCTION_DISABLED' | 'MISSING_API_URL' | 'INVALID_API_URL';
  errorMessage?: string;
}

export function getDatabaseNameForEnvironment(env: AppEnvironment): string {
  switch (env) {
    case 'PRODUCTION':
      return 'hypercode_pos_production.db';
    case 'STAGING':
      return 'hypercode_pos_staging.db';
    case 'DEMO':
    default:
      return 'hypercode_pos_demo.db';
  }
}

export function validateEnvironmentConfig(
  env: AppEnvironment,
  customApiUrl?: string,
): EnvironmentValidationResult {
  const dbName = getDatabaseNameForEnvironment(env);

  if (env === 'DEMO') {
    return {
      valid: true,
      environment: 'DEMO',
      apiUrl: 'demo://isolated-local-sandbox',
      dbName,
    };
  }

  if (env === 'PRODUCTION' && !APP_CONFIG.productionEnabled) {
    return {
      valid: false,
      environment: 'PRODUCTION',
      apiUrl: customApiUrl || APP_CONFIG.productionApiUrl,
      dbName,
      errorCode: 'PRODUCTION_DISABLED',
      errorMessage:
        'Production mode is disabled until backend migrations and offline guarantees are formally approved.',
    };
  }

  const targetUrl = (
    customApiUrl ||
    (env === 'PRODUCTION' ? APP_CONFIG.productionApiUrl : APP_CONFIG.stagingApiUrl || APP_CONFIG.apiUrl)
  ).trim();

  if (!targetUrl) {
    return {
      valid: false,
      environment: env,
      apiUrl: '',
      dbName,
      errorCode: 'MISSING_API_URL',
      errorMessage: `API base URL is not configured for ${env} environment.`,
    };
  }

  if (!/^https?:\/\/.+/i.test(targetUrl)) {
    return {
      valid: false,
      environment: env,
      apiUrl: targetUrl,
      dbName,
      errorCode: 'INVALID_API_URL',
      errorMessage: `Invalid API base URL "${targetUrl}" for ${env} environment.`,
    };
  }

  return {
    valid: true,
    environment: env,
    apiUrl: targetUrl.replace(/\/+$/, ''),
    dbName,
  };
}

export function getHealthUrl(apiUrl: string = APP_CONFIG.apiUrl): string {
  const normalized = apiUrl.replace(/\/+$/, '');
  const root = normalized.replace(/\/api\/v1$/i, '');
  return `${root}/health`;
}
