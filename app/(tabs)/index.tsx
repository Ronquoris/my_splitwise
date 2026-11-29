import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../../src/lib/dialogs';
import { Text, useTheme, Card, ThemedButton } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { BalanceCard } from '../../src/components/BalanceCard';
import { ExpenseItem } from '../../src/components/ExpenseItem';
import { SimplifyDebtsModal } from '../../src/components/SimplifyDebtsModal';
import { LoadingState } from '../../src/components/LoadingEmptyError';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

export default function DashboardScreen() {
  const { user, signOut } = useAuth();
  const {
    overallBalances,
    expenses,
    groups,
    usersMap,
    loading,
    refreshing,
    refresh,
    getGroupSimplifiedDebts,
  } = useData();
  const { colors, isDark } = useTheme();
  const router = useRouter();

  const [showSimplifyModal, setShowSimplifyModal] = useState(false);

  // Compute all simplified debts across groups
  const allSimplifiedDebts = React.useMemo(() => {
    return groups.flatMap((g) => getGroupSimplifiedDebts(g.id));
  }, [groups, getGroupSimplifiedDebts]);

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: signOut },
    ]);
  };

  if (loading && expenses.length === 0 && groups.length === 0) {
    return <LoadingState message="Loading your balances..." />;
  }

  // Get recent 5 expenses
  const recentExpenses = [...expenses]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 5);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
          />
        }
      >
        {/* User Greeting Bar */}
        <View style={styles.topBar}>
          <View>
            <Text style={[styles.greetingText, { color: colors.textSecondary }]}>
              Hello,
            </Text>
            <Text style={[styles.userName, { color: colors.text }]}>
              {user?.name || 'Friend'} 👋
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.signOutBtn, { backgroundColor: colors.neutralBg }]}
            onPress={handleSignOut}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="log-out-outline" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Quick Action Buttons */}
        <View style={styles.actionRow}>
          <ThemedButton
            style={styles.actionBtn}
            onPress={() => router.push('/expense/add')}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.actionBtnText}>Add Expense</Text>
          </ThemedButton>

          <ThemedButton
            variant="outline"
            style={styles.actionBtn}
            onPress={() => router.push('/group/create')}
          >
            <Ionicons name="people-outline" size={18} color={colors.primary} />
            <Text style={[styles.actionBtnText, { color: colors.primary }]}>New Group</Text>
          </ThemedButton>
        </View>

        {/* Balance hero card & per-person balances: one per currency (never mixed) */}
        {overallBalances.map(({ currency, balance }, i) => (
          <BalanceCard
            key={currency}
            balance={balance}
            currency={currency}
            showCurrencyLabel={overallBalances.length > 1}
            onSimplifyPress={i === 0 ? () => setShowSimplifyModal(true) : undefined}
          />
        ))}

        {/* Recent Activity / Expenses Preview */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent Expenses</Text>
          {expenses.length > 5 && (
            <TouchableOpacity onPress={() => router.push('/expenses')}>
              <Text style={[styles.viewAllLink, { color: colors.primary }]}>View All</Text>
            </TouchableOpacity>
          )}
        </View>

        {recentExpenses.length === 0 ? (
          <Card style={styles.emptyRecentCard}>
            <Ionicons name="receipt-outline" size={32} color={colors.textSecondary} />
            <Text style={[styles.emptyRecentTitle, { color: colors.text }]}>
              No expenses yet
            </Text>
            <Text style={[styles.emptyRecentSub, { color: colors.textSecondary }]}>
              Tap "Add Expense" above to record your first shared expense.
            </Text>
          </Card>
        ) : (
          recentExpenses.map((exp) => {
            const grp = groups.find((g) => g.id === exp.groupId);
            const payerId = Object.keys(exp.paidBy || {})[0];
            const payerName = usersMap[payerId] || 'Someone';

            return (
              <ExpenseItem
                key={exp.id}
                expense={exp}
                currentUserId={user?.id || ''}
                groupName={grp?.name}
                payerName={payerName}
              />
            );
          })
        )}
      </ScrollView>

      {/* Simplify Debts Modal */}
      <SimplifyDebtsModal
        visible={showSimplifyModal}
        onClose={() => setShowSimplifyModal(false)}
        groupName="All Groups"
        simplifiedDebts={allSimplifiedDebts}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  greetingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  userName: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  signOutBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 48,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  viewAllLink: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyRecentCard: {
    alignItems: 'center',
    padding: 24,
    gap: 6,
  },
  emptyRecentTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 4,
  },
  emptyRecentSub: {
    fontSize: 13,
    textAlign: 'center',
  },
});
