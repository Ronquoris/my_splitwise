import React, { createContext, useContext, useEffect, useState, useMemo, useCallback, useRef } from 'react';
import {
  ref,
  onValue,
  push,
  set,
  update,
  remove,
  get,
  query,
  orderByChild,
  equalTo,
  limitToFirst,
  DataSnapshot,
} from 'firebase/database';
import { db } from '../config/firebase';
import { useAuth } from './AuthContext';
import {
  Group,
  Expense,
  Settlement,
  Activity,
  UserProfile,
  OverallBalance,
  GroupBalances,
  PairwiseDebt,
  GroupMember,
} from '../types';
import {
  calculateNetBalances,
  calculateOverallBalances,
  calculateGroupBalances,
  simplifyDebts,
} from '../logic/balances';
import {
  emailToKey,
  pendingMemberId,
  migrateExpenseMember,
  migrateSettlementMember,
  toFirebase,
} from '../logic/members';

type NewMember = { name: string; email?: string; isGuest?: boolean; id?: string };

interface DataContextType {
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  activities: Activity[];
  usersMap: Record<string, string>; // id -> displayName
  /** Registered users you share a group with (people you can split with). */
  allRegisteredUsers: UserProfile[];
  loading: boolean;
  refreshing: boolean;
  syncError: string | null;
  refresh: () => Promise<void>;

  // Computed Balances
  overallBalance: OverallBalance;
  getGroupBalances: (groupId: string) => GroupBalances;
  getGroupSimplifiedDebts: (groupId: string) => PairwiseDebt[];
  getGroupMembers: (groupId: string) => GroupMember[];

