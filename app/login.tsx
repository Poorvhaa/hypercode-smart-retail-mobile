import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/BrandMark';
import { APP_CONFIG, validateEnvironmentConfig } from '@/constants/config';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { runMobileMigrations } from '@/database/migrations/runner';
import {
  createIsolatedDemoSession,
  loginWithEmailPassword,
} from '@/features/auth/auth.service';
import { t } from '@/i18n';
import { ApiClientError } from '@/services/api/errors';
import { useAppStore } from '@/store/app-store';
import type { AppEnvironment } from '@/types/retail';

export default function LoginScreen() {
  const router = useRouter();
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const apiUrl = useAppStore((s) => s.apiUrl);
  const hasInternet = useAppStore((s) => s.hasInternet);
  const setEnvironment = useAppStore((s) => s.setEnvironment);
  const setSession = useAppStore((s) => s.setSession);
  const setTenant = useAppStore((s) => s.setTenant);

  const [selectedEnv, setSelectedEnv] = useState<AppEnvironment>(
    environment === 'PRODUCTION' && !APP_CONFIG.productionEnabled ? 'STAGING' : environment,
  );
  const [stagingUrl, setStagingUrl] = useState(
    apiUrl && !apiUrl.startsWith('demo://') ? apiUrl : APP_CONFIG.stagingApiUrl || APP_CONFIG.apiUrl,
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const handleSelectEnv = (env: AppEnvironment) => {
    if (env === 'PRODUCTION' && !APP_CONFIG.productionEnabled) {
      Alert.alert(
        'Production Locked',
        'Production mode is disabled until backend migrations (011-024) and offline guarantees are formally approved.',
      );
      return;
    }
    setErrorBanner(null);
    setSelectedEnv(env);
    setEnvironment(env, env === 'STAGING' ? stagingUrl : undefined);
  };

  const handleLogin = async () => {
    setErrorBanner(null);
    if (selectedEnv === 'DEMO') {
      await handleDemoLogin();
      return;
    }

    const validation = validateEnvironmentConfig(selectedEnv, stagingUrl);
    if (!validation.valid) {
      setErrorBanner(validation.errorMessage || 'Invalid environment configuration.');
      return;
    }

    if (!email.trim() || !password) {
      setErrorBanner(t(locale, 'enterCredentials'));
      return;
    }
    if (!hasInternet) {
      setErrorBanner(t(locale, 'internetRequiredLogin'));
      return;
    }

    setLoading(true);
    try {
      setEnvironment(selectedEnv, stagingUrl);
      const session = await loginWithEmailPassword({
        email,
        password,
        environment: selectedEnv,
        customApiUrl: stagingUrl,
      });
      await runMobileMigrations();
      setSession(session);
      setTenant(null, null);
      router.replace('/company-select');
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'MISSING_CONFIG' || err.code === 'INVALID_API_URL') {
          setErrorBanner(`Configuration Error: ${err.message}`);
        } else if (err.isNetworkError || err.isTimeout) {
          setErrorBanner(`Network Error: Unable to reach ${stagingUrl}. Check server URL and network.`);
        } else if (err.statusCode === 401 || err.statusCode === 403) {
          setErrorBanner('Authentication Error: Invalid email, password, or inactive account.');
        } else if (err.statusCode >= 500) {
          setErrorBanner(`Server Error (${err.statusCode}): ${err.message}`);
        } else {
          setErrorBanner(err.message);
        }
      } else {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to reach authentication server.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setErrorBanner(null);
    setLoading(true);
    try {
      setEnvironment('DEMO');
      const demoSession = await createIsolatedDemoSession();
      await runMobileMigrations();
      setSession(demoSession);
      setTenant(null, null);
      router.replace('/company-select');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <BrandMark />

          <View style={styles.envCard}>
            <Text style={styles.envLabel}>{t(locale, 'environmentLabel')}</Text>
            <View style={styles.envRow}>
              {(['DEMO', 'STAGING', 'PRODUCTION'] as AppEnvironment[]).map((env) => {
                const locked = env === 'PRODUCTION' && !APP_CONFIG.productionEnabled;
                const active = selectedEnv === env;
                return (
                  <Pressable
                    key={env}
                    onPress={() => handleSelectEnv(env)}
                    style={[
                      styles.envChip,
                      active && styles.envChipActive,
                      locked && styles.envChipLocked,
                    ]}
                  >
                    <Text
                      style={[
                        styles.envChipText,
                        active && styles.envChipTextActive,
                        locked && styles.envChipTextLocked,
                      ]}
                    >
                      {env}
                      {locked ? ' 🔒' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {selectedEnv === 'STAGING' ? (
              <View style={styles.urlBox}>
                <Text style={styles.label}>Staging API Base URL</Text>
                <TextInput
                  value={stagingUrl}
                  onChangeText={setStagingUrl}
                  placeholder="http://10.0.2.2:3001/api/v1"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.input}
                />
              </View>
            ) : (
              <Text style={styles.envHint}>
                DEMO mode uses an isolated SQLite database and cannot contact real APIs.
              </Text>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.heading}>{t(locale, 'loginTitle')}</Text>

            {errorBanner ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorBanner}</Text>
              </View>
            ) : null}

            {selectedEnv !== 'DEMO' ? (
              <>
                <Text style={styles.label}>{t(locale, 'emailLabel')}</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="cashier@yourstore.in"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                />
                <Text style={styles.label}>{t(locale, 'passwordLabel')}</Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  secureTextEntry
                  style={styles.input}
                />
                <Pressable
                  onPress={() => void handleLogin()}
                  disabled={loading}
                  style={[styles.primaryBtn, loading && styles.disabledBtn]}
                >
                  <Text style={styles.primaryBtnText}>
                    {loading ? 'Signing In...' : t(locale, 'signIn')}
                  </Text>
                </Pressable>
              </>
            ) : null}

            <Pressable
              onPress={() => void handleDemoLogin()}
              disabled={loading}
              style={selectedEnv === 'DEMO' ? styles.primaryBtn : styles.secondaryBtn}
            >
              <Text style={selectedEnv === 'DEMO' ? styles.primaryBtnText : styles.secondaryBtnText}>
                {t(locale, 'enterDemoMode')}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  flex: { flex: 1 },
  container: { flexGrow: 1, justifyContent: 'center', padding: SPACING.xl, gap: SPACING.lg },
  envCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  envLabel: { fontSize: 12, fontWeight: '800', color: COLORS.textSecondary, textTransform: 'uppercase' },
  envRow: { flexDirection: 'row', gap: SPACING.sm },
  envChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  envChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  envChipLocked: { opacity: 0.55 },
  envChipText: { fontSize: 12, fontWeight: '800', color: COLORS.textPrimary },
  envChipTextActive: { color: COLORS.white },
  envChipTextLocked: { color: COLORS.textMuted },
  envHint: { fontSize: 12, color: COLORS.accent, fontWeight: '600' },
  urlBox: { gap: 4, marginTop: 4 },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.xl,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  heading: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary, marginBottom: SPACING.xs },
  errorBox: {
    backgroundColor: COLORS.dangerSoft,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary, marginTop: SPACING.xs },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: 15,
    backgroundColor: COLORS.background,
    color: COLORS.textPrimary,
  },
  primaryBtn: {
    height: 50,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.sm,
  },
  disabledBtn: { opacity: 0.6 },
  primaryBtnText: { color: COLORS.white, fontSize: 16, fontWeight: '800' },
  secondaryBtn: {
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
  },
  secondaryBtnText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },
});
