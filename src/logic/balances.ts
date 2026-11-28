import { Expense, Settlement, PairwiseDebt, OverallBalance, PersonBalance, GroupBalances } from '../types';

/**
 * Calculates net balance for each person from a list of expenses and settlements.
 * Positive = person is owed money (creditor)
 * Negative = person owes money (debtor)
 * Sum of all net balances always equals 0.
 */
export function calculateNetBalances(
  expenses: Expense[],
  settlements: Settlement[]
): Record<string, number> {
  const nets: Record<string, number> = {};

  const ensureKey = (id: string) => {
    if (nets[id] === undefined) nets[id] = 0;
  };

  // Process expenses
  for (const exp of expenses) {
    // Add amounts paid
    for (const [payerId, amount] of Object.entries(exp.paidBy || {})) {
      ensureKey(payerId);
      nets[payerId] += amount;
    }
    // Subtract split shares
    for (const [memberId, splitAmount] of Object.entries(exp.splits || {})) {
      ensureKey(memberId);
      nets[memberId] -= splitAmount;
    }
  }

  // Process settlements
  // When 'from' pays 'to': 'from' paid money, so their net balance increases.
  // 'to' received money, so their net balance decreases.
  for (const set of settlements) {
    ensureKey(set.from);
    ensureKey(set.to);
    nets[set.from] += set.amount;
    nets[set.to] -= set.amount;
  }

  return nets;
}

/**
 * Calculates pairwise debts between all participants without simplification.
 * Tracks who directly owes whom based on expense splits and direct settlements.
 */
export function calculatePairwiseBalances(
  expenses: Expense[],
  settlements: Settlement[],
  membersMap: Record<string, string> = {}
): PairwiseDebt[] {
  // pairwiseMatrix[debter][creditor] = raw debt
  const matrix: Record<string, Record<string, number>> = {};

  const addDebt = (debtor: string, creditor: string, amount: number) => {
    if (debtor === creditor || amount === 0) return;
    if (!matrix[debtor]) matrix[debtor] = {};
    if (!matrix[debtor][creditor]) matrix[debtor][creditor] = 0;
    matrix[debtor][creditor] += amount;
  };

  for (const exp of expenses) {
    const totalPaid = Object.values(exp.paidBy || {}).reduce((s, a) => s + a, 0);
    if (totalPaid <= 0) continue;

    const payers = Object.entries(exp.paidBy || {}).filter(([_, amt]) => amt > 0);

    for (const [memberId, splitAmt] of Object.entries(exp.splits || {})) {
      if (splitAmt <= 0) continue;

      if (payers.length === 1) {
        const [payerId] = payers[0];
        addDebt(memberId, payerId, splitAmt);
      } else {
        // Multi-payer allocation proportional to payment
        let distributed = 0;
        payers.forEach(([payerId, payerPaid], idx) => {
          let share: number;
          if (idx === payers.length - 1) {
            share = splitAmt - distributed;
          } else {
            share = Math.round((payerPaid / totalPaid) * splitAmt);
            distributed += share;
          }
          addDebt(memberId, payerId, share);
        });
      }
    }
  }

  // Settlements directly reduce the debt from -> to (or create a credit from -> to)
  for (const set of settlements) {
    addDebt(set.to, set.from, set.amount);
  }

  // Net out between pairs (A owes B vs B owes A)
  const allIds = Array.from(
    new Set([
      ...Object.keys(matrix),
      ...Object.values(matrix).flatMap((o) => Object.keys(o)),
      ...Object.keys(membersMap),
    ])
  );

  const debts: PairwiseDebt[] = [];
  const processedPairs = new Set<string>();

  for (let i = 0; i < allIds.length; i++) {
    for (let j = i + 1; j < allIds.length; j++) {
      const u1 = allIds[i];
      const u2 = allIds[j];
      const pairKey = `${u1}:${u2}`;
      if (processedPairs.has(pairKey)) continue;
      processedPairs.add(pairKey);

      const u1OwesU2 = matrix[u1]?.[u2] || 0;
      const u2OwesU1 = matrix[u2]?.[u1] || 0;
      const net = u1OwesU2 - u2OwesU1;

      if (net > 0) {
        debts.push({
          from: u1,
          fromName: membersMap[u1] || u1,
          to: u2,
          toName: membersMap[u2] || u2,
          amount: net,
        });
      } else if (net < 0) {
        debts.push({
          from: u2,
          fromName: membersMap[u2] || u2,
          to: u1,
          toName: membersMap[u1] || u1,
          amount: Math.abs(net),
        });
      }
    }
  }

  return debts;
}

