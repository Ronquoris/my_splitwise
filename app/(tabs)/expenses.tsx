import React, { useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
  TextInput,
} from 'react-native';
import { Alert } from '../../src/lib/dialogs';
import { shareTextFile } from '../../src/lib/share';
import { expensesToCsv } from '../../src/logic/csv';
import { todayLocal } from '../../src/logic/writes';
import { CurrencyCode } from '../../src/types';
import { Text, useTheme, Card, ThemedButton } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { ExpenseItem } from '../../src/components/ExpenseItem';
import { CategoryChart } from '../../src/components/CategoryChart';
import { EmptyState } from '../../src/components/LoadingEmptyError';
import { CATEGORIES, getCategoryById } from '../../src/constants/Categories';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

export default function ExpensesScreen() {
  const { user } = useAuth();
  const { expenses, groups, usersMap, refreshing, refresh, defaultCurrency } = useData();
  const { colors, isDark } = useTheme();
  const router = useRouter();

  // Filters state
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPerson, setSelectedPerson] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  // Filter drawer / selector modal state
  const [activeFilterModal, setActiveFilterModal] = useState<
    'group' | 'category' | 'person' | 'month' | null
  >(null);

  // Available months extracted from expenses
  const availableMonths = useMemo(() => {
    const monthsSet = new Set<string>();
    expenses.forEach((e) => {
      if (e.date) {
        // e.date is YYYY-MM-DD
        const ym = e.date.substring(0, 7);
        monthsSet.add(ym);
      }
    });
    return Array.from(monthsSet).sort().reverse();
  }, [expenses]);

  // Unique people involved in user's expenses
  const availablePeople = useMemo(() => {
    const peopleSet = new Set<string>();
    expenses.forEach((e) => {
      Object.keys(e.paidBy || {}).forEach((p) => {
        if (p !== user?.id) peopleSet.add(p);
      });
      Object.keys(e.splits || {}).forEach((p) => {
        if (p !== user?.id) peopleSet.add(p);
      });
    });
    return Array.from(peopleSet).map((id) => ({
      id,
      name: usersMap[id] || id,
    }));
  }, [expenses, user?.id, usersMap]);

  // Filtered expenses
  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((exp) => {
        // Group filter
        if (selectedGroup !== 'all' && exp.groupId !== selectedGroup) return false;
        // Category filter
        if (selectedCategory !== 'all' && exp.category !== selectedCategory) return false;
        // Person filter
        if (selectedPerson !== 'all') {
          const involved =
            (exp.paidBy && exp.paidBy[selectedPerson] !== undefined) ||
            (exp.splits && exp.splits[selectedPerson] !== undefined);
          if (!involved) return false;
        }
        // Month filter
        if (selectedMonth !== 'all' && !exp.date.startsWith(selectedMonth)) return false;
        // Text search: description, group, category, people, amount
        const q = search.trim().toLowerCase();
        if (q) {
          const haystack = [
            exp.description,
            groups.find((g) => g.id === exp.groupId)?.name || '',
            getCategoryById(exp.category).name,
            ...Object.keys({ ...exp.paidBy, ...exp.splits }).map((id) => usersMap[id] || ''),
            (exp.amount / 100).toFixed(2),
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  }, [expenses, selectedGroup, selectedCategory, selectedPerson, selectedMonth, search, groups, usersMap]);

  // The chart shows one currency (the most common in the current list); never adds currencies together.
  const chartCurrency: CurrencyCode = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of filteredExpenses) counts[e.currency] = (counts[e.currency] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    return (top as CurrencyCode) || defaultCurrency;
  }, [filteredExpenses, defaultCurrency]);
  const currenciesInList = new Set(filteredExpenses.map((e) => e.currency)).size;

  const handleExport = async () => {
    if (!filteredExpenses.length) {
      Alert.alert('Nothing to export', 'There are no expenses in the current list.');
      return;
    }
    setExporting(true);
    try {
      const csv = expensesToCsv(filteredExpenses, { userId: user?.id || '', usersMap, groups });
      await shareTextFile(`mysplitwise-expenses-${todayLocal()}.csv`, csv, 'text/csv');
    } catch (err: any) {
      Alert.alert('Export failed', err.message || 'Could not export the expenses.');
    } finally {
      setExporting(false);
    }
  };

  const activeFilterCount =
    (selectedGroup !== 'all' ? 1 : 0) +
    (selectedCategory !== 'all' ? 1 : 0) +
    (selectedPerson !== 'all' ? 1 : 0) +
    (selectedMonth !== 'all' ? 1 : 0);

  const resetFilters = () => {
    setSelectedGroup('all');
    setSelectedCategory('all');
    setSelectedPerson('all');
    setSelectedMonth('all');
    setSearch('');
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
        {/* Header */}
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Expenses</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {filteredExpenses.length} {filteredExpenses.length === 1 ? 'expense' : 'expenses'} found
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(activeFilterCount > 0 || !!search) && (
              <TouchableOpacity
                onPress={resetFilters}
                style={[styles.resetBtn, { backgroundColor: colors.neutralBg }]}
              >
                <Text style={[styles.resetText, { color: colors.primary }]}>
                  Clear{activeFilterCount ? ` (${activeFilterCount})` : ''}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={handleExport}
              disabled={exporting}
              style={[styles.resetBtn, { backgroundColor: colors.neutralBg, flexDirection: 'row', gap: 4, alignItems: 'center' }]}
              accessibilityLabel="Export to CSV"
            >
              <Ionicons name="download-outline" size={14} color={colors.primary} />
              <Text style={[styles.resetText, { color: colors.primary }]}>{exporting ? '...' : 'CSV'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Search */}
        <View style={[styles.searchBox, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
          <Ionicons name="search" size={16} color={colors.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search description, group, person, amount"
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.text }]}
            autoCorrect={false}
            returnKeyType="search"
          />
          {!!search && (
            <TouchableOpacity onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Pills Horizontal Scroll */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterBar}
          contentContainerStyle={styles.filterBarContent}
        >
          {/* Month Filter */}
          <TouchableOpacity
            style={[
              styles.filterPill,
              { backgroundColor: selectedMonth !== 'all' ? colors.primary : colors.card },
              { borderColor: colors.cardBorder },
            ]}
            onPress={() => setActiveFilterModal('month')}
          >
            <Ionicons
              name="calendar-outline"
              size={14}
              color={selectedMonth !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                { color: selectedMonth !== 'all' ? '#FFFFFF' : colors.text },
              ]}
            >
              {selectedMonth === 'all' ? 'Month' : selectedMonth}
            </Text>
            <Ionicons
              name="chevron-down"
              size={12}
              color={selectedMonth !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
          </TouchableOpacity>

          {/* Group Filter */}
          <TouchableOpacity
            style={[
              styles.filterPill,
              { backgroundColor: selectedGroup !== 'all' ? colors.primary : colors.card },
              { borderColor: colors.cardBorder },
            ]}
            onPress={() => setActiveFilterModal('group')}
          >
            <Ionicons
              name="people-outline"
              size={14}
              color={selectedGroup !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                { color: selectedGroup !== 'all' ? '#FFFFFF' : colors.text },
              ]}
              numberOfLines={1}
            >
              {selectedGroup === 'all'
                ? 'Group'
                : groups.find((g) => g.id === selectedGroup)?.name || 'Group'}
            </Text>
            <Ionicons
              name="chevron-down"
              size={12}
              color={selectedGroup !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
          </TouchableOpacity>

          {/* Category Filter */}
          <TouchableOpacity
            style={[
              styles.filterPill,
              { backgroundColor: selectedCategory !== 'all' ? colors.primary : colors.card },
              { borderColor: colors.cardBorder },
            ]}
            onPress={() => setActiveFilterModal('category')}
          >
            <Ionicons
              name="pricetag-outline"
              size={14}
              color={selectedCategory !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                { color: selectedCategory !== 'all' ? '#FFFFFF' : colors.text },
              ]}
            >
              {selectedCategory === 'all'
                ? 'Category'
                : getCategoryById(selectedCategory).name}
            </Text>
            <Ionicons
              name="chevron-down"
              size={12}
              color={selectedCategory !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
          </TouchableOpacity>

          {/* Person Filter */}
          <TouchableOpacity
            style={[
              styles.filterPill,
              { backgroundColor: selectedPerson !== 'all' ? colors.primary : colors.card },
              { borderColor: colors.cardBorder },
            ]}
            onPress={() => setActiveFilterModal('person')}
          >
            <Ionicons
              name="person-outline"
              size={14}
              color={selectedPerson !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
            <Text
              style={[
                styles.filterPillText,
                { color: selectedPerson !== 'all' ? '#FFFFFF' : colors.text },
              ]}
            >
              {selectedPerson === 'all'
                ? 'Friend'
                : usersMap[selectedPerson] || 'Friend'}
            </Text>
            <Ionicons
              name="chevron-down"
              size={12}
              color={selectedPerson !== 'all' ? '#FFFFFF' : colors.textSecondary}
            />
          </TouchableOpacity>
        </ScrollView>

        {/* Monthly Category Spending Chart */}
        <CategoryChart
          expenses={filteredExpenses.filter((e) => e.currency === chartCurrency)}
          currentUserId={user?.id || ''}
          currency={chartCurrency}
        />
        {currenciesInList > 1 && (
          <Text style={[styles.subtitle, { color: colors.textSecondary, marginBottom: 8 }]}>
            Chart shows {chartCurrency} expenses only. Filter by group to see other currencies.
          </Text>
        )}

        {/* Expenses List */}
        <View style={styles.listHeader}>
          <Text style={[styles.listTitle, { color: colors.text }]}>Transactions</Text>
        </View>

        {filteredExpenses.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title="No matching expenses"
            description="Try modifying your filters or tap Add to log a new expense."
            actionTitle="Add Expense"
            onActionPress={() => router.push('/expense/add')}
          />
        ) : (
          filteredExpenses.map((exp) => {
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

      {/* Filter Selection Modal */}
      <Modal
        visible={activeFilterModal !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveFilterModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {activeFilterModal === 'month' && 'Filter by Month'}
                {activeFilterModal === 'group' && 'Filter by Group'}
                {activeFilterModal === 'category' && 'Filter by Category'}
                {activeFilterModal === 'person' && 'Filter by Friend'}
              </Text>
              <TouchableOpacity onPress={() => setActiveFilterModal(null)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.optionsList}>
              {/* Option "All" */}
              <TouchableOpacity
                style={[styles.optionItem, { borderBottomColor: colors.cardBorder }]}
                onPress={() => {
                  if (activeFilterModal === 'month') setSelectedMonth('all');
                  if (activeFilterModal === 'group') setSelectedGroup('all');
                  if (activeFilterModal === 'category') setSelectedCategory('all');
                  if (activeFilterModal === 'person') setSelectedPerson('all');
                  setActiveFilterModal(null);
                }}
              >
                <Text style={[styles.optionText, { color: colors.primary, fontWeight: '700' }]}>
                  All
                </Text>
              </TouchableOpacity>

              {/* Month Options */}
              {activeFilterModal === 'month' &&
                availableMonths.map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.optionItem, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => {
                      setSelectedMonth(m);
                      setActiveFilterModal(null);
                    }}
                  >
                    <Text style={[styles.optionText, { color: colors.text }]}>{m}</Text>
                    {selectedMonth === m && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                  </TouchableOpacity>
                ))}

              {/* Group Options */}
              {activeFilterModal === 'group' &&
                groups.map((g) => (
                  <TouchableOpacity
                    key={g.id}
                    style={[styles.optionItem, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => {
                      setSelectedGroup(g.id);
                      setActiveFilterModal(null);
                    }}
                  >
                    <Text style={[styles.optionText, { color: colors.text }]}>{g.name}</Text>
                    {selectedGroup === g.id && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                  </TouchableOpacity>
                ))}

              {/* Category Options */}
              {activeFilterModal === 'category' &&
                CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.optionItem, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => {
                      setSelectedCategory(c.id);
                      setActiveFilterModal(null);
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name={c.icon as any} size={18} color={c.color} />
                      <Text style={[styles.optionText, { color: colors.text }]}>{c.name}</Text>
                    </View>
                    {selectedCategory === c.id && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                  </TouchableOpacity>
                ))}

              {/* Person Options */}
              {activeFilterModal === 'person' &&
                availablePeople.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.optionItem, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => {
                      setSelectedPerson(p.id);
                      setActiveFilterModal(null);
                    }}
                  >
                    <Text style={[styles.optionText, { color: colors.text }]}>{p.name}</Text>
                    {selectedPerson === p.id && <Ionicons name="checkmark" size={18} color={colors.primary} />}
                  </TouchableOpacity>
                ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
    marginBottom: 14,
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
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  resetText: {
    fontSize: 13,
    fontWeight: '600',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 44,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
  },
  filterBar: {
    marginBottom: 16,
  },
  filterBarContent: {
    gap: 8,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    minHeight: 38,
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '600',
    maxWidth: 120,
  },
  listHeader: {
    marginBottom: 10,
    marginTop: 6,
  },
  listTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '65%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  optionsList: {
    marginBottom: 16,
  },
  optionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  optionText: {
    fontSize: 16,
  },
});

