import { Expense, Group } from '../types';
import { getCategoryById } from '../constants/Categories';

const escapeCell = (v: string | number) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const money = (cents: number) => (cents / 100).toFixed(2);

/** CSV of expenses from the current user's point of view (amounts in major units). */
export function expensesToCsv(
  expenses: Expense[],
  opts: { userId: string; usersMap: Record<string, string>; groups: Group[] }
): string {
  const header = ['Date', 'Description', 'Category', 'Group', 'Currency', 'Total', 'Paid by', 'You paid', 'Your share', 'Your net'];
  const rows = [...expenses]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
    .map((e) => {
      const paid = e.paidBy?.[opts.userId] || 0;
      const share = e.splits?.[opts.userId] || 0;
      const payers = Object.keys(e.paidBy || {})
        .map((id) => (id === opts.userId ? 'You' : opts.usersMap[id] || 'Someone'))
        .join(' + ');
      return [
        e.date,
        e.description,
        getCategoryById(e.category).name,
        opts.groups.find((g) => g.id === e.groupId)?.name || '(no group)',
        e.currency,
        money(e.amount),
        payers,
        money(paid),
        money(share),
        money(paid - share),
      ];
    });
  return [header, ...rows].map((r) => r.map(escapeCell).join(',')).join('\r\n');
}
