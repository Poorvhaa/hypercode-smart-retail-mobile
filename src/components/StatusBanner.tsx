import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';
import type { SystemHealthStatus } from '@/sync/network-monitor';

const STATUS_STYLE: Record<
  SystemHealthStatus,
  { bg: string; fg: string; key: string }
> = {
  ONLINE_SYNCED: { bg: COLORS.accentSoft, fg: COLORS.accent, key: 'online' },
  NO_INTERNET: { bg: COLORS.warningSoft, fg: COLORS.warning, key: 'noInternet' },
  BACKEND_UNREACHABLE: { bg: COLORS.warningSoft, fg: COLORS.warning, key: 'backendUnreachable' },
  AUTH_EXPIRED: { bg: COLORS.dangerSoft, fg: COLORS.danger, key: 'authExpired' },
  SYNC_IN_PROGRESS: { bg: COLORS.infoSoft, fg: COLORS.info, key: 'syncInProgress' },
  PENDING_SYNC: { bg: COLORS.primarySoft, fg: COLORS.primary, key: 'pendingSync' },
  SYNC_FAILED: { bg: COLORS.dangerSoft, fg: COLORS.danger, key: 'syncFailed' },
};

export function StatusBanner() {
  const router = useRouter();
  const locale = useAppStore((s) => s.locale);
  const pendingCount = useAppStore((s) => s.pendingCount);
  const status = useAppStore((s) => s.getSystemStatus());
  const cfg = STATUS_STYLE[status];

  return (
    <Pressable
      onPress={() => router.push('/sync-center')}
      style={[styles.banner, { backgroundColor: cfg.bg }]}
      accessibilityRole="button"
    >
      <View style={styles.left}>
        <View style={[styles.dot, { backgroundColor: cfg.fg }]} />
        <Text style={[styles.label, { color: cfg.fg }]}>
          {t(locale, cfg.key)}
          {pendingCount > 0 ? ` (${pendingCount})` : ''}
        </Text>
      </View>
      <Text style={[styles.action, { color: cfg.fg }]}>{t(locale, 'offlineBannerAction')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    marginBottom: SPACING.md,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: RADII.full,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  action: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
    marginLeft: SPACING.sm,
  },
});
