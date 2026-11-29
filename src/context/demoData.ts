/** Sample data for offline demo mode only (builds without Firebase keys). Never written to Firebase. */
import { Activity, Expense, Group, Settlement, UserProfile } from '../types';

const now = Date.now();
const dayMs = 24 * 60 * 60 * 1000;

export const DEMO_USERS_LIST: UserProfile[] = [
  { id: 'user_alex', name: 'Alex Johnson', email: 'alex@test.com' },
  { id: 'user_sarah', name: 'Sarah Connor', email: 'sarah@test.com' },
  { id: 'user_rahul', name: 'Rahul Sharma', email: 'rahul@test.com' },
];

export const DEMO_GROUPS: Group[] = [
  {
    id: 'group_goa_trip',
    name: 'Trip to Goa',
    createdBy: 'user_alex',
    createdAt: now - 7 * dayMs,
    currency: 'INR',
    members: {
      user_alex: { name: 'Alex Johnson', email: 'alex@test.com', isGuest: false },
      user_sarah: { name: 'Sarah Connor', email: 'sarah@test.com', isGuest: false },
      user_rahul: { name: 'Rahul Sharma', email: 'rahul@test.com', isGuest: false },
      guest_priya: { name: 'Priya', email: '', isGuest: true },
    },
  },
  {
    id: 'group_flat_402',
    name: 'Flat 402',
    createdBy: 'user_sarah',
    createdAt: now - 6 * dayMs,
    currency: 'INR',
    members: {
      user_alex: { name: 'Alex Johnson', email: 'alex@test.com', isGuest: false },
      user_sarah: { name: 'Sarah Connor', email: 'sarah@test.com', isGuest: false },
    },
  },
];

export const DEMO_EXPENSES: Expense[] = [
  {
    id: 'exp_resort_villa',
    groupId: 'group_goa_trip',
    description: 'Beach Resort Villa',
    amount: 3200000,
    currency: 'INR',
    date: '2026-10-20',
    category: 'travel',
    paidBy: { user_alex: 3200000 },
    splits: { user_alex: 800000, user_sarah: 800000, user_rahul: 800000, guest_priya: 800000 },
    splitType: 'EQUAL',
    createdBy: 'user_alex',
    createdAt: now - 5 * dayMs,
  },
  {
    id: 'exp_seafood_dinner',
    groupId: 'group_goa_trip',
    description: 'Seafood Dinner',
    amount: 480000,
    currency: 'INR',
    date: '2026-10-21',
    category: 'food',
    paidBy: { user_sarah: 480000 },
    splits: { user_alex: 120000, user_sarah: 120000, user_rahul: 120000, guest_priya: 120000 },
    splitType: 'EQUAL',
    createdBy: 'user_sarah',
    createdAt: now - 4 * dayMs,
  },
  {
    id: 'exp_scooter_rental',
    groupId: 'group_goa_trip',
    description: 'Scooter Rentals',
    amount: 150000,
    currency: 'INR',
    date: '2026-10-22',
    category: 'transport',
    paidBy: { user_rahul: 150000 },
    splits: { user_alex: 50000, user_sarah: 50000, guest_priya: 50000 },
    splitType: 'EXACT',
    createdBy: 'user_rahul',
    createdAt: now - 3 * dayMs,
  },
  {
    id: 'exp_wifi_flat',
    groupId: 'group_flat_402',
    description: 'Fiber Internet & Utilities',
    amount: 300000,
    currency: 'INR',
    date: '2026-10-24',
    category: 'utilities',
    paidBy: { user_alex: 300000 },
    splits: { user_alex: 150000, user_sarah: 150000 },
    splitType: 'PERCENTAGE',
    createdBy: 'user_alex',
    createdAt: now - 2 * dayMs,
  },
];

export const DEMO_SETTLEMENTS: Settlement[] = [
  {
    id: 'set_rahul_to_alex',
    from: 'user_rahul',
    to: 'user_alex',
    amount: 200000,
    currency: 'INR',
    date: '2026-10-25',
    groupId: 'group_goa_trip',
    notes: 'Paid via UPI',
    createdBy: 'user_rahul',
    createdAt: now - 1 * dayMs,
  },
];

export const DEMO_ACTIVITIES: Activity[] = [
  {
    id: 'act_1',
    type: 'group_created',
    description: 'created group "Trip to Goa"',
    actorId: 'user_alex',
    actorName: 'Alex Johnson',
    groupId: 'group_goa_trip',
    targetId: 'group_goa_trip',
    createdAt: now - 7 * dayMs,
  },
  {
    id: 'act_2',
    type: 'expense_added',
    description: 'added "Beach Resort Villa" (INR 32000.00)',
    actorId: 'user_alex',
    actorName: 'Alex Johnson',
    groupId: 'group_goa_trip',
    targetId: 'exp_resort_villa',
    createdAt: now - 5 * dayMs,
  },
  {
    id: 'act_3',
    type: 'settlement_added',
    description: 'recorded that Rahul Sharma paid Alex Johnson INR 2000.00',
    actorId: 'user_rahul',
    actorName: 'Rahul Sharma',
    groupId: 'group_goa_trip',
    targetId: 'set_rahul_to_alex',
    createdAt: now - 1 * dayMs,
  },
];
