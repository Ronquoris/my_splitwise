import {
  calculateNetBalances,
  calculatePairwiseBalances,
  simplifyDebts,
  calculateOverallBalances,
} from '../src/logic/balances';
import { Expense, Settlement } from '../src/types';

describe('Balance & Debt Logic - Unit Tests', () => {
  const members = {
    u1: 'Alice',
    u2: 'Bob',
    u3: 'Charlie',
  };

  describe('calculateNetBalances', () => {
    it('computes correct net balances for a simple expense', () => {
      // Alice paid $60 for Alice, Bob, Charlie (equal split: $20 each)
      const expenses: Expense[] = [
        {
          id: 'exp1',
          description: 'Dinner',
          amount: 6000,
          currency: 'USD',
          date: '2026-10-27',
          category: 'Food',
          paidBy: { u1: 6000 },
          splits: { u1: 2000, u2: 2000, u3: 2000 },
          createdBy: 'u1',
          createdAt: Date.now(),
        },
      ];

      const nets = calculateNetBalances(expenses, []);
      // Alice: paid 6000 - split 2000 = +4000 (creditor)
      // Bob: paid 0 - split 2000 = -2000 (debtor)
      // Charlie: paid 0 - split 2000 = -2000 (debtor)
      expect(nets.u1).toBe(4000);
      expect(nets.u2).toBe(-2000);
      expect(nets.u3).toBe(-2000);

      const sum = Object.values(nets).reduce((a, b) => a + b, 0);
      expect(sum).toBe(0);
    });

    it('settlements offset net balances properly', () => {
      // Bob settles $20 with Alice
      const expenses: Expense[] = [
        {
          id: 'exp1',
          description: 'Dinner',
          amount: 6000,
          currency: 'USD',
          date: '2026-10-27',
          category: 'Food',
          paidBy: { u1: 6000 },
          splits: { u1: 2000, u2: 2000, u3: 2000 },
          createdBy: 'u1',
          createdAt: Date.now(),
        },
      ];

      const settlements: Settlement[] = [
        {
          id: 'set1',
          from: 'u2', // Bob paid
          to: 'u1', // Alice received
          amount: 2000,
          date: '2026-10-27',
          createdBy: 'u2',
          createdAt: Date.now(),
        },
      ];

      const nets = calculateNetBalances(expenses, settlements);
      // Alice: +4000 - 2000 = +2000
      // Bob: -2000 + 2000 = 0 (fully settled!)
      // Charlie: -2000
      expect(nets.u1).toBe(2000);
      expect(nets.u2).toBe(0);
      expect(nets.u3).toBe(-2000);
    });
  });

  describe('calculatePairwiseBalances', () => {
    it('determines direct debts between members', () => {
      const expenses: Expense[] = [
        {
          id: 'exp1',
          description: 'Groceries',
          amount: 3000,
          currency: 'USD',
          date: '2026-10-27',
          category: 'Groceries',
          paidBy: { u1: 3000 }, // Alice paid
          splits: { u1: 1000, u2: 2000 }, // Bob owes 2000
          createdBy: 'u1',
          createdAt: Date.now(),
        },
      ];

      const pairwise = calculatePairwiseBalances(expenses, [], members);
      expect(pairwise).toHaveLength(1);
      expect(pairwise[0]).toEqual({
        from: 'u2',
        fromName: 'Bob',
        to: 'u1',
        toName: 'Alice',
        amount: 2000,
      });
    });

    it('nets mutual debts between two members', () => {
      // Alice buys Bob lunch ($30)
      // Bob buys Alice coffee ($10)
      const expenses: Expense[] = [
        {
          id: 'exp1',
          description: 'Lunch',
          amount: 3000,
          currency: 'USD',
          date: '2026-10-27',
          category: 'Food',
          paidBy: { u1: 3000 },
          splits: { u2: 3000 },
          createdBy: 'u1',
          createdAt: Date.now(),
        },
        {
          id: 'exp2',
          description: 'Coffee',
          amount: 1000,
          currency: 'USD',
          date: '2026-10-27',
          category: 'Food',
          paidBy: { u2: 1000 },
          splits: { u1: 1000 },
          createdBy: 'u2',
          createdAt: Date.now(),
        },
      ];

      const debts = calculatePairwiseBalances(expenses, [], members);
      // Net: Bob owes Alice $20
      expect(debts).toHaveLength(1);
      expect(debts[0]).toEqual({
        from: 'u2',
        fromName: 'Bob',
        to: 'u1',
        toName: 'Alice',
        amount: 2000,
      });
    });
  });

  describe('simplifyDebts', () => {
    it('simplifies a 3-person chain (A owes B $10, B owes C $10 => A owes C $10)', () => {
      // Alice owes Bob $10, Bob owes Charlie $10
      // Net balances:
      // Alice (u1): -1000
      // Bob (u2): 0
      // Charlie (u3): +1000
      const netBalances = {
        u1: -1000,
        u2: 0,
        u3: 1000,
      };

      const simplified = simplifyDebts(netBalances, members);
      expect(simplified).toHaveLength(1);
      expect(simplified[0]).toEqual({
        from: 'u1',
        fromName: 'Alice',
        to: 'u3',
        toName: 'Charlie',
        amount: 1000,
      });
    });

    it('eliminates circular debts completely (A owes B, B owes C, C owes A)', () => {
      // A owes B $20, B owes C $20, C owes A $20
      // Everyone's net balance is 0!
      const netBalances = {
        u1: 0,
        u2: 0,
        u3: 0,
      };

      const simplified = simplifyDebts(netBalances, members);
      expect(simplified).toHaveLength(0);
    });

    it('minimizes transactions for complex group expenses', () => {
      // 4 friends on trip:
      // u1 is owed +5000
      // u2 is owed +2000
      // u3 owes -4000
      // u4 owes -3000
      const netBalances = {
        u1: 5000,
        u2: 2000,
        u3: -4000,
        u4: -3000,
      };

      const names = { ...members, u4: 'David' };
      const simplified = simplifyDebts(netBalances, names);

      // Max number of transactions should be at most 3 (N-1)
      expect(simplified.length).toBeLessThanOrEqual(3);

      // Total money moved must equal total positive balance ($7000)
      const totalMoved = simplified.reduce((sum, d) => sum + d.amount, 0);
      expect(totalMoved).toBe(7000);
    });
  });

  describe('calculateOverallBalances for dashboard', () => {
    it('computes total owed, total owing, and net for logged in user', () => {
      // Alice paid $90 for Alice, Bob, Charlie ($30 each)
      // Bob paid $30 for Bob and Alice ($15 each)
      const expenses: Expense[] = [
        {
          id: 'exp1',
          description: 'Hotel',
          amount: 9000,
          currency: 'USD',
          date: '2026-10-27',
          category: 'Travel',
          paidBy: { u1: 9000 },
          splits: { u1: 3000, u2: 3000, u3: 3000 },
          createdBy: 'u1',
          createdAt: Date.now(),
        },
        {
          id: 'exp2',
          description: 'Uber',
          amount: 3000,
          currency: 'USD',
          date: '2026-10-27',
          category: 'Travel',
          paidBy: { u2: 3000 },
          splits: { u1: 1500, u2: 1500 },
          createdBy: 'u2',
          createdAt: Date.now(),
        },
      ];

      // From Alice's perspective (u1):
      // Bob owed Alice 3000, Alice owed Bob 1500 => Bob owes Alice net 1500
      // Charlie owes Alice 3000
      // Total Alice is owed = 1500 + 3000 = 4500
      // Total Alice owes = 0
      // Net = 4500
      const aliceOverall = calculateOverallBalances('u1', expenses, [], members);
      expect(aliceOverall.totalOwedToUser).toBe(4500);
      expect(aliceOverall.totalUserOwes).toBe(0);
      expect(aliceOverall.netBalance).toBe(4500);
      expect(aliceOverall.peopleBalances).toEqual([
        { userId: 'u3', name: 'Charlie', netBalance: 3000 },
        { userId: 'u2', name: 'Bob', netBalance: 1500 },
      ]);

      // From Bob's perspective (u2):
      // Bob owes Alice 1500
      // Charlie and Bob have no debt with each other
      // Total Bob is owed = 0
      // Total Bob owes = 1500
      // Net = -1500
      const bobOverall = calculateOverallBalances('u2', expenses, [], members);
      expect(bobOverall.totalOwedToUser).toBe(0);
      expect(bobOverall.totalUserOwes).toBe(1500);
      expect(bobOverall.netBalance).toBe(-1500);
    });
  });
});

