/**
 * Pure builders that turn each user action into ONE multi-path Firebase update
 * (`update(ref(db), updates)`), so a record, its index entries and its activity
 * entry are saved together or not at all.
 *
 * Every builder takes ids and timestamps as inputs, so they are deterministic and
 * unit-testable. The same builders are used by the app (DataContext) and by the
 * multi-user integration test (scripts/sync-test.ts).
 */
import {
  Activity,
  ActivityType,
  CurrencyCode,
  Expense,
  Group,
  GroupMember,
  RecurrenceFrequency,
  Settlement,
} from '../types';
import { emailToKey, migrateExpenseMember, migrateSettlementMember, pendingMemberId } from './members';

export type Updates = Record<string, unknown>;
export interface Actor {
  id: string;
  name: string;
  email: string;
}
export type NewMember = { name: string; email?: string; isGuest?: boolean; id?: string };
export type MemberRecord = { name: string; email: string; isGuest: boolean };

/** Remove `undefined` recursively (Firebase rejects it); keeps null. */
export function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = clean(v);
    }
    return out as T;
  }
  return value;
}

export const isRegisteredMemberId = (id: string, val?: unknown): boolean =>
  !!id &&
  !id.startsWith('guest_') &&
  !id.startsWith('pending_') &&
  !(val && typeof val === 'object' && (val as { isGuest?: boolean }).isGuest);

export function activityWrite(
  activityId: string,
  a: { type: ActivityType; description: string; actor: Actor; groupId?: string; targetId: string },
  now: number
): Updates {
  const record: Activity = {
    id: activityId,
    type: a.type,
    description: a.description,
    actorId: a.actor.id,
    actorName: a.actor.name,
    groupId: a.groupId,
    targetId: a.targetId,
    createdAt: now,
  };
  return { [`activities/${activityId}`]: clean(record) };
}

// ---------------------------------------------------------------------------
// Groups & members
// ---------------------------------------------------------------------------

/** Member id + record + extra writes so the member can see the group. */
export function resolveMember(
  groupId: string,
  groupName: string,
  m: NewMember,
  invitedBy: string,
  now: number,
  makeGuestId: () => string
): { id: string; data: MemberRecord; extra: Updates } {
  const email = m.email?.trim().toLowerCase() || '';
  const data: MemberRecord = { name: m.name.trim(), email, isGuest: !!m.isGuest };
  const extra: Updates = {};

  if (m.id) {
    extra[`userGroups/${m.id}/${groupId}`] = true;
    return { id: m.id, data: { ...data, isGuest: false }, extra };
  }
  const pendingId = !m.isGuest && email ? pendingMemberId(email) : null;
  if (pendingId) {
    extra[`invites/${emailToKey(email)}/${groupId}`] = {
      memberId: pendingId,
      groupName,
      invitedBy,
      createdAt: now,
    };
    return { id: pendingId, data, extra };
  }
  return { id: makeGuestId(), data: { ...data, email: '', isGuest: true }, extra };
}

export function buildCreateGroup(p: {
  groupId: string;
  activityId: string;
  name: string;
  currency: CurrencyCode;
  actor: Actor;
  members: NewMember[];
  now: number;
  makeGuestId: () => string;
}): { updates: Updates; group: Group } {
  const name = p.name.trim();
  const members: Record<string, MemberRecord> = {
    [p.actor.id]: { name: p.actor.name, email: p.actor.email.toLowerCase(), isGuest: false },
  };
  const updates: Updates = { [`userGroups/${p.actor.id}/${p.groupId}`]: true };
  for (const m of p.members) {
    if (m.id === p.actor.id) continue;
    const r = resolveMember(p.groupId, name, m, p.actor.id, p.now, p.makeGuestId);
    members[r.id] = r.data;
    Object.assign(updates, r.extra);
  }
  const group: Group = {
    id: p.groupId,
    name,
    createdBy: p.actor.id,
    createdAt: p.now,
    currency: p.currency,
    members,
  };
  updates[`groups/${p.groupId}`] = group;
  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      { type: 'group_created', description: `created group "${name}"`, actor: p.actor, groupId: p.groupId, targetId: p.groupId },
      p.now
    )
  );
  return { updates, group };
}

export function memberEmail(group: Group, memberId: string): string {
  const v = group.members?.[memberId];
  return v && typeof v === 'object' ? (v.email || '').toLowerCase() : '';
}

