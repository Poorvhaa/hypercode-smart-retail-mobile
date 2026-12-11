import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { runMobileMigrations } from '@/database/migrations/runner';
import { recoverInterruptedSyncItems } from '@/repositories/outbox.repository';
import { useAppStore } from '@/store/app-store';

export default function OfflineRecoveryScreen() {
  const router = useRouter();
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const [log, setLog] = useState<string>('Ready for diagnostics.');

  const handleRunRecovery = async () => {
    try {
      const applied = await runMobileMigrations();
      const recovered = await recoverInterruptedSyncItems(companyId, storeId);
      setLog(`Migrations applied: [${applied.join(', ') || 'none'}]. Interrupted outbox items recovered: ${recovered}.`);
      Alert.alert('Recovery Complete', 'Local SQLite database and outbox state verified.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Recovery error';
      setLog(`Recovery failed: ${msg}`);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Offline Recovery" subtitle="Crash & migration diagnostics" showBack />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>Local Continuity Recovery</Text>
          <Text style={styles.body}>{log}</Text>
          <Pressable onPress={() => void handleRunRecovery()} style={styles.primaryBtn}>
            <Text style={styles.btnText}>Verify Migrations & Recover Outbox</Text>
          </Pressable>
          <Pressable onPress={() => router.replace('/(tabs)')} style={styles.secondaryBtn}>
            <Text style={styles.secText}>Return to Dashboard</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md,
  },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.primary },
  body: { fontSize: 13, color: COLORS.textSecondary },
  primaryBtn: {
    height: 46,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    height: 46,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: COLORS.white, fontWeight: '800' },
  secText: { color: COLORS.primary, fontWeight: '800' },
});
