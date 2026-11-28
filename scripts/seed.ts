/**
 * Seed script to populate sample users, groups, expenses, and settlements.
 * Run with: npm run seed
 */
import { initializeApp } from 'firebase/app';
import { getDatabase, ref, set } from 'firebase/database';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyPlaceholderKeyForDevelopmentOnly1234',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'mysplitwise-d4fc1.firebaseapp.com',
  databaseURL:
    process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL ||
    'https://mysplitwise-d4fc1-default-rtdb.firebaseio.com/',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'mysplitwise-d4fc1',
  storageBucket:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'mysplitwise-d4fc1.appspot.com',
  messagingSenderId:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '123456789012',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:123456789012:web:abcdef123456',
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

async function seedDatabase() {
  console.log('🌱 Starting MySplitwise sample data seeding...');

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  // 1. Users
  const userAlex = {
    id: 'user_alex',
    name: 'Alex Johnson',
    email: 'alex@test.com',
    createdAt: now - 10 * dayMs,
  };

  const userSarah = {
    id: 'user_sarah',
    name: 'Sarah Connor',
    email: 'sarah@test.com',
    createdAt: now - 9 * dayMs,
  };

  const userRahul = {
    id: 'user_rahul',
    name: 'Rahul Sharma',
    email: 'rahul@test.com',
    createdAt: now - 8 * dayMs,
  };

  const guestPriyaId = 'guest_priya';

  console.log('Writing users...');
  await set(ref(db, 'users/user_alex'), userAlex);
  await set(ref(db, 'users/user_sarah'), userSarah);
  await set(ref(db, 'users/user_rahul'), userRahul);

  // 2. Groups
  const groupGoa = {
    id: 'group_goa_trip',
    name: 'Trip to Goa',
    createdBy: 'user_alex',
    createdAt: now - 7 * dayMs,
    members: {
      user_alex: { name: 'Alex Johnson', email: 'alex@test.com', isGuest: false },
      user_sarah: { name: 'Sarah Connor', email: 'sarah@test.com', isGuest: false },
      user_rahul: { name: 'Rahul Sharma', email: 'rahul@test.com', isGuest: false },
      [guestPriyaId]: { name: 'Priya', isGuest: true },
    },
  };

  const groupFlat = {
    id: 'group_flat_402',
    name: 'Flat 402',
    createdBy: 'user_sarah',
    createdAt: now - 6 * dayMs,
    members: {
      user_alex: { name: 'Alex Johnson', email: 'alex@test.com', isGuest: false },
      user_sarah: { name: 'Sarah Connor', email: 'sarah@test.com', isGuest: false },
    },
  };

  console.log('Writing groups...');
  await set(ref(db, 'groups/group_goa_trip'), groupGoa);
  await set(ref(db, 'groups/group_flat_402'), groupFlat);

  // 3. Expenses (amounts in integer cents)
  // Expense 1: Beach Resort Villa in Goa ($320.00 = 32000 cents)
  // Paid by Alex, split equally (8000 cents each)
  const exp1 = {
    id: 'exp_resort_villa',
    groupId: 'group_goa_trip',
    description: 'Beach Resort Villa',
    amount: 32000,
    currency: 'USD',
    date: '2026-10-20',
    category: 'travel',
    paidBy: { user_alex: 32000 },
    splits: {
      user_alex: 8000,
      user_sarah: 8000,
      user_rahul: 8000,
      [guestPriyaId]: 8000,
    },
    splitType: 'EQUAL',
    createdBy: 'user_alex',
    createdAt: now - 5 * dayMs,
  };

  // Expense 2: Seafood Dinner ($120.00 = 12000 cents)
  // Paid by Sarah, split equally
  const exp2 = {
    id: 'exp_seafood_dinner',
    groupId: 'group_goa_trip',
    description: "Fisherman's Wharf Seafood Dinner",
    amount: 12000,
    currency: 'USD',
    date: '2026-10-21',
    category: 'food',
    paidBy: { user_sarah: 12000 },
    splits: {
      user_alex: 3000,
      user_sarah: 3000,
      user_rahul: 3000,
      [guestPriyaId]: 3000,
    },
    splitType: 'EQUAL',
    createdBy: 'user_sarah',
    createdAt: now - 4 * dayMs,
  };

  // Expense 3: Scooters Rental ($45.00 = 4500 cents)
  // Paid by Rahul, split by exact amounts (Rahul paid 4500; Alex 1500, Sarah 1500, Priya 1500)
  const exp3 = {
    id: 'exp_scooter_rental',
    groupId: 'group_goa_trip',
    description: 'Scooter Rentals',
    amount: 4500,
    currency: 'USD',
    date: '2026-10-22',
    category: 'transport',
    paidBy: { user_rahul: 4500 },
    splits: {
      user_alex: 1500,
      user_sarah: 1500,
      [guestPriyaId]: 1500,
    },
    splitType: 'EXACT',
    createdBy: 'user_rahul',
    createdAt: now - 3 * dayMs,
  };

  // Expense 4: Flat 402 High-Speed Internet ($60.00 = 6000 cents)
  // Paid by Alex, split 50%-50% with Sarah
  const exp4 = {
    id: 'exp_wifi_flat',
    groupId: 'group_flat_402',
    description: 'Fiber Internet & Utilities',
    amount: 6000,
    currency: 'USD',
    date: '2026-10-24',
    category: 'utilities',
    paidBy: { user_alex: 6000 },
    splits: {
      user_alex: 3000,
      user_sarah: 3000,
    },
    splitType: 'PERCENTAGE',
    createdBy: 'user_alex',
    createdAt: now - 2 * dayMs,
  };

  console.log('Writing expenses...');
  await set(ref(db, 'expenses/exp_resort_villa'), exp1);
  await set(ref(db, 'expenses/exp_seafood_dinner'), exp2);
  await set(ref(db, 'expenses/exp_scooter_rental'), exp3);
  await set(ref(db, 'expenses/exp_wifi_flat'), exp4);

  // 4. Settlement
  // Rahul settles $50.00 (5000 cents) with Alex via Venmo
  const settlement1 = {
    id: 'set_rahul_to_alex',
    from: 'user_rahul',
    to: 'user_alex',
    amount: 5000,
    date: '2026-10-25',
    groupId: 'group_goa_trip',
    notes: 'Paid via Venmo for Goa trip',
    createdBy: 'user_rahul',
    createdAt: now - 1 * dayMs,
  };

  console.log('Writing settlements...');
  await set(ref(db, 'settlements/set_rahul_to_alex'), settlement1);

  // 5. Activity Log
  const activities = [
    {
      id: 'act_1',
      type: 'expense_added',
      description: 'Created group "Trip to Goa"',
      actorId: 'user_alex',
      actorName: 'Alex Johnson',
      groupId: 'group_goa_trip',
      targetId: 'group_goa_trip',
      createdAt: now - 7 * dayMs,
    },
    {
      id: 'act_2',
      type: 'expense_added',
      description: 'Added expense "Beach Resort Villa" ($320.00)',
      actorId: 'user_alex',
      actorName: 'Alex Johnson',
      groupId: 'group_goa_trip',
      targetId: 'exp_resort_villa',
      createdAt: now - 5 * dayMs,
    },
    {
      id: 'act_3',
      type: 'expense_added',
      description: 'Added expense "Fisherman\'s Wharf Seafood Dinner" ($120.00)',
      actorId: 'user_sarah',
      actorName: 'Sarah Connor',
      groupId: 'group_goa_trip',
      targetId: 'exp_seafood_dinner',
      createdAt: now - 4 * dayMs,
    },
    {
      id: 'act_4',
      type: 'settlement_added',
      description: 'Rahul Sharma paid Alex Johnson $50.00',
      actorId: 'user_rahul',
      actorName: 'Rahul Sharma',
      groupId: 'group_goa_trip',
      targetId: 'set_rahul_to_alex',
      createdAt: now - 1 * dayMs,
    },
  ];

  console.log('Writing activities...');
  for (const act of activities) {
    await set(ref(db, `activities/${act.id}`), act);
  }

  console.log('✅ Sample data successfully seeded to Firebase Realtime Database!');
  process.exit(0);
}

seedDatabase().catch((err) => {
  console.error('❌ Seeding failed:', err);
  process.exit(1);
});

