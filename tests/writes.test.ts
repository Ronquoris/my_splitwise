import {
  addPeriod,
  applyUpdates,
  buildAddExpense,
  buildAddMember,
  buildAddSettlement,
  buildClaimInvite,
  buildCreateGroup,
  buildDeleteExpense,
  buildDeleteGroup,
  buildRecurringCopies,
  buildRemoveMember,
  buildSetReceipt,
  buildUpdateExpense,
  buildUpdateGroup,
  clean,
  recurringCopyId,
  todayLocal,
} from '../src/logic/writes';
import { overallBalancesByCurrency } from '../src/logic/currency';
import { expensesToCsv } from '../src/logic/csv';
import { isValidDate } from '../src/logic/formatters';
import { Expense, Group } from '../src/types';

const me = { id: 'uA', name: 'Alice', email: 'alice@x.com' };
const NOW = 1_800_000_000_000;
let guestN = 0;
const guestId = () => `guest_${++guestN}`;

const baseGroup = (): Group => ({
  id: 'g1',
  name: 'Trip',
  createdBy: 'uA',
  createdAt: NOW,
  currency: 'INR',
  members: {
    uA: { name: 'Alice', email: 'alice@x.com', isGuest: false },
    uB: { name: 'Bob', email: 'bob@x.com', isGuest: false },
    guest_9: { name: 'Gus', email: '', isGuest: true },
    pending_dan_x_com: { name: 'Dan', email: 'dan@x.com', isGuest: false },
  },
});

const expense = (over: Partial<Expense> = {}): Expense => ({
  id: 'e1',
  description: 'Dinner',
  amount: 3000,
  currency: 'INR',
  date: '2026-11-01',
  category: 'food',
  paidBy: { uA: 3000 },
  splits: { uA: 1500, uB: 1500 },
  splitType: 'EQUAL',
  createdBy: 'uA',
  createdAt: NOW,
  ...over,
});

describe('buildCreateGroup', () => {
  it('writes the group, every index, invites and one activity in a single update', () => {
    const { updates, group } = buildCreateGroup({
      groupId: 'g1',
      activityId: 'a1',
      name: '  Trip  ',
      currency: 'EUR',
      actor: me,
      members: [
        { id: 'uB', name: 'Bob', email: 'bob@x.com' },
        { name: 'Dan', email: 'Dan@X.com' },
        { name: 'Gus', isGuest: true },
      ],
      now: NOW,
      makeGuestId: guestId,
    });
    expect(group.name).toBe('Trip');
    expect(group.currency).toBe('EUR');
    expect(updates['userGroups/uA/g1']).toBe(true);
    expect(updates['userGroups/uB/g1']).toBe(true);
    expect(updates['invites/dan@x,com/g1']).toMatchObject({ memberId: 'pending_dan_x_com', groupName: 'Trip' });
    const members = (updates['groups/g1'] as Group).members;
    expect(Object.keys(members)).toEqual(expect.arrayContaining(['uA', 'uB', 'pending_dan_x_com']));
    const guestKey = Object.keys(members).find((k) => k.startsWith('guest_'))!;
    expect(Object.keys(updates).some((k) => k.includes(guestKey) && k.startsWith('userGroups'))).toBe(false);
    expect(updates['activities/a1']).toMatchObject({ type: 'group_created', actorId: 'uA', groupId: 'g1' });
  });
});

describe('members', () => {
  it('rejects adding someone twice (by id or email)', () => {
    const args = { group: baseGroup(), actor: me, activityId: 'a', now: NOW, makeGuestId: guestId };
    expect(() => buildAddMember({ ...args, member: { id: 'uB', name: 'Bob' } })).toThrow(/already/);
    expect(() => buildAddMember({ ...args, member: { name: 'B', email: 'BOB@x.com' } })).toThrow(/already/);
  });

  it('adds a registered member with their index and a member_added activity', () => {
    const { updates, memberId } = buildAddMember({
      group: baseGroup(),
      member: { id: 'uC', name: 'Cat', email: 'cat@x.com' },
      actor: me,
      activityId: 'a2',
      now: NOW,
      makeGuestId: guestId,
    });
    expect(memberId).toBe('uC');
    expect(updates['groups/g1/members/uC']).toEqual({ name: 'Cat', email: 'cat@x.com', isGuest: false });
    expect(updates['userGroups/uC/g1']).toBe(true);
    expect((updates['activities/a2'] as any).type).toBe('member_added');
  });

  it('removing a registered member drops their index; removing a pending one drops the invite', () => {
    const reg = buildRemoveMember({ group: baseGroup(), memberId: 'uB', actor: me, activityId: 'a', now: NOW });
    expect(reg['groups/g1/members/uB']).toBeNull();
    expect(reg['userGroups/uB/g1']).toBeNull();
    expect((reg['activities/a'] as any).type).toBe('member_removed');

    const pend = buildRemoveMember({ group: baseGroup(), memberId: 'pending_dan_x_com', actor: me, activityId: 'a', now: NOW });
    expect(pend['invites/dan@x,com/g1']).toBeNull();
    expect(Object.keys(pend).some((k) => k.startsWith('userGroups'))).toBe(false);
  });

  it('leaving yourself is logged as member_left', () => {
    const u = buildRemoveMember({ group: baseGroup(), memberId: 'uA', actor: me, activityId: 'a', now: NOW });
    expect((u['activities/a'] as any).type).toBe('member_left');
  });
});

