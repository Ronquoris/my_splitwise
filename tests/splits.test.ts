import {
  calculateEqualSplit,
  calculateExactSplit,
  calculatePercentageSplit,
  calculateSharesSplit,
  validateSplits,
  validatePaidBy,
} from '../src/logic/splits';

describe('Split Logic - Unit Tests', () => {
  describe('calculateEqualSplit', () => {
    it('splits evenly when total is cleanly divisible', () => {
      const splits = calculateEqualSplit(3000, ['user1', 'user2', 'user3']);
      expect(splits).toEqual({
        user1: 1000,
        user2: 1000,
        user3: 1000,
      });
      expect(validateSplits(3000, splits).valid).toBe(true);
    });

    it('distributes remainder pennies fairly so total strictly matches', () => {
      // $10.00 (1000 cents) among 3 people -> 334, 333, 333 = 1000 cents
      const splits = calculateEqualSplit(1000, ['user1', 'user2', 'user3']);
      expect(splits).toEqual({
        user1: 334,
        user2: 333,
        user3: 333,
      });
      const sum = Object.values(splits).reduce((a, b) => a + b, 0);
      expect(sum).toBe(1000);
      expect(validateSplits(1000, splits).valid).toBe(true);
    });

    it('handles 1 cent among 3 people without creating phantom pennies', () => {
      const splits = calculateEqualSplit(1, ['user1', 'user2', 'user3']);
      expect(splits).toEqual({
        user1: 1,
        user2: 0,
        user3: 0,
      });
      expect(validateSplits(1, splits).valid).toBe(true);
    });

    it('returns empty object if no members or 0 amount', () => {
      expect(calculateEqualSplit(1000, [])).toEqual({});
      expect(calculateEqualSplit(0, ['user1'])).toEqual({});
    });
  });

  describe('calculateExactSplit', () => {
    it('validates exact amounts when sum equals total', () => {
      const result = calculateExactSplit(5000, {
        user1: 2000,
        user2: 1500,
        user3: 1500,
      });
      expect(result.isValid).toBe(true);
      expect(result.difference).toBe(0);
      expect(result.splits).toEqual({
        user1: 2000,
        user2: 1500,
        user3: 1500,
      });
    });

    it('detects when exact amounts do not match total', () => {
      const result = calculateExactSplit(5000, {
        user1: 2000,
        user2: 2000,
      });
      expect(result.isValid).toBe(false);
      expect(result.difference).toBe(1000);
    });
  });

  describe('calculatePercentageSplit', () => {
    it('calculates splits for clean percentages', () => {
      const result = calculatePercentageSplit(10000, {
        user1: 50,
        user2: 30,
        user3: 20,
      });
      expect(result.isValid).toBe(true);
      expect(result.splits).toEqual({
        user1: 5000,
        user2: 3000,
        user3: 2000,
      });
      expect(validateSplits(10000, result.splits).valid).toBe(true);
    });

    it('handles fractional cent percentages and guarantees exact total', () => {
      // 33.33%, 33.33%, 33.34% of $10.00 (1000 cents)
      const result = calculatePercentageSplit(1000, {
        user1: 33.33,
        user2: 33.33,
        user3: 33.34,
      });
      expect(result.isValid).toBe(true);
      const sum = Object.values(result.splits).reduce((a, b) => a + b, 0);
      expect(sum).toBe(1000);
      expect(validateSplits(1000, result.splits).valid).toBe(true);
    });

    it('rejects percentages that do not add up to 100', () => {
      const result = calculatePercentageSplit(1000, {
        user1: 50,
        user2: 40,
      });
      expect(result.isValid).toBe(false);
      expect(result.difference).toBe(10);
    });
  });

  describe('calculateSharesSplit', () => {
    it('calculates splits by integer shares', () => {
      // 1 share, 2 shares, 3 shares of $60.00 (6000 cents) -> 1000, 2000, 3000
      const result = calculateSharesSplit(6000, {
        user1: 1,
        user2: 2,
        user3: 3,
      });
      expect(result.isValid).toBe(true);
      expect(result.splits).toEqual({
        user1: 1000,
        user2: 2000,
        user3: 3000,
      });
      expect(validateSplits(6000, result.splits).valid).toBe(true);
    });

    it('distributes rounding pennies correctly for uneven share fractions', () => {
      // $10.00 (1000 cents) split 1:1:1 shares
      const result = calculateSharesSplit(1000, {
        user1: 1,
        user2: 1,
        user3: 1,
      });
      expect(result.isValid).toBe(true);
      const sum = Object.values(result.splits).reduce((a, b) => a + b, 0);
      expect(sum).toBe(1000);
      expect(validateSplits(1000, result.splits).valid).toBe(true);
    });
  });

  describe('validatePaidBy', () => {
    it('validates multiple payers summing to total', () => {
      const check = validatePaidBy(5000, {
        user1: 3000,
        user2: 2000,
      });
      expect(check.valid).toBe(true);
      expect(check.diff).toBe(0);
    });

    it('flags invalid payers', () => {
      const check = validatePaidBy(5000, {
        user1: 2000,
      });
      expect(check.valid).toBe(false);
      expect(check.diff).toBe(3000);
    });
  });
});

