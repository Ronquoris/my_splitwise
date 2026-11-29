import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text, Card, useTheme, ThemedButton } from '../../components/Themed';
import { CurrencyCode, DEFAULT_CURRENCY, OverallBalance, PersonBalance } from '../types';
import { formatCurrency } from '../logic/formatters';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

interface BalanceCardProps {
  balance: OverallBalance;
  currency?: CurrencyCode;
  /** Shown when the user has balances in more than one currency. */
  showCurrencyLabel?: boolean;
  onSettlePress?: (person: PersonBalance) => void;
  onSimplifyPress?: () => void;
}

export const BalanceCard: React.FC<BalanceCardProps> = ({
  balance,
  currency = DEFAULT_CURRENCY,
  showCurrencyLabel,
  onSettlePress,
  onSimplifyPress,
}) => {
  const { colors, isDark } = useTheme();
  const router = useRouter();

  const isNetPositive = balance.netBalance > 0;
  const isNetNegative = balance.netBalance < 0;

  return (
    <View style={styles.container}>
      {/* Main Net Balance Hero Card */}
      <Card style={styles.heroCard}>
        <View style={styles.heroHeader}>
          <Text style={[styles.heroSub, { color: colors.textSecondary }]}>
            YOUR NET BALANCE{showCurrencyLabel ? ` · ${currency}` : ''}
          </Text>
          {onSimplifyPress && (
            <TouchableOpacity
              onPress={onSimplifyPress}
              style={[
                styles.simplifyPill,
                { backgroundColor: isDark ? '#1E293B' : '#EFF6FF', borderColor: colors.primary },
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="git-merge-outline" size={14} color={colors.primary} />
              <Text style={[styles.simplifyText, { color: colors.primary }]}>Simplify Debts</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text
          style={[
            styles.heroAmount,
            {
              color: isNetPositive
                ? colors.owed
                : isNetNegative
                ? colors.owe
                : colors.text,
            },
          ]}
        >
          {balance.netBalance === 0
            ? formatCurrency(0, currency)
            : formatCurrency(balance.netBalance, currency, true)}
        </Text>

        <Text style={[styles.heroStatus, { color: colors.textSecondary }]}>
          {isNetPositive
            ? 'Overall, you are owed money'
            : isNetNegative
            ? 'Overall, you owe money'
            : 'All settled up! No outstanding debts.'}
        </Text>

        {/* Breakdown Row */}
        <View style={[styles.breakdownRow, { borderTopColor: colors.cardBorder }]}>
          {/* You are owed */}
          <View style={styles.breakdownItem}>
            <View style={styles.labelWithDot}>
              <View style={[styles.dot, { backgroundColor: colors.owed }]} />
              <Text style={[styles.breakdownLabel, { color: colors.textSecondary }]}>
                You are owed
              </Text>
            </View>
            <Text style={[styles.breakdownVal, { color: colors.owed }]}>
              {formatCurrency(balance.totalOwedToUser, currency)}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

          {/* You owe */}
          <View style={styles.breakdownItem}>
            <View style={styles.labelWithDot}>
              <View style={[styles.dot, { backgroundColor: colors.owe }]} />
              <Text style={[styles.breakdownLabel, { color: colors.textSecondary }]}>You owe</Text>
            </View>
            <Text style={[styles.breakdownVal, { color: colors.owe }]}>
              {formatCurrency(balance.totalUserOwes, currency)}
            </Text>
          </View>
        </View>
      </Card>

      {/* Per-Person Balances List */}
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Individual Balances{showCurrencyLabel ? ` (${currency})` : ''}
        </Text>
        <Text style={[styles.sectionCount, { color: colors.textSecondary }]}>
          {balance.peopleBalances.length} {balance.peopleBalances.length === 1 ? 'person' : 'people'}
        </Text>
      </View>

      {balance.peopleBalances.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="checkmark-circle-outline" size={36} color={colors.owed} />
          <Text style={[styles.emptyText, { color: colors.text }]}>No individual debts</Text>
          <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
            When you add expenses with friends, your balance with each person appears here.
          </Text>
        </Card>
      ) : (
        balance.peopleBalances.map((person) => {
          const owesYou = person.netBalance > 0;
          const youOwe = person.netBalance < 0;

          return (
            <Card key={person.userId} style={styles.personCard}>
              <View style={styles.personLeft}>
                <View
                  style={[
                    styles.avatar,
                    {
                      backgroundColor: owesYou
                        ? isDark
                          ? '#064E3B'
                          : '#ECFDF5'
                        : youOwe
                        ? isDark
                          ? '#450A0A'
                          : '#FEF2F2'
                        : colors.neutralBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.avatarText,
                      { color: owesYou ? colors.owed : youOwe ? colors.owe : colors.text },
                    ]}
                  >
                    {person.name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.personInfo}>
                  <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>
                    {person.name}
                  </Text>
                  <Text
                    style={[
                      styles.personDebtPhrase,
                      { color: owesYou ? colors.owed : youOwe ? colors.owe : colors.textSecondary },
                    ]}
                  >
                    {owesYou
                      ? `Owes you ${formatCurrency(person.netBalance, currency)}`
                      : youOwe
                      ? `You owe ${formatCurrency(Math.abs(person.netBalance), currency)}`
                      : 'Settled up'}
                  </Text>
                </View>
              </View>

              {person.netBalance !== 0 && (
                <ThemedButton
                  size="sm"
                  variant={youOwe ? 'danger' : 'outline'}
                  style={styles.settleBtn}
                  onPress={() => {
                    if (onSettlePress) {
                      onSettlePress(person);
                    } else {
                      router.push({
                        pathname: '/settle/[id]',
                        params: {
                          id: person.userId,
                          name: person.name,
                          amount: Math.abs(person.netBalance),
                          direction: youOwe ? 'you_pay' : 'they_pay',
                          currency,
                        },
                      });
                    }
                  }}
                >
                  <Text
                    style={{
                      color: youOwe ? '#FFFFFF' : colors.primary,
                      fontSize: 13,
                      fontWeight: '600',
                    }}
                  >
                    Settle up
                  </Text>
                </ThemedButton>
              )}
            </Card>
          );
        })
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  heroCard: {
    padding: 20,
    marginBottom: 20,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  heroSub: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  simplifyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  simplifyText: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroAmount: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  heroStatus: {
    fontSize: 14,
    marginBottom: 16,
  },
  breakdownRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 16,
    alignItems: 'center',
  },
  breakdownItem: {
    flex: 1,
  },
  labelWithDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  breakdownLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  breakdownVal: {
    fontSize: 18,
    fontWeight: '700',
  },
  divider: {
    width: 1,
    height: 36,
    marginHorizontal: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  sectionCount: {
    fontSize: 14,
  },
  personCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    marginBottom: 10,
    minHeight: 64,
  },
  personLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '700',
  },
  personInfo: {
    flex: 1,
  },
  personName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  personDebtPhrase: {
    fontSize: 13,
    fontWeight: '500',
  },
  settleBtn: {
    minWidth: 84,
    minHeight: 38,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  emptyCard: {
    alignItems: 'center',
    padding: 24,
    gap: 8,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 4,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});

