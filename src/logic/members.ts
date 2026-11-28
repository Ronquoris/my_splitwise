import { Expense, Settlement } from '../types';

/**
 * Firebase RTDB keys cannot contain . # $ [ ] /
 * Emails are normalised to lowercase and '.' is replaced with ','.
 * Must stay in sync with the `invites` rule in database.rules.json.
 */
export function emailToKey(email: string): string | null {
  const clean = email.trim().toLowerCase();
  if (!clean || /[#$\[\]\/]/.test(clean)) return null;
  return clean.split('.').join(',');
}

/** Member id used for someone invited by email who has not registered yet. */
export function pendingMemberId(email: string): string | null {
  const key = emailToKey(email);
  return key ? `pending_${key.replace(/[^a-z0-9_]/g, '_')}` : null;
}

function renameKey<T>(
  obj: Record<string, T> | undefined,
  fromId: string,
  toId: string
): Record<string, T> | undefined {
  if (!obj || !(fromId in obj)) return obj;
  const next: Record<string, T> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = k === fromId ? toId : k;
    if (key in next && typeof v === 'number' && typeof next[key] === 'number') {
      next[key] = ((next[key] as unknown as number) + v) as unknown as T;
    } else {
      next[key] = v;
    }
  }
  return next;
}

/**
 * Returns the fields to update on an expense so that `fromId` is replaced by `toId`,
 * or null if the expense does not reference `fromId`.
 */
export function migrateExpenseMember(
  expense: Pick<Expense, 'paidBy' | 'splits' | 'splitDetails'>,
  fromId: string,
  toId: string
): Partial<Expense> | null {
  const touches =
    (expense.paidBy && fromId in expense.paidBy) ||
    (expense.splits && fromId in expense.splits) ||
    (expense.splitDetails && fromId in expense.splitDetails);
  if (!touches) return null;
  const updates: Partial<Expense> = {
    paidBy: renameKey(expense.paidBy, fromId, toId) || {},
    splits: renameKey(expense.splits, fromId, toId) || {},
  };
  if (expense.splitDetails) {
    updates.splitDetails = renameKey(expense.splitDetails, fromId, toId);
  }
  return updates;
}

export function migrateSettlementMember(
  settlement: Pick<Settlement, 'from' | 'to'>,
  fromId: string,
  toId: string
): Partial<Settlement> | null {
  const updates: Partial<Settlement> = {};
  if (settlement.from === fromId) updates.from = toId;
  if (settlement.to === fromId) updates.to = toId;
  return Object.keys(updates).length ? updates : null;
}

/** Firebase rejects `undefined`; convert to null (deletes the field in update()). */
export function toFirebase<T extends Record<string, any>>(obj: T): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = v === undefined ? null : v;
  }
  return out;
}
