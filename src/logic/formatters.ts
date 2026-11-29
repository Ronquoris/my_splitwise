import { CurrencyCode, DEFAULT_CURRENCY } from '../types';

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  CAD: 'CA$',
  AUD: 'AU$',
};

export const currencySymbol = (currency?: CurrencyCode) => CURRENCY_SYMBOLS[currency || DEFAULT_CURRENCY] || '₹';

/**
 * Formats an integer amount (in smallest currency unit, e.g. paise/cents) to currency string.
 * e.g. 1050 -> "₹10.50" (INR) or "$10.50" (USD)
 */
export function formatCurrency(
  amountInCents: number,
  currency: CurrencyCode = DEFAULT_CURRENCY,
  showSign: boolean = false
): string {
  const isNegative = amountInCents < 0;
  const absVal = Math.abs(amountInCents);
  const units = (absVal / 100).toFixed(2);
  const symbol = currencySymbol(currency);

  let result = `${symbol}${units}`;
  if (showSign && amountInCents > 0) {
    result = `+${result}`;
  } else if (isNegative) {
    result = `-${result}`;
  }

  return result;
}

/**
 * Parses user input decimal string (e.g. "12.50" or "12") into integer cents (1250).
 */
export function parseToCents(amountStr: string): number {
  if (!amountStr) return 0;
  const cleaned = amountStr.replace(/[^0-9.]/g, '');
  const parsed = parseFloat(cleaned);
  if (isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

/**
 * Converts integer cents to input field string (e.g. 1250 -> "12.50").
 */
export function centsToInputString(cents: number): string {
  if (!cents || cents === 0) return '';
  return (cents / 100).toFixed(2).replace(/\.00$/, '');
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Formats an ISO date or timestamp into a friendly human readable string.
 */
export function formatDate(dateStrOrTs: string | number): string {
  const date = typeof dateStrOrTs === 'number' ? new Date(dateStrOrTs) : new Date(dateStrOrTs);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats relative time (e.g., "Just now", "2h ago", "Yesterday").
 */
export function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diffSec = Math.floor((now - timestamp) / 1000);

  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  return formatDate(timestamp);
}

