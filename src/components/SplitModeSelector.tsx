import React, { useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text, Card, useTheme, ThemedInput } from '../../components/Themed';
import { SplitType, GroupMember, CurrencyCode, DEFAULT_CURRENCY } from '../types';
import {
  calculateEqualSplit,
  calculateExactSplit,
  calculatePercentageSplit,
  calculateSharesSplit,
} from '../logic/splits';
import { formatCurrency, parseToCents, centsToInputString, currencySymbol } from '../logic/formatters';
import { Ionicons } from '@expo/vector-icons';

interface SplitModeSelectorProps {
  totalAmount: number; // In cents
  members: GroupMember[];
  splitType: SplitType;
  onSplitTypeChange: (type: SplitType) => void;
  splits: Record<string, number>; // memberId -> amount in cents
  onSplitsChange: (splits: Record<string, number>, isValid: boolean) => void;
  currency?: CurrencyCode;
}

export const SplitModeSelector: React.FC<SplitModeSelectorProps> = ({
  totalAmount,
  members,
  splitType,
  onSplitTypeChange,
  splits,
  onSplitsChange,
  currency = DEFAULT_CURRENCY,
}) => {
  const { colors, isDark } = useTheme();

  // Internal state for non-equal modes
  // Equal: selected member IDs
  const [selectedMembers, setSelectedMembers] = useState<string[]>(members.map((m) => m.id));
  // Exact: string values in dollars
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  // Percentage: string values (0 - 100)
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({});
  // Shares: numeric share counts
  const [shareInputs, setShareInputs] = useState<Record<string, number>>({});

  // Initialize defaults
  useEffect(() => {
    setSelectedMembers(members.map((m) => m.id));

    // Initialize exact inputs equally
    if (totalAmount > 0 && members.length > 0) {
      const eq = calculateEqualSplit(totalAmount, members.map((m) => m.id));
      const exactMap: Record<string, string> = {};
      members.forEach((m) => {
        exactMap[m.id] = centsToInputString(eq[m.id] || 0);
      });
      setExactInputs(exactMap);

      // Initialize percent inputs
      const pctMap: Record<string, string> = {};
      const basePct = (100 / members.length).toFixed(1);
      members.forEach((m) => {
        pctMap[m.id] = basePct;
      });
      setPercentInputs(pctMap);

      // Initialize shares
      const shMap: Record<string, number> = {};
      members.forEach((m) => {
        shMap[m.id] = 1;
      });
      setShareInputs(shMap);
    }
  }, [members.length]);

  // Recalculate whenever inputs or totalAmount change
  useEffect(() => {
    if (totalAmount <= 0 || members.length === 0) {
      onSplitsChange({}, false);
      return;
    }

    if (splitType === 'EQUAL') {
      const res = calculateEqualSplit(totalAmount, selectedMembers);
      const isValid = selectedMembers.length > 0;
      onSplitsChange(res, isValid);
    } else if (splitType === 'EXACT') {
      const exactCents: Record<string, number> = {};
      members.forEach((m) => {
        exactCents[m.id] = parseToCents(exactInputs[m.id] || '0');
      });
      const res = calculateExactSplit(totalAmount, exactCents);
      onSplitsChange(res.splits, res.isValid);
    } else if (splitType === 'PERCENTAGE') {
      const pctNums: Record<string, number> = {};
      members.forEach((m) => {
        pctNums[m.id] = parseFloat(percentInputs[m.id] || '0') || 0;
      });
      const res = calculatePercentageSplit(totalAmount, pctNums);
      onSplitsChange(res.splits, res.isValid);
    } else if (splitType === 'SHARES') {
      const res = calculateSharesSplit(totalAmount, shareInputs);
      onSplitsChange(res.splits, res.isValid);
    }
  }, [splitType, totalAmount, selectedMembers, exactInputs, percentInputs, shareInputs]);

  // Sum check helper
  const currentSum = Object.values(splits).reduce((a, b) => a + (b || 0), 0);
  const diff = totalAmount - currentSum;
  const isSumValid = diff === 0 && totalAmount > 0;

  const MODES: { id: SplitType; label: string; icon: string }[] = [
    { id: 'EQUAL', label: '=', icon: 'reorder-two' },
    { id: 'EXACT', label: '123', icon: 'calculator' },
    { id: 'PERCENTAGE', label: '%', icon: 'pie-chart' },
    { id: 'SHARES', label: 'Shares', icon: 'people' },
  ];

  return (
    <View style={styles.container}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Split Mode</Text>

      {/* Mode Selector Tabs */}
      <View style={[styles.tabsRow, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
        {MODES.map((mode) => {
          const isSelected = splitType === mode.id;
          return (
            <TouchableOpacity
              key={mode.id}
              style={[
                styles.tabBtn,
                isSelected && {
                  backgroundColor: colors.card,
                  borderColor: colors.cardBorder,
                  elevation: 1,
                },
              ]}
              onPress={() => onSplitTypeChange(mode.id)}
            >
              <Text
                style={[
                  styles.tabLabel,
                  { color: isSelected ? colors.primary : colors.textSecondary },
                  isSelected && { fontWeight: '700' },
                ]}
              >
                {mode.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Difference / Validation status pill */}
      <View
        style={[
          styles.validationBar,
          {
            backgroundColor: isSumValid
              ? isDark
                ? '#064E3B'
                : '#ECFDF5'
              : isDark
              ? '#450A0A'
              : '#FEF2F2',
          },
        ]}
      >
        <Ionicons
          name={isSumValid ? 'checkmark-circle' : 'alert-circle'}
          size={16}
          color={isSumValid ? colors.owed : colors.owe}
        />
        <Text
          style={[
            styles.validationText,
            { color: isSumValid ? colors.owed : colors.owe },
          ]}
        >
          {isSumValid
            ? `Splits match total (${formatCurrency(totalAmount, currency)})`
            : diff > 0
            ? `${formatCurrency(diff, currency)} remaining to allocate`
            : `${formatCurrency(Math.abs(diff), currency)} over total amount`}
        </Text>
      </View>

      {/* Participants Inputs depending on Mode */}
      <Card style={styles.memberListCard}>
        {members.map((member) => {
          const isSelectedInEqual = selectedMembers.includes(member.id);
          const memberShare = splits[member.id] || 0;

          return (
            <View
              key={member.id}
              style={[styles.memberRow, { borderBottomColor: colors.cardBorder }]}
            >
              <View style={styles.memberInfo}>
                <Text style={[styles.memberName, { color: colors.text }]}>
                  {member.name}
                </Text>
                {member.isGuest && (
                  <Text style={[styles.guestBadge, { color: colors.textSecondary }]}>Guest</Text>
                )}
              </View>

              {/* Mode-specific Controls */}
              {splitType === 'EQUAL' && (
                <TouchableOpacity
                  style={[
                    styles.checkboxBtn,
                    {
                      borderColor: isSelectedInEqual ? colors.primary : colors.cardBorder,
                      backgroundColor: isSelectedInEqual ? colors.primary : 'transparent',
                    },
                  ]}
                  onPress={() => {
                    if (isSelectedInEqual) {
                      if (selectedMembers.length > 1) {
                        setSelectedMembers(selectedMembers.filter((id) => id !== member.id));
                      }
                    } else {
                      setSelectedMembers([...selectedMembers, member.id]);
                    }
                  }}
                >
                  {isSelectedInEqual && <Ionicons name="checkmark" size={16} color="#FFFFFF" />}
                </TouchableOpacity>
              )}

              {splitType === 'EXACT' && (
                <View style={styles.inputWithPrefix}>
                  <Text style={[styles.prefix, { color: colors.textSecondary }]}>{currencySymbol(currency)}</Text>
                  <ThemedInput
                    style={styles.numericInput}
                    keyboardType="decimal-pad"
                    value={exactInputs[member.id] || ''}
                    placeholder="0.00"
                    onChangeText={(val) => {
                      setExactInputs((prev) => ({ ...prev, [member.id]: val }));
                    }}
                  />
                </View>
              )}

              {splitType === 'PERCENTAGE' && (
                <View style={styles.inputWithPrefix}>
                  <ThemedInput
                    style={styles.numericInput}
                    keyboardType="decimal-pad"
                    value={percentInputs[member.id] || ''}
                    placeholder="0"
                    onChangeText={(val) => {
                      setPercentInputs((prev) => ({ ...prev, [member.id]: val }));
                    }}
                  />
                  <Text style={[styles.suffix, { color: colors.textSecondary }]}>%</Text>
                </View>
              )}

              {splitType === 'SHARES' && (
                <View style={styles.stepperRow}>
                  <TouchableOpacity
                    style={[styles.stepperBtn, { backgroundColor: colors.neutralBg }]}
                    onPress={() => {
                      const cur = shareInputs[member.id] || 1;
                      if (cur > 0) {
                        setShareInputs((prev) => ({ ...prev, [member.id]: cur - 1 }));
                      }
                    }}
                  >
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </TouchableOpacity>

                  <Text style={[styles.shareCount, { color: colors.text }]}>
                    {shareInputs[member.id] ?? 1}
                  </Text>

                  <TouchableOpacity
                    style={[styles.stepperBtn, { backgroundColor: colors.neutralBg }]}
                    onPress={() => {
                      const cur = shareInputs[member.id] ?? 1;
                      setShareInputs((prev) => ({ ...prev, [member.id]: cur + 1 }));
                    }}
                  >
                    <Ionicons name="add" size={16} color={colors.text} />
                  </TouchableOpacity>
                </View>
              )}

              {/* Calculated share readout */}
              <View style={styles.shareReadout}>
                <Text style={[styles.shareAmount, { color: colors.text }]}>
                  {formatCurrency(memberShare, currency)}
                </Text>
              </View>
            </View>
          );
        })}
      </Card>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  tabsRow: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    minHeight: 44, // 44pt tap target
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  validationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 12,
  },
  validationText: {
    fontSize: 13,
    fontWeight: '600',
  },
  memberListCard: {
    padding: 0,
    overflow: 'hidden',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '600',
  },
  guestBadge: {
    fontSize: 11,
    fontStyle: 'italic',
  },
  checkboxBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  inputWithPrefix: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
  },
  numericInput: {
    width: 72,
    minHeight: 40,
    paddingVertical: 4,
    paddingHorizontal: 8,
    textAlign: 'right',
    fontSize: 14,
  },
  prefix: {
    fontSize: 15,
    fontWeight: '600',
    marginRight: 4,
  },
  suffix: {
    fontSize: 15,
    fontWeight: '600',
    marginLeft: 4,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginRight: 12,
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shareCount: {
    fontSize: 15,
    fontWeight: '700',
    minWidth: 20,
    textAlign: 'center',
  },
  shareReadout: {
    minWidth: 64,
    alignItems: 'flex-end',
  },
  shareAmount: {
    fontSize: 15,
    fontWeight: '700',
  },
});

