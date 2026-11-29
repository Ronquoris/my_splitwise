import React, { createContext, useContext, useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import {
  ref,
  onValue,
  push,
  update,
  get,
  query,
  orderByChild,
  equalTo,
  limitToFirst,
  DataSnapshot,
} from 'firebase/database';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  CurrencyCode,
  DEFAULT_CURRENCY,
} from '../types';
import { calculateNetBalances, calculateGroupBalances, simplifyDebts } from '../logic/balances';
import { emailToKey } from '../logic/members';
import {
  Actor,
  NewMember,
  Updates,
  buildAddExpense,
  buildAddMember,
  buildAddSettlement,
  buildClaimInvite,
  buildCreateGroup,
  buildDeleteExpense,
  buildDeleteGroup,
  buildJoinFromInvite,
  buildRecurringCopies,
  buildRemoveMember,
  buildSetReceipt,
  buildUpdateExpense,
  buildUpdateGroup,
  expenseParticipants,
  isRegisteredMemberId,
  todayLocal,
  applyUpdates,
} from '../logic/writes';
import {
  CurrencyBalance,
  expenseCurrency,
  groupCurrency,
  overallBalancesByCurrency,
  settlementCurrency,
} from '../logic/currency';
import { notifyLocally, registerForPush, sendPush } from '../lib/notifications';
import { DEMO_ACTIVITIES, DEMO_EXPENSES, DEMO_GROUPS, DEMO_SETTLEMENTS, DEMO_USERS_LIST } from './demoData';

export type { NewMember } from '../logic/writes';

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
  refresh: () => Promise<void>;

  // Sync status
  syncError: string | null;
  clearSyncError: () => void;
  isOnline: boolean;
  /** Saves made while offline / not yet confirmed by the server. */
  pendingWrites: number;

  // Computed balances
  overallBalance: OverallBalance; // first (most used) currency
  overallBalances: CurrencyBalance[]; // one entry per currency, never mixed
  getGroupBalances: (groupId: string) => GroupBalances;
  getGroupSimplifiedDebts: (groupId: string) => PairwiseDebt[];
  getGroupMembers: (groupId: string) => GroupMember[];
  getMemberGroupBalance: (groupId: string, memberId: string) => number;
  defaultCurrency: CurrencyCode;

  // Groups
  createGroup: (name: string, members: NewMember[], currency?: CurrencyCode) => Promise<string>;
  updateGroup: (groupId: string, changes: { name?: string; currency?: CurrencyCode }) => Promise<void>;
  addGroupMember: (groupId: string, member: NewMember) => Promise<void>;
  removeGroupMember: (groupId: string, memberId: string) => Promise<void>;
  leaveGroup: (groupId: string) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;

  // Expenses & settlements
  addExpense: (expense: Omit<Expense, 'id' | 'createdAt' | 'createdBy'>) => Promise<string>;
  updateExpense: (id: string, updates: Partial<Expense>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  addSettlement: (settlement: Omit<Settlement, 'id' | 'createdAt' | 'createdBy'>) => Promise<string>;
  setReceipt: (expenseId: string, dataUri: string | null) => Promise<void>;
  getReceipt: (expenseId: string) => Promise<string | null>;
  findUserByEmail: (email: string) => Promise<UserProfile | null>;
}

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------
const parseGroup = (id: string, val: any): Group => ({
  id,
  name: val.name || 'Unnamed Group',
  createdBy: val.createdBy || '',
  createdAt: val.createdAt || 0,
  currency: val.currency || undefined,
  members: val.members || {},
});

const parseExpense = (id: string, val: any): Expense => ({
  id,
  groupId: val.groupId || undefined,
  description: val.description || 'Expense',
  amount: Number(val.amount) || 0,
  currency: val.currency || DEFAULT_CURRENCY,
  date: val.date || todayLocal(),
  category: val.category || 'other',
  paidBy: val.paidBy || {},
  splits: val.splits || {},
  splitType: val.splitType || 'EQUAL',
  splitDetails: val.splitDetails,
  recurrence: val.recurrence || undefined,
  recurringFrom: val.recurringFrom || undefined,
  hasReceipt: !!val.hasReceipt || undefined,
  createdBy: val.createdBy || '',
  createdAt: val.createdAt || 0,
  updatedAt: val.updatedAt,
});

