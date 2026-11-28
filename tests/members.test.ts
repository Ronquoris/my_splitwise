import {
  emailToKey,
  pendingMemberId,
  migrateExpenseMember,
  migrateSettlementMember,
  toFirebase,
} from '../src/logic/members';

describe('emailToKey', () => {
  it('lowercases and replaces dots', () => {
    expect(emailToKey(' John.Doe@Gmail.com ')).toBe('john,doe@gmail,com');
  });
  it('rejects characters Firebase keys cannot hold', () => {
    expect(emailToKey('a#b@x.com')).toBeNull();
    expect(emailToKey('')).toBeNull();
  });
});

describe('pendingMemberId', () => {
  it('is deterministic and key-safe', () => {
    const id = pendingMemberId('john.doe@gmail.com');
    expect(id).toBe(pendingMemberId('JOHN.DOE@gmail.com'));
    expect(id).toMatch(/^pending_[a-z0-9_]+$/);
  });
});

describe('migrateExpenseMember', () => {
  it('renames the placeholder in paidBy, splits and splitDetails', () => {
    const result = migrateExpenseMember(
      {
        paidBy: { pending_x: 1000 },
        splits: { pending_x: 500, u1: 500 },
        splitDetails: { pending_x: 50, u1: 50 },
      },
      'pending_x',
      'uid_real'
    );
    expect(result).toEqual({
      paidBy: { uid_real: 1000 },
      splits: { uid_real: 500, u1: 500 },
      splitDetails: { uid_real: 50, u1: 50 },
    });
  });

  it('returns null when the member is not involved', () => {
    expect(migrateExpenseMember({ paidBy: { a: 1 }, splits: { a: 1 } }, 'pending_x', 'b')).toBeNull();
  });

  it('merges amounts if the real id already exists', () => {
    const result = migrateExpenseMember(
      { paidBy: { u1: 100 }, splits: { u1: 40, pending_x: 60 } },
      'pending_x',
      'u1'
    );
    expect(result?.splits).toEqual({ u1: 100 });
  });
});

describe('migrateSettlementMember', () => {
  it('rewrites from/to', () => {
    expect(migrateSettlementMember({ from: 'pending_x', to: 'u1' }, 'pending_x', 'u2')).toEqual({ from: 'u2' });
    expect(migrateSettlementMember({ from: 'a', to: 'b' }, 'pending_x', 'u2')).toBeNull();
  });
});

describe('toFirebase', () => {
  it('replaces undefined with null', () => {
    expect(toFirebase({ a: 1, b: undefined })).toEqual({ a: 1, b: null });
  });
});
