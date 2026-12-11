import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  createSupplierOnlineOrDemo,
  listSuppliers,
  type SupplierRecord,
} from '@/features/suppliers/suppliers.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

export default function SuppliersScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const companyId = useAppStore((s) => s.companyId) ?? 'comp-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<SupplierRecord | null>(null);

  const [addVisible, setAddVisible] = useState(false);
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSuppliers = useCallback(async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      if (!isDemo && !isOnline) {
        setErrorMsg(t(locale, 'onlineOnlyNotice'));
        setSuppliers([]);
        return;
      }
      const list = await listSuppliers({ isDemo, companyId });
      setSuppliers(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, [companyId, isDemo, isOnline, locale]);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.contactPerson?.toLowerCase().includes(q) ||
        s.taxId?.toLowerCase().includes(q),
    );
  }, [suppliers, search]);

  const handleCreate = async () => {
    if (!name.trim()) {
      Alert.alert('Validation', 'Supplier name is required.');
      return;
    }
    setSaving(true);
    try {
      const created = await createSupplierOnlineOrDemo({
        companyId,
        name: name.trim(),
        contactPerson: contactPerson.trim() || undefined,
        phone: phone.trim() || undefined,
        gstin: gstin.trim() || undefined,
        address: address.trim() || undefined,
        isDemo,
      });
      setSuppliers((prev) => [created, ...prev]);
      setAddVisible(false);
      setName('');
      setContactPerson('');
      setPhone('');
      setGstin('');
      setAddress('');
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'suppliers')}
        subtitle={isDemo ? t(locale, 'demoSandboxNotice') : '/api/v1/suppliers'}
        showBack
      />
      <View style={styles.body}>
        <View style={styles.topRow}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search supplier, contact, GSTIN..."
            style={styles.searchInput}
          />
          {perms.canManageSuppliers ? (
            <Pressable
              onPress={() => setAddVisible(true)}
              disabled={!isDemo && !isOnline}
              style={[styles.addBtn, !isDemo && !isOnline && { opacity: 0.45 }]}
            >
              <Text style={styles.addBtnText}>+ Add</Text>
            </Pressable>
          ) : null}
        </View>

        {errorMsg ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>{errorMsg}</Text>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: SPACING.xl }} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl refreshing={loading} onRefresh={() => void loadSuppliers()} />
            }
            contentContainerStyle={styles.listContent}
            renderItem={({ item: s }) => (
              <Pressable onPress={() => setSelected(s)} style={styles.card}>
                <Text style={styles.name}>{s.name}</Text>
                <Text style={styles.meta}>
                  Contact: {s.contactPerson || '-'} • Phone: {s.phone || '-'}
                </Text>
                <Text style={styles.meta}>GSTIN: {s.taxId || 'Not set'}</Text>
              </Pressable>
            )}
            ListEmptyComponent={<Text style={styles.emptyText}>{t(locale, 'noRecordsFound')}</Text>}
          />
        )}
      </View>

      <Modal visible={Boolean(selected)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selected ? (
              <>
                <Text style={styles.modalTitle}>{selected.name}</Text>
                <Text style={styles.meta}>Contact: {selected.contactPerson || '-'}</Text>
                <Text style={styles.meta}>Phone: {selected.phone || '-'}</Text>
                <Text style={styles.meta}>Email: {selected.email || '-'}</Text>
                <Text style={styles.meta}>GSTIN / Tax ID: {selected.taxId || '-'}</Text>
                <Text style={styles.meta}>Address: {selected.address || '-'}</Text>
                <Text style={styles.meta}>Status: {selected.isActive ? 'Active' : 'Inactive'}</Text>
                <Pressable onPress={() => setSelected(null)} style={styles.closeBtn}>
                  <Text style={styles.closeBtnText}>{t(locale, 'close')}</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal visible={addVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add Supplier</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Supplier Name *"
              style={styles.input}
            />
            <TextInput
              value={contactPerson}
              onChangeText={setContactPerson}
              placeholder="Contact Person"
              style={styles.input}
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone"
              keyboardType="phone-pad"
              style={styles.input}
            />
            <TextInput
              value={gstin}
              onChangeText={setGstin}
              placeholder="GSTIN (e.g. 24AABCM1234A1Z5)"
              autoCapitalize="characters"
              style={styles.input}
            />
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="Address"
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => void handleCreate()}
                disabled={saving}
                style={styles.saveBtn}
              >
                <Text style={styles.addBtnText}>{saving ? 'Saving...' : t(locale, 'save')}</Text>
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
  topRow: { flexDirection: 'row', gap: SPACING.sm },
  searchInput: {
    flex: 1,
    height: 46,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  addBtn: {
    height: 46,
    paddingHorizontal: SPACING.lg,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: { color: COLORS.white, fontWeight: '800' },
  warnBanner: { backgroundColor: COLORS.warningSoft, padding: SPACING.md, borderRadius: RADII.md },
  warnText: { color: COLORS.warning, fontSize: 12, fontWeight: '700' },
  listContent: { gap: SPACING.sm, paddingBottom: SPACING.xl },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
  },
  name: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
  meta: { fontSize: 12, color: COLORS.textSecondary },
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
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  saveBtn: {
    flex: 1,
    height: 44,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    height: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { fontWeight: '700', color: COLORS.textSecondary },
});
