import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import { t } from '@/i18n';
import {
  listOutboxItems,
  recoverInterruptedSyncItems,
  updateOutboxStatus,
} from '@/repositories/outbox.repository';
import { createStoreApiClient } from '@/services/api/retail-api';
import { useAppStore } from '@/store/app-store';
import { OfflineSyncEngine } from '@/sync/sync-engine';
import type { OutboxRecord } from '@/types/retail';

export default function SyncCenterScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const setAuthExpired = useAppStore((s) => s.setAuthExpired);
  const setSyncStats = useAppStore((s) => s.setSyncStats);

  const [items, setItems] = useState<OutboxRecord[]>([]);
  const [running, setRunning] = useState(false);
  const [selectedItem, setSelectedItem] = useState<OutboxRecord | null>(null);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);

  const loadOutbox = useCallback(async () => {
    const list = await listOutboxItems(companyId, storeId);
    setItems(list);
    setSyncStats({
      pendingCount: list.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING').length,
      failedOrConflictCount: list.filter((i) => i.status === 'FAILED' || i.status === 'CONFLICT')
        .length,
    });
  }, [companyId, setSyncStats, storeId]);

  useEffect(() => {
    void loadOutbox();
  }, [loadOutbox]);

  const handleManualSync = async () => {
    if (isDemo) {
      Alert.alert(
        'Demo Mode Isolation',
        'Demo transactions are permanently isolated from real backend servers and will never sync to staging or production.',
      );
      return;
    }

    if (!hasInternet || !backendReachable) {
      Alert.alert(
        'Cannot Sync Now',
        'Backend server is currently unreachable. Your transactions remain safely persisted in the local SQLite outbox.',
      );
      return;
    }

    setRunning(true);
    setSyncStats({ syncInProgress: true });
    try {
      const engine = new OfflineSyncEngine(createStoreApiClient());
      const summary = await engine.runSyncCycle(companyId, storeId);
      if (summary.syncedCount > 0) {
        setSyncStats({ lastSyncedAt: new Date().toISOString() });
      }
      if (summary.authExpired) {
        setAuthExpired(true);
      }
      await loadOutbox();
      Alert.alert(
        'Sync Complete',
        `Synced: ${summary.syncedCount}, Failed: ${summary.failedCount}, Conflicts: ${summary.conflictCount}`,
      );
    } finally {
      setRunning(false);
      setSyncStats({ syncInProgress: false });
    }
  };

  const handleRecoverInterrupted = async () => {
    const recovered = await recoverInterruptedSyncItems(companyId, storeId);
    await loadOutbox();
    Alert.alert('Recovery Complete', `Recovered ${recovered} interrupted item(s) back to PENDING.`);
  };

  const handleRetrySingle = async (item: OutboxRecord) => {
    await updateOutboxStatus(item.id, 'PENDING', { nextRetryAt: null });
    setSelectedItem(null);
    await loadOutbox();
    await handleManualSync();
  };

  const pending = items.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING');
  const synced = items.filter((i) => i.status === 'SYNCED');
  const failed = items.filter((i) => i.status === 'FAILED');
  const conflicts = items.filter((i) => i.status === 'CONFLICT');

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title={t(locale, 'syncCenter')} subtitle="Durable SQLite Outbox" showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summaryCard}>
          <Text style={styles.meta}>
            Connection:{' '}
            {isDemo
              ? 'Isolated Demo Sandbox'
              : hasInternet && backendReachable
                ? 'Online & Reachable'
                : hasInternet
                  ? 'Internet Only (Backend Unreachable)'
                  : 'Offline'}
          </Text>
          <Text style={styles.meta}>
            Last Synced: {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : 'Never'}
          </Text>
          <Text style={styles.counts}>
            Pending: {pending.length} • Synced: {synced.length} • Failed: {failed.length} • Conflicts:{' '}
            {conflicts.length}
          </Text>
          <View style={styles.btnRow}>
            <Pressable
              onPress={() => void handleManualSync()}
              disabled={running}
              style={styles.primaryBtn}
            >
              <Text style={styles.btnText}>
                {running ? t(locale, 'syncInProgress') : t(locale, 'syncNow')}
              </Text>
            </Pressable>
            <Pressable onPress={() => void handleRecoverInterrupted()} style={styles.secondaryBtn}>
              <Text style={styles.secText}>{t(locale, 'recoverStuck')}</Text>
            </Pressable>
          </View>
        </View>

        {items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.meta}>No outbox transactions recorded for this store.</Text>
          </View>
        ) : (
          items.map((item) => {
            const retryEligible = item.status === 'PENDING' || item.status === 'FAILED';
            return (
              <Pressable
                key={item.id}
                onPress={() => setSelectedItem(item)}
                style={styles.itemCard}
              >
                <View style={styles.row}>
                  <Text style={styles.ref}>{item.referenceNumber}</Text>
                  <Text
                    style={[
                      styles.status,
                      item.status === 'CONFLICT' && { color: COLORS.danger },
                      item.status === 'SYNCED' && { color: COLORS.accent },
                    ]}
                  >
                    {item.status}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  {item.type} • ₹{item.amount.toFixed(2)} • Attempts: {item.attemptCount} •{' '}
                  {retryEligible ? 'Retry Eligible' : 'Locked'}
                </Text>
                <Text style={styles.meta}>{new Date(item.createdAt).toLocaleString()}</Text>
                {item.lastError ? <Text style={styles.err}>Reason: {item.lastError}</Text> : null}
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedItem)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedItem ? (
              <>
                <Text style={styles.modalTitle}>{selectedItem.referenceNumber}</Text>
                <Text style={styles.meta}>Status: {selectedItem.status}</Text>
                <Text style={styles.meta}>Amount: ₹{selectedItem.amount.toFixed(2)}</Text>
                <Text style={styles.meta}>Attempts: {selectedItem.attemptCount}</Text>
                {selectedItem.lastError ? (
                  <Text style={styles.err}>Failure / Conflict: {selectedItem.lastError}</Text>
                ) : null}
                {perms.canViewDiagnostics ? (
                  <Text style={styles.diag}>
                    TxID: {selectedItem.clientTransactionId}
                    {'\n'}Idempotency: {selectedItem.idempotencyKey}
                  </Text>
                ) : null}
                <View style={styles.btnRow}>
                  {(selectedItem.status === 'FAILED' || selectedItem.status === 'CONFLICT') &&
                  perms.canProcessRefunds ? (
                    <Pressable
                      onPress={() => void handleRetrySingle(selectedItem)}
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.btnText}>Retry / Reconcile</Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={() => setSelectedItem(null)} style={styles.secondaryBtn}>
                    <Text style={styles.secText}>Close</Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  summaryCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.xs,
  },
  counts: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary, marginTop: 4 },
  btnRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  primaryBtn: {
    flex: 1,
    height: 44,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    height: 44,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: COLORS.white, fontWeight: '800', fontSize: 13 },
  secText: { color: COLORS.primary, fontWeight: '800', fontSize: 13 },
  empty: { padding: SPACING.xl, alignItems: 'center' },
  itemCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  ref: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  status: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  meta: { fontSize: 12, color: COLORS.textSecondary },
  err: { fontSize: 12, color: COLORS.danger, marginTop: 2 },
  diag: {
    fontSize: 11,
    color: COLORS.textMuted,
    backgroundColor: COLORS.background,
    padding: SPACING.sm,
    borderRadius: RADII.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: COLORS.primary },
});