export function buildAddMember(p: {
  group: Group;
  member: NewMember;
  actor: Actor;
  activityId: string;
  now: number;
  makeGuestId: () => string;
}): { updates: Updates; memberId: string } {
  const email = p.member.email?.trim().toLowerCase();
  const already = Object.keys(p.group.members || {}).some(
    (id) => (p.member.id && id === p.member.id) || (!!email && memberEmail(p.group, id) === email)
  );
  if (already) throw new Error(`${p.member.name} is already in this group.`);

  const r = resolveMember(p.group.id, p.group.name, p.member, p.actor.id, p.now, p.makeGuestId);
  const invited = r.id.startsWith('pending_');
  return {
    memberId: r.id,
    updates: {
      [`groups/${p.group.id}/members/${r.id}`]: r.data,
      ...r.extra,
      ...activityWrite(
        p.activityId,
        {
          type: 'member_added',
          description: `added ${r.data.name}${r.data.isGuest ? ' (guest)' : invited ? ' (invited by email)' : ''}`,
          actor: p.actor,
          groupId: p.group.id,
          targetId: r.id,
        },
        p.now
      ),
    },
  };
}

export function buildRemoveMember(p: {
  group: Group;
  memberId: string;
  actor: Actor;
  activityId: string;
  now: number;
}): Updates {
  const { group, memberId } = p;
  const val = group.members?.[memberId];
  const name = (val && typeof val === 'object' && val.name) || 'a member';
  const leaving = memberId === p.actor.id;
  const updates: Updates = { [`groups/${group.id}/members/${memberId}`]: null };
  if (isRegisteredMemberId(memberId, val)) updates[`userGroups/${memberId}/${group.id}`] = null;
  if (memberId.startsWith('pending_')) {
    const key = emailToKey(memberEmail(group, memberId));
    if (key) updates[`invites/${key}/${group.id}`] = null;
  }
  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      {
        type: leaving ? 'member_left' : 'member_removed',
        description: leaving ? `left the group "${group.name}"` : `removed ${name} from the group`,
        actor: p.actor,
        groupId: group.id,
        targetId: memberId,
      },
      p.now
    )
  );
  return updates;
}

export function buildUpdateGroup(p: {
  group: Group;
  changes: { name?: string; currency?: CurrencyCode };
  actor: Actor;
  activityId: string;
  now: number;
}): Updates {
  const updates: Updates = {};
  const parts: string[] = [];
  const name = p.changes.name?.trim();
  if (name && name !== p.group.name) {
    updates[`groups/${p.group.id}/name`] = name;
    parts.push(`renamed the group to "${name}"`);
  }
  if (p.changes.currency && p.changes.currency !== (p.group.currency || undefined)) {
    updates[`groups/${p.group.id}/currency`] = p.changes.currency;
    parts.push(`set the currency to ${p.changes.currency}`);
  }
  if (!parts.length) return {};
  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      { type: 'group_updated', description: parts.join(' and '), actor: p.actor, groupId: p.group.id, targetId: p.group.id },
      p.now
    )
  );
  return updates;
}

export function buildDeleteGroup(p: {
  group: Group;
  expenses: Pick<Expense, 'id' | 'hasReceipt'>[];
  settlements: Pick<Settlement, 'id'>[];
  actor: Actor;
  activityId: string;
  now: number;
}): Updates {
  const { group } = p;
  const updates: Updates = { [`groups/${group.id}`]: null };
  for (const e of p.expenses) {
    updates[`expenses/${e.id}`] = null;
    if (e.hasReceipt) updates[`receipts/${e.id}`] = null;
  }
  for (const s of p.settlements) updates[`settlements/${s.id}`] = null;
  for (const [id, val] of Object.entries(group.members || {})) {
    if (isRegisteredMemberId(id, val)) updates[`userGroups/${id}/${group.id}`] = null;
    if (id.startsWith('pending_')) {
      const key = emailToKey(memberEmail(group, id));
      if (key) updates[`invites/${key}/${group.id}`] = null;
    }
  }
  // Logged without groupId: group activity becomes unreadable once the group is gone.
  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      { type: 'group_deleted', description: `deleted the group "${group.name}"`, actor: p.actor, targetId: group.id },
      p.now
    )
  );
  return updates;
}

/** Step 1 of accepting an email invite: join the group as yourself. */
export function buildJoinFromInvite(p: { groupId: string; actor: Actor }): Updates {
  return {
    [`groups/${p.groupId}/members/${p.actor.id}`]: {
      name: p.actor.name,
      email: p.actor.email.toLowerCase(),
      isGuest: false,
    },
    [`userGroups/${p.actor.id}/${p.groupId}`]: true,
  };
}

