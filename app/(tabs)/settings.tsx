import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions, logoutCurrentSession } from '@/features/auth/auth.service';
import { t, type SupportedLocale } from '@/i18n';
import { countPendingOutboxItems } from '@/repositories/outbox.repository';
import { saveLocaleSelection } from '@/security/secure-storage';
import { useAppStore } from '@/store/app-store';

export default function SettingsScreen() {
  const router = useRouter();
  const locale = useAppStore((s) => s.locale);
  const setLocale = useAppStore((s) => s.setLocale);
  const environment = useAppStore((s) => s.environment);
  const apiUrl = useAppStore((s) => s.apiUrl);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId);
  const companyName = useAppStore((s) => s.companyName);
  const storeId = useAppStore((s) => s.storeId);
  const storeName = useAppStore((s) => s.storeName);
  const hasInternet = useAppStore((s) => s.hasInternet);
  const setSession = useAppStore((s) => s.setSession);
  const setTenant = useAppStore((s) => s.setTenant);
  const role = useAppStore((s) => s.role);
  const perms = getPermissions(role);

  const handleSelectLanguage = async (nextLocale: SupportedLocale) => {
    setLocale(nextLocale);
    await saveLocaleSelection(nextLocale);
  };

  const handleLogout = async () => {
    if (companyId && storeId) {
      const pending = await countPendingOutboxItems(companyId, storeId);
      if (pending > 0) {
        Alert.alert(
          'Pending Transactions Preserved',
          `You have ${pending} unsynchronized transaction(s) in this store. Signing out will keep them safely stored in SQLite for future sync. Continue?`,
          [
            { text: t(locale, 'cancel'), style: 'cancel' },
            {
              text: t(locale, 'signOut'),
              style: 'destructive',
              onPress: async () => {
                await logoutCurrentSession(session, hasInternet);
                setSession(null);
                setTenant(null, null);
                router.replace('/login');
              },
            },
          ],
        );
        return;
      }
    }

    await logoutCurrentSession(session, hasInternet);
    setSession(null);
    setTenant(null, null);
    router.replace('/login');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title={t(locale, 'settings')} subtitle="Language, tenant & environment" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.label}>{t(locale, 'language')} / भाषा / ભાષા</Text>
          <View style={styles.row}>
            {(
              [
                { code: 'en', label: 'English' },
                { code: 'hi', label: 'हिन्दी' },
                { code: 'gu', label: 'ગુજરાતી' },
              ] as { code: SupportedLocale; label: string }[]
            ).map((l) => (
              <Pressable
                key={l.code}
                onPress={() => void handleSelectLanguage(l.code)}
                style={[styles.langBtn, locale === l.code && styles.langBtnActive]}
              >
                <Text style={[styles.langText, locale === l.code && styles.langTextActive]}>
                  {l.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Session & Environment</Text>
          <Text style={styles.info}>Environment: {environment}</Text>
          <Text style={styles.info}>User: {session?.user?.email || 'Not signed in'}</Text>
          <Text style={styles.info}>Company: {companyName || companyId || '-'}</Text>
          <Text style={styles.info}>Store: {storeName || storeId || '-'}</Text>
          <Text style={styles.info}>Device ID: {session?.deviceId || '-'}</Text>
          <Text style={styles.info}>API Base URL: {apiUrl}</Text>
        </View>

        <Pressable onPress={() => router.push('/printer-settings')} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>{t(locale, 'printerSettings')}</Text>
        </Pressable>

        {perms.canViewDiagnostics ? (
          <Pressable onPress={() => router.push('/diagnostics')} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>{t(locale, 'diagnostics')}</Text>
          </Pressable>
        ) : null}

        {perms.canManageStaff ? (
          <Pressable onPress={() => router.push('/staff')} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>{t(locale, 'staffManagement')}</Text>
          </Pressable>
        ) : null}

        <Pressable onPress={() => router.push('/company-select')} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>{t(locale, 'switchStore')}</Text>
        </Pressable>

        <Pressable onPress={() => void handleLogout()} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>{t(locale, 'signOut')}</Text>
        </Pressable>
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
    gap: SPACING.sm,
  },
  label: { fontSize: 14, fontWeight: '800', color: COLORS.textPrimary },
  row: { flexDirection: 'row', gap: SPACING.sm },
  langBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  langBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  langText: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary },
  langTextActive: { color: COLORS.white },
  info: { fontSize: 13, color: COLORS.textSecondary },
  secondaryBtn: {
    height: 48,
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: COLORS.primary, fontWeight: '800', fontSize: 14 },
  logoutBtn: {
    height: 48,
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutText: { color: COLORS.danger, fontWeight: '800', fontSize: 14 },
});
