import { SplitType } from '../types';

/**
 * Calculates equal splits for a given total amount among participants.
 * Automatically distributes any remainder pennies so the sum strictly equals totalAmount.
 */
export function calculateEqualSplit(
  totalAmount: number,
  memberIds: string[]
): Record<string, number> {
  if (memberIds.length === 0 || totalAmount <= 0) return {};

  const n = memberIds.length;
  const base = Math.floor(totalAmount / n);
  const remainder = totalAmount % n;

  const splits: Record<string, number> = {};
  memberIds.forEach((id, index) => {
    // First 'remainder' members receive 1 extra cent
    splits[id] = base + (index < remainder ? 1 : 0);
  });

  return splits;
}

/**
 * Validates and returns exact splits.
 * Checks that the sum of exact amounts equals totalAmount.
 */
export function calculateExactSplit(
  totalAmount: number,
  exactMap: Record<string, number>
): { splits: Record<string, number>; isValid: boolean; difference: number } {
  let sum = 0;
  const splits: Record<string, number> = {};

  for (const [id, amount] of Object.entries(exactMap)) {
    const val = Math.max(0, Math.round(amount));
    splits[id] = val;
    sum += val;
  }

  const difference = totalAmount - sum;
  return {
    splits,
    isValid: difference === 0,
    difference,
  };
}

/**
 * Calculates splits based on percentages.
 * Total percentages must equal 100 (allowing ±0.01 tolerance).
 * Distributes fractional cent rounding so the sum strictly equals totalAmount.
 */
export function calculatePercentageSplit(
  totalAmount: number,
  percentageMap: Record<string, number>
): { splits: Record<string, number>; isValid: boolean; difference: number } {
  const memberIds = Object.keys(percentageMap);
  if (memberIds.length === 0) {
    return { splits: {}, isValid: false, difference: totalAmount };
  }

  const totalPercent = memberIds.reduce(
    (sum, id) => sum + (percentageMap[id] || 0),
    0
  );

  // Validate percentages add to 100 within tiny float tolerance
  const isPercentValid = Math.abs(totalPercent - 100) < 0.01;
  if (!isPercentValid) {
    return {
      splits: {},
      isValid: false,
      difference: Math.round(100 - totalPercent),
    };
  }

  // Calculate integer amounts and fractional remainders
  const fractionalParts: { id: string; remainder: number }[] = [];
  const splits: Record<string, number> = {};
  let distributedSum = 0;

  for (const id of memberIds) {
    const pct = percentageMap[id] || 0;
    const exactCents = (pct / 100) * totalAmount;
    const integerCents = Math.floor(exactCents);
    splits[id] = integerCents;
    distributedSum += integerCents;
    fractionalParts.push({ id, remainder: exactCents - integerCents });
  }

  // Distribute remaining cents to members with highest fractional parts
  let remainderCents = totalAmount - distributedSum;
  fractionalParts.sort((a, b) => b.remainder - a.remainder);

  let idx = 0;
  while (remainderCents > 0 && idx < fractionalParts.length) {
    splits[fractionalParts[idx].id] += 1;
    remainderCents--;
    idx++;
  }

  return {
    splits,
    isValid: true,
    difference: 0,
  };
}

/**
 * Calculates splits based on shares/ratios (e.g. 1 share, 2 shares).
 * Distributes any fractional cents so sum strictly equals totalAmount.
 */
export function calculateSharesSplit(
  totalAmount: number,
  sharesMap: Record<string, number>
): { splits: Record<string, number>; isValid: boolean; difference: number } {
  const memberIds = Object.keys(sharesMap);
  if (memberIds.length === 0) {
    return { splits: {}, isValid: false, difference: totalAmount };
  }

  const totalShares = memberIds.reduce(
    (sum, id) => sum + Math.max(0, sharesMap[id] || 0),
    0
  );

  if (totalShares <= 0) {
    return { splits: {}, isValid: false, difference: totalAmount };
  }

  const fractionalParts: { id: string; remainder: number }[] = [];
  const splits: Record<string, number> = {};
  let distributedSum = 0;

  for (const id of memberIds) {
    const share = Math.max(0, sharesMap[id] || 0);
    const exactCents = (share / totalShares) * totalAmount;
    const integerCents = Math.floor(exactCents);
    splits[id] = integerCents;
    distributedSum += integerCents;
    fractionalParts.push({ id, remainder: exactCents - integerCents });
  }

  let remainderCents = totalAmount - distributedSum;
  fractionalParts.sort((a, b) => b.remainder - a.remainder);

  let idx = 0;
  while (remainderCents > 0 && idx < fractionalParts.length) {
    splits[fractionalParts[idx].id] += 1;
    remainderCents--;
    idx++;
  }

  return {
    splits,
    isValid: true,
    difference: 0,
  };
}

/**
 * Validates that an arbitrary splits map correctly equals totalAmount
 */
export function validateSplits(
  totalAmount: number,
  splits: Record<string, number>
): { valid: boolean; sum: number; diff: number } {
  const sum = Object.values(splits).reduce((acc, curr) => acc + (curr || 0), 0);
  return {
    valid: sum === totalAmount,
    sum,
    diff: totalAmount - sum,
  };
}

/**
 * Validates that paidBy map correctly equals totalAmount
 */
export function validatePaidBy(
  totalAmount: number,
  paidBy: Record<string, number>
): { valid: boolean; sum: number; diff: number } {
  const sum = Object.values(paidBy).reduce((acc, curr) => acc + (curr || 0), 0);
  return {
    valid: sum === totalAmount,
    sum,
    diff: totalAmount - sum,
  };
}

