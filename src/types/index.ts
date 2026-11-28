export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'INR' | 'CAD' | 'AUD';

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
  groupId?: string;
  notes?: string;
  createdBy: string;
  createdAt: number;
}

export type ActivityType =
  | 'expense_added'
  | 'expense_updated'
  | 'expense_deleted'
  | 'settlement_added';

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
}

export interface OverallBalance {
  totalOwedToUser: number; // Positive green: total people owe me
  totalUserOwes: number; // Negative red: total I owe others
  netBalance: number; // totalOwedToUser - totalUserOwes
  peopleBalances: PersonBalance[]; // Per person summaries
}