/** Step 2: move history from the placeholder id to the real account, then drop the invite. */
export function buildClaimInvite(p: {
  groupId: string;
  placeholderId: string;
  actor: Actor;
  emailKey: string;
  expenses: Pick<Expense, 'id' | 'paidBy' | 'splits' | 'splitDetails'>[];
  settlements: Pick<Settlement, 'id' | 'from' | 'to'>[];
}): Updates {
  const updates: Updates = {};
  if (p.placeholderId && p.placeholderId !== p.actor.id) {
    for (const exp of p.expenses) {
      const u = migrateExpenseMember(exp, p.placeholderId, p.actor.id);
      if (u) for (const [f, v] of Object.entries(u)) updates[`expenses/${exp.id}/${f}`] = v ?? null;
    }
    for (const s of p.settlements) {
      const u = migrateSettlementMember(s, p.placeholderId, p.actor.id);
      if (u) for (const [f, v] of Object.entries(u)) updates[`settlements/${s.id}/${f}`] = v;
    }
    updates[`groups/${p.groupId}/members/${p.placeholderId}`] = null;
  }
  updates[`invites/${p.emailKey}/${p.groupId}`] = null;
  return updates;
}

// ---------------------------------------------------------------------------
// Expenses & settlements
// ---------------------------------------------------------------------------

export const expenseParticipants = (e: Pick<Expense, 'paidBy' | 'splits' | 'createdBy'>): string[] =>
  Array.from(new Set([...Object.keys(e.paidBy || {}), ...Object.keys(e.splits || {}), e.createdBy])).filter((id) =>
    isRegisteredMemberId(id)
  );

const formatAmount = (cents: number, currency?: string) => `${currency || ''} ${(cents / 100).toFixed(2)}`.trim();

export function buildAddExpense(p: { expense: Expense; actor: Actor; activityId: string; now: number }): Updates {
  const e = p.expense;
  const updates: Updates = { [`expenses/${e.id}`]: clean(e) };
  if (!e.groupId) for (const pid of expenseParticipants(e)) updates[`userExpenses/${pid}/${e.id}`] = true;
  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      {
        type: 'expense_added',
        description: `added "${e.description}" (${formatAmount(e.amount, e.currency)})${e.recurrence ? `, repeats ${e.recurrence.frequency}` : ''}`,
        actor: p.actor,
        groupId: e.groupId,
        targetId: e.id,
      },
      p.now
    )
  );
  return updates;
}

const EDITABLE_EXPENSE_FIELDS: (keyof Expense)[] = [
  'groupId',
  'description',
  'amount',
  'currency',
  'date',
  'category',
  'paidBy',
  'splits',
  'splitType',
  'splitDetails',
  'recurrence',
  'hasReceipt',
];

export function buildUpdateExpense(p: {
  existing: Expense;
  changes: Partial<Expense>;
  actor: Actor;
  activityId: string;
  now: number;
}): { updates: Updates; merged: Expense } {
  const { existing } = p;
  const updates: Updates = {};
  const merged: Expense = { ...existing };
  for (const f of EDITABLE_EXPENSE_FIELDS) {
    if (!(f in p.changes)) continue;
    const v = (p.changes as Record<string, unknown>)[f];
    (merged as unknown as Record<string, unknown>)[f] = v === null ? undefined : v;
    updates[`expenses/${existing.id}/${f}`] = v === undefined || v === null ? null : clean(v);
  }
  merged.updatedAt = p.now;
  updates[`expenses/${existing.id}/updatedAt`] = p.now;

  // Keep the 1-to-1 index in step with who is involved now.
  const before = existing.groupId ? [] : expenseParticipants(existing);
  const after = merged.groupId ? [] : expenseParticipants(merged);
  for (const pid of after) updates[`userExpenses/${pid}/${existing.id}`] = true;
  for (const pid of before) if (!after.includes(pid)) updates[`userExpenses/${pid}/${existing.id}`] = null;

  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      {
        type: 'expense_updated',
        description: `updated "${merged.description}" (${formatAmount(merged.amount, merged.currency)})`,
        actor: p.actor,
        groupId: merged.groupId,
        targetId: existing.id,
      },
      p.now
    )
  );
  return { updates, merged };
}

export function buildDeleteExpense(p: { existing: Expense; actor: Actor; activityId: string; now: number }): Updates {
  const e = p.existing;
  const updates: Updates = { [`expenses/${e.id}`]: null };
  if (e.hasReceipt) updates[`receipts/${e.id}`] = null;
  if (!e.groupId) for (const pid of expenseParticipants(e)) updates[`userExpenses/${pid}/${e.id}`] = null;
  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      { type: 'expense_deleted', description: `deleted "${e.description}"`, actor: p.actor, groupId: e.groupId, targetId: e.id },
      p.now
    )
  );
  return updates;
}