  // Mutations
  createGroup: (name: string, members: NewMember[]) => Promise<string>;
  addGroupMember: (groupId: string, member: NewMember) => Promise<void>;
  addExpense: (expense: Omit<Expense, 'id' | 'createdAt' | 'createdBy'>) => Promise<string>;
  updateExpense: (id: string, updates: Partial<Expense>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  addSettlement: (settlement: Omit<Settlement, 'id' | 'createdAt' | 'createdBy'>) => Promise<string>;
  findUserByEmail: (email: string) => Promise<UserProfile | null>;
}

// ---------------------------------------------------------------------------
// Demo data (used only in offline demo mode, never written to Firebase)
// ---------------------------------------------------------------------------
const now = Date.now();
const dayMs = 24 * 60 * 60 * 1000;

const DEFAULT_USERS: UserProfile[] = [
  { id: 'user_alex', name: 'Alex Johnson', email: 'alex@test.com' },
  { id: 'user_sarah', name: 'Sarah Connor', email: 'sarah@test.com' },
  { id: 'user_rahul', name: 'Rahul Sharma', email: 'rahul@test.com' },
];

const DEFAULT_GROUPS: Group[] = [
  {
    id: 'group_goa_trip',
    name: 'Trip to Goa',
    createdBy: 'user_alex',
    createdAt: now - 7 * dayMs,
    members: {
      user_alex: { name: 'Alex Johnson', email: 'alex@test.com', isGuest: false },
      user_sarah: { name: 'Sarah Connor', email: 'sarah@test.com', isGuest: false },
      user_rahul: { name: 'Rahul Sharma', email: 'rahul@test.com', isGuest: false },
      guest_priya: { name: 'Priya', isGuest: true },
    },
  },
  {
    id: 'group_flat_402',
    name: 'Flat 402',
    createdBy: 'user_sarah',
    createdAt: now - 6 * dayMs,
    members: {
      user_alex: { name: 'Alex Johnson', email: 'alex@test.com', isGuest: false },
      user_sarah: { name: 'Sarah Connor', email: 'sarah@test.com', isGuest: false },
    },
  },
];

const DEFAULT_EXPENSES: Expense[] = [
  {
    id: 'exp_resort_villa',
    groupId: 'group_goa_trip',
    description: 'Beach Resort Villa',
    amount: 32000,
    currency: 'USD',
    date: '2026-10-20',
    category: 'travel',
    paidBy: { user_alex: 32000 },
    splits: { user_alex: 8000, user_sarah: 8000, user_rahul: 8000, guest_priya: 8000 },
    splitType: 'EQUAL',
    createdBy: 'user_alex',
    createdAt: now - 5 * dayMs,
  },
  {
    id: 'exp_seafood_dinner',
    groupId: 'group_goa_trip',
    description: "Fisherman's Wharf Seafood Dinner",
    amount: 12000,
    currency: 'USD',
    date: '2026-10-21',
    category: 'food',
    paidBy: { user_sarah: 12000 },
    splits: { user_alex: 3000, user_sarah: 3000, user_rahul: 3000, guest_priya: 3000 },
    splitType: 'EQUAL',
    createdBy: 'user_sarah',
    createdAt: now - 4 * dayMs,
  },
  {
    id: 'exp_scooter_rental',
    groupId: 'group_goa_trip',
    description: 'Scooter Rentals',
    amount: 4500,
    currency: 'USD',
    date: '2026-10-22',
    category: 'transport',
    paidBy: { user_rahul: 4500 },
    splits: { user_alex: 1500, user_sarah: 1500, guest_priya: 1500 },
    splitType: 'EXACT',
    createdBy: 'user_rahul',
    createdAt: now - 3 * dayMs,
  },
  {
    id: 'exp_wifi_flat',
    groupId: 'group_flat_402',
    description: 'Fiber Internet & Utilities',
    amount: 6000,
    currency: 'USD',
    date: '2026-10-24',
    category: 'utilities',
    paidBy: { user_alex: 6000 },
    splits: { user_alex: 3000, user_sarah: 3000 },
    splitType: 'PERCENTAGE',
    createdBy: 'user_alex',
    createdAt: now - 2 * dayMs,
  },
];

const DEFAULT_SETTLEMENTS: Settlement[] = [
  {
    id: 'set_rahul_to_alex',
    from: 'user_rahul',
    to: 'user_alex',
    amount: 5000,
    date: '2026-10-25',
    groupId: 'group_goa_trip',
    notes: 'Paid via Venmo for Goa trip',
    createdBy: 'user_rahul',
    createdAt: now - 1 * dayMs,
  },
];

const DEFAULT_ACTIVITIES: Activity[] = [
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

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------
const today = () => new Date().toISOString().split('T')[0];

const parseGroup = (id: string, val: any): Group => ({
  id,
  name: val.name || 'Unnamed Group',
  createdBy: val.createdBy || '',
  createdAt: val.createdAt || 0,
  members: val.members || {},
});

const parseExpense = (id: string, val: any): Expense => ({
  id,
  groupId: val.groupId || undefined,
  description: val.description || 'Expense',
  amount: Number(val.amount) || 0,
  currency: val.currency || 'USD',
  date: val.date || today(),
  category: val.category || 'other',
  paidBy: val.paidBy || {},
  splits: val.splits || {},
  splitType: val.splitType || 'EQUAL',
  splitDetails: val.splitDetails,
  createdBy: val.createdBy || '',
  createdAt: val.createdAt || 0,
  updatedAt: val.updatedAt,
});

const parseSettlement = (id: string, val: any): Settlement => ({
  id,
  from: val.from,
  to: val.to,
  amount: Number(val.amount) || 0,
  date: val.date || today(),
  groupId: val.groupId || undefined,
  notes: val.notes,
  createdBy: val.createdBy || '',
  createdAt: val.createdAt || 0,
});

const parseActivity = (id: string, val: any): Activity => ({
  id,
  type: val.type,
  description: val.description,
  actorId: val.actorId,
  actorName: val.actorName,
  groupId: val.groupId || undefined,
  targetId: val.targetId,
  createdAt: val.createdAt || 0,
});

function snapshotToMap<T>(snap: DataSnapshot, parse: (id: string, val: any) => T): Record<string, T> {
  const out: Record<string, T> = {};
  if (snap.exists()) {
    for (const [id, val] of Object.entries(snap.val() as Record<string, any>)) {
      if (val && typeof val === 'object') out[id] = parse(id, val);
    }
  }
  return out;
}

/** Records are kept in named "buckets" (one per Firebase listener) and merged for the UI. */
type Buckets<T> = Record<string, Record<string, T>>;
type BucketSetter<T> = React.Dispatch<React.SetStateAction<Buckets<T>>>;

function putBucket<T>(setter: BucketSetter<T>, bucket: string, items: Record<string, T> | null) {
  setter((prev) => {
    const next = { ...prev };
    if (items) next[bucket] = items;
    else delete next[bucket];
    return next;
  });
}

function flatten<T extends { id: string }>(buckets: Buckets<T>): T[] {
  const byId: Record<string, T> = {};
  for (const b of Object.values(buckets)) Object.assign(byId, b);
  return Object.values(byId);
}

const DEMO = 'demo';
const demoId = (prefix: string) =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

const isRegisteredMemberId = (id: string, val: any) =>
  !id.startsWith('guest_') && !id.startsWith('pending_') && !(val && typeof val === 'object' && val.isGuest);

const DataContext = createContext<DataContextType>({} as DataContextType);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isDemoMode } = useAuth();
  const live = !!user && !isDemoMode;

