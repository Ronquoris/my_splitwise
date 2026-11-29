import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../../src/lib/dialogs';
import { Text, ThemedInput, ThemedButton, useTheme, Card } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { SplitModeSelector } from '../../src/components/SplitModeSelector';
import { CATEGORIES, getCategoryById } from '../../src/constants/Categories';
import {
  SplitType,
  GroupMember,
  CurrencyCode,
  DEFAULT_CURRENCY,
  Recurrence,
  RecurrenceFrequency,
} from '../../src/types';
import { parseToCents, centsToInputString, formatCurrency, currencySymbol, isValidDate } from '../../src/logic/formatters';
import { addPeriod, todayLocal } from '../../src/logic/writes';
import { pickReceipt } from '../../src/lib/receipt';
import { CurrencyPicker } from '../../src/components/CurrencyPicker';
import { validatePaidBy } from '../../src/logic/splits';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function AddExpenseScreen() {
  const { user } = useAuth();
  const {
    groups,
    expenses,
    getGroupMembers,
    addExpense,
    updateExpense,
    setReceipt,
    defaultCurrency,
    usersMap,
    allRegisteredUsers,
  } = useData();
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; defaultGroupId?: string }>();

  const isEditing = !!params.id;
  const existingExpense = isEditing ? expenses.find((e) => e.id === params.id) : null;

  // Form states
  const [description, setDescription] = useState(existingExpense?.description || '');
  const [amountStr, setAmountStr] = useState(
    existingExpense ? centsToInputString(existingExpense.amount) : ''
  );
  const [date, setDate] = useState(existingExpense?.date || todayLocal());
  const [category, setCategory] = useState(existingExpense?.category || 'food');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    isEditing ? existingExpense?.groupId || '' : params.defaultGroupId || groups[0]?.id || ''
  );
  const [directCurrency, setDirectCurrency] = useState<CurrencyCode>(
    existingExpense && !existingExpense.groupId ? existingExpense.currency : defaultCurrency
  );
  const selectedGroup = groups.find((g) => g.id === selectedGroupId);
  const currency: CurrencyCode = selectedGroup ? selectedGroup.currency || DEFAULT_CURRENCY : directCurrency;

  // Repeat (only on the original, not on generated copies)
  const canRepeat = !existingExpense?.recurringFrom;
  const [repeat, setRepeat] = useState<'none' | RecurrenceFrequency>(existingExpense?.recurrence?.frequency || 'none');

  // Receipt photo: undefined = unchanged, null = remove, string = new photo
  const [receiptChange, setReceiptChange] = useState<string | null | undefined>(undefined);
  const hasReceipt = receiptChange === undefined ? !!existingExpense?.hasReceipt : receiptChange !== null;
  const [pickingReceipt, setPickingReceipt] = useState(false);

  const handlePickReceipt = async (source: 'camera' | 'library') => {
    setPickingReceipt(true);
    try {
      const data = await pickReceipt(source);
      if (data) setReceiptChange(data);
    } catch (err: any) {
      Alert.alert('Receipt photo', err.message || 'Could not attach the photo.');
    } finally {
      setPickingReceipt(false);
    }
  };

  // Paid By State: single payer or multiple payers
  const [multiPayerMode, setMultiPayerMode] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState<string>(
    user?.id || ''
  );
  const [paidByMap, setPaidByMap] = useState<Record<string, number>>(
    existingExpense?.paidBy || {}
  );
  const [multiPaidInputStrings, setMultiPaidInputStrings] = useState<Record<string, string>>({});

  // Split Mode State
  const [splitType, setSplitType] = useState<SplitType>(
    existingExpense?.splitType || 'EQUAL'
  );
  const [splits, setSplits] = useState<Record<string, number>>(
    existingExpense?.splits || {}
  );
  const [isSplitsValid, setIsSplitsValid] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Available participants for the selected group
  const participants: GroupMember[] = React.useMemo(() => {
    if (selectedGroupId) {
      return getGroupMembers(selectedGroupId);
    }
    // If no group selected, default to current user and all registered users
    const list: GroupMember[] = [
      { id: user?.id || 'me', name: user?.name || 'You', isGuest: false },
    ];
    allRegisteredUsers.forEach((u) => {
      if (u.id !== user?.id) {
        list.push({ id: u.id, name: u.name, email: u.email, isGuest: false });
      }
    });
    return list;
  }, [selectedGroupId, getGroupMembers, user, allRegisteredUsers]);

  // Sync single payer default on load
  useEffect(() => {
    if (existingExpense) {
      const payers = Object.keys(existingExpense.paidBy || {});
      if (payers.length > 1) {
        setMultiPayerMode(true);
        const map: Record<string, string> = {};
        payers.forEach((p) => {
          map[p] = centsToInputString(existingExpense.paidBy[p]);
        });
        setMultiPaidInputStrings(map);
      } else if (payers.length === 1) {
        setSinglePayerId(payers[0]);
      }
    } else if (user) {
      setSinglePayerId(user.id);
    }
  }, [existingExpense, user]);

  const totalAmountInCents = parseToCents(amountStr);

  // Compute final paidBy
  const computedPaidBy: Record<string, number> = React.useMemo(() => {
    if (!multiPayerMode) {
      return { [singlePayerId]: totalAmountInCents };
    }
    const map: Record<string, number> = {};
    participants.forEach((p) => {
      const cents = parseToCents(multiPaidInputStrings[p.id] || '0');
      if (cents > 0) map[p.id] = cents; // people who paid nothing are not payers
    });
    return map;
  }, [multiPayerMode, singlePayerId, totalAmountInCents, participants, multiPaidInputStrings]);

  const paidByCheck = validatePaidBy(totalAmountInCents, computedPaidBy);

  const handleSave = async () => {
    if (!description.trim()) {
      Alert.alert('Required', 'Please enter a description for the expense.');
      return;
    }
    if (totalAmountInCents <= 0) {
      Alert.alert('Invalid Amount', 'Please enter an amount greater than 0.');
      return;
    }
    if (!paidByCheck.valid) {
      Alert.alert(
        'Payer Mismatch',
        `The sum of amounts paid (${formatCurrency(paidByCheck.sum, currency)}) does not match the total amount (${formatCurrency(totalAmountInCents, currency)}).`
      );
      return;
    }
    if (!isSplitsValid) {
      Alert.alert('Invalid Splits', 'Please ensure all splits add up to the total amount.');
      return;
    }
    if (!isValidDate(date)) {
      Alert.alert('Invalid date', 'Please enter the date as YYYY-MM-DD, e.g. 2026-11-29.');
      return;
    }
    const cleanSplits = Object.fromEntries(Object.entries(splits).filter(([, v]) => v > 0));
    if (!selectedGroupId && Object.keys({ ...computedPaidBy, ...cleanSplits }).length < 2) {
      Alert.alert('Add someone', 'An expense without a group needs at least one other person in the split.');
      return;
    }

    // Recurrence: keep the schedule if the frequency is unchanged, otherwise start from this date.
    let recurrence: Recurrence | undefined;
    if (canRepeat && repeat !== 'none') {
      const prev = existingExpense?.recurrence;
      recurrence =
        prev && prev.frequency === repeat ? prev : { frequency: repeat, nextDate: addPeriod(date, repeat) };
    }

    setSubmitting(true);
    try {
      let expenseId: string;
      if (isEditing && params.id) {
        expenseId = params.id;
        await updateExpense(params.id, {
          description: description.trim(),
          amount: totalAmountInCents,
          date,
          category,
          groupId: selectedGroupId || undefined,
          currency,
          paidBy: computedPaidBy,
          splits: cleanSplits,
          splitType,
          ...(canRepeat ? { recurrence } : {}),
        });
      } else {
        expenseId = await addExpense({
          description: description.trim(),
          amount: totalAmountInCents,
          currency,
          date,
          category,
          groupId: selectedGroupId || undefined,
          paidBy: computedPaidBy,
          splits: cleanSplits,
          splitType,
          recurrence,
        });
      }
      if (receiptChange !== undefined) {
        await setReceipt(expenseId, receiptChange);
      }
      router.back();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to save expense.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.closeBtn, { backgroundColor: colors.neutralBg }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              {isEditing ? 'Edit Expense' : 'Add Expense'}
            </Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Amount Hero Input */}
          <Card style={styles.amountCard}>
            <Text style={[styles.amountLabel, { color: colors.textSecondary }]}>TOTAL AMOUNT</Text>
            <View style={styles.amountInputRow}>
              <Text style={[styles.currencyPrefix, { color: colors.primary }]}>{currencySymbol(currency)}</Text>
              <ThemedInput
                placeholder="0.00"
                value={amountStr}
                onChangeText={setAmountStr}
                keyboardType="decimal-pad"
                style={styles.amountInput}
                autoFocus={!isEditing}
              />
            </View>
          </Card>

          {/* Description & Date */}
          <Card style={styles.formSection}>
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Description</Text>
              <ThemedInput
                placeholder="e.g. Dinner at Mario's, Groceries, Flight tickets"
                value={description}
                onChangeText={setDescription}
                maxLength={200}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Date (YYYY-MM-DD)</Text>
              <ThemedInput
                placeholder="YYYY-MM-DD"
                value={date}
                onChangeText={setDate}
              />
            </View>

            {/* Group Picker */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Group</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                <TouchableOpacity
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selectedGroupId === '' ? colors.primary : colors.inputBg,
                      borderColor: colors.cardBorder,
                    },
                  ]}
                  onPress={() => setSelectedGroupId('')}
                >
                  <Text style={[styles.chipText, { color: selectedGroupId === '' ? '#FFFFFF' : colors.text }]}>
                    No group (friends)
                  </Text>
                </TouchableOpacity>
                {groups.map((g) => {
                  const isSelected = selectedGroupId === g.id;
                  return (
                    <TouchableOpacity
                      key={g.id}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.inputBg,
                          borderColor: colors.cardBorder,
                        },
                      ]}
                      onPress={() => setSelectedGroupId(g.id)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: isSelected ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {g.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              {!selectedGroupId && (
                <>
                  <Text style={[styles.hintText, { color: colors.textSecondary }]}>
                    Only the people you include in the split will see this expense.
                  </Text>
                  <CurrencyPicker value={directCurrency} onChange={setDirectCurrency} />
                </>
              )}
            </View>

            {/* Category Picker */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                {CATEGORIES.map((c) => {
                  const isSelected = category === c.id;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[
                        styles.categoryChip,
                        {
                          backgroundColor: isSelected ? c.color : colors.inputBg,
                          borderColor: colors.cardBorder,
                        },
                      ]}
                      onPress={() => setCategory(c.id)}
                    >
                      <Ionicons
                        name={c.icon as any}
                        size={16}
                        color={isSelected ? '#FFFFFF' : c.color}
                      />
                      <Text
                        style={[
                          styles.chipText,
                          { color: isSelected ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {c.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </Card>

          {/* Paid By Section */}
          <Card style={styles.formSection}>
            <View style={styles.paidByHeader}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary, marginBottom: 0 }]}>
                Paid By
              </Text>
              <TouchableOpacity
                onPress={() => setMultiPayerMode(!multiPayerMode)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.toggleText, { color: colors.primary }]}>
                  {multiPayerMode ? 'Single payer' : 'Multiple payers'}
                </Text>
              </TouchableOpacity>
            </View>

            {!multiPayerMode ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                {participants.map((p) => {
                  const isSelected = singlePayerId === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected ? colors.owed : colors.inputBg,
                          borderColor: colors.cardBorder,
                        },
                      ]}
                      onPress={() => setSinglePayerId(p.id)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: isSelected ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {p.id === user?.id ? 'You' : p.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={styles.multiPayerList}>
                {participants.map((p) => (
                  <View key={p.id} style={styles.payerRow}>
                    <Text style={[styles.payerName, { color: colors.text }]}>
                      {p.id === user?.id ? 'You' : p.name}
                    </Text>
                    <View style={styles.payerInputWrapper}>
                      <Text style={[styles.payerPrefix, { color: colors.textSecondary }]}>{currencySymbol(currency)}</Text>
                      <ThemedInput
                        style={styles.payerNumericInput}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        value={multiPaidInputStrings[p.id] || ''}
                        onChangeText={(val) => {
                          setMultiPaidInputStrings((prev) => ({ ...prev, [p.id]: val }));
                        }}
                      />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Card>

          {/* Split Mode & Allocation Section */}
          <SplitModeSelector
            totalAmount={totalAmountInCents}
            members={participants}
            splitType={splitType}
            onSplitTypeChange={setSplitType}
            splits={splits}
            currency={currency}
            onSplitsChange={(newSplits, isValid) => {
              setSplits(newSplits);
              setIsSplitsValid(isValid);
            }}
          />

          {/* Repeat & Receipt */}
          <Card style={styles.formSection}>
            {canRepeat && (
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Repeat</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['none', 'weekly', 'monthly'] as const).map((r) => {
                    const sel = repeat === r;
                    return (
                      <TouchableOpacity
                        key={r}
                        onPress={() => setRepeat(r)}
                        style={[
                          styles.chip,
                          { backgroundColor: sel ? colors.primary : colors.inputBg, borderColor: colors.cardBorder },
                        ]}
                        accessibilityState={{ selected: sel }}
                      >
                        <Text style={[styles.chipText, { color: sel ? '#FFFFFF' : colors.text }]}>
                          {r === 'none' ? 'Never' : r === 'weekly' ? 'Weekly' : 'Monthly'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {repeat !== 'none' && (
                  <Text style={[styles.hintText, { color: colors.textSecondary }]}>
                    A copy is added automatically every {repeat === 'weekly' ? 'week' : 'month'}
                    {isValidDate(date)
                      ? `, next on ${
                          existingExpense?.recurrence?.frequency === repeat
                            ? existingExpense.recurrence.nextDate
                            : addPeriod(date, repeat)
                        }`
                      : ''}
                    .
                  </Text>
                )}
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Receipt photo</Text>
              {hasReceipt ? (
                <View style={styles.receiptRow}>
                  <Ionicons name="image" size={18} color={colors.owed} />
                  <Text style={{ color: colors.text, flex: 1 }}>
                    {receiptChange ? 'New photo attached' : 'Photo attached'}
                  </Text>
                  <TouchableOpacity onPress={() => setReceiptChange(null)} hitSlop={8}>
                    <Text style={{ color: colors.owe, fontWeight: '600' }}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {Platform.OS !== 'web' && (
                    <ThemedButton
                      size="sm"
                      variant="outline"
                      onPress={() => handlePickReceipt('camera')}
                      disabled={pickingReceipt}
                      style={{ flex: 1, gap: 6 }}
                    >
                      <Ionicons name="camera-outline" size={16} color={colors.primary} />
                      <Text style={{ color: colors.primary, fontWeight: '600' }}>Take photo</Text>
                    </ThemedButton>
                  )}
                  <ThemedButton
                    size="sm"
                    variant="outline"
                    onPress={() => handlePickReceipt('library')}
                    disabled={pickingReceipt}
                    style={{ flex: 1, gap: 6 }}
                  >
                    <Ionicons name="images-outline" size={16} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: '600' }}>
                      {pickingReceipt ? 'Processing...' : 'Choose photo'}
                    </Text>
                  </ThemedButton>
                </View>
              )}
            </View>
          </Card>

          {/* Action Button */}
          <ThemedButton
            title={
              submitting
                ? 'Saving...'
                : isEditing
                ? 'Save Changes'
                : `Save Expense (${formatCurrency(totalAmountInCents, currency)})`
            }
            onPress={handleSave}
            disabled={submitting}
            style={styles.saveBtn}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  amountCard: {
    alignItems: 'center',
    padding: 20,
    marginBottom: 16,
  },
  amountLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyPrefix: {
    fontSize: 36,
    fontWeight: '800',
    marginRight: 4,
  },
  amountInput: {
    fontSize: 40,
    fontWeight: '800',
    textAlign: 'center',
    borderWidth: 0,
    backgroundColor: 'transparent',
    minWidth: 160,
    paddingHorizontal: 0,
  },
  formSection: {
    padding: 16,
    marginBottom: 16,
    gap: 14,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  horizontalScroll: {
    flexDirection: 'row',
    marginTop: 4,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginRight: 8,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginRight: 8,
    minHeight: 44,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  paidByHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  multiPayerList: {
    marginTop: 8,
    gap: 8,
  },
  payerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  payerName: {
    fontSize: 15,
    fontWeight: '600',
  },
  payerInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  payerPrefix: {
    fontSize: 16,
    fontWeight: '600',
    marginRight: 4,
  },
  payerNumericInput: {
    width: 80,
    minHeight: 40,
    paddingVertical: 6,
    paddingHorizontal: 8,
    textAlign: 'right',
  },
  saveBtn: {
    marginTop: 8,
    minHeight: 52,
  },
  hintText: {
    fontSize: 12,
    marginTop: 6,
    lineHeight: 17,
  },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
  },
});