describe('group updates and deletion', () => {
  it('only writes what changed', () => {
    expect(buildUpdateGroup({ group: baseGroup(), changes: { name: 'Trip', currency: 'INR' }, actor: me, activityId: 'a', now: NOW })).toEqual({});
    const u = buildUpdateGroup({ group: baseGroup(), changes: { name: 'Goa 2026' }, actor: me, activityId: 'a', now: NOW });
    expect(u['groups/g1/name']).toBe('Goa 2026');
    expect(u['groups/g1/currency']).toBeUndefined();
    expect((u['activities/a'] as any).type).toBe('group_updated');
  });

  it('deletes the group with its expenses, receipts, settlements, indexes and invites', () => {
    const u = buildDeleteGroup({
      group: baseGroup(),
      expenses: [{ id: 'e1', hasReceipt: true }, { id: 'e2' }],
      settlements: [{ id: 's1' }],
      actor: me,
      activityId: 'a',
      now: NOW,
    });
    for (const p of ['groups/g1', 'expenses/e1', 'expenses/e2', 'receipts/e1', 'settlements/s1', 'userGroups/uA/g1', 'userGroups/uB/g1', 'invites/dan@x,com/g1']) {
      expect(u[p]).toBeNull();
    }
    expect(u['receipts/e2']).toBeUndefined();
    expect((u['activities/a'] as any).groupId).toBeUndefined();
  });
});

describe('expenses', () => {
  it('a group expense is not indexed per person', () => {
    const u = buildAddExpense({ expense: expense({ groupId: 'g1' }), actor: me, activityId: 'a', now: NOW });
    expect(Object.keys(u).filter((k) => k.startsWith('userExpenses'))).toEqual([]);
    expect((u['activities/a'] as any).groupId).toBe('g1');
  });

  it('a 1-to-1 expense is indexed for each registered participant (not guests)', () => {
    const u = buildAddExpense({
      expense: expense({ splits: { uA: 1000, uB: 1000, guest_1: 1000 } }),
      actor: me,
      activityId: 'a',
      now: NOW,
    });
    expect(u['userExpenses/uA/e1']).toBe(true);
    expect(u['userExpenses/uB/e1']).toBe(true);
    expect(u['userExpenses/guest_1/e1']).toBeUndefined();
    expect(u['expenses/e1']).not.toHaveProperty('groupId');
  });

  it('removing someone from a 1-to-1 expense removes it from their list (stale-visibility fix)', () => {
    const existing = expense({ splits: { uA: 1000, uB: 1000, uC: 1000 } });
    const { updates, merged } = buildUpdateExpense({
      existing,
      changes: { splits: { uA: 1500, uB: 1500 } },
      actor: me,
      activityId: 'a',
      now: NOW,
    });
    expect(updates['userExpenses/uC/e1']).toBeNull();
    expect(updates['userExpenses/uB/e1']).toBe(true);
    expect(merged.splits).toEqual({ uA: 1500, uB: 1500 });
  });

  it('moving a 1-to-1 expense into a group drops all its personal index entries', () => {
    const { updates } = buildUpdateExpense({ existing: expense(), changes: { groupId: 'g1' }, actor: me, activityId: 'a', now: NOW });
    expect(updates['userExpenses/uA/e1']).toBeNull();
    expect(updates['userExpenses/uB/e1']).toBeNull();
    expect(updates['expenses/e1/groupId']).toBe('g1');
  });

  it('clearing recurrence writes null', () => {
    const { updates } = buildUpdateExpense({
      existing: expense({ groupId: 'g1', recurrence: { frequency: 'monthly', nextDate: '2026-12-01' } }),
      changes: { recurrence: undefined },
      actor: me,
      activityId: 'a',
      now: NOW,
    });
    expect(updates['expenses/e1/recurrence']).toBeNull();
  });

  it('deleting removes the receipt and personal index entries too', () => {
    const u = buildDeleteExpense({ existing: expense({ hasReceipt: true }), actor: me, activityId: 'a', now: NOW });
    expect(u['expenses/e1']).toBeNull();
    expect(u['receipts/e1']).toBeNull();
    expect(u['userExpenses/uB/e1']).toBeNull();
  });

  it('receipts are set and cleared together with the hasReceipt flag', () => {
    expect(buildSetReceipt({ expenseId: 'e1', dataUri: 'data:image/jpeg;base64,AAA', actor: me, now: NOW })).toEqual({
      'receipts/e1': { data: 'data:image/jpeg;base64,AAA', uploadedBy: 'uA', uploadedAt: NOW },
      'expenses/e1/hasReceipt': true,
    });
    expect(buildSetReceipt({ expenseId: 'e1', dataUri: null, actor: me, now: NOW })).toEqual({
      'receipts/e1': null,
      'expenses/e1/hasReceipt': null,
    });
  });
});