  const [groupBuckets, setGroupBuckets] = useState<Buckets<Group>>({});
  const [expenseBuckets, setExpenseBuckets] = useState<Buckets<Expense>>({});
  const [settlementBuckets, setSettlementBuckets] = useState<Buckets<Settlement>>({});
  const [activityBuckets, setActivityBuckets] = useState<Buckets<Activity>>({});
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const reportError = useCallback((where: string, err: any) => {
    const msg = err?.message || String(err);
    console.warn(`[sync] ${where}:`, msg);
    setSyncError(msg);
  }, []);

  const resetAll = () => {
    setGroupBuckets({});
    setExpenseBuckets({});
    setSettlementBuckets({});
    setActivityBuckets({});
    setSyncError(null);
  };

  // -------------------------------------------------------------------------
  // Invite claiming: someone added me by email before I registered.
  // -------------------------------------------------------------------------
  const claimingRef = useRef(false);
  const claimInvites = useCallback(async () => {
    if (!user || isDemoMode || claimingRef.current) return;
    const key = emailToKey(user.email || '');
    if (!key) return;
    claimingRef.current = true;
    try {
      const snap = await get(ref(db, `invites/${key}`));
      if (!snap.exists()) return;
      const invites = snap.val() as Record<string, { memberId: string }>;
      for (const [groupId, invite] of Object.entries(invites)) {
        try {
          const placeholder = invite?.memberId;
          // 1. Join the group as myself (allowed by the invite rule)
          await set(ref(db, `groups/${groupId}/members/${user.id}`), {
            name: user.name,
            email: user.email.toLowerCase(),
            isGuest: false,
          });
          await set(ref(db, `userGroups/${user.id}/${groupId}`), true);

          // 2. Move any history recorded against the placeholder to my real id
          if (placeholder && placeholder !== user.id) {
            const [eSnap, sSnap] = await Promise.all([
              get(query(ref(db, 'expenses'), orderByChild('groupId'), equalTo(groupId))),
              get(query(ref(db, 'settlements'), orderByChild('groupId'), equalTo(groupId))),
            ]);
            const updates: Record<string, any> = {};
            for (const exp of Object.values(snapshotToMap(eSnap, parseExpense))) {
              const u = migrateExpenseMember(exp, placeholder, user.id);
              if (u) for (const [f, v] of Object.entries(u)) updates[`expenses/${exp.id}/${f}`] = v ?? null;
            }
            for (const s of Object.values(snapshotToMap(sSnap, parseSettlement))) {
              const u = migrateSettlementMember(s, placeholder, user.id);
              if (u) for (const [f, v] of Object.entries(u)) updates[`settlements/${s.id}/${f}`] = v;
            }
            if (Object.keys(updates).length) await update(ref(db), updates);
            await remove(ref(db, `groups/${groupId}/members/${placeholder}`));
          }

          // 3. Invite consumed
          await remove(ref(db, `invites/${key}/${groupId}`));
        } catch (err) {
          reportError(`claiming invite for group ${groupId}`, err);
        }
      }
    } catch (err) {
      reportError('loading invites', err);
    } finally {
      claimingRef.current = false;
    }
  }, [user, isDemoMode, reportError]);

