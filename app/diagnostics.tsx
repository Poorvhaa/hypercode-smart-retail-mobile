import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import {
  collectRedactedDiagnostics,
  type RedactedDiagnosticsSnapshot,
} from '@/features/diagnostics/diagnostics.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

export default function DiagnosticsScreen() {
  const locale = useAppStore((s) => s.locale);
  const role = useAppStore((s) => s.role);
  const perms = getPermissions(role);

  const [snapshot, setSnapshot] = useState<RedactedDiagnosticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const data = await collectRedactedDiagnostics();
      setSnapshot(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleExport = async () => {
    if (!snapshot) return;
    try {
      await Share.share({
        title: 'HyperCode POS Redacted Diagnostics',
        message: JSON.stringify(snapshot, null, 2),
      });
    } catch (err) {
      Alert.alert('Export Failed', err instanceof Error ? err.message : 'Unable to share.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'diagnostics')}
        subtitle="Redacted support snapshot (no secrets/tokens)"
        showBack
      />
      <ScrollView contentContainerStyle={styles.content}>
        {!perms.canViewDiagnostics ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              Diagnostics export is restricted to OWNER or MANAGER roles.
            </Text>
          </View>
        ) : loading ? (
          <ActivityIndicator color={COLORS.primary} />
        ) : snapshot ? (
          <>
            <View style={styles.card}>
              <Text style={styles.title}>Application & Environment</Text>
              <Text style={styles.meta}>
                Version: {snapshot.appVersion} (Android Build {snapshot.androidVersionCode})
              </Text>
              <Text style={styles.meta}>Environment: {snapshot.environment}</Text>
              <Text style={styles.meta}>
                Internet: {snapshot.hasInternet ? 'Connected' : 'Offline'} • Backend:{' '}
                {snapshot.backendReachable ? 'Reachable' : 'Unreachable'}
              </Text>
              <Text style={styles.meta}>SQLite Schema Version: v{snapshot.schemaVersion}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.title}>Tenant & Sync State</Text>
              <Text style={styles.meta}>
                Store: {snapshot.storeName || snapshot.storeId || 'None'}
              </Text>
              <Text style={styles.meta}>Device ID: {snapshot.deviceId || '-'}</Text>
              <Text style={styles.meta}>
                Last Catalogue Sync: {snapshot.lastCatalogueSyncedAt || 'Never'}
              </Text>
              <Text style={styles.meta}>
                Last Outbox Sync: {snapshot.lastOutboxSyncedAt || 'Never'}
              </Text>
              <Text style={styles.meta}>
                Pending Outbox: {snapshot.pendingOutboxCount} • Failed/Conflict:{' '}
                {snapshot.failedOrConflictOutboxCount}
              </Text>
              <Text style={styles.meta}>
                Printer: {snapshot.printerConfigured ? `${snapshot.printerName} (${snapshot.printerPaperWidth}mm)` : 'Not configured'}
              </Text>
            </View>

            <View style={styles.infoBox}>
              <Text style={styles.title}>Customer Support Instructions</Text>
              <Text style={styles.meta}>
                1. Never uninstall the app while Pending Outbox &gt; 0.{'\n'}
                2. Export this redacted snapshot and share it with HyperCode IT Support (www.hypercodeit.com).{'\n'}
                3. Tokens, passwords, and payment secrets are automatically excluded.
              </Text>
            </View>

            <Pressable onPress={() => void handleExport()} style={styles.btn}>
              <Text style={styles.btnText}>Share Redacted Diagnostics</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  warnBanner: { backgroundColor: COLORS.warningSoft, padding: SPACING.md, borderRadius: RADII.md },
  warnText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 5,
  },
  infoBox: { backgroundColor: COLORS.infoSoft, padding: SPACING.lg, borderRadius: RADII.lg, gap: 5 },
  title: { fontSize: 15, fontWeight: '800', color: COLORS.primary },
  meta: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19 },
  btn: {
    height: 48,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: COLORS.white, fontWeight: '800', fontSize: 15 },
});
