import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { Text, useTheme, Card, ThemedButton } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { ExpenseItem } from '../../src/components/ExpenseItem';
import { SimplifyDebtsModal } from '../../src/components/SimplifyDebtsModal';
import { EmptyState } from '../../src/components/LoadingEmptyError';
import { formatCurrency } from '../../src/logic/formatters';
import { Alert, confirmAsync } from '../../src/lib/dialogs';
import { DEFAULT_CURRENCY } from '../../src/types';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const {
    groups,
    expenses,
    getGroupBalances,
    getGroupSimplifiedDebts,
    getGroupMembers,
    getMemberGroupBalance,
    removeGroupMember,
    usersMap,
    refreshing,
    refresh,
  } = useData();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const { colors, isDark } = useTheme();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'expenses' | 'balances' | 'members'>('expenses');
  const [showSimplifyModal, setShowSimplifyModal] = useState(false);

  const group = groups.find((g) => g.id === id);

  if (!group) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.owe} />
          <Text style={[styles.title, { color: colors.text }]}>Group not found</Text>
          <ThemedButton title="Go Back" onPress={() => router.back()} style={{ marginTop: 16 }} />
        </View>
      </SafeAreaView>
    );
  }

  const groupExpenses = expenses
    .filter((e) => e.groupId === group.id)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const groupBalances = getGroupBalances(group.id);
  const simplifiedDebts = getGroupSimplifiedDebts(group.id);
  const members = getGroupMembers(group.id);

  const isNetPositive = groupBalances.netBalance > 0;
  const isNetNegative = groupBalances.netBalance < 0;
  const currency = group.currency || DEFAULT_CURRENCY;
  const isCreator = group.createdBy === user?.id;

  const handleRemoveMember = async (memberId: string, memberName: string) => {
    const leaving = memberId === user?.id;
    const ok = await confirmAsync(
      leaving ? 'Leave group?' : `Remove ${memberName}?`,
      leaving
        ? `You will no longer see "${group.name}" or its expenses.`
        : `${memberName} will no longer see this group. Past expenses stay as they are.`,
      leaving ? 'Leave' : 'Remove',
      true
    );
    if (!ok) return;
    setRemovingId(memberId);
    try {
      await removeGroupMember(group.id, memberId);
      if (leaving) router.replace('/(tabs)/groups');
    } catch (err: any) {
      Alert.alert('Not possible', err.message || 'Could not update the group.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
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
        {/* Nav Bar */}
        <View style={styles.navBar}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.neutralBg }]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              style={[styles.actionIconBtn, { backgroundColor: colors.neutralBg }]}
              onPress={() => router.push(`/group/add-member?groupId=${group.id}`)}
              accessibilityLabel="Add member"
            >
              <Ionicons name="person-add-outline" size={20} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionIconBtn, { backgroundColor: colors.neutralBg }]}
              onPress={() => router.push(`/group/edit?groupId=${group.id}`)}
              accessibilityLabel="Group settings"
            >
              <Ionicons name="settings-outline" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Group Header Hero */}
        <Card style={styles.heroCard}>
          <Text style={[styles.groupTitle, { color: colors.text }]}>{group.name}</Text>
          <Text style={[styles.memberCountText, { color: colors.textSecondary }]}>
            {members.length} {members.length === 1 ? 'member' : 'members'}
          </Text>

          <View style={styles.balanceSummary}>
            <Text style={[styles.balanceSub, { color: colors.textSecondary }]}>
              YOUR BALANCE IN GROUP
            </Text>
            <Text
              style={[
                styles.balanceAmount,
                {
                  color: isNetPositive
                    ? colors.owed
                    : isNetNegative
                    ? colors.owe
                    : colors.text,
                },
              ]}
            >
              {formatCurrency(groupBalances.netBalance, currency, groupBalances.netBalance !== 0)}
            </Text>
            <Text style={[styles.balanceStatus, { color: colors.textSecondary }]}>
              {isNetPositive
                ? 'You are owed in this group'
                : isNetNegative
                ? 'You owe in this group'
                : 'You are all settled up in this group'}
            </Text>
          </View>

          {/* Action Row */}
          <View style={styles.heroActionRow}>
            <ThemedButton
              size="sm"
              style={styles.heroBtn}
              onPress={() =>
                router.push({
                  pathname: '/expense/add',
                  params: { defaultGroupId: group.id },
                })
              }
            >
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.btnText}>Add Expense</Text>
            </ThemedButton>

            <ThemedButton
              size="sm"
              variant="outline"
              style={styles.heroBtn}
              onPress={() => setShowSimplifyModal(true)}
            >
              <Ionicons name="git-merge-outline" size={16} color={colors.primary} />
              <Text style={[styles.btnText, { color: colors.primary }]}>Simplify Debts</Text>
            </ThemedButton>
          </View>
        </Card>

        {/* View Tabs */}
        <View style={[styles.tabsRow, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'expenses' && { backgroundColor: colors.card }]}
            onPress={() => setActiveTab('expenses')}
          >
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'expenses' ? colors.primary : colors.textSecondary },
                activeTab === 'expenses' && { fontWeight: '700' },
              ]}
            >
              Expenses ({groupExpenses.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'balances' && { backgroundColor: colors.card }]}
            onPress={() => setActiveTab('balances')}
          >
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'balances' ? colors.primary : colors.textSecondary },
                activeTab === 'balances' && { fontWeight: '700' },
              ]}
            >
              Balances ({groupBalances.pairwise.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'members' && { backgroundColor: colors.card }]}
            onPress={() => setActiveTab('members')}
          >
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'members' ? colors.primary : colors.textSecondary },
                activeTab === 'members' && { fontWeight: '700' },
              ]}
            >
              Members ({members.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Tab 1: Expenses */}
        {activeTab === 'expenses' && (
          <View>
            {groupExpenses.length === 0 ? (
              <EmptyState
                icon="receipt-outline"
                title="No expenses yet"
                description="Tap 'Add Expense' above to log this group's first shared expense."
                actionTitle="Add Expense"
                onActionPress={() =>
                  router.push({
                    pathname: '/expense/add',
                    params: { defaultGroupId: group.id },
                  })
                }
              />
            ) : (
              groupExpenses.map((exp) => {
                const payerId = Object.keys(exp.paidBy || {})[0];
                const payerName = usersMap[payerId] || 'Someone';

                return (
                  <ExpenseItem
                    key={exp.id}
                    expense={exp}
                    currentUserId={user?.id || ''}
                    payerName={payerName}
                  />
                );
              })
            )}
          </View>
        )}

        {/* Tab 2: Balances */}
        {activeTab === 'balances' && (
          <View>
            {groupBalances.pairwise.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Ionicons name="checkmark-done-circle" size={40} color={colors.owed} />
                <Text style={[styles.emptyCardTitle, { color: colors.text }]}>All Settled Up!</Text>
                <Text style={[styles.emptyCardSub, { color: colors.textSecondary }]}>
                  Nobody owes anything in this group.
                </Text>
              </Card>
            ) : (
              groupBalances.pairwise.map((debt, idx) => (
                <Card key={idx} style={styles.debtCard}>
                  <View style={styles.debtRow}>
                    <View style={styles.debtInfo}>
                      <Text style={[styles.debtName, { color: colors.text }]}>
                        <Text style={{ fontWeight: '700' }}>{debt.fromName}</Text> owes{' '}
                        <Text style={{ fontWeight: '700' }}>{debt.toName}</Text>
                      </Text>
                    </View>
                    <Text style={[styles.debtAmount, { color: colors.text }]}>
                      {formatCurrency(debt.amount, currency)}
                    </Text>
                  </View>

                  <ThemedButton
                    size="sm"
                    variant="outline"
                    title="Settle Up"
                    style={{ marginTop: 8 }}
                    onPress={() =>
                      router.push({
                        pathname: '/settle/[id]',
                        params: {
                          id: debt.from,
                          name: debt.fromName,
                          toId: debt.to,
                          toName: debt.toName,
                          amount: debt.amount,
                          groupId: group.id,
                          currency,
                        },
                      })
                    }
                  />
                </Card>
              ))
            )}
          </View>
        )}

        {/* Tab 3: Members */}
        {activeTab === 'members' && (
          <Card style={styles.membersCard}>
            {members.map((m) => (
              <View
                key={m.id}
                style={[styles.memberRow, { borderBottomColor: colors.cardBorder }]}
              >
                <View style={styles.memberLeft}>
                  <View style={[styles.avatar, { backgroundColor: colors.neutralBg }]}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {m.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View>
                    <Text style={[styles.mName, { color: colors.text }]}>
                      {m.name} {m.id === user?.id ? '(You)' : ''}
                    </Text>
                    {m.isGuest ? (
                      <Text style={[styles.mSub, { color: colors.textSecondary }]}>
                        Guest member
                      </Text>
                    ) : m.id.startsWith('pending_') ? (
                      <Text style={[styles.mSub, { color: colors.textSecondary }]}>
                        Invited · joins when {m.email} signs up
                      </Text>
                    ) : (
                      !!m.email && (
                        <Text style={[styles.mSub, { color: colors.textSecondary }]}>
                          {m.email}
                        </Text>
                      )
                    )}
                    {(() => {
                      const bal = getMemberGroupBalance(group.id, m.id);
                      if (bal === 0) return null;
                      return (
                        <Text style={[styles.mSub, { color: bal > 0 ? colors.owed : colors.owe }]}>
                          {bal > 0 ? 'is owed ' : 'owes '}
                          {formatCurrency(Math.abs(bal), currency)}
                        </Text>
                      );
                    })()}
                  </View>
                </View>
                {(m.id === user?.id || isCreator) && (
                  <TouchableOpacity
                    onPress={() => handleRemoveMember(m.id, m.name)}
                    disabled={removingId !== null}
                    hitSlop={8}
                    style={[styles.removeBtn, { borderColor: colors.cardBorder }]}
                    accessibilityLabel={m.id === user?.id ? 'Leave group' : `Remove ${m.name}`}
                  >
                    <Text style={{ color: colors.owe, fontWeight: '600', fontSize: 13 }}>
                      {removingId === m.id ? '...' : m.id === user?.id ? 'Leave' : 'Remove'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}

            <ThemedButton
              size="sm"
              variant="outline"
              style={{ marginTop: 12 }}
              onPress={() => router.push(`/group/add-member?groupId=${group.id}`)}
            >
              <Ionicons name="person-add" size={16} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '600', marginLeft: 6 }}>
                Add Another Member or Guest
              </Text>
            </ThemedButton>
          </Card>
        )}
      </ScrollView>

      {/* Simplify Debts Modal */}
      <SimplifyDebtsModal
        visible={showSimplifyModal}
        onClose={() => setShowSimplifyModal(false)}
        groupId={group.id}
        groupName={group.name}
        simplifiedDebts={simplifiedDebts}
      />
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
  actionIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroCard: {
    alignItems: 'center',
    padding: 20,
    marginBottom: 16,
  },
  groupTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  memberCountText: {
    fontSize: 13,
    marginTop: 2,
    marginBottom: 16,
  },
  balanceSummary: {
    alignItems: 'center',
    marginBottom: 16,
  },
  balanceSub: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  balanceAmount: {
    fontSize: 32,
    fontWeight: '800',
    marginBottom: 2,
  },
  balanceStatus: {
    fontSize: 13,
  },
  heroActionRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  heroBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  tabsRow: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    marginBottom: 14,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 9,
    minHeight: 44,
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  debtCard: {
    padding: 14,
    marginBottom: 10,
  },
  debtRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  debtInfo: {
    flex: 1,
    marginRight: 10,
  },
  debtName: {
    fontSize: 15,
  },
  debtAmount: {
    fontSize: 16,
    fontWeight: '700',
  },
  membersCard: {
    padding: 16,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  memberLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mName: {
    fontSize: 15,
    fontWeight: '600',
  },
  mSub: {
    fontSize: 12,
  },
  removeBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: 'center',
  },
  emptyCard: {
    alignItems: 'center',
    padding: 32,
    gap: 8,
  },
  emptyCardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyCardSub: {
    fontSize: 13,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginTop: 8,
  },
});

