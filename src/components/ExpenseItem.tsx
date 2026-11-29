import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text, Card, useTheme } from '../../components/Themed';
import { Expense } from '../types';
import { formatCurrency, formatDate } from '../logic/formatters';
import { getCategoryById } from '../constants/Categories';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

interface ExpenseItemProps {
  expense: Expense;
  currentUserId: string;
  groupName?: string;
  payerName?: string;
  onPress?: () => void;
}

export const ExpenseItem: React.FC<ExpenseItemProps> = ({
  expense,
  currentUserId,
  groupName,
  payerName,
  onPress,
}) => {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const category = getCategoryById(expense.category);

  const myPaid = expense.paidBy?.[currentUserId] || 0;
  const myShare = expense.splits?.[currentUserId] || 0;
  const netImpact = myPaid - myShare;

  const isPositive = netImpact > 0;
  const isNegative = netImpact < 0;

  const handlePress = () => {
    if (onPress) {
      onPress();
    } else {
      router.push({
        pathname: '/expense/[id]',
        params: { id: expense.id },
      });
    }
  };

  return (
    <TouchableOpacity activeOpacity={0.7} onPress={handlePress}>
      <Card style={styles.card}>
        <View style={styles.leftRow}>
          {/* Category Icon Badge */}
          <View style={[styles.iconContainer, { backgroundColor: category.color + '20' }]}>
            <Ionicons name={category.icon as any} size={22} color={category.color} />
          </View>

          {/* Details */}
          <View style={styles.infoCol}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {expense.description}
            </Text>
            <View style={styles.subRow}>
              {groupName ? (
                <Text style={[styles.groupBadge, { color: colors.primary }]}>
                  {groupName} •{' '}
                </Text>
              ) : null}
              <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                {formatDate(expense.date)}
              </Text>
              {expense.recurrence ? (
                <Ionicons name="repeat" size={13} color={colors.textSecondary} style={{ marginLeft: 6 }} />
              ) : null}
              {expense.hasReceipt ? (
                <Ionicons name="image-outline" size={13} color={colors.textSecondary} style={{ marginLeft: 6 }} />
              ) : null}
            </View>
            <Text style={[styles.paidText, { color: colors.textSecondary }]}>
              {myPaid > 0 && myPaid === expense.amount
                ? 'You paid full'
                : myPaid > 0
                ? `You paid ${formatCurrency(myPaid, expense.currency)}`
                : `${payerName || 'Someone'} paid ${formatCurrency(expense.amount, expense.currency)}`}
            </Text>
          </View>
        </View>

        {/* Right Balance Impact */}
        <View style={styles.rightCol}>
          {isPositive ? (
            <View style={styles.impactWrapper}>
              <Text style={[styles.impactLabel, { color: colors.owed }]}>you lent</Text>
              <Text style={[styles.impactAmount, { color: colors.owed }]}>
                +{formatCurrency(netImpact, expense.currency)}
              </Text>
            </View>
          ) : isNegative ? (
            <View style={styles.impactWrapper}>
              <Text style={[styles.impactLabel, { color: colors.owe }]}>you borrowed</Text>
              <Text style={[styles.impactAmount, { color: colors.owe }]}>
                -{formatCurrency(Math.abs(netImpact), expense.currency)}
              </Text>
            </View>
          ) : (
            <View style={styles.impactWrapper}>
              <Text style={[styles.impactLabel, { color: colors.textSecondary }]}>no balance</Text>
              <Text style={[styles.impactAmount, { color: colors.textSecondary }]}>
                {formatCurrency(0, expense.currency)}
              </Text>
            </View>
          )}
        </View>
      </Card>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    marginBottom: 8,
    minHeight: 72,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  infoCol: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  groupBadge: {
    fontSize: 12,
    fontWeight: '600',
  },
  dateText: {
    fontSize: 12,
  },
  paidText: {
    fontSize: 12,
  },
  rightCol: {
    alignItems: 'flex-end',
  },
  impactWrapper: {
    alignItems: 'flex-end',
  },
  impactLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  impactAmount: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 1,
  },
});

