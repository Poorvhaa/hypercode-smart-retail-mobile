import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { COLORS, RADII, SPACING } from '@/constants/theme';
import { getPermissions } from '@/features/auth/auth.service';
import {
  createStaffMemberOnline,
  listStaffOnline,
  updateStaffStatusOnline,
  type BackendStaffRole,
  type StaffMemberDto,
} from '@/features/staff/staff.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

const ASSIGNABLE_ROLES: BackendStaffRole[] = ['MANAGER', 'CASHIER', 'INVENTORY_CLERK'];

export default function StaffScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const storeId = useAppStore((s) => s.storeId) ?? undefined;
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  const [staff, setStaff] = useState<StaffMemberDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [addVisible, setAddVisible] = useState(false);

  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [newRole, setNewRole] = useState<BackendStaffRole>('CASHIER');
  const [saving, setSaving] = useState(false);

  const loadStaff = useCallback(async () => {
    if (!perms.canManageStaff || isDemo || !isOnline) return;
    setLoading(true);
    try {
      const list = await listStaffOnline(storeId);
      setStaff(list);
    } catch (err) {
      Alert.alert('Staff Error', err instanceof Error ? err.message : 'Unable to load staff.');
    } finally {
      setLoading(false);
    }
  }, [isDemo, isOnline, perms.canManageStaff, storeId]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const handleCreate = async () => {
    setSaving(true);
    try {
      await createStaffMemberOnline({
        email,
        firstName,
        lastName,
        role: newRole,
        storeId,
      });
      setAddVisible(false);
      setEmail('');
      setFirstName('');
      setLastName('');
      await loadStaff();
    } catch (err) {
      Alert.alert('Create Failed', err instanceof Error ? err.message : 'Unable to add staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'staffManagement')}
        subtitle="/api/v1/staff (Online-only)"
        showBack
      />
      <View style={styles.body}>
        {!perms.canManageStaff ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>Staff management is restricted to OWNER or MANAGER.</Text>
          </View>
        ) : isDemo || !isOnline ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              {isDemo
                ? 'Staff & Role administration requires a live Staging/Production backend.'
                : t(locale, 'onlineOnlyNotice')}
            </Text>
          </View>
        ) : (
          <>
            <Pressable onPress={() => setAddVisible(true)} style={styles.addBtn}>
              <Text style={styles.addBtnText}>+ Add Staff Member</Text>
            </Pressable>
            <FlatList
              data={staff}
              keyExtractor={(s) => s.id}
              refreshControl={
                <RefreshControl refreshing={loading} onRefresh={() => void loadStaff()} />
              }
              contentContainerStyle={styles.listContent}
              renderItem={({ item: member }) => (
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.title}>
                      {member.firstName} {member.lastName}
                    </Text>
                    <Text
                      style={[
                        styles.badge,
                        member.isActive ? styles.activeBadge : styles.inactiveBadge,
                      ]}
                    >
                      {member.role} • {member.isActive ? 'ACTIVE' : 'REVOKED'}
                    </Text>
                  </View>
                  <Text style={styles.meta}>{member.email}</Text>
                  <Text style={styles.meta}>Store: {member.storeName || 'All Company Stores'}</Text>
                  {member.role !== 'OWNER' ? (
                    <Pressable
                      onPress={async () => {
                        await updateStaffStatusOnline(member.id, !member.isActive);
                        await loadStaff();
                      }}
                      style={styles.toggleBtn}
                    >
                      <Text style={styles.toggleText}>
                        {member.isActive ? 'Deactivate Access' : 'Activate Access'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
              ListEmptyComponent={<Text style={styles.emptyText}>{t(locale, 'noRecordsFound')}</Text>}
            />
          </>
        )}
      </View>

      <Modal visible={addVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Invite / Add Staff</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email *"
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
            <TextInput
              value={firstName}
              onChangeText={setFirstName}
              placeholder="First Name *"
              style={styles.input}
            />
            <TextInput
              value={lastName}
              onChangeText={setLastName}
              placeholder="Last Name *"
              style={styles.input}
            />
            <View style={styles.chipRow}>
              {ASSIGNABLE_ROLES.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setNewRole(r)}
                  style={[styles.chip, newRole === r && styles.chipActive]}
                >
                  <Text style={[styles.chipText, newRole === r && styles.chipTextActive]}>{r}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => void handleCreate()}
                disabled={saving}
                style={[styles.addBtn, { flex: 1 }]}
              >
                {saving ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.addBtnText}>{t(locale, 'save')}</Text>
                )}
              </Pressable>
              <Pressable onPress={() => setAddVisible(false)} style={styles.closeBtn}>
                <Text style={styles.closeBtnText}>{t(locale, 'cancel')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1, padding: SPACING.lg, gap: SPACING.sm },
  warnBanner: { backgroundColor: COLORS.warningSoft, padding: SPACING.md, borderRadius: RADII.md },
  warnText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  addBtn: {
    height: 46,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { color: COLORS.white, fontWeight: '800' },
  listContent: { gap: SPACING.sm, paddingBottom: SPACING.xl },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  meta: { fontSize: 12, color: COLORS.textSecondary },
  badge: { fontSize: 10, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  activeBadge: { backgroundColor: COLORS.accentSoft, color: COLORS.accent },
  inactiveBadge: { backgroundColor: COLORS.dangerSoft, color: COLORS.danger },
  toggleBtn: {
    marginTop: 4,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  toggleText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  emptyText: { textAlign: 'center', color: COLORS.textMuted, marginTop: SPACING.xl },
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
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.primary },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.background,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  closeBtn: {
    height: 46,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { fontWeight: '700', color: COLORS.textSecondary },
});
