/**
 * Multi-user sync integration test against the real Firebase project.
 * Creates throwaway accounts (random passwords, never stored), performs the same
 * reads/writes as src/context/DataContext.tsx, checks visibility per user, then
 * deletes the accounts and their data.
 *
 * Run: npx tsx scripts/sync-test.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { initializeApp, deleteApp, FirebaseApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, deleteUser, Auth } from 'firebase/auth';
import {
  getDatabase,
  ref,
  set,
  update,
  get,
  push,
  remove,
  onValue,
  query,
  orderByChild,
  equalTo,
  limitToFirst,
  Database,
  Query,
  DataSnapshot,
} from 'firebase/database';
import { emailToKey, pendingMemberId, migrateExpenseMember, migrateSettlementMember } from '../src/logic/members';

// ---------------------------------------------------------------------------
// Config from .env
// ---------------------------------------------------------------------------
const env: Record<string, string> = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const config = {
  apiKey: env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.EXPO_PUBLIC_FIREBASE_DATABASE_URL,
  projectId: env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

const RUN = Math.random().toString(36).slice(2, 8);
const randomPassword = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + 'A1!';

interface TUser {
  label: string;
  uid: string;
  name: string;
  email: string;
  app: FirebaseApp;
  auth: Auth;
  db: Database;
}
const users: TUser[] = [];
const cleanup: { db: Database; path: string }[] = [];

async function makeUser(label: string, email = `synctest.${RUN}.${label.toLowerCase()}@example.com`): Promise<TUser> {
  const app = initializeApp(config, `${label}-${RUN}`);
  const auth = getAuth(app);
  const db = getDatabase(app);
  const cred = await createUserWithEmailAndPassword(auth, email, randomPassword());
  const u: TUser = { label, uid: cred.user.uid, name: `Test ${label}`, email: email.toLowerCase(), app, auth, db };
  await set(ref(db, `users/${u.uid}`), { id: u.uid, name: u.name, email: u.email, createdAt: Date.now() });
  users.push(u);
  return u;
}

// ---------------------------------------------------------------------------
// Same operations as DataContext
// ---------------------------------------------------------------------------
type MemberSpec = { user?: TUser; email?: string; name: string; guest?: boolean };

function resolveMember(actor: TUser, gid: string, gname: string, m: MemberSpec) {
  const extra: Record<string, any> = {};
  if (m.user) {
    extra[`userGroups/${m.user.uid}/${gid}`] = true;
    return { id: m.user.uid, data: { name: m.user.name, email: m.user.email, isGuest: false }, extra };
  }
  if (!m.guest && m.email) {
    const id = pendingMemberId(m.email)!;
    extra[`invites/${emailToKey(m.email)}/${gid}`] = { memberId: id, groupName: gname, invitedBy: actor.uid, createdAt: Date.now() };
    return { id, data: { name: m.name, email: m.email.toLowerCase(), isGuest: false }, extra };
  }
  return { id: `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, data: { name: m.name, email: '', isGuest: true }, extra };
}

async function createGroup(owner: TUser, name: string, members: MemberSpec[]) {
  const gid = push(ref(owner.db, 'groups')).key!;
  const membersObj: Record<string, any> = { [owner.uid]: { name: owner.name, email: owner.email, isGuest: false } };
  const extra: Record<string, any> = { [`userGroups/${owner.uid}/${gid}`]: true };
  const ids: Record<string, string> = {};
  for (const m of members) {
    const r = resolveMember(owner, gid, name, m);
    membersObj[r.id] = r.data;
    ids[m.name] = r.id;
    Object.assign(extra, r.extra);
  }
  await set(ref(owner.db, `groups/${gid}`), { id: gid, name, createdBy: owner.uid, createdAt: Date.now(), members: membersObj });
  await update(ref(owner.db), extra);
  cleanup.push({ db: owner.db, path: `groups/${gid}` });
  return { gid, ids };
}

async function addMember(actor: TUser, gid: string, gname: string, m: MemberSpec) {
  const r = resolveMember(actor, gid, gname, m);
  await update(ref(actor.db), { [`groups/${gid}/members/${r.id}`]: r.data, ...r.extra });
  return r.id;
}

async function addExpense(actor: TUser, e: { groupId?: string; description: string; amount: number; paidBy: Record<string, number>; splits: Record<string, number> }) {
  const id = push(ref(actor.db, 'expenses')).key!;
  const record: Record<string, any> = { ...e, id, currency: 'USD', date: '2026-11-28', category: 'food', splitType: 'EXACT', createdBy: actor.uid, createdAt: Date.now() };
  if (!e.groupId) delete record.groupId;
  await set(ref(actor.db, `expenses/${id}`), record);
  if (!e.groupId) {
    const idx: Record<string, any> = {};
    for (const p of new Set([...Object.keys(e.paidBy), ...Object.keys(e.splits), actor.uid])) {
      if (!p.startsWith('guest_') && !p.startsWith('pending_')) idx[`userExpenses/${p}/${id}`] = true;
    }
    await update(ref(actor.db), idx);
  }
  cleanup.push({ db: actor.db, path: `expenses/${id}` });
  return id;
}

async function addSettlement(actor: TUser, s: { groupId: string; from: string; to: string; amount: number }) {
  const id = push(ref(actor.db, 'settlements')).key!;
  await set(ref(actor.db, `settlements/${id}`), { ...s, id, date: '2026-11-28', createdBy: actor.uid, createdAt: Date.now() });
  cleanup.push({ db: actor.db, path: `settlements/${id}` });
  return id;
}

async function claimInvites(u: TUser) {
  const key = emailToKey(u.email)!;
  const snap = await get(ref(u.db, `invites/${key}`));
  if (!snap.exists()) return 0;
  let n = 0;
  for (const [gid, invite] of Object.entries(snap.val() as Record<string, { memberId: string }>)) {
    await set(ref(u.db, `groups/${gid}/members/${u.uid}`), { name: u.name, email: u.email, isGuest: false });
    await set(ref(u.db, `userGroups/${u.uid}/${gid}`), true);
    const ph = invite.memberId;
    const [eSnap, sSnap] = await Promise.all([
      get(query(ref(u.db, 'expenses'), orderByChild('groupId'), equalTo(gid))),
      get(query(ref(u.db, 'settlements'), orderByChild('groupId'), equalTo(gid))),
    ]);
    const updates: Record<string, any> = {};
    eSnap.forEach((c) => {
      const mu = migrateExpenseMember(c.val(), ph, u.uid);
      if (mu) for (const [f, v] of Object.entries(mu)) updates[`expenses/${c.key}/${f}`] = v ?? null;
    });
    sSnap.forEach((c) => {
      const mu = migrateSettlementMember(c.val(), ph, u.uid);
      if (mu) for (const [f, v] of Object.entries(mu)) updates[`settlements/${c.key}/${f}`] = v;
    });
    if (Object.keys(updates).length) await update(ref(u.db), updates);
    await remove(ref(u.db, `groups/${gid}/members/${ph}`));
    await remove(ref(u.db, `invites/${key}/${gid}`));
    n++;
  }
  return n;
}

async function findUserByEmail(actor: TUser, email: string) {
  const snap = await get(query(ref(actor.db, 'users'), orderByChild('email'), equalTo(email.toLowerCase()), limitToFirst(1)));
  return snap.exists() ? Object.keys(snap.val())[0] : null;
}

// ---------------------------------------------------------------------------
// Visibility helpers
// ---------------------------------------------------------------------------
async function myGroupIds(u: TUser): Promise<string[]> {
  const s = await get(ref(u.db, `userGroups/${u.uid}`));
  return s.exists() ? Object.keys(s.val()) : [];
}
async function groupExpenseIds(u: TUser, gid: string): Promise<string[] | 'DENIED'> {
  try {
    const s = await get(query(ref(u.db, 'expenses'), orderByChild('groupId'), equalTo(gid)));
    return s.exists() ? Object.keys(s.val()) : [];
  } catch {
    return 'DENIED';
  }
}
async function personalExpenseIds(u: TUser): Promise<string[]> {
  const s = await get(ref(u.db, `userExpenses/${u.uid}`));
  return s.exists() ? Object.keys(s.val()) : [];
}
async function canRead(u: TUser, p: string): Promise<boolean> {
  try {
    await get(ref(u.db, p));
    return true;
  } catch {
    return false;
  }
}
async function canWrite(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch {
    return false;
  }
}
/** Resolves when a live listener sees `predicate` become true (real-time push). */
function waitLive(q: Query, predicate: (s: DataSnapshot) => boolean, ms = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => finish(false), ms);
    const off = onValue(q, (s) => predicate(s) && finish(true), () => finish(false));
    function finish(v: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      setTimeout(() => off(), 0);
      resolve(v);
    }
  });
}

