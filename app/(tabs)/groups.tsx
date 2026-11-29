import React from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { Text, useTheme, Card, ThemedButton } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { EmptyState } from '../../src/components/LoadingEmptyError';
import { formatCurrency } from '../../src/logic/formatters';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

export default function GroupsScreen() {
  const { user } = useAuth();
  const { groups, expenses, getGroupBalances, refreshing, refresh } = useData();
  const { colors, isDark } = useTheme();
  const router = useRouter();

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
        {/* Header with Create Button */}
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Your Groups</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Organize trips, apartments, and outings
            </Text>
          </View>

          <ThemedButton
            size="sm"
            onPress={() => router.push('/group/create')}
            style={styles.newGroupBtn}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.newGroupBtnText}>Create</Text>
          </ThemedButton>
        </View>

        {groups.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="No Groups Yet"
            description="Create a group like 'Trip to Goa' or 'Flat 402' to start sharing expenses together."
            actionTitle="Create Your First Group"
            onActionPress={() => router.push('/group/create')}
          />
        ) : (
          groups.map((group) => {
            const groupBalances = getGroupBalances(group.id);
            const memberCount = Object.keys(group.members || {}).length;
            const groupExpCount = expenses.filter((e) => e.groupId === group.id).length;

            const isOwed = groupBalances.netBalance > 0;
            const owes = groupBalances.netBalance < 0;

            return (
              <TouchableOpacity
                key={group.id}
                activeOpacity={0.7}
                onPress={() => router.push(`/group/${group.id}`)}
              >
                <Card style={styles.groupCard}>
                  <View style={styles.groupMain}>
                    <View
                      style={[
                        styles.groupIcon,
                        {
                          backgroundColor: isDark ? '#1E293B' : '#EFF6FF',
                          borderColor: colors.cardBorder,
                        },
                      ]}
                    >
                      <Ionicons name="people" size={24} color={colors.primary} />
                    </View>

                    <View style={styles.groupInfo}>
                      <Text style={[styles.groupName, { color: colors.text }]} numberOfLines={1}>
                        {group.name}
                      </Text>
                      <Text style={[styles.groupMeta, { color: colors.textSecondary }]}>
                        {memberCount} {memberCount === 1 ? 'member' : 'members'} • {groupExpCount}{' '}
                        {groupExpCount === 1 ? 'expense' : 'expenses'} • {group.currency || 'INR'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.balanceCol}>
                    {isOwed ? (
                      <View style={styles.balanceWrapper}>
                        <Text style={[styles.balanceStatus, { color: colors.owed }]}>
                          you are owed
                        </Text>
                        <Text style={[styles.balanceAmount, { color: colors.owed }]}>
                          +{formatCurrency(groupBalances.netBalance, group.currency)}
                        </Text>
                      </View>
                    ) : owes ? (
                      <View style={styles.balanceWrapper}>
                        <Text style={[styles.balanceStatus, { color: colors.owe }]}>
                          you owe
                        </Text>
                        <Text style={[styles.balanceAmount, { color: colors.owe }]}>
                          -{formatCurrency(Math.abs(groupBalances.netBalance), group.currency)}
                        </Text>
                      </View>
                    ) : (
                      <Text style={[styles.settledText, { color: colors.textSecondary }]}>
                        Settled
                      </Text>
                    )}
                    <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  newGroupBtn: {
    flexDirection: 'row',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 14,
  },
  newGroupBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    marginBottom: 12,
    minHeight: 76,
  },
  groupMain: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  groupIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  groupInfo: {
    flex: 1,
  },
  groupName: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 2,
  },
  groupMeta: {
    fontSize: 13,
  },
  balanceCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  balanceWrapper: {
    alignItems: 'flex-end',
  },
  balanceStatus: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  balanceAmount: {
    fontSize: 16,
    fontWeight: '700',
  },
  settledText: {
    fontSize: 14,
    fontWeight: '500',
  },
});

