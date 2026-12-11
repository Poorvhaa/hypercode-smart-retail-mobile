import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import {
  fetchTaxComplianceBundle,
  type TaxComplianceBundle,
} from '@/features/tax/tax-compliance.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

export default function TaxComplianceScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  const [bundle, setBundle] = useState<TaxComplianceBundle | null>(null);
  const [loading, setLoading] = useState(false);

  const loadCompliance = useCallback(async () => {
    if (isDemo || !isOnline) return;
    setLoading(true);
    try {
      const data = await fetchTaxComplianceBundle(perms.canManageTax);
      setBundle(data);
    } catch (err) {
      Alert.alert(
        'Compliance Error',
        err instanceof Error ? err.message : 'Unable to fetch tax compliance data.',
      );
    } finally {
      setLoading(false);
    }
  }, [isDemo, isOnline, perms.canManageTax]);

  useEffect(() => {
    void loadCompliance();
  }, [loadCompliance]);

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'taxCompliance')}
        subtitle="/api/v1/tax-compliance/*"
        showBack
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadCompliance()} />
        }
      >
        <View style={styles.noticeBox}>
          <Text style={styles.noticeTitle}>Statutory Filing Boundary</Text>
          <Text style={styles.noticeText}>
            This screen provides GST tax calculation summaries and report preparation status from the backend. Actual statutory GST/ITR portal filing and e-Invoice/e-Way Bill submissions are NOT executed from mobile.
          </Text>
        </View>

        {isDemo || !isOnline ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              {isDemo
                ? 'Live GST profile, ITC, and ITR compliance records require a Staging/Production backend.'
                : t(locale, 'onlineOnlyNotice')}
            </Text>
          </View>
        ) : loading ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: SPACING.xl }} />
        ) : bundle ? (
          <>
            <View style={styles.card}>
              <Text style={styles.title}>Business GST Profile</Text>
              <Text style={styles.meta}>
                Legal Name: {bundle.profile?.legalBusinessName || 'Not configured'}
              </Text>
              <Text style={styles.meta}>
                Scheme: {bundle.profile?.taxpayerScheme || '-'} • State:{' '}
                {bundle.profile?.stateName || '-'} ({bundle.profile?.stateCode || '-'})
              </Text>
              <Text style={styles.meta}>
                Primary GSTIN: {bundle.registrations[0]?.gstin || 'No GSTIN registered'}
              </Text>
            </View>

            {bundle.dashboard ? (
              <View style={styles.card}>
                <Text style={styles.title}>GST Liability & ITC Summary</Text>
                <Text style={styles.meta}>
                  Taxable Sales: ₹{bundle.dashboard.taxableSales.toFixed(2)} • Exempt: ₹
                  {bundle.dashboard.exemptSales.toFixed(2)}
                </Text>
                <Text style={styles.meta}>
                  Output CGST: ₹{bundle.dashboard.outputCgst.toFixed(2)} • SGST: ₹
                  {bundle.dashboard.outputSgst.toFixed(2)} • IGST: ₹
                  {bundle.dashboard.outputIgst.toFixed(2)}
                </Text>
                <Text style={styles.meta}>
                  Confirmed Input ITC: ₹{bundle.dashboard.confirmedEligibleItc.toFixed(2)}
                </Text>
                <Text style={styles.highlight}>
                  Estimated GST Liability: ₹{bundle.dashboard.estimatedGstLiability.toFixed(2)}
                </Text>
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.title}>Configured HSN / SAC Rules ({bundle.rules.length})</Text>
              {bundle.rules.slice(0, 8).map((r) => (
                <Text key={r.id} style={styles.meta}>
                  • {r.codeType} {r.hsnSacCode}: {r.gstRate}% ({r.legalDescription})
                </Text>
              ))}
            </View>

            {bundle.itrHistory.length > 0 ? (
              <View style={styles.card}>
                <Text style={styles.title}>ITR Preparation History</Text>
                {bundle.itrHistory.map((itr, idx) => (
                  <Text key={itr.id || idx} style={styles.meta}>
                    • FY {itr.financialYear} ({itr.requestedForm}) — {itr.status || 'PREPARED'}
                  </Text>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  noticeBox: { backgroundColor: COLORS.infoSoft, padding: SPACING.md, borderRadius: RADII.md, gap: 4 },
  noticeTitle: { fontSize: 13, fontWeight: '800', color: COLORS.primary },
  noticeText: { fontSize: 12, color: COLORS.textSecondary, lineHeight: 18 },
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
  title: { fontSize: 15, fontWeight: '800', color: COLORS.primary },
  meta: { fontSize: 13, color: COLORS.textSecondary },
  highlight: { fontSize: 15, fontWeight: '800', color: COLORS.accent, marginTop: 4 },
});