describe('settlements and invites', () => {
  it('a direct settlement is indexed for both people', () => {
    const u = buildAddSettlement({
      settlement: { id: 's1', from: 'uB', to: 'uA', amount: 500, date: '2026-11-02', currency: 'INR', createdBy: 'uA', createdAt: NOW },
      actor: me,
      fromName: 'Bob',
      toName: 'Alice',
      activityId: 'a',
      now: NOW,
    });
    expect(u['userSettlements/uA/s1']).toBe(true);
    expect(u['userSettlements/uB/s1']).toBe(true);
    expect((u['activities/a'] as any).description).toContain('Bob paid Alice');
  });

  it('claiming an invite moves history to the real account and consumes the invite', () => {
    const u = buildClaimInvite({
      groupId: 'g1',
      placeholderId: 'pending_dan_x_com',
      actor: { id: 'uD', name: 'Dan', email: 'dan@x.com' },
      emailKey: 'dan@x,com',
      expenses: [{ id: 'e1', paidBy: { pending_dan_x_com: 100 }, splits: { uA: 50, pending_dan_x_com: 50 } }],
      settlements: [{ id: 's1', from: 'uA', to: 'pending_dan_x_com' }],
    });
    expect(u['expenses/e1/paidBy']).toEqual({ uD: 100 });
    expect(u['expenses/e1/splits']).toEqual({ uA: 50, uD: 50 });
    expect(u['settlements/s1/to']).toBe('uD');
    expect(u['groups/g1/members/pending_dan_x_com']).toBeNull();
    expect(u['invites/dan@x,com/g1']).toBeNull();
  });
});

