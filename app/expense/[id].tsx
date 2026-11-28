import React from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { Text, useTheme, Card, ThemedButton } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { formatCurrency, formatDate } from '../../src/logic/formatters';
import { getCategoryById } from '../../src/constants/Categories';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ExpenseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { expenses, groups, usersMap, deleteExpense } = useData();
  const { colors, isDark } = useTheme();
  const router = useRouter();

  const expense = expenses.find((e) => e.id === id);

  if (!expense) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={styles.notFound}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.owe} />
          <Text style={[styles.notFoundText, { color: colors.text }]}>Expense not found</Text>
          <ThemedButton title="Go Back" onPress={() => router.back()} style={{ marginTop: 16 }} />
        </View>
      </SafeAreaView>
    );
  }

  const group = groups.find((g) => g.id === expense.groupId);
  const category = getCategoryById(expense.category);

  const myPaid = expense.paidBy?.[user?.id || ''] || 0;
  const myShare = expense.splits?.[user?.id || ''] || 0;
  const netImpact = myPaid - myShare;

  const handleDelete = () => {
    Alert.alert(
      'Delete Expense',
      `Are you sure you want to delete "${expense.description}"? This will update all group balances.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteExpense(expense.id);
              router.back();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Failed to delete expense.');
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Navigation Bar */}
        <View style={styles.navBar}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.neutralBg }]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.actionIcons}>
            <TouchableOpacity
              style={[styles.actionIconBtn, { backgroundColor: colors.neutralBg }]}
              onPress={() => router.push(`/expense/add?id=${expense.id}`)}
            >
              <Ionicons name="create-outline" size={20} color={colors.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionIconBtn, { backgroundColor: colors.oweBg }]}
              onPress={handleDelete}
            >
              <Ionicons name="trash-outline" size={20} color={colors.owe} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Hero Card */}
        <Card style={styles.heroCard}>
          <View style={[styles.catPill, { backgroundColor: category.color + '20' }]}>
            <Ionicons name={category.icon as any} size={20} color={category.color} />
            <Text style={[styles.catName, { color: category.color }]}>{category.name}</Text>
          </View>

          <Text style={[styles.description, { color: colors.text }]}>{expense.description}</Text>
          <Text style={[styles.totalAmount, { color: colors.text }]}>
            {formatCurrency(expense.amount, expense.currency)}
          </Text>

          <View style={styles.metaRow}>
            {group && (
              <Text style={[styles.groupName, { color: colors.primary }]}>{group.name} • </Text>
            )}
            <Text style={[styles.dateText, { color: colors.textSecondary }]}>
              {formatDate(expense.date)}
            </Text>
          </View>

          {/* User's impact box */}
          <View
            style={[
              styles.impactBox,
              {
                backgroundColor:
                  netImpact > 0
                    ? isDark
                      ? '#064E3B'
                      : '#ECFDF5'
                    : netImpact < 0
                    ? isDark
                      ? '#450A0A'
                      : '#FEF2F2'
                    : colors.neutralBg,
              },
            ]}
          >
            <Text
              style={[
                styles.impactText,
                {
                  color:
                    netImpact > 0
                      ? colors.owed
                      : netImpact < 0
                      ? colors.owe
                      : colors.textSecondary,
                },
              ]}
            >
              {netImpact > 0
                ? `You lent ${formatCurrency(netImpact, expense.currency)} in this expense`
                : netImpact < 0
                ? `You borrowed ${formatCurrency(Math.abs(netImpact), expense.currency)} in this expense`
                : 'You are even on this expense'}
            </Text>
          </View>
        </Card>

        {/* Paid By Breakdown */}
        <Card style={styles.sectionCard}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Paid By</Text>
          {Object.entries(expense.paidBy || {}).map(([payerId, amt]) => (
            <View key={payerId} style={styles.breakdownRow}>
              <Text style={[styles.partyName, { color: colors.text }]}>
                {payerId === user?.id ? 'You' : usersMap[payerId] || 'Someone'}
              </Text>
              <Text style={[styles.partyAmount, { color: colors.owed }]}>
                {formatCurrency(amt, expense.currency)}
              </Text>
            </View>
          ))}
        </Card>

        {/* Splits Breakdown */}
        <Card style={styles.sectionCard}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Split Breakdown ({expense.splitType || 'EQUAL'})
          </Text>
          {Object.entries(expense.splits || {}).map(([memberId, share]) => (
            <View key={memberId} style={styles.breakdownRow}>
              <Text style={[styles.partyName, { color: colors.text }]}>
                {memberId === user?.id ? 'You' : usersMap[memberId] || 'Member'}
              </Text>
              <Text style={[styles.partyAmount, { color: colors.text }]}>
                {formatCurrency(share, expense.currency)}
              </Text>
            </View>
          ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  navBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionIcons: {
    flexDirection: 'row',
    gap: 8,
  },
  actionIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroCard: {
    alignItems: 'center',
    padding: 24,
    marginBottom: 16,
  },
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginBottom: 12,
  },
  catName: {
    fontSize: 13,
    fontWeight: '700',
  },
  description: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  totalAmount: {
    fontSize: 36,
    fontWeight: '800',
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  groupName: {
    fontSize: 13,
    fontWeight: '600',
  },
  dateText: {
    fontSize: 13,
  },
  impactBox: {
    width: '100%',
    padding: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  impactText: {
    fontSize: 14,
    fontWeight: '600',
  },
  sectionCard: {
    padding: 16,
    marginBottom: 14,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 36,
  },
  partyName: {
    fontSize: 15,
    fontWeight: '500',
  },
  partyAmount: {
    fontSize: 15,
    fontWeight: '700',
  },
  notFound: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  notFoundText: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 8,
  },
});

