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
  createExpenseOnline,
  deleteExpenseOnline,
  fetchExpenseSummaryOnline,
  listExpensesOnline,
  type ExpensePaymentMethod,
  type ExpenseRecordView,
  type ExpenseSummaryView,
} from '@/features/expenses/expenses.service';
import { t } from '@/i18n';
import { useAppStore } from '@/store/app-store';

export default function ExpensesScreen() {
  const locale = useAppStore((s) => s.locale);
  const environment = useAppStore((s) => s.environment);
  const role = useAppStore((s) => s.role);
  const session = useAppStore((s) => s.session);
  const storeId = useAppStore((s) => s.storeId) ?? 'store-demo-001';
  const hasInternet = useAppStore((s) => s.hasInternet);
  const backendReachable = useAppStore((s) => s.backendReachable);

  const perms = getPermissions(role);
  const isDemo = environment === 'DEMO' || Boolean(session?.isDemo);
  const isOnline = hasInternet && backendReachable;

  const [expenses, setExpenses] = useState<ExpenseRecordView[]>([]);
  const [summary, setSummary] = useState<ExpenseSummaryView | null>(null);
  const [loading, setLoading] = useState(false);
  const [addVisible, setAddVisible] = useState(false);

  const [category, setCategory] = useState('Utilities');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('CASH');
  const [saving, setSaving] = useState(false);

  const loadExpenses = useCallback(async () => {
    if (!perms.canManageExpenses || isDemo || !isOnline) return;
    setLoading(true);
    try {
      const [list, sum] = await Promise.all([
        listExpensesOnline({ storeId }),
        fetchExpenseSummaryOnline({ storeId }),
      ]);
      setExpenses(list);
      setSummary(sum);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [isDemo, isOnline, perms.canManageExpenses, storeId]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const handleSave = async () => {
    const amt = Number(amount);
    if (!category.trim() || !description.trim() || !Number.isFinite(amt) || amt < 0.01) {
      Alert.alert('Validation', 'Category, description, and valid amount >= 0.01 are required.');
      return;
    }
    setSaving(true);
    try {
      await createExpenseOnline({
        storeId,
        category: category.trim(),
        amount: amt,
        paymentMethod,
        description: description.trim(),
      });
      setAddVisible(false);
      setAmount('');
      setDescription('');
      await loadExpenses();
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title={t(locale, 'expenses')}
        subtitle="/api/v1/expenses (Online-only)"
        showBack
      />
      <View style={styles.body}>
        {!perms.canManageExpenses ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>Expense management is restricted to OWNER or MANAGER.</Text>
          </View>
        ) : isDemo || !isOnline ? (
          <View style={styles.warnBanner}>
            <Text style={styles.warnText}>
              {isDemo
                ? 'Expenses require a live Staging/Production backend.'
                : t(locale, 'onlineOnlyNotice')}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Total Recorded Expenses</Text>
              <Text style={styles.summaryValue}>
                ₹{Number(summary?.totalAmount ?? 0).toFixed(2)} ({summary?.count ?? 0} entries)
              </Text>
              <Pressable onPress={() => setAddVisible(true)} style={styles.addBtn}>
                <Text style={styles.addBtnText}>+ Record Expense</Text>
              </Pressable>
            </View>

            <FlatList
              data={expenses}
              keyExtractor={(e) => e.id}
              refreshControl={
                <RefreshControl refreshing={loading} onRefresh={() => void loadExpenses()} />
              }
              contentContainerStyle={styles.listContent}
              renderItem={({ item: e }) => (
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.title}>
                      {e.category} — ₹{Number(e.amount).toFixed(2)}
                    </Text>
                    <Pressable
                      onPress={() => {
                        Alert.alert('Delete Expense', `Delete ${e.expenseNumber}?`, [
                          { text: t(locale, 'cancel'), style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: async () => {
                              await deleteExpenseOnline(e.id);
                              await loadExpenses();
                            },
                          },
                        ]);
                      }}
                    >
                      <Text style={{ color: COLORS.danger, fontWeight: '700', fontSize: 12 }}>
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={styles.meta}>{e.description}</Text>
                  <Text style={styles.meta}>
                    {e.expenseDate} • {e.paymentMethod} • {e.expenseNumber}
                  </Text>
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
            <Text style={styles.modalTitle}>Record Expense</Text>
            <TextInput
              value={category}
              onChangeText={setCategory}
              placeholder="Category (e.g. Utilities, Transport)"
              style={styles.input}
            />
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder="Amount (₹) *"
              style={styles.input}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Description *"
              style={styles.input}
            />
            <View style={styles.chipRow}>
              {(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD'] as ExpensePaymentMethod[]).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPaymentMethod(m)}
                  style={[styles.chip, paymentMethod === m && styles.chipActive]}
                >
                  <Text style={[styles.chipText, paymentMethod === m && styles.chipTextActive]}>
                    {m.replace('_', ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => void handleSave()}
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
  summaryCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.xs,
  },
  summaryLabel: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '700' },
  summaryValue: { fontSize: 18, fontWeight: '800', color: COLORS.primary },
  addBtn: {
    height: 44,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
  },
  addBtnText: { color: COLORS.white, fontWeight: '800' },
  listContent: { gap: SPACING.sm, paddingBottom: SPACING.xl },
  card: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary },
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