describe('recurring expenses', () => {
  it('adds one period, clamping month ends and rolling the year', () => {
    expect(addPeriod('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(addPeriod('2028-01-31', 'monthly')).toBe('2028-02-29');
    expect(addPeriod('2026-12-15', 'monthly')).toBe('2027-01-15');
    expect(addPeriod('2026-11-28', 'weekly')).toBe('2026-12-05');
  });

  it('creates every due copy with deterministic ids and advances the template', () => {
    const template = expense({ id: 'rent', groupId: 'g1', recurrence: { frequency: 'monthly', nextDate: '2026-09-01' }, hasReceipt: true });
    const built = buildRecurringCopies({ template, today: '2026-11-29', actor: { id: 'uB', name: 'Bob', email: 'b@x.com' }, now: NOW })!;
    expect(built.created).toEqual(['rent_r20260901', 'rent_r20261001', 'rent_r20261101']);
    expect(built.updates['expenses/rent/recurrence/nextDate']).toBe('2026-12-01');
    const copy = built.updates['expenses/rent_r20261001'] as Expense;
    expect(copy).toMatchObject({ date: '2026-10-01', recurringFrom: 'rent', createdBy: 'uB', groupId: 'g1' });
    expect(copy).not.toHaveProperty('recurrence');
    expect(copy).not.toHaveProperty('hasReceipt');
    expect(built.updates['activities/rent_r20261001_act']).toBeDefined();
    expect(recurringCopyId('rent', '2026-09-01')).toBe('rent_r20260901');
  });

  it('does nothing when the next date is in the future, and caps at 24 copies', () => {
    expect(buildRecurringCopies({ template: expense({ recurrence: { frequency: 'weekly', nextDate: '2026-12-01' } }), today: '2026-11-29', actor: me, now: NOW })).toBeNull();
    const many = buildRecurringCopies({ template: expense({ recurrence: { frequency: 'weekly', nextDate: '2020-01-01' } }), today: '2026-11-29', actor: me, now: NOW })!;
    expect(many.created).toHaveLength(24);
  });

  it('todayLocal formats a local date', () => {
    expect(todayLocal(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('helpers', () => {
  it('applyUpdates behaves like a Firebase multi-path update', () => {
    const tree = { groups: { g1: { name: 'A', members: { uA: {} } } }, expenses: { e1: { amount: 1 } } };
    const next = applyUpdates(tree, { 'groups/g1/name': 'B', 'expenses/e1': null, 'userGroups/uA/g1': true });
    expect(next).toEqual({ groups: { g1: { name: 'B', members: { uA: {} } } }, expenses: {}, userGroups: { uA: { g1: true } } });
    expect(tree.groups.g1.name).toBe('A'); // original untouched
  });

  it('clean strips undefined recursively', () => {
    expect(clean({ a: 1, b: undefined, c: { d: undefined, e: null } })).toEqual({ a: 1, c: { e: null } });
  });

  it('isValidDate accepts only real YYYY-MM-DD dates', () => {
    expect(isValidDate('2026-02-28')).toBe(true);
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('28/02/2026')).toBe(false);
  });
});

describe('per-currency balances', () => {
  it('never adds different currencies together', () => {
    const groups: Group[] = [{ ...baseGroup(), id: 'gi', currency: 'INR' }, { ...baseGroup(), id: 'ge', currency: 'EUR' }];
    const exps = [
      expense({ id: 'x1', groupId: 'gi', currency: 'INR', amount: 1000, paidBy: { uA: 1000 }, splits: { uA: 500, uB: 500 } }),
      expense({ id: 'x2', groupId: 'gi', currency: 'INR', amount: 2000, paidBy: { uA: 2000 }, splits: { uA: 1000, uB: 1000 } }),
      expense({ id: 'x3', groupId: 'ge', currency: 'EUR', amount: 400, paidBy: { uB: 400 }, splits: { uA: 200, uB: 200 } }),
    ];
    const res = overallBalancesByCurrency('uA', exps, [], { uB: 'Bob' }, groups);
    expect(res.map((r) => r.currency)).toEqual(['INR', 'EUR']);
    expect(res[0].balance.netBalance).toBe(1500);
    expect(res[1].balance.netBalance).toBe(-200);
  });

  it('treats old "USD"-labelled expenses in a group without a currency as the group default (INR)', () => {
    const legacyGroup: Group = { ...baseGroup(), id: 'old', currency: undefined };
    const old = expense({ id: 'o1', groupId: 'old', currency: 'USD', paidBy: { uA: 1000 }, splits: { uA: 500, uB: 500 } });
    const fresh = expense({ id: 'o2', groupId: 'old', currency: 'INR', paidBy: { uA: 1000 }, splits: { uA: 500, uB: 500 } });
    const res = overallBalancesByCurrency('uA', [old, fresh], [], {}, [legacyGroup]);
    expect(res).toHaveLength(1);
    expect(res[0].currency).toBe('INR');
    expect(res[0].balance.netBalance).toBe(1000);
  });

  it('returns the fallback currency when there is nothing yet', () => {
    expect(overallBalancesByCurrency('uA', [], [], {}, [], 'USD')[0].currency).toBe('USD');
  });
});

describe('CSV export', () => {
  it('has a header, escapes commas/quotes and shows your share', () => {
    const csv = expensesToCsv([expense({ description: 'Pizza, "large"' })], {
      userId: 'uA',
      usersMap: { uB: 'Bob' },
      groups: [],
    });
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Date,Description,Category,Group,Currency,Total,Paid by,You paid,Your share,Your net');
    expect(lines[1]).toBe('2026-11-01,"Pizza, ""large""",Food & Dining,(no group),INR,30.00,You,30.00,15.00,15.00');
  });
});
