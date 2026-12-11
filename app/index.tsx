import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BrandMark } from '@/components/BrandMark';
import { COLORS, SPACING } from '@/constants/theme';
import { runMobileMigrations } from '@/database/migrations/runner';
import {
  evaluateOfflineAuthorization,
  getOrCreateDeviceId,
  loadEnvironmentSelection,
  loadLocaleSelection,
  loadSecureSession,
  loadTenantSelection,
} from '@/security/secure-storage';
import { useAppStore } from '@/store/app-store';

export default function SplashScreen() {
  const router = useRouter();
  const setEnvironment = useAppStore((s) => s.setEnvironment);
  const setLocale = useAppStore((s) => s.setLocale);
  const setSession = useAppStore((s) => s.setSession);
  const setTenant = useAppStore((s) => s.setTenant);
  const setAuthExpired = useAppStore((s) => s.setAuthExpired);
  const [statusText, setStatusText] = useState('Initializing local environment...');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [{ environment, customApiUrl }, savedLocale] = await Promise.all([
          loadEnvironmentSelection(),
          loadLocaleSelection(),
        ]);
        if (!mounted) return;
        setEnvironment(environment, customApiUrl);
        setLocale(savedLocale);

        setStatusText(`Initializing ${environment} local database...`);
        await runMobileMigrations();
        if (!mounted) return;
        setStatusText('Verifying device session...');

        const [deviceId, session, tenant] = await Promise.all([
          getOrCreateDeviceId(),
          loadSecureSession(),
          loadTenantSelection(),
        ]);

        if (!mounted) return;
        if (!session) {
          router.replace('/login');
          return;
        }

        // Prevent cross-environment session leakage
        if (session.environment && session.environment !== environment) {
          setEnvironment(session.environment, customApiUrl);
          await runMobileMigrations();
        }

        const offlineCheck = evaluateOfflineAuthorization(session, deviceId);
        if (!offlineCheck.allowed) {
          setAuthExpired(true);
          router.replace('/login');
          return;
        }

        setSession(session);
        if (tenant.companyId && tenant.storeId) {
          setTenant(tenant.companyId, tenant.storeId);
          router.replace('/(tabs)');
        } else if (tenant.companyId) {
          setTenant(tenant.companyId, null);
          router.replace('/store-select');
        } else {
          router.replace('/company-select');
        }
      } catch {
        if (mounted) {
          router.replace('/offline-recovery');
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, [router, setAuthExpired, setEnvironment, setLocale, setSession, setTenant]);

  return (
    <View style={styles.container}>
      <BrandMark />
      <ActivityIndicator size="large" color={COLORS.primary} style={styles.spinner} />
      <Text style={styles.status}>{statusText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  spinner: {
    marginTop: SPACING.xxl,
  },
  status: {
    marginTop: SPACING.md,
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
});
