import React, { useState } from 'react';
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
import { parseToCents, centsToInputString, formatCurrency, currencySymbol, isValidDate } from '../../src/logic/formatters';
import { todayLocal } from '../../src/logic/writes';
import { CurrencyPicker } from '../../src/components/CurrencyPicker';
import { CurrencyCode, DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from '../../src/types';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function SettleUpScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    toId?: string;
    toName?: string;
    amount?: string;
    direction?: string;
    groupId?: string;
    currency?: string;
  }>();

  const { user } = useAuth();
  const { addSettlement, groups, usersMap, defaultCurrency } = useData();
  const { colors, isDark } = useTheme();
  const router = useRouter();

  // Determine debtor and creditor from params
  const defaultAmountCents = params.amount ? parseInt(params.amount, 10) : 0;
  const isDirectPayerUser =
    params.direction === 'you_pay' || (!params.toId && params.direction !== 'they_pay');

  const [fromId, setFromId] = useState<string>(
    params.toId ? params.id! : isDirectPayerUser ? user?.id || '' : params.id || ''
  );
  const [toId, setToId] = useState<string>(
    params.toId ? params.toId : isDirectPayerUser ? params.id || '' : user?.id || ''
  );

  const [amountStr, setAmountStr] = useState(
    defaultAmountCents > 0 ? centsToInputString(defaultAmountCents) : ''
  );
  const [date, setDate] = useState(todayLocal());
  const [selectedGroupId, setSelectedGroupId] = useState<string>(params.groupId || '');
  const [directCurrency, setDirectCurrency] = useState<CurrencyCode>(
    (SUPPORTED_CURRENCIES as string[]).includes(params.currency || '') ? (params.currency as CurrencyCode) : defaultCurrency
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const selectedGroup = groups.find((g) => g.id === selectedGroupId);
  const currency: CurrencyCode = selectedGroup ? selectedGroup.currency || DEFAULT_CURRENCY : directCurrency;

  const fromName = usersMap[fromId] || (fromId === user?.id ? 'You' : 'Debtor');
  const toName = usersMap[toId] || (toId === user?.id ? 'You' : 'Creditor');

  const amountInCents = parseToCents(amountStr);

  const handleSettle = async () => {
    if (amountInCents <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid settlement amount.');
      return;
    }
    if (fromId === toId) {
      Alert.alert('Invalid Parties', 'Payer and payee cannot be the same person.');
      return;
    }
    if (!isValidDate(date)) {
      Alert.alert('Invalid date', 'Please enter the date as YYYY-MM-DD, e.g. 2026-11-29.');
      return;
    }

    setSubmitting(true);
    try {
      await addSettlement({
        from: fromId,
        to: toId,
        amount: amountInCents,
        date,
        groupId: selectedGroupId || undefined,
        currency,
        notes: notes.trim() || undefined,
      });

      Alert.alert(
        'Payment Recorded',
        `Successfully recorded payment of ${formatCurrency(amountInCents, currency)} from ${fromName} to ${toName}.`,
        [{ text: 'OK', onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to record settlement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwapDirection = () => {
    setFromId(toId);
    setToId(fromId);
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
            <Text style={[styles.headerTitle, { color: colors.text }]}>Record a Payment</Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Transfer visual card */}
          <Card style={styles.transferCard}>
            <View style={styles.transferRow}>
              {/* From */}
              <View style={styles.partyBox}>
                <View style={[styles.partyAvatar, { backgroundColor: colors.oweBg }]}>
                  <Text style={[styles.avatarText, { color: colors.owe }]}>
                    {fromName.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.partyRole, { color: colors.owe }]}>PAID</Text>
                <Text style={[styles.partyNameText, { color: colors.text }]} numberOfLines={1}>
                  {fromName}
                </Text>
              </View>

              {/* Swap Button & Arrow */}
              <TouchableOpacity
                onPress={handleSwapDirection}
                style={[styles.swapBtn, { backgroundColor: colors.neutralBg }]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="swap-horizontal" size={20} color={colors.primary} />
              </TouchableOpacity>

              {/* To */}
              <View style={styles.partyBox}>
                <View style={[styles.partyAvatar, { backgroundColor: colors.owedBg }]}>
                  <Text style={[styles.avatarText, { color: colors.owed }]}>
                    {toName.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.partyRole, { color: colors.owed }]}>RECEIVED</Text>
                <Text style={[styles.partyNameText, { color: colors.text }]} numberOfLines={1}>
                  {toName}
                </Text>
              </View>
            </View>

            {/* Amount input */}
            <View style={styles.amountBox}>
              <Text style={[styles.amountLabel, { color: colors.textSecondary }]}>
                SETTLEMENT AMOUNT
              </Text>
              <View style={styles.amountInputRow}>
                <Text style={[styles.prefix, { color: colors.primary }]}>{currencySymbol(currency)}</Text>
                <ThemedInput
                  placeholder="0.00"
                  value={amountStr}
                  onChangeText={setAmountStr}
                  keyboardType="decimal-pad"
                  style={styles.amountInput}
                  autoFocus
                />
              </View>
            </View>
          </Card>

          {/* Details Card */}
          <Card style={styles.detailsCard}>
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Date (YYYY-MM-DD)
              </Text>
              <ThemedInput value={date} onChangeText={setDate} />
            </View>

            {/* Optional Group Association */}
            {groups.length > 0 && (
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Associated Group (Optional)
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <TouchableOpacity
                    style={[
                      styles.groupChip,
                      {
                        backgroundColor: selectedGroupId === '' ? colors.primary : colors.inputBg,
                        borderColor: colors.cardBorder,
                      },
                    ]}
                    onPress={() => setSelectedGroupId('')}
                  >
                    <Text
                      style={{
                        color: selectedGroupId === '' ? '#FFFFFF' : colors.text,
                        fontWeight: '600',
                      }}
                    >
                      None (Direct)
                    </Text>
                  </TouchableOpacity>

                  {groups.map((g) => {
                    const isSelected = selectedGroupId === g.id;
                    return (
                      <TouchableOpacity
                        key={g.id}
                        style={[
                          styles.groupChip,
                          {
                            backgroundColor: isSelected ? colors.primary : colors.inputBg,
                            borderColor: colors.cardBorder,
                          },
                        ]}
                        onPress={() => setSelectedGroupId(g.id)}
                      >
                        <Text
                          style={{
                            color: isSelected ? '#FFFFFF' : colors.text,
                            fontWeight: '600',
                          }}
                        >
                          {g.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {!selectedGroup && (
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Currency</Text>
                <CurrencyPicker value={directCurrency} onChange={setDirectCurrency} />
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Notes (Optional)
              </Text>
              <ThemedInput
                placeholder="e.g. UPI, Cash, Google Pay"
                value={notes}
                onChangeText={setNotes}
                maxLength={300}
              />
            </View>
          </Card>

          <ThemedButton
            title={
              submitting
                ? 'Recording...'
                : `Record Settlement (${formatCurrency(amountInCents, currency)})`
            }
            onPress={handleSettle}
            disabled={submitting || amountInCents <= 0}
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
    paddingBottom: 32,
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
  transferCard: {
    padding: 20,
    marginBottom: 16,
  },
  transferRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  partyBox: {
    alignItems: 'center',
    flex: 1,
  },
  partyAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '800',
  },
  partyRole: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  partyNameText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  swapBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  amountBox: {
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    paddingTop: 16,
  },
  amountLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  prefix: {
    fontSize: 32,
    fontWeight: '800',
    marginRight: 4,
  },
  amountInput: {
    fontSize: 36,
    fontWeight: '800',
    textAlign: 'center',
    borderWidth: 0,
    backgroundColor: 'transparent',
    minWidth: 140,
  },
  detailsCard: {
    padding: 16,
    gap: 14,
    marginBottom: 16,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  groupChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginRight: 8,
    minHeight: 40,
    justifyContent: 'center',
  },
  saveBtn: {
    minHeight: 52,
  },
});