const results: { name: string; ok: boolean; detail?: string }[] = [];
function check(name: string, ok: boolean, detail?: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail && !ok ? `  (${detail})` : ''}`);
}
const has = (list: string[] | 'DENIED', id: string) => Array.isArray(list) && list.includes(id);

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------
async function main() {
  console.log(`Run ${RUN}: creating test users...`);
  const A = await makeUser('A');
  const B = await makeUser('B');
  const C = await makeUser('C');
  const E = await makeUser('E'); // outsider
  const dEmail = `synctest.${RUN}.d@example.com`; // D registers later

  console.log('\n1. Group with 3 registered members (A creates, adds B + C by email lookup)');
  const bId = await findUserByEmail(A, B.email);
  check('A can find B by email', bId === B.uid);
  check('Email lookup cannot dump all users', !(await canRead(A, 'users')));
  const g1 = await createGroup(A, 'Trip', [{ user: B, name: B.name }, { user: C, name: C.name }, { name: 'Guest G', guest: true }]);
  for (const u of [A, B, C]) check(`${u.label} sees group "Trip" in their list`, (await myGroupIds(u)).includes(g1.gid));
  check('E (outsider) does not see group', !(await myGroupIds(E)).includes(g1.gid));
  check('E cannot read the group directly', !(await canRead(E, `groups/${g1.gid}`)));

  console.log('\n2. Expenses added by different members appear for everyone in the group (live)');
  const liveB = waitLive(query(ref(B.db, 'expenses'), orderByChild('groupId'), equalTo(g1.gid)), (s) => s.size >= 1);
  const liveC = waitLive(query(ref(C.db, 'expenses'), orderByChild('groupId'), equalTo(g1.gid)), (s) => s.size >= 1);
  const e1 = await addExpense(A, { groupId: g1.gid, description: 'Hotel', amount: 9000, paidBy: { [A.uid]: 9000 }, splits: { [A.uid]: 3000, [B.uid]: 3000, [C.uid]: 3000 } });
  check('B receives A\'s expense in real time', await liveB);
  check('C receives A\'s expense in real time', await liveC);
  const e2 = await addExpense(B, { groupId: g1.gid, description: 'Dinner', amount: 6000, paidBy: { [B.uid]: 6000 }, splits: { [A.uid]: 3000, [B.uid]: 3000 } });
  const e3 = await addExpense(C, { groupId: g1.gid, description: 'Taxi', amount: 1500, paidBy: { [C.uid]: 1500 }, splits: { [C.uid]: 500, [g1.ids['Guest G']]: 1000 } });
  for (const u of [A, B, C]) {
    const ids = await groupExpenseIds(u, g1.gid);
    check(`${u.label} sees all 3 group expenses`, [e1, e2, e3].every((id) => has(ids, id)), JSON.stringify(ids));
  }
  check('C sees B\'s expense even though C is not in its split', has(await groupExpenseIds(C, g1.gid), e2));
  check('E is denied the group\'s expenses', (await groupExpenseIds(E, g1.gid)) === 'DENIED');
  check('E cannot add an expense to the group', !(await canWrite(() => addExpense(E, { groupId: g1.gid, description: 'x', amount: 1, paidBy: { [E.uid]: 1 }, splits: { [E.uid]: 1 } }))));

  console.log('\n3. Settlement in the group');
  const s1 = await addSettlement(B, { groupId: g1.gid, from: B.uid, to: A.uid, amount: 1000 });
  for (const u of [A, B, C]) {
    const s = await get(query(ref(u.db, 'settlements'), orderByChild('groupId'), equalTo(g1.gid)));
    check(`${u.label} sees the settlement`, s.exists() && Object.keys(s.val()).includes(s1));
  }

  console.log('\n4. Edit and delete propagate');
  const liveEdit = waitLive(ref(C.db, `expenses/${e1}`), (s) => s.val()?.description === 'Hotel (edited)');
  await update(ref(B.db, `expenses/${e1}`), { description: 'Hotel (edited)', updatedAt: Date.now() });
  check('B (member) can edit A\'s expense and C sees it live', await liveEdit);
  const liveDel = waitLive(query(ref(A.db, 'expenses'), orderByChild('groupId'), equalTo(g1.gid)), (s) => !s.hasChild(e3));
  await remove(ref(C.db, `expenses/${e3}`));
  check('C deletes an expense and A sees it disappear live', await liveDel);

  console.log('\n5. Member added later sees the full history');
  const g2 = await createGroup(A, 'Flat', [{ user: B, name: B.name }]);
  const e4 = await addExpense(A, { groupId: g2.gid, description: 'Rent', amount: 20000, paidBy: { [A.uid]: 20000 }, splits: { [A.uid]: 10000, [B.uid]: 10000 } });
  check('C cannot see "Flat" before being added', (await groupExpenseIds(C, g2.gid)) === 'DENIED');
  const liveGroupList = waitLive(ref(C.db, `userGroups/${C.uid}`), (s) => s.hasChild(g2.gid));
  await addMember(B, g2.gid, 'Flat', { user: C, name: C.name }); // added by B, not the creator
  check('C\'s group list updates live when B adds them', await liveGroupList);
  check('C now sees the expense that existed before they joined', has(await groupExpenseIds(C, g2.gid), e4));

  console.log('\n6. Invite by email before the person has an account');
  const g3 = await createGroup(A, 'Party', [{ email: dEmail, name: 'Friend D' }, { user: B, name: B.name }]);
  const dPending = g3.ids['Friend D'];
  const e5 = await addExpense(A, { groupId: g3.gid, description: 'Snacks', amount: 3000, paidBy: { [A.uid]: 1000, [dPending]: 2000 }, splits: { [A.uid]: 1000, [B.uid]: 1000, [dPending]: 1000 } });
  await addSettlement(B, { groupId: g3.gid, from: B.uid, to: dPending, amount: 500 });
  const D = await makeUser('D', dEmail);
  check('D does not see "Party" before claiming', !(await myGroupIds(D)).includes(g3.gid));
  const claimed = await claimInvites(D);
  check('D claims the invite on sign-in', claimed === 1, `claimed ${claimed}`);
  check('D now sees "Party" in their list', (await myGroupIds(D)).includes(g3.gid));
  const exp5 = (await get(ref(D.db, `expenses/${e5}`))).val();
  check('Expense now uses D\'s real account (paidBy + splits)', exp5?.paidBy?.[D.uid] === 2000 && exp5?.splits?.[D.uid] === 1000 && !exp5?.splits?.[dPending]);
  const gD = (await get(ref(D.db, `groups/${g3.gid}`))).val();
  check('Placeholder member removed, D is a real member', !!gD?.members?.[D.uid] && !gD?.members?.[dPending]);
  const setD = await get(query(ref(D.db, 'settlements'), orderByChild('groupId'), equalTo(g3.gid)));
  check('Settlement now points to D\'s real account', Object.values(setD.val() || {}).some((s: any) => s.to === D.uid));
  check('A sees the migrated expense too', (await get(ref(A.db, `expenses/${e5}`))).val()?.splits?.[D.uid] === 1000);
  check('Invite is consumed', !(await get(ref(D.db, `invites/${emailToKey(dEmail)}`))).exists());
  check('E cannot read someone else\'s invites', !(await canRead(E, `invites/${emailToKey(B.email)}`)));

  console.log('\n7. Expense between just 2 users, no group');
  const liveP = waitLive(ref(B.db, `userExpenses/${B.uid}`), (s) => s.size >= 1);
  const e6 = await addExpense(A, { description: 'Coffee', amount: 800, paidBy: { [A.uid]: 800 }, splits: { [A.uid]: 400, [B.uid]: 400 } });
  check('B gets the 1-to-1 expense in real time', await liveP);
  check('B can read the 1-to-1 expense', (await get(ref(B.db, `expenses/${e6}`))).exists());
  check('A sees it in their own list', (await personalExpenseIds(A)).includes(e6));
  check('C (not involved) does not get it', !(await personalExpenseIds(C)).includes(e6));
  check('C cannot read it directly', !(await canRead(C, `expenses/${e6}`)));
  const e7 = await addExpense(B, { description: 'Movie', amount: 2400, paidBy: { [B.uid]: 2400 }, splits: { [A.uid]: 1200, [B.uid]: 1200 } });
  check('The other direction works too (B adds, A sees)', (await personalExpenseIds(A)).includes(e7));

  // ---------------------------------------------------------------------------
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  return failed.length;
}

async function teardown() {
  console.log('\nCleaning up test data and accounts...');
  for (const c of cleanup.reverse()) {
    try {
      await remove(ref(c.db, c.path));
    } catch {}
  }
  for (const u of users) {
    // Index rules allow deleting individual entries, not the whole node
    for (const indexRoot of ['userGroups', 'userExpenses', 'userSettlements']) {
      try {
        const snap = await get(ref(u.db, `${indexRoot}/${u.uid}`));
        for (const key of Object.keys(snap.val() || {})) {
          await remove(ref(u.db, `${indexRoot}/${u.uid}/${key}`)).catch(() => {});
        }
      } catch {}
    }
    await remove(ref(u.db, `users/${u.uid}`)).catch(() => {});
    try {
      if (u.auth.currentUser) await deleteUser(u.auth.currentUser);
    } catch (e: any) {
      console.log(`  could not delete account ${u.email}: ${e.message}`);
    }
    await deleteApp(u.app);
  }
}

main()
  .then(async (failures) => {
    await teardown();
    process.exit(failures ? 1 : 0);
  })
  .catch(async (err) => {
    console.error('Test crashed:', err);
    await teardown();
    process.exit(2);
  });