const parseSettlement = (id: string, val: any): Settlement => ({
  id,
  from: val.from,
  to: val.to,
  amount: Number(val.amount) || 0,
  date: val.date || todayLocal(),
  currency: val.currency || undefined,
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

/** Drop cached buckets that no longer correspond to a listener (e.g. a group you were removed from). */
function pruneBuckets<T>(setter: BucketSetter<T>, keep: (bucket: string) => boolean) {
  setter((prev) => {
    const keys = Object.keys(prev);
    if (keys.every(keep)) return prev;
    const next: Buckets<T> = {};
    for (const k of keys) if (keep(k)) next[k] = prev[k];
    return next;
  });
}

function flatten<T extends { id: string }>(buckets: Buckets<T>): T[] {
  const byId: Record<string, T> = {};
  for (const b of Object.values(buckets)) Object.assign(byId, b);
  return Object.values(byId);
}

// ---------------------------------------------------------------------------
// Demo mode: an in-memory tree that receives exactly the same multi-path updates
// ---------------------------------------------------------------------------
type DemoTree = Record<string, any>;

const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((x) => [x.id, x]));
const initialDemoTree = (): DemoTree => ({
  groups: byId(DEMO_GROUPS),
  expenses: byId(DEMO_EXPENSES),
  settlements: byId(DEMO_SETTLEMENTS),
  activities: byId(DEMO_ACTIVITIES),
  receipts: {},
});

const demoId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

const WRITE_TIMEOUT_MS = 4000;
const cacheKey = (uid: string) => `@mysplitwise_cache_v1_${uid}`;

const DataContext = createContext<DataContextType>({} as DataContextType);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isDemoMode } = useAuth();
  const live = !!user && !isDemoMode;

  const [groupBuckets, setGroupBuckets] = useState<Buckets<Group>>({});
  const [expenseBuckets, setExpenseBuckets] = useState<Buckets<Expense>>({});
  const [settlementBuckets, setSettlementBuckets] = useState<Buckets<Settlement>>({});
  const [activityBuckets, setActivityBuckets] = useState<Buckets<Activity>>({});
  const [demoTree, setDemoTree] = useState<DemoTree>(initialDemoTree);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingWrites, setPendingWrites] = useState(0);
  const pushTokenRef = useRef<string | null>(null);
  const tokenCacheRef = useRef<Record<string, string | null>>({});

  const reportError = useCallback((where: string, err: any) => {
    const raw = err?.message || String(err);
    console.warn(`[sync] ${where}:`, raw);
    const msg = /permission/i.test(raw)
      ? `Couldn't save ${where}: you don't have access (were you removed from the group?)`
      : `Couldn't sync ${where}: ${raw}`;
    setSyncError(msg);
  }, []);

  const actor = useMemo<Actor | null>(
    () => (user ? { id: user.id, name: user.name || 'Someone', email: (user.email || '').toLowerCase() } : null),
    [user]
  );

  // -------------------------------------------------------------------------
  // Invite claiming: someone added me by email before I registered.
  // -------------------------------------------------------------------------
  const claimingRef = useRef(false);
  const claimInvites = useCallback(async () => {
    if (!live || !actor || claimingRef.current) return;
    const key = emailToKey(actor.email);
    if (!key) return;
    claimingRef.current = true;
    try {
      const snap = await get(ref(db, `invites/${key}`));
      if (!snap.exists()) return;
      for (const [groupId, invite] of Object.entries(snap.val() as Record<string, { memberId: string }>)) {
        try {
          // These need the server's confirmation before the next step can read the group.
          await update(ref(db), buildJoinFromInvite({ groupId, actor }));
          const [eSnap, sSnap] = await Promise.all([
            get(query(ref(db, 'expenses'), orderByChild('groupId'), equalTo(groupId))),
            get(query(ref(db, 'settlements'), orderByChild('groupId'), equalTo(groupId))),
          ]);
          await update(
            ref(db),
            buildClaimInvite({
              groupId,
              placeholderId: invite?.memberId,
              actor,
              emailKey: key,
              expenses: Object.values(snapshotToMap(eSnap, parseExpense)),
              settlements: Object.values(snapshotToMap(sSnap, parseSettlement)),
            })
          );
        } catch (err) {
          reportError('a group invite', err);
        }
      }
    } catch (err) {
      reportError('your invites', err);
    } finally {
      claimingRef.current = false;
    }
  }, [live, actor, reportError]);

  // -------------------------------------------------------------------------
  // Realtime listeners (live mode)
  // -------------------------------------------------------------------------
  useEffect(() => {
    setGroupBuckets({});
    setExpenseBuckets({});
    setSettlementBuckets({});
    setActivityBuckets({});
    setSyncError(null);
    setPendingWrites(0);
    tokenCacheRef.current = {};
    pushTokenRef.current = null;

    if (!user) {
      setLoading(false);
      return;
    }
    if (isDemoMode) {
      setDemoTree(initialDemoTree());
      setLoading(false);
      return;
    }

    setLoading(true);
    const uid = user.id;
    let cancelled = false;
    let gotLiveGroups = false;
    const unsubs: Record<string, () => void> = {};
    const stop = (key: string) => {
      unsubs[key]?.();
      delete unsubs[key];
    };

    // Offline-first: show the last synced data straight away.
    AsyncStorage.getItem(cacheKey(uid))
      .then((json) => {
        if (cancelled || !json || gotLiveGroups) return;
        const c = JSON.parse(json);
        const fill = <T,>(setter: BucketSetter<T>, data?: Buckets<T>) =>
          data && setter((prev) => (Object.keys(prev).length ? prev : data));
        fill(setGroupBuckets, c.groups);
        fill(setExpenseBuckets, c.expenses);
        fill(setSettlementBuckets, c.settlements);
        fill(setActivityBuckets, c.activities);
        setLoading(false);
      })
      .catch(() => {});

    unsubs['connected'] = onValue(ref(db, '.info/connected'), (s) => setIsOnline(s.val() === true));

    const dropGroupBuckets = (gid: string) => {
      putBucket(setGroupBuckets, gid, null);
      putBucket(setExpenseBuckets, `g:${gid}`, null);
      putBucket(setSettlementBuckets, `g:${gid}`, null);
      putBucket(setActivityBuckets, `g:${gid}`, null);
    };

    const syncKeys = (prefix: string, wanted: string[], start: (id: string) => void, onRemove: (id: string) => void) => {
      const wantedSet = new Set(wanted);
      for (const key of Object.keys(unsubs)) {
        if (key.startsWith(prefix) && !wantedSet.has(key.slice(prefix.length))) {
          stop(key);
          onRemove(key.slice(prefix.length));
        }
      }
      for (const id of wanted) if (!unsubs[prefix + id]) start(id);
    };

    // Per-group listeners: the group itself + its expenses, settlements & activity
    const startGroup = (gid: string) => {
      const offs: (() => void)[] = [];
      const dropGroup = (err: any) => {
        console.warn(`[sync] group ${gid} unavailable:`, err?.message);
        dropGroupBuckets(gid);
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
          () => putBucket(setExpenseBuckets, `g:${gid}`, null)
        )
      );
      offs.push(
        onValue(
          query(ref(db, 'settlements'), orderByChild('groupId'), equalTo(gid)),
          (snap) => putBucket(setSettlementBuckets, `g:${gid}`, snapshotToMap(snap, parseSettlement)),
          () => putBucket(setSettlementBuckets, `g:${gid}`, null)
        )
      );
      offs.push(
        onValue(
          query(ref(db, 'activities'), orderByChild('groupId'), equalTo(gid)),
          (snap) => putBucket(setActivityBuckets, `g:${gid}`, snapshotToMap(snap, parseActivity)),
          () => putBucket(setActivityBuckets, `g:${gid}`, null)
        )
      );
      unsubs[`grp:${gid}`] = () => offs.forEach((off) => off());
    };

    // 1. Groups I belong to
    unsubs['index:groups'] = onValue(
      ref(db, `userGroups/${uid}`),
      (snap) => {
        gotLiveGroups = true;
        const wanted = snap.exists() ? Object.keys(snap.val()) : [];
        const wantedSet = new Set(wanted);
        syncKeys('grp:', wanted, startGroup, dropGroupBuckets);
        // Remove anything restored from the offline cache for groups I'm no longer in
        pruneBuckets(setGroupBuckets, (k) => wantedSet.has(k));
        const keepGroupScoped = (k: string) => !k.startsWith('g:') || wantedSet.has(k.slice(2));
        pruneBuckets(setExpenseBuckets, keepGroupScoped);
        pruneBuckets(setSettlementBuckets, keepGroupScoped);
        pruneBuckets(setActivityBuckets, keepGroupScoped);
        setLoading(false);
      },
      (err) => {
        reportError('your groups', err);
        setLoading(false);
      }
    );

    // 2. Non-group expenses I'm part of
    unsubs['index:expenses'] = onValue(
      ref(db, `userExpenses/${uid}`),
      (snap) => {
        const wanted = snap.exists() ? Object.keys(snap.val()) : [];
        const wantedSet = new Set(wanted);
        syncKeys(
          'uexp:',
          wanted,
          (id) => {
            unsubs[`uexp:${id}`] = onValue(
              ref(db, `expenses/${id}`),
              (s) => putBucket(setExpenseBuckets, `x:${id}`, s.exists() ? { [id]: parseExpense(id, s.val()) } : null),
              () => putBucket(setExpenseBuckets, `x:${id}`, null)
            );
          },
          (id) => putBucket(setExpenseBuckets, `x:${id}`, null)
        );
        pruneBuckets(setExpenseBuckets, (k) => !k.startsWith('x:') || wantedSet.has(k.slice(2)));
      },
      (err) => reportError('your 1-to-1 expenses', err)
    );

    // 3. Non-group settlements I'm part of
    unsubs['index:settlements'] = onValue(
      ref(db, `userSettlements/${uid}`),
      (snap) => {
        const wanted = snap.exists() ? Object.keys(snap.val()) : [];
        const wantedSet = new Set(wanted);
        syncKeys(
          'uset:',
          wanted,
          (id) => {
            unsubs[`uset:${id}`] = onValue(
              ref(db, `settlements/${id}`),
              (s) =>
                putBucket(setSettlementBuckets, `x:${id}`, s.exists() ? { [id]: parseSettlement(id, s.val()) } : null),
              () => putBucket(setSettlementBuckets, `x:${id}`, null)
            );
          },
          (id) => putBucket(setSettlementBuckets, `x:${id}`, null)
        );
        pruneBuckets(setSettlementBuckets, (k) => !k.startsWith('x:') || wantedSet.has(k.slice(2)));
      },
      (err) => reportError('your 1-to-1 settlements', err)
    );

    // 4. My own activity (covers non-group actions)
    unsubs['mine:activities'] = onValue(
      query(ref(db, 'activities'), orderByChild('actorId'), equalTo(uid)),
      (snap) => putBucket(setActivityBuckets, 'mine', snapshotToMap(snap, parseActivity)),
      (err) => reportError('your activity', err)
    );

    claimInvites();

    // Push notifications: store this device's token so others can notify me.
    registerForPush().then((token) => {
      if (cancelled || !token) return;
      pushTokenRef.current = token;
      update(ref(db, `users/${uid}`), { pushToken: token }).catch(() => {});
    });

    return () => {
      cancelled = true;
      Object.keys(unsubs).forEach(stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isDemoMode]);

  // Save the latest synced data for offline start (debounced).
  useEffect(() => {
    if (!live || !user || loading) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(
        cacheKey(user.id),
        JSON.stringify({
          groups: groupBuckets,
          expenses: expenseBuckets,
          settlements: settlementBuckets,
          activities: activityBuckets,
        })
      ).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [live, user, loading, groupBuckets, expenseBuckets, settlementBuckets, activityBuckets]);

  // -------------------------------------------------------------------------
  // Derived data
  // -------------------------------------------------------------------------
  const sortDesc = <T extends { createdAt: number }>(list: T[]) => list.sort((a, b) => b.createdAt - a.createdAt);

  const groups = useMemo(() => {
    if (isDemoMode) return sortDesc(Object.values(demoTree.groups || {}) as Group[]);
    return sortDesc(flatten(groupBuckets));
  }, [isDemoMode, demoTree, groupBuckets]);
  // Everything inside a group is shown in the group's currency (see logic/currency.ts).
  const expenses = useMemo(() => {
    const list = isDemoMode
      ? Object.values(demoTree.expenses || {}).map((e: any) => parseExpense(e.id, e))
      : flatten(expenseBuckets);
    return sortDesc(list.map((e) => ({ ...e, currency: expenseCurrency(e, groups) })));
  }, [isDemoMode, demoTree, expenseBuckets, groups]);
  const settlements = useMemo(() => {
    const list = isDemoMode
      ? Object.values(demoTree.settlements || {}).map((s: any) => parseSettlement(s.id, s))
      : flatten(settlementBuckets);
    return sortDesc(list.map((s) => ({ ...s, currency: settlementCurrency(s, groups) })));
  }, [isDemoMode, demoTree, settlementBuckets, groups]);
  const activities = useMemo(() => {
    if (isDemoMode) return sortDesc(Object.values(demoTree.activities || {}) as Activity[]);
    return sortDesc(flatten(activityBuckets));
  }, [isDemoMode, demoTree, activityBuckets]);

  const allRegisteredUsers = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    if (isDemoMode) for (const u of DEMO_USERS_LIST) map[u.id] = u;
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

  const defaultCurrency: CurrencyCode = useMemo(() => {
    // The currency most of your groups use (ties: the more recent group), else INR.
    const counts = new Map<CurrencyCode, number>();
    for (const g of groups) {
      const c = groupCurrency(g);
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    let best: CurrencyCode = DEFAULT_CURRENCY;
    let bestN = 0;
    for (const [c, n] of counts) {
      if (n > bestN) {
        best = c;
        bestN = n;
      }
    }
    return best;
  }, [groups]);

  const overallBalances = useMemo(() => {
    if (!user) return [];
    return overallBalancesByCurrency(user.id, expenses, settlements, usersMap, groups, defaultCurrency);
  }, [user, expenses, settlements, usersMap, groups, defaultCurrency]);

  const overallBalance: OverallBalance = overallBalances[0]?.balance || {
    totalOwedToUser: 0,
    totalUserOwes: 0,
    netBalance: 0,
    peopleBalances: [],
  };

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
      balances.pairwise = balances.pairwise.map((d) => ({ ...d, currency: groupCurrency(grp), groupId }));
      return balances;
    },
    [user, groups, expenses, settlements, usersMap]
  );

  const groupNets = useCallback(
    (groupId: string) =>
      calculateNetBalances(
        expenses.filter((e) => e.groupId === groupId),
        settlements.filter((s) => s.groupId === groupId)
      ),
    [expenses, settlements]
  );

  const getGroupSimplifiedDebts = useCallback(
    (groupId: string): PairwiseDebt[] => {
      const grp = groups.find((g) => g.id === groupId);
      return simplifyDebts(groupNets(groupId), usersMap).map((d) => ({
        ...d,
        currency: groupCurrency(grp),
        groupId,
      }));
    },
    [groups, groupNets, usersMap]
  );

  const getMemberGroupBalance = useCallback(
    (groupId: string, memberId: string) => Math.round(groupNets(groupId)[memberId] || 0),
    [groupNets]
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
        return { id, name: id === user?.id ? user?.name || 'You' : usersMap[id] || 'Member', isGuest: false };
      });
    },
    [groups, usersMap, user]
  );

  // -------------------------------------------------------------------------
  // Writing
  // -------------------------------------------------------------------------
  const newKey = (collection: string, prefix: string) =>
    live ? (push(ref(db, collection)).key as string) : demoId(prefix);

  const requireActor = (): Actor => {
    if (!actor) throw new Error('You are signed out. Please sign in again.');
    return actor;
  };

  /**
   * Saves one multi-path update. Resolves when the server confirms, or after a few
   * seconds if offline (the change is already visible locally and syncs later).
   * Rejects if the server refuses it in time.
   */
  const apply = useCallback(
    async (updates: Updates, label: string) => {
      if (!Object.keys(updates).length) return;
      if (!live) {
        setDemoTree((t) => applyUpdates(t, updates));
        return;
      }
      const op = update(ref(db), updates);
      const outcome = await Promise.race([
        op.then(() => 'saved' as const),
        new Promise<'queued'>((resolve) => setTimeout(() => resolve('queued'), WRITE_TIMEOUT_MS)),
      ]);
      if (outcome === 'queued') {
        setPendingWrites((n) => n + 1);
        op.then(
          () => {},
          (err) => reportError(label, err)
        ).finally(() => setPendingWrites((n) => Math.max(0, n - 1)));
      }
    },
    [live, reportError]
  );

  /** Push-notify the other registered people involved (fire and forget). */
  const notifyOthers = useCallback(
    (recipientIds: string[], title: string, body: string) => {
      if (!live || !actor) return;
      const ids = Array.from(new Set(recipientIds)).filter((id) => id !== actor.id && isRegisteredMemberId(id));
      if (!ids.length) return;
      (async () => {
        const tokens: string[] = [];
        for (const id of ids) {
          if (!(id in tokenCacheRef.current)) {
            try {
              const s = await get(ref(db, `users/${id}/pushToken`));
              tokenCacheRef.current[id] = s.exists() ? String(s.val()) : null;
            } catch {
              tokenCacheRef.current[id] = null;
            }
          }
          const t = tokenCacheRef.current[id];
          if (t) tokens.push(t);
        }
        await sendPush(tokens, title, body);
      })();
    },
    [live, actor]
  );

  const groupMemberIds = (groupId?: string) =>
    Object.entries(groups.find((g) => g.id === groupId)?.members || {})
      .filter(([id, v]) => isRegisteredMemberId(id, v))
      .map(([id]) => id);

  // Local notifications for others' changes while push isn't set up and the app is in the background.
  const seenActivityRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!live || loading) return;
    if (!seenActivityRef.current) {
      seenActivityRef.current = new Set(activities.map((a) => a.id));
      return;
    }
    for (const a of activities) {
      if (seenActivityRef.current.has(a.id)) continue;
      seenActivityRef.current.add(a.id);
      if (a.actorId !== user?.id && !pushTokenRef.current && AppState.currentState !== 'active') {
        notifyLocally(a.actorName, a.description);
      }
    }
  }, [live, loading, activities, user?.id]);
  useEffect(() => {
    seenActivityRef.current = null;
  }, [user?.id]);

  // Recurring expenses: create copies that are due (idempotent, deterministic ids).
  const recurringTriedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!actor || loading) return;
    const today = todayLocal();
    for (const e of expenses) {
      const next = e.recurrence?.nextDate;
      if (!next || next > today) continue;
      const tryKey = `${e.id}:${next}`;
      if (recurringTriedRef.current.has(tryKey)) continue;
      recurringTriedRef.current.add(tryKey);
      const built = buildRecurringCopies({ template: e, today, actor, now: Date.now() });
      if (!built) continue;
      apply(built.updates, `recurring "${e.description}"`).catch((err) =>
        // Usually another member created the same copy a moment earlier.
        console.log('[recurring] skipped:', err?.message || err)
      );
    }
  }, [expenses, actor, loading, apply]);

  // Manual refresh: Realtime DB already pushes changes; this re-checks invites and clears errors.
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
        const snap = await get(query(ref(db, 'users'), orderByChild('email'), equalTo(cleanEmail), limitToFirst(1)));
        if (snap.exists()) {
          const [id, val] = Object.entries(snap.val() as Record<string, any>)[0];
          return { id, name: val.name || cleanEmail.split('@')[0], email: val.email };
        }
      } catch (err) {
        reportError('the user lookup', err);
      }
    }
    return allRegisteredUsers.find((u) => u.email.toLowerCase() === cleanEmail) || null;
  };

  // ---- Groups --------------------------------------------------------------
  const getGroup = (groupId: string) => {
    const g = groups.find((x) => x.id === groupId);
    if (!g) throw new Error('Group not found. It may have been deleted.');
    return g;
  };

  const createGroup = async (name: string, members: NewMember[], currency: CurrencyCode = DEFAULT_CURRENCY) => {
    const me = requireActor();
    const groupId = newKey('groups', 'group');
    const { updates } = buildCreateGroup({
      groupId,
      activityId: newKey('activities', 'act'),
      name,
      currency,
      actor: me,
      members,
      now: Date.now(),
      makeGuestId: () => demoId('guest'),
    });
    await apply(updates, `group "${name}"`);
    notifyOthers(
      members.map((m) => m.id || ''),
      'Added to a group',
      `${me.name} added you to "${name.trim()}"`
    );
    return groupId;
  };

  const updateGroup = async (groupId: string, changes: { name?: string; currency?: CurrencyCode }) => {
    const me = requireActor();
    const group = getGroup(groupId);
    if (changes.currency && changes.currency !== groupCurrency(group)) {
      const used =
        expenses.some((e) => e.groupId === groupId) || settlements.some((s) => s.groupId === groupId);
      if (used) throw new Error('The currency can only be changed while the group has no expenses or payments.');
    }
    if (changes.name !== undefined && !changes.name.trim()) throw new Error('The group name cannot be empty.');
    await apply(
      buildUpdateGroup({ group, changes, actor: me, activityId: newKey('activities', 'act'), now: Date.now() }),
      'the group changes'
    );
  };

  const addGroupMember = async (groupId: string, member: NewMember) => {
    const me = requireActor();
    const group = getGroup(groupId);
    const { updates, memberId } = buildAddMember({
      group,
      member,
      actor: me,
      activityId: newKey('activities', 'act'),
      now: Date.now(),
      makeGuestId: () => demoId('guest'),
    });
    await apply(updates, `member "${member.name}"`);
    notifyOthers([memberId], 'Added to a group', `${me.name} added you to "${group.name}"`);
  };

  const assertSettled = (groupId: string, memberId: string, who: string) => {
    const bal = getMemberGroupBalance(groupId, memberId);
    if (bal !== 0) {
      throw new Error(`${who} still ${bal > 0 ? 'is owed money' : 'owes money'} in this group. Settle up first.`);
    }
  };

  const removeGroupMember = async (groupId: string, memberId: string) => {
    const me = requireActor();
    const group = getGroup(groupId);
    if (memberId !== me.id && group.createdBy !== me.id) {
      throw new Error('Only the person who created the group can remove members.');
    }
    const name = usersMap[memberId] || 'This member';
    assertSettled(groupId, memberId, memberId === me.id ? 'You' : name);
    const remainingRegistered = Object.entries(group.members || {}).filter(
      ([id, v]) => id !== memberId && isRegisteredMemberId(id, v)
    );
    if (remainingRegistered.length === 0) {
      throw new Error('You are the last member. Delete the group instead.');
    }
    await apply(
      buildRemoveMember({ group, memberId, actor: me, activityId: newKey('activities', 'act'), now: Date.now() }),
      'the member change'
    );
    if (memberId !== me.id) notifyOthers([memberId], 'Removed from a group', `${me.name} removed you from "${group.name}"`);
  };

  const leaveGroup = async (groupId: string) => removeGroupMember(groupId, requireActor().id);

  const deleteGroup = async (groupId: string) => {
    const me = requireActor();
    const group = getGroup(groupId);
    if (group.createdBy !== me.id) throw new Error('Only the person who created the group can delete it.');
    const recipients = groupMemberIds(groupId);
    await apply(
      buildDeleteGroup({
        group,
        expenses: expenses.filter((e) => e.groupId === groupId),
        settlements: settlements.filter((s) => s.groupId === groupId),
        actor: me,
        activityId: newKey('activities', 'act'),
        now: Date.now(),
      }),
      `deleting "${group.name}"`
    );
    notifyOthers(recipients, 'Group deleted', `${me.name} deleted "${group.name}"`);
  };

  // ---- Expenses ------------------------------------------------------------
  const expenseRecipients = (e: Pick<Expense, 'groupId' | 'paidBy' | 'splits' | 'createdBy'>) =>
    e.groupId ? groupMemberIds(e.groupId) : expenseParticipants(e);

  const addExpense = async (expense: Omit<Expense, 'id' | 'createdAt' | 'createdBy'>): Promise<string> => {
    const me = requireActor();
    const id = newKey('expenses', 'exp');
    const group = groups.find((g) => g.id === expense.groupId);
    const record: Expense = {
      ...expense,
      currency: expense.groupId ? groupCurrency(group) : expense.currency || defaultCurrency,
      id,
      createdBy: me.id,
      createdAt: Date.now(),
    };
    await apply(
      buildAddExpense({ expense: record, actor: me, activityId: newKey('activities', 'act'), now: Date.now() }),
      `"${expense.description}"`
    );
    notifyOthers(expenseRecipients(record), group?.name || 'New expense', `${me.name} added "${record.description}"`);
    return id;
  };

  const updateExpense = async (id: string, changes: Partial<Expense>) => {
    const me = requireActor();
    const existing = expenses.find((e) => e.id === id);
    if (!existing) throw new Error('Expense not found. It may have been deleted.');
    const group = groups.find((g) => g.id === (changes.groupId ?? existing.groupId));
    const normalized: Partial<Expense> = { ...changes };
    if ('groupId' in changes && changes.groupId) normalized.currency = groupCurrency(group);
    const { updates, merged } = buildUpdateExpense({
      existing,
      changes: normalized,
      actor: me,
      activityId: newKey('activities', 'act'),
      now: Date.now(),
    });
    await apply(updates, `"${merged.description}"`);
    notifyOthers(
      Array.from(new Set([...expenseRecipients(existing), ...expenseRecipients(merged)])),
      group?.name || 'Expense updated',
      `${me.name} updated "${merged.description}"`
    );
  };

  const deleteExpense = async (id: string) => {
    const me = requireActor();
    const existing = expenses.find((e) => e.id === id);
    if (!existing) return;
    await apply(
      buildDeleteExpense({ existing, actor: me, activityId: newKey('activities', 'act'), now: Date.now() }),
      `deleting "${existing.description}"`
    );
    const group = groups.find((g) => g.id === existing.groupId);
    notifyOthers(expenseRecipients(existing), group?.name || 'Expense deleted', `${me.name} deleted "${existing.description}"`);
  };

  const addSettlement = async (settlement: Omit<Settlement, 'id' | 'createdAt' | 'createdBy'>): Promise<string> => {
    const me = requireActor();
    const id = newKey('settlements', 'set');
    const group = groups.find((g) => g.id === settlement.groupId);
    const record: Settlement = {
      ...settlement,
      currency: settlement.groupId ? groupCurrency(group) : settlement.currency || defaultCurrency,
      id,
      createdBy: me.id,
      createdAt: Date.now(),
    };
    const fromName = settlement.from === me.id ? me.name : usersMap[settlement.from] || 'Someone';
    const toName = settlement.to === me.id ? me.name : usersMap[settlement.to] || 'Someone';
    await apply(
      buildAddSettlement({ settlement: record, actor: me, fromName, toName, activityId: newKey('activities', 'act'), now: Date.now() }),
      'the payment'
    );
    notifyOthers(
      settlement.groupId ? groupMemberIds(settlement.groupId) : [settlement.from, settlement.to],
      group?.name || 'Payment recorded',
      `${fromName} paid ${toName}`
    );
    return id;
  };

  // By id: called right after addExpense, before the new expense reaches local state.
  const setReceipt = async (expenseId: string, dataUri: string | null) => {
    const me = requireActor();
    await apply(buildSetReceipt({ expenseId, dataUri, actor: me, now: Date.now() }), 'the receipt photo');
  };

  const getReceipt = async (expenseId: string): Promise<string | null> => {
    if (!live) return demoTree.receipts?.[expenseId]?.data || null;
    const s = await get(ref(db, `receipts/${expenseId}/data`));
    return s.exists() ? String(s.val()) : null;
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
        refresh,
        syncError,
        clearSyncError: () => setSyncError(null),
        isOnline: live ? isOnline : true,
        pendingWrites,
        overallBalance,
        overallBalances,
        getGroupBalances,
        getGroupSimplifiedDebts,
        getGroupMembers,
        getMemberGroupBalance,
        defaultCurrency,
        createGroup,
        updateGroup,
        addGroupMember,
        removeGroupMember,
        leaveGroup,
        deleteGroup,
        addExpense,
        updateExpense,
        deleteExpense,
        addSettlement,
        setReceipt,
        getReceipt,
        findUserByEmail,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => useContext(DataContext);