export function buildAddSettlement(p: {
  settlement: Settlement;
  actor: Actor;
  fromName: string;
  toName: string;
  activityId: string;
  now: number;
}): Updates {
  const s = p.settlement;
  const updates: Updates = { [`settlements/${s.id}`]: clean(s) };
  if (!s.groupId) {
    for (const pid of new Set([s.from, s.to, s.createdBy])) {
      if (isRegisteredMemberId(pid)) updates[`userSettlements/${pid}/${s.id}`] = true;
    }
  }
  Object.assign(
    updates,
    activityWrite(
      p.activityId,
      {
        type: 'settlement_added',
        description: `recorded that ${p.fromName} paid ${p.toName} ${formatAmount(s.amount, s.currency)}`,
        actor: p.actor,
        groupId: s.groupId,
        targetId: s.id,
      },
      p.now
    )
  );
  return updates;
}

export function buildSetReceipt(p: { expenseId: string; dataUri: string | null; actor: Actor; now: number }): Updates {
  const id = p.expenseId;
  if (!p.dataUri) return { [`receipts/${id}`]: null, [`expenses/${id}/hasReceipt`]: null };
  return {
    [`receipts/${id}`]: { data: p.dataUri, uploadedBy: p.actor.id, uploadedAt: p.now },
    [`expenses/${id}/hasReceipt`]: true,
  };
}

// ---------------------------------------------------------------------------
// Recurring expenses
// ---------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');

export function todayLocal(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Adds one period. Monthly keeps the day, clamped to the month's length (Jan 31 -> Feb 28). */
export function addPeriod(date: string, frequency: RecurrenceFrequency): string {
  const [y, m, d] = date.split('-').map(Number);
  if (frequency === 'weekly') {
    const dt = new Date(Date.UTC(y, m - 1, d + 7));
    return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  }
  const targetMonth = m === 12 ? 1 : m + 1;
  const targetYear = m === 12 ? y + 1 : y;
  const daysInTarget = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  return `${targetYear}-${pad(targetMonth)}-${pad(Math.min(d, daysInTarget))}`;
}

export const recurringCopyId = (templateId: string, date: string) => `${templateId}_r${date.replace(/-/g, '')}`;

/**
 * Creates every copy of a recurring expense that is due on or before `today`
 * (max 24 per run) and advances the template. Ids are deterministic, so two
 * members generating at the same time write the same keys.
 */
export function buildRecurringCopies(p: {
  template: Expense;
  today: string;
  actor: Actor;
  now: number;
}): { updates: Updates; created: string[] } | null {
  const rec = p.template.recurrence;
  if (!rec || !rec.nextDate || rec.nextDate > p.today) return null;
  const updates: Updates = {};
  const created: string[] = [];
  let next = rec.nextDate;
  for (let i = 0; i < 24 && next <= p.today; i++) {
    const id = recurringCopyId(p.template.id, next);
    const copy: Expense = {
      ...p.template,
      id,
      date: next,
      recurrence: undefined,
      hasReceipt: undefined,
      recurringFrom: p.template.id,
      createdBy: p.actor.id,
      createdAt: p.now,
      updatedAt: undefined,
    };
    Object.assign(updates, buildAddExpense({ expense: copy, actor: p.actor, activityId: `${id}_act`, now: p.now }));
    created.push(id);
    next = addPeriod(next, rec.frequency);
  }
  updates[`expenses/${p.template.id}/recurrence/nextDate`] = next;
  return { updates, created };
}

/**
 * Applies a multi-path update to a plain object tree the way Firebase does
 * (null deletes). Used for offline demo mode and in tests.
 */
export function applyUpdates<T extends Record<string, any>>(tree: T, updates: Updates): T {
  const root: Record<string, any> = { ...tree };
  for (const [path, value] of Object.entries(updates)) {
    const parts = path.split('/');
    let node: Record<string, any> = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const k = parts[i];
      node[k] = node[k] && typeof node[k] === 'object' ? { ...node[k] } : {};
      node = node[k];
    }
    const last = parts[parts.length - 1];
    if (value === null || value === undefined) delete node[last];
    else node[last] = value;
  }
  return root as T;
}

// ---------------------------------------------------------------------------
// Balances helpers
// ---------------------------------------------------------------------------

/** A member can leave / be removed only when they are settled up in the group. */
export function memberBalanceInGroup(memberId: string, nets: Record<string, number>): number {
  return Math.round(nets[memberId] || 0);
}

export function membersOf(group: Group): GroupMember[] {
  return Object.entries(group.members || {}).map(([id, v]) => ({
    id,
    name: (v && typeof v === 'object' && v.name) || 'Member',
    email: v && typeof v === 'object' ? v.email : undefined,
    isGuest: !!(v && typeof v === 'object' && v.isGuest),
  }));
}
