import { CurrencyCode, DEFAULT_CURRENCY, Expense, Group, OverallBalance, Settlement } from '../types';
import { calculateOverallBalances } from './balances';

/**
 * A group's currency is the source of truth for everything in that group (the
 * first app version stored "USD" on every expense regardless). Expenses and
 * payments outside a group carry their own currency.
 */
export const expenseCurrency = (e: Pick<Expense, 'currency' | 'groupId'>, groups: Group[]): CurrencyCode => {
  const g = e.groupId ? groups.find((x) => x.id === e.groupId) : undefined;
  return g ? g.currency || DEFAULT_CURRENCY : e.currency || DEFAULT_CURRENCY;
};

export const settlementCurrency = (s: Pick<Settlement, 'currency' | 'groupId'>, groups: Group[]): CurrencyCode => {
  const g = s.groupId ? groups.find((x) => x.id === s.groupId) : undefined;
  return g ? g.currency || DEFAULT_CURRENCY : s.currency || DEFAULT_CURRENCY;
};

export const groupCurrency = (g?: Pick<Group, 'currency'>): CurrencyCode => g?.currency || DEFAULT_CURRENCY;

export interface CurrencyBalance {
  currency: CurrencyCode;
  balance: OverallBalance;
}

/**
 * Overall balances computed separately for each currency (amounts in different
 * currencies are never added together). The currency the user uses most comes
 * first; there is always at least one entry.
 */
export function overallBalancesByCurrency(
  userId: string,
  expenses: Expense[],
  settlements: Settlement[],
  usersMap: Record<string, string>,
  groups: Group[],
  fallback: CurrencyCode = DEFAULT_CURRENCY
): CurrencyBalance[] {
  const counts = new Map<CurrencyCode, number>();
  const involved = (e: Expense) => !!(e.paidBy?.[userId] || e.splits?.[userId] || e.createdBy === userId);
  for (const e of expenses) {
    if (!involved(e)) continue;
    const c = expenseCurrency(e, groups);
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  for (const s of settlements) {
    if (s.from !== userId && s.to !== userId) continue;
    const c = settlementCurrency(s, groups);
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  const currencies = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  if (!currencies.length) currencies.push(fallback);

  return currencies.map((currency) => ({
    currency,
    balance: calculateOverallBalances(
      userId,
      expenses.filter((e) => expenseCurrency(e, groups) === currency),
      settlements.filter((s) => settlementCurrency(s, groups) === currency),
      usersMap
    ),
  }));
}