/**
 * Debt Simplification Algorithm (Minimizing Cash Flow)
 * Reduces a web of pairwise debts into the minimal number of direct transactions.
 */
export function simplifyDebts(
  netBalances: Record<string, number>,
  membersMap: Record<string, string> = {}
): PairwiseDebt[] {
  // Separate into debtors (net < 0) and creditors (net > 0)
  interface Party {
    id: string;
    amount: number; // positive magnitude
  }

  const debtors: Party[] = [];
  const creditors: Party[] = [];

  for (const [id, net] of Object.entries(netBalances)) {
    if (net < -0.001) {
      debtors.push({ id, amount: Math.abs(Math.round(net)) });
    } else if (net > 0.001) {
      creditors.push({ id, amount: Math.round(net) });
    }
  }

  // Sort descending by amount for efficient matching
  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const simplified: PairwiseDebt[] = [];
  let dIdx = 0;
  let cIdx = 0;

  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];

    const settleAmount = Math.min(debtor.amount, creditor.amount);

    if (settleAmount > 0) {
      simplified.push({
        from: debtor.id,
        fromName: membersMap[debtor.id] || debtor.id,
        to: creditor.id,
        toName: membersMap[creditor.id] || creditor.id,
        amount: settleAmount,
      });

      debtor.amount -= settleAmount;
      creditor.amount -= settleAmount;
    }

    if (debtor.amount === 0) dIdx++;
    if (creditor.amount === 0) cIdx++;
  }

  return simplified;
}

/**
 * Calculates the overall dashboard balance for the currently logged-in user.
 * - Total user is owed (green)
 * - Total user owes (red)
 * - Net balance
 * - List of per-person balances with current user
 */
export function calculateOverallBalances(
  currentUserId: string,
  expenses: Expense[],
  settlements: Settlement[],
  membersMap: Record<string, string> = {}
): OverallBalance {
  const pairwise = calculatePairwiseBalances(expenses, settlements, membersMap);

  let totalOwedToUser = 0;
  let totalUserOwes = 0;
  const personBalanceMap: Record<string, number> = {};

  for (const debt of pairwise) {
    if (debt.to === currentUserId) {
      // Someone owes current user
      totalOwedToUser += debt.amount;
      personBalanceMap[debt.from] = (personBalanceMap[debt.from] || 0) + debt.amount;
    } else if (debt.from === currentUserId) {
      // Current user owes someone
      totalUserOwes += debt.amount;
      personBalanceMap[debt.to] = (personBalanceMap[debt.to] || 0) - debt.amount;
    }
  }

  const peopleBalances: PersonBalance[] = Object.entries(personBalanceMap).map(
    ([userId, netBalance]) => ({
      userId,
      name: membersMap[userId] || userId,
      netBalance,
    })
  );

  // Sort: people who owe you first, then people you owe
  peopleBalances.sort((a, b) => b.netBalance - a.netBalance);

  return {
    totalOwedToUser,
    totalUserOwes,
    netBalance: totalOwedToUser - totalUserOwes,
    peopleBalances,
  };
}

/**
 * Calculates group-specific balances for a single group.
 */
export function calculateGroupBalances(
  groupId: string,
  groupExpenses: Expense[],
  groupSettlements: Settlement[],
  membersMap: Record<string, string>,
  currentUserId: string
): GroupBalances {
  const pairwise = calculatePairwiseBalances(
    groupExpenses,
    groupSettlements,
    membersMap
  );

  let totalOwedToUser = 0;
  let totalUserOwes = 0;

  for (const debt of pairwise) {
    if (debt.to === currentUserId) {
      totalOwedToUser += debt.amount;
    } else if (debt.from === currentUserId) {
      totalUserOwes += debt.amount;
    }
  }

  return {
    groupId,
    groupName: '',
    totalOwedToUser,
    totalUserOwes,
    netBalance: totalOwedToUser - totalUserOwes,
    pairwise,
  };
}

