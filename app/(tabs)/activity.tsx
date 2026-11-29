import React from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { Text, useTheme, Card } from '../../components/Themed';
import { useData } from '../../src/context/DataContext';
import { EmptyState } from '../../src/components/LoadingEmptyError';
import { formatRelativeTime } from '../../src/logic/formatters';
import { Ionicons } from '@expo/vector-icons';

export default function ActivityScreen() {
  const { activities, groups, refreshing, refresh } = useData();
  const { colors, isDark } = useTheme();

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'expense_added':
        return { icon: 'add-circle', color: colors.owed, bg: isDark ? '#064E3B' : '#ECFDF5' };
      case 'expense_updated':
        return { icon: 'create', color: colors.primary, bg: isDark ? '#1E293B' : '#EFF6FF' };
      case 'expense_deleted':
        return { icon: 'trash', color: colors.owe, bg: isDark ? '#450A0A' : '#FEF2F2' };
      case 'settlement_added':
        return { icon: 'cash', color: '#10B981', bg: isDark ? '#064E3B' : '#ECFDF5' };
      case 'group_created':
        return { icon: 'people', color: colors.primary, bg: isDark ? '#1E293B' : '#EFF6FF' };
      case 'group_updated':
        return { icon: 'settings', color: colors.primary, bg: isDark ? '#1E293B' : '#EFF6FF' };
      case 'group_deleted':
        return { icon: 'trash-bin', color: colors.owe, bg: isDark ? '#450A0A' : '#FEF2F2' };
      case 'member_added':
        return { icon: 'person-add', color: colors.owed, bg: isDark ? '#064E3B' : '#ECFDF5' };
      case 'member_removed':
        return { icon: 'person-remove', color: colors.owe, bg: isDark ? '#450A0A' : '#FEF2F2' };
      case 'member_left':
        return { icon: 'exit', color: colors.textSecondary, bg: colors.neutralBg };
      default:
        return { icon: 'notifications', color: colors.textSecondary, bg: colors.neutralBg };
    }
  };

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
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Activity Feed</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Realtime history of shared expenses and settlements
          </Text>
        </View>

        {activities.length === 0 ? (
          <EmptyState
            icon="pulse-outline"
            title="No activity yet"
            description="When anyone creates an expense, updates a payment, or settles debts, it will be logged here."
          />
        ) : (
          activities.map((act) => {
            const meta = getActivityIcon(act.type);
            const grp = groups.find((g) => g.id === act.groupId);

            return (
              <Card key={act.id} style={styles.activityCard}>
                <View style={[styles.iconWrapper, { backgroundColor: meta.bg }]}>
                  <Ionicons name={meta.icon as any} size={22} color={meta.color} />
                </View>

                <View style={styles.contentCol}>
                  <Text style={[styles.descText, { color: colors.text }]}>
                    <Text style={{ fontWeight: '700' }}>{act.actorName} </Text>
                    {act.description}
                  </Text>

                  <View style={styles.metaRow}>
                    {grp && (
                      <Text style={[styles.groupTag, { color: colors.primary }]}>
                        {grp.name} •{' '}
                      </Text>
                    )}
                    <Text style={[styles.timeText, { color: colors.textSecondary }]}>
                      {formatRelativeTime(act.createdAt)}
                    </Text>
                  </View>
                </View>
              </Card>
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
  header: {
    marginBottom: 16,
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
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    marginBottom: 10,
    minHeight: 64,
  },
  iconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  contentCol: {
    flex: 1,
  },
  descText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  groupTag: {
    fontSize: 12,
    fontWeight: '600',
  },
  timeText: {
    fontSize: 12,
  },
});

