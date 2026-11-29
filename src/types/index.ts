export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'INR' | 'CAD' | 'AUD';
export const SUPPORTED_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD'];
export const DEFAULT_CURRENCY: CurrencyCode = 'INR';

export type RecurrenceFrequency = 'weekly' | 'monthly';
export interface Recurrence {
  frequency: RecurrenceFrequency;
  nextDate: string; // YYYY-MM-DD of the next copy to create
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  photoURL?: string;
  createdAt?: number;
}

export interface GroupMember {
  id: string; // Firebase uid or guest_xxx
  name: string;
  email?: string;
  isGuest?: boolean;
}

export interface Group {
  id: string;
  name: string;
  createdBy: string;
  createdAt: number;
  currency?: CurrencyCode;
  members: Record<string, boolean | { name?: string; email?: string; isGuest?: boolean }>;
}

export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENTAGE' | 'SHARES';

export interface Expense {
  id: string;
  groupId?: string; // Optional if direct expense between friends, or required for group
  description: string;
  amount: number; // Integer in smallest currency unit (e.g. cents)
  currency: CurrencyCode;
  date: string; // ISO date string YYYY-MM-DD
  category: string;
  paidBy: Record<string, number>; // memberId -> amount paid
  splits: Record<string, number>; // memberId -> amount owed
  splitType?: SplitType;
  splitDetails?: Record<string, number>; // raw inputs: percentages or shares if applicable
  recurrence?: Recurrence; // set on the template of a recurring expense
  recurringFrom?: string; // id of the template this copy was generated from
  hasReceipt?: boolean; // photo stored at receipts/{id}
  createdBy: string;
  createdAt: number;
  updatedAt?: number;
}

export interface Settlement {
  id: string;
  from: string; // memberId who paid
  to: string; // memberId who received
  amount: number; // Integer in smallest currency unit
  date: string; // ISO date string YYYY-MM-DD
  currency?: CurrencyCode;
  groupId?: string;
  notes?: string;
  createdBy: string;
  createdAt: number;
}

export type ActivityType =
  | 'expense_added'
  | 'expense_updated'
  | 'expense_deleted'
  | 'settlement_added'
  | 'group_created'
  | 'group_updated'
  | 'group_deleted'
  | 'member_added'
  | 'member_removed'
  | 'member_left';

export interface Activity {
  id: string;
  type: ActivityType;
  description: string;
  actorId: string;
  actorName: string;
  groupId?: string;
  targetId: string;
  createdAt: number;
}

export interface PersonBalance {
  userId: string;
  name: string;
  isGuest?: boolean;
  netBalance: number; // Positive = they owe you, Negative = you owe them
}

export interface GroupBalances {
  groupId: string;
  groupName: string;
  totalOwedToUser: number; // User is owed
  totalUserOwes: number; // User owes
  netBalance: number;
  pairwise: PairwiseDebt[];
}

export interface PairwiseDebt {
  from: string; // Debtor ID
  fromName: string;
  to: string; // Creditor ID
  toName: string;
  amount: number; // Integer in smallest currency unit
  currency?: CurrencyCode;
  groupId?: string;
}

export interface OverallBalance {
  totalOwedToUser: number; // Positive green: total people owe me
  totalUserOwes: number; // Negative red: total I owe others
  netBalance: number; // totalOwedToUser - totalUserOwes
  peopleBalances: PersonBalance[]; // Per person summaries
}