  // -------------------------------------------------------------------------
  // Realtime listeners
  // -------------------------------------------------------------------------
  useEffect(() => {
    resetAll();

    if (!user) {
      setLoading(false);
      return;
    }

    if (isDemoMode) {
      // Offline demo: local-only sample data
      const byId = <T extends { id: string }>(list: T[]) =>
        Object.fromEntries(list.map((x) => [x.id, x])) as Record<string, T>;
      setGroupBuckets({ [DEMO]: byId(DEFAULT_GROUPS) });
      setExpenseBuckets({ [DEMO]: byId(DEFAULT_EXPENSES) });
      setSettlementBuckets({ [DEMO]: byId(DEFAULT_SETTLEMENTS) });
      setActivityBuckets({ [DEMO]: byId(DEFAULT_ACTIVITIES) });
      setLoading(false);
      return;
    }

    setLoading(true);
    const uid = user.id;
    const unsubs: Record<string, () => void> = {};
    const stop = (key: string) => {
      unsubs[key]?.();
      delete unsubs[key];
    };
    const syncKeys = (prefix: string, wanted: string[], start: (id: string) => void) => {
      const wantedSet = new Set(wanted);
      for (const key of Object.keys(unsubs)) {
        if (key.startsWith(prefix) && !wantedSet.has(key.slice(prefix.length))) {
          stop(key);
          const id = key.slice(prefix.length);
          if (prefix === 'grp:') {
            putBucket(setGroupBuckets, id, null);
            putBucket(setExpenseBuckets, `g:${id}`, null);
            putBucket(setSettlementBuckets, `g:${id}`, null);
            putBucket(setActivityBuckets, `g:${id}`, null);
          } else if (prefix === 'uexp:') {
            putBucket(setExpenseBuckets, `x:${id}`, null);
          } else if (prefix === 'uset:') {
            putBucket(setSettlementBuckets, `x:${id}`, null);
          }
        }
      }
      for (const id of wanted) if (!unsubs[prefix + id]) start(id);
    };

    // Per-group listeners: the group itself + its expenses, settlements & activity
    const startGroup = (gid: string) => {
      const offs: (() => void)[] = [];
      const dropGroup = (err: any) => {
        // Not (or no longer) a member — forget this group locally
        console.warn(`[sync] group ${gid} unavailable:`, err?.message);
        putBucket(setGroupBuckets, gid, null);
        putBucket(setExpenseBuckets, `g:${gid}`, null);
        putBucket(setSettlementBuckets, `g:${gid}`, null);
        putBucket(setActivityBuckets, `g:${gid}`, null);
      };
      offs.push(
        onValue(
          ref(db, `groups/${gid}`),
          (snap) => {
            if (!snap.exists()) return dropGroup({ message: 'deleted' });
            putBucket(setGroupBuckets, gid, { [gid]: parseGroup(gid, snap.val()) });
          },
          dropGroup
        )
      );
      offs.push(
        onValue(
          query(ref(db, 'expenses'), orderByChild('groupId'), equalTo(gid)),
          (snap) => putBucket(setExpenseBuckets, `g:${gid}`, snapshotToMap(snap, parseExpense)),
          (err) => reportError(`expenses of group ${gid}`, err)
        )
      );
      offs.push(
        onValue(
          query(ref(db, 'settlements'), orderByChild('groupId'), equalTo(gid)),
          (snap) => putBucket(setSettlementBuckets, `g:${gid}`, snapshotToMap(snap, parseSettlement)),
          (err) => reportError(`settlements of group ${gid}`, err)
        )
      );
      offs.push(
        onValue(
          query(ref(db, 'activities'), orderByChild('groupId'), equalTo(gid)),
          (snap) => putBucket(setActivityBuckets, `g:${gid}`, snapshotToMap(snap, parseActivity)),
          (err) => reportError(`activity of group ${gid}`, err)
        )
      );
      unsubs[`grp:${gid}`] = () => offs.forEach((off) => off());
    };

    // 1. Groups I belong to
    unsubs['index:groups'] = onValue(
      ref(db, `userGroups/${uid}`),
      (snap) => {
        syncKeys('grp:', snap.exists() ? Object.keys(snap.val()) : [], startGroup);
        setLoading(false);
      },
      (err) => {
        reportError('group list', err);
        setLoading(false);
      }
    );

    // 2. Non-group expenses I'm part of
    unsubs['index:expenses'] = onValue(
      ref(db, `userExpenses/${uid}`),
      (snap) =>
        syncKeys('uexp:', snap.exists() ? Object.keys(snap.val()) : [], (id) => {
          unsubs[`uexp:${id}`] = onValue(
            ref(db, `expenses/${id}`),
            (s) =>
              putBucket(setExpenseBuckets, `x:${id}`, s.exists() ? { [id]: parseExpense(id, s.val()) } : null),
            () => putBucket(setExpenseBuckets, `x:${id}`, null)
          );
        }),
      (err) => reportError('personal expenses', err)
    );

    // 3. Non-group settlements I'm part of
    unsubs['index:settlements'] = onValue(
      ref(db, `userSettlements/${uid}`),
      (snap) =>
        syncKeys('uset:', snap.exists() ? Object.keys(snap.val()) : [], (id) => {
          unsubs[`uset:${id}`] = onValue(
            ref(db, `settlements/${id}`),
            (s) =>
              putBucket(
                setSettlementBuckets,
                `x:${id}`,
                s.exists() ? { [id]: parseSettlement(id, s.val()) } : null
              ),
            () => putBucket(setSettlementBuckets, `x:${id}`, null)
          );
        }),
      (err) => reportError('personal settlements', err)
    );

    // 4. My own activity (covers non-group actions)
    unsubs['mine:activities'] = onValue(
      query(ref(db, 'activities'), orderByChild('actorId'), equalTo(uid)),
      (snap) => putBucket(setActivityBuckets, 'mine', snapshotToMap(snap, parseActivity)),
      (err) => reportError('my activity', err)
    );

    claimInvites();

    return () => {
      Object.keys(unsubs).forEach(stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isDemoMode]);

  // -------------------------------------------------------------------------
  // Derived data
  // -------------------------------------------------------------------------
  const groups = useMemo(
    () => flatten(groupBuckets).sort((a, b) => b.createdAt - a.createdAt),
    [groupBuckets]
  );
  const expenses = useMemo(
    () => flatten(expenseBuckets).sort((a, b) => b.createdAt - a.createdAt),
    [expenseBuckets]
  );
  const settlements = useMemo(
    () => flatten(settlementBuckets).sort((a, b) => b.createdAt - a.createdAt),
    [settlementBuckets]
  );
  const activities = useMemo(
    () => flatten(activityBuckets).sort((a, b) => b.createdAt - a.createdAt),
    [activityBuckets]
  );

  const allRegisteredUsers = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    if (isDemoMode) for (const u of DEFAULT_USERS) map[u.id] = u;
    for (const g of groups) {
      for (const [id, val] of Object.entries(g.members || {})) {
        if (!isRegisteredMemberId(id, val) || map[id]) continue;
        const v = typeof val === 'object' && val ? val : {};
        map[id] = { id, name: v.name || 'Member', email: v.email || '' };
      }
    }
    if (user) map[user.id] = { id: user.id, name: user.name, email: user.email };
    return Object.values(map);
  }, [groups, user, isDemoMode]);

