import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, Card, useTheme } from '../../components/Themed';
import { CurrencyCode, DEFAULT_CURRENCY, Expense } from '../types';
import { formatCurrency } from '../logic/formatters';
import { CATEGORIES, getCategoryById } from '../constants/Categories';
import { Ionicons } from '@expo/vector-icons';

interface CategoryChartProps {
  expenses: Expense[]; // all in `currency`
  currentUserId: string;
  currency?: CurrencyCode;
}

export const CategoryChart: React.FC<CategoryChartProps> = ({ expenses, currentUserId, currency = DEFAULT_CURRENCY }) => {
  const { colors, isDark } = useTheme();

  // Aggregate user's share of expenses per category
  const categoryTotals: Record<string, number> = {};
  let totalUserSpending = 0;

  for (const exp of expenses) {
    const userShare = exp.splits?.[currentUserId] || 0;
    if (userShare > 0) {
      categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + userShare;
      totalUserSpending += userShare;
    }
  }

  const categoryEntries = Object.entries(categoryTotals)
    .map(([catId, amount]) => {
      const def = getCategoryById(catId);
      const percentage = totalUserSpending > 0 ? (amount / totalUserSpending) * 100 : 0;
      return {
        ...def,
        amount,
        percentage,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  if (categoryEntries.length === 0 || totalUserSpending === 0) {
    return (
      <Card style={styles.container}>
        <Text style={[styles.title, { color: colors.text }]}>Category Breakdown</Text>
        <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
          No spending recorded for this selection.
        </Text>
      </Card>
    );
  }

  return (
    <Card style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Category Breakdown</Text>
        <Text style={[styles.totalSpend, { color: colors.text }]}>
          {formatCurrency(totalUserSpending, currency)}
        </Text>
      </View>

      {/* Proportional Stacked Segment Bar */}
      <View style={[styles.progressBar, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}>
        {categoryEntries.map((cat) => (
          <View
            key={cat.id}
            style={{
              backgroundColor: cat.color,
              width: `${Math.max(cat.percentage, 2)}%`,
              height: '100%',
            }}
          />
        ))}
      </View>

      {/* Category Legend & List */}
      <View style={styles.legendContainer}>
        {categoryEntries.map((cat) => (
          <View key={cat.id} style={styles.legendRow}>
            <View style={styles.legendLeft}>
              <View style={[styles.catIconPill, { backgroundColor: cat.color + '20' }]}>
                <Ionicons name={cat.icon as any} size={14} color={cat.color} />
              </View>
              <Text style={[styles.catName, { color: colors.text }]}>{cat.name}</Text>
            </View>

            <View style={styles.legendRight}>
              <Text style={[styles.catAmount, { color: colors.text }]}>
                {formatCurrency(cat.amount, currency)}
              </Text>
              <Text style={[styles.catPercent, { color: colors.textSecondary }]}>
                {cat.percentage.toFixed(0)}%
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  totalSpend: {
    fontSize: 18,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 14,
    marginTop: 4,
  },
  progressBar: {
    height: 12,
    borderRadius: 6,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 16,
  },
  legendContainer: {
    gap: 10,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catIconPill: {
    width: 24,
    height: 24,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  catName: {
    fontSize: 14,
    fontWeight: '500',
  },
  legendRight: {
    alignItems: 'flex-end',
  },
  catAmount: {
    fontSize: 14,
    fontWeight: '600',
  },
  catPercent: {
    fontSize: 12,
  },
});