  const usersMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of allRegisteredUsers) map[u.id] = u.name || u.email || 'Friend';
    for (const g of groups) {
      for (const [mId, mVal] of Object.entries(g.members || {})) {
        if (typeof mVal === 'object' && mVal?.name) {
          const suffix = mVal.isGuest ? ' (Guest)' : mId.startsWith('pending_') ? ' (Invited)' : '';
          map[mId] = mVal.name + suffix;
        }
      }
    }
    if (user) map[user.id] = user.name || 'You';
    return map;
  }, [user, allRegisteredUsers, groups]);

  const overallBalance = useMemo(() => {
    if (!user) {
      return { totalOwedToUser: 0, totalUserOwes: 0, netBalance: 0, peopleBalances: [] };
    }
    return calculateOverallBalances(user.id, expenses, settlements, usersMap);
  }, [user, expenses, settlements, usersMap]);

  const getGroupBalances = useCallback(
    (groupId: string): GroupBalances => {
      if (!user) {
        return { groupId, groupName: '', totalOwedToUser: 0, totalUserOwes: 0, netBalance: 0, pairwise: [] };
      }
      const grp = groups.find((g) => g.id === groupId);
      const balances = calculateGroupBalances(
        groupId,
        expenses.filter((e) => e.groupId === groupId),
        settlements.filter((s) => s.groupId === groupId),
        usersMap,
        user.id
      );
      balances.groupName = grp?.name || 'Group';
      return balances;
    },
    [user, groups, expenses, settlements, usersMap]
  );

  const getGroupSimplifiedDebts = useCallback(
    (groupId: string): PairwiseDebt[] => {
      const nets = calculateNetBalances(
        expenses.filter((e) => e.groupId === groupId),
        settlements.filter((s) => s.groupId === groupId)
      );
      return simplifyDebts(nets, usersMap);
    },
    [expenses, settlements, usersMap]
  );

  const getGroupMembers = useCallback(
    (groupId: string): GroupMember[] => {
      const grp = groups.find((g) => g.id === groupId);
      if (!grp || !grp.members) return [];
      return Object.entries(grp.members).map(([id, val]) => {
        if (typeof val === 'object' && val !== null) {
          return {
            id,
            name: val.name || usersMap[id] || (id === user?.id ? 'You' : 'Member'),
            email: val.email,
            isGuest: !!val.isGuest,
          };
        }
        return {
          id,
          name: id === user?.id ? user?.name || 'You' : usersMap[id] || 'Member',
          isGuest: false,
        };
      });
    },
    [groups, usersMap, user]
  );

  // Realtime DB pushes changes automatically; refresh just re-checks pending invites.
  const refresh = async () => {
    setRefreshing(true);
    setSyncError(null);
    try {
      await claimInvites();
    } finally {
      setRefreshing(false);
    }
  };

  const findUserByEmail = async (email: string): Promise<UserProfile | null> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return null;
    if (live) {
      try {
        const snap = await get(
          query(ref(db, 'users'), orderByChild('email'), equalTo(cleanEmail), limitToFirst(1))
        );
        if (snap.exists()) {
          const [id, val] = Object.entries(snap.val() as Record<string, any>)[0];
          return { id, name: val.name || cleanEmail.split('@')[0], email: val.email };
        }
      } catch (err) {
        reportError('user lookup', err);
      }
    }
    return allRegisteredUsers.find((u) => u.email.toLowerCase() === cleanEmail) || null;
  };

  // -------------------------------------------------------------------------
  // Mutations
  // -------------------------------------------------------------------------
  const requireUser = () => {
    if (!user) throw new Error('User not authenticated');
    return user;
  };

  const newId = (collection: string, prefix: string) =>
    live ? (push(ref(db, collection)).key as string) : demoId(prefix);

  const logActivity = async (activity: Omit<Activity, 'id' | 'createdAt'>) => {
    const id = newId('activities', 'act');
    const record: Activity = { ...activity, id, createdAt: Date.now() };
    if (!live) {
      setActivityBuckets((prev) => ({ ...prev, [DEMO]: { ...prev[DEMO], [id]: record } }));
      return;
    }
    try {
      await set(ref(db, `activities/${id}`), toFirebase(record));
    } catch (err) {
      // Activity is non-critical; don't fail the user's action over it
      reportError('activity log', err);
    }
  };

  /**
   * Resolves the member id + record to store, and the extra writes needed so the
   * member can see the group (userGroups index, or an email invite).
   */
  const resolveMember = (groupId: string, groupName: string, m: NewMember) => {
    const email = m.email?.trim().toLowerCase() || '';
    const data = { name: m.name.trim(), email, isGuest: !!m.isGuest };
    const extra: Record<string, any> = {};
    let id: string;

    if (m.id) {
      id = m.id;
      extra[`userGroups/${id}/${groupId}`] = true;
    } else if (!m.isGuest && email && pendingMemberId(email)) {
      id = pendingMemberId(email)!;
      extra[`invites/${emailToKey(email)}/${groupId}`] = {
        memberId: id,
        groupName,
        invitedBy: user?.id || '',
        createdAt: Date.now(),
      };
    } else {
      id = demoId('guest');
      data.isGuest = true;
    }
    return { id, data, extra };
  };

  const createGroup = async (name: string, initialMembers: NewMember[]): Promise<string> => {
    const me = requireUser();
    const groupName = name.trim();
    const groupId = newId('groups', 'group');

    const members: Group['members'] = {
      [me.id]: { name: me.name, email: me.email.toLowerCase(), isGuest: false },
    };
    const extra: Record<string, any> = { [`userGroups/${me.id}/${groupId}`]: true };
    for (const m of initialMembers) {
      if (m.id === me.id) continue;
      const r = resolveMember(groupId, groupName, m);
      members[r.id] = r.data;
      Object.assign(extra, r.extra);
    }

    const group: Group = { id: groupId, name: groupName, createdBy: me.id, createdAt: Date.now(), members };

    if (!live) {
      setGroupBuckets((prev) => ({ ...prev, [DEMO]: { ...prev[DEMO], [groupId]: group } }));
    } else {
      // Group must exist first: the index/invite rules check membership in it.
      await set(ref(db, `groups/${groupId}`), group);
      await update(ref(db), extra);
    }

    await logActivity({
      type: 'expense_added',
      description: `Created group "${groupName}"`,
      actorId: me.id,
      actorName: me.name,
      groupId,
      targetId: groupId,
    });
    return groupId;
  };

  const addGroupMember = async (groupId: string, member: NewMember) => {
    const me = requireUser();
    const grp = groups.find((g) => g.id === groupId);
    if (!grp) throw new Error('Group not found');

    const email = member.email?.trim().toLowerCase();
    const already = Object.entries(grp.members || {}).some(
      ([id, v]) =>
        (member.id && id === member.id) ||
        (!!email && typeof v === 'object' && v?.email?.toLowerCase() === email)
    );
    if (already) throw new Error(`${member.name} is already in this group.`);

    const r = resolveMember(groupId, grp.name, member);

    if (!live) {
      setGroupBuckets((prev) => {
        const bucket = prev[DEMO] || {};
        const g = bucket[groupId];
        if (!g) return prev;
        return { ...prev, [DEMO]: { ...bucket, [groupId]: { ...g, members: { ...g.members, [r.id]: r.data } } } };
      });
    } else {
      await update(ref(db), { [`groups/${groupId}/members/${r.id}`]: r.data, ...r.extra });
    }

    const note = r.id.startsWith('pending_') ? ' (invited — they will see it once they sign up)' : '';
    await logActivity({
      type: 'expense_added',
      description: `Added "${r.data.name}" to the group${note}`,
      actorId: me.id,
      actorName: me.name,
      groupId,
      targetId: groupId,
    });
  };

  /** For expenses/settlements outside a group, index them for every registered participant. */
  const participantIndex = (indexRoot: string, id: string, participantIds: string[], value: true | null) => {
    const updates: Record<string, any> = {};
    for (const pid of new Set(participantIds)) {
      if (isRegisteredMemberId(pid, null)) updates[`${indexRoot}/${pid}/${id}`] = value;
    }
    return updates;
  };
  const expenseParticipants = (e: Pick<Expense, 'paidBy' | 'splits' | 'createdBy'>) => [
    ...Object.keys(e.paidBy || {}),
    ...Object.keys(e.splits || {}),
    e.createdBy,
  ];

  const addExpense = async (expense: Omit<Expense, 'id' | 'createdAt' | 'createdBy'>): Promise<string> => {
    const me = requireUser();
    const id = newId('expenses', 'exp');
    const record: Expense = { ...expense, id, createdBy: me.id, createdAt: Date.now() };

    if (!live) {
      setExpenseBuckets((prev) => ({ ...prev, [DEMO]: { ...prev[DEMO], [id]: record } }));
    } else {
      await set(ref(db, `expenses/${id}`), toFirebase(record));
      if (!record.groupId) {
        await update(ref(db), participantIndex('userExpenses', id, expenseParticipants(record), true));
      }
    }

    await logActivity({
      type: 'expense_added',
      description: `Added expense "${expense.description}" ($${(expense.amount / 100).toFixed(2)})`,
      actorId: me.id,
      actorName: me.name,
      groupId: expense.groupId,
      targetId: id,
    });
    return id;
  };

  const updateExpense = async (id: string, updates: Partial<Expense>) => {
    const me = requireUser();
    const existing = expenses.find((e) => e.id === id);
    const { id: _ignore, createdBy: _cb, createdAt: _ca, ...rest } = updates;
    const changes = { ...rest, updatedAt: Date.now() };

    if (!live) {
      setExpenseBuckets((prev) => {
        const next = { ...prev };
        for (const [b, items] of Object.entries(next)) {
          if (items[id]) next[b] = { ...items, [id]: { ...items[id], ...changes } };
        }
        return next;
      });
    } else {
      await update(ref(db, `expenses/${id}`), toFirebase(changes));
      const merged = { ...existing, ...changes } as Expense;
      if (!merged.groupId) {
        await update(ref(db), participantIndex('userExpenses', id, expenseParticipants(merged), true));
      }
    }

    await logActivity({
      type: 'expense_updated',
      description: `Updated expense "${updates.description || existing?.description || 'Expense'}"`,
      actorId: me.id,
      actorName: me.name,
      groupId: updates.groupId ?? existing?.groupId,
      targetId: id,
    });
  };

  const deleteExpense = async (id: string) => {
    const me = requireUser();
    const exp = expenses.find((e) => e.id === id);

    if (!live) {
      setExpenseBuckets((prev) => {
        const next = { ...prev };
        for (const [b, items] of Object.entries(next)) {
          if (items[id]) {
            const { [id]: _removed, ...restItems } = items;
            next[b] = restItems;
          }
        }
        return next;
      });
    } else {
      // Remove index entries first: their rule checks the expense still exists.
      if (exp && !exp.groupId) {
        await update(ref(db), participantIndex('userExpenses', id, expenseParticipants(exp), null));
      }
      await remove(ref(db, `expenses/${id}`));
    }

    await logActivity({
      type: 'expense_deleted',
      description: `Deleted expense "${exp?.description || 'Expense'}"`,
      actorId: me.id,
      actorName: me.name,
      groupId: exp?.groupId,
      targetId: id,
    });
  };

  const addSettlement = async (
    settlement: Omit<Settlement, 'id' | 'createdAt' | 'createdBy'>
  ): Promise<string> => {
    const me = requireUser();
    const id = newId('settlements', 'set');
    const record: Settlement = { ...settlement, id, createdBy: me.id, createdAt: Date.now() };

    if (!live) {
      setSettlementBuckets((prev) => ({ ...prev, [DEMO]: { ...prev[DEMO], [id]: record } }));
    } else {
      await set(ref(db, `settlements/${id}`), toFirebase(record));
      if (!record.groupId) {
        await update(
          ref(db),
          participantIndex('userSettlements', id, [record.from, record.to, me.id], true)
        );
      }
    }

    const fromName = usersMap[settlement.from] || 'Someone';
    const toName = usersMap[settlement.to] || 'Someone';
    await logActivity({
      type: 'settlement_added',
      description: `${fromName} paid ${toName} $${(settlement.amount / 100).toFixed(2)}`,
      actorId: me.id,
      actorName: me.name,
      groupId: settlement.groupId,
      targetId: id,
    });
    return id;
  };

  return (
    <DataContext.Provider
      value={{
        groups,
        expenses,
        settlements,
        activities,
        usersMap,
        allRegisteredUsers,
        loading,
        refreshing,
        syncError,
        refresh,
        overallBalance,
        getGroupBalances,
        getGroupSimplifiedDebts,
        getGroupMembers,
        createGroup,
        addGroupMember,
        addExpense,
        updateExpense,
        deleteExpense,
        addSettlement,
        findUserByEmail,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => useContext(DataContext);
