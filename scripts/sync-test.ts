/**
 * Multi-user sync integration test against the real Firebase project.
 *
 * Creates throwaway accounts (random passwords, never stored), saves data with the
 * SAME write builders the app uses (src/logic/writes.ts) so the deployed security
 * rules are exercised with real app payloads, checks what each user can see,
 * then deletes the accounts and their data.
 *
 * Run: npm run test:sync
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
import { emailToKey } from '../src/logic/members';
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
} from '../src/logic/writes';
import { Expense, Group, Settlement } from '../src/types';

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
const NOW = () => Date.now();

interface TUser extends Actor {
  label: string;
  uid: string;
  app: FirebaseApp;
  auth: Auth;
  db: Database;
}
const users: TUser[] = [];
const createdGroups: { db: Database; id: string }[] = [];
const createdExpenses: { db: Database; id: string }[] = [];
const createdSettlements: { db: Database; id: string }[] = [];
const createdReceipts: { db: Database; id: string }[] = [];

async function makeUser(label: string, email = `synctest.${RUN}.${label.toLowerCase()}@example.com`): Promise<TUser> {
  const app = initializeApp(config, `${label}-${RUN}`);
  const auth = getAuth(app);
  const db = getDatabase(app);
  const cred = await createUserWithEmailAndPassword(auth, email, randomPassword());
  const u: TUser = { label, uid: cred.user.uid, id: cred.user.uid, name: `Test ${label}`, email: email.toLowerCase(), app, auth, db };
  await set(ref(db, `users/${u.uid}`), { id: u.uid, name: u.name, email: u.email, createdAt: NOW() });
  users.push(u);
  return u;
}

const key = (db: Database, p: string) => push(ref(db, p)).key!;
const apply = (u: TUser, updates: Updates) => update(ref(u.db), updates);
let guestN = 0;
const guestId = () => `guest_${RUN}_${++guestN}`;

// ---------------------------------------------------------------------------
// App operations (same builders as DataContext)
// ---------------------------------------------------------------------------
async function createGroup(owner: TUser, name: string, members: NewMember[], currency: Group['currency'] = 'INR') {
  const groupId = key(owner.db, 'groups');
  const { updates, group } = buildCreateGroup({
    groupId,
    activityId: key(owner.db, 'activities'),
    name,
    currency: currency!,
    actor: owner,
    members,
    now: NOW(),
    makeGuestId: guestId,
  });
  await apply(owner, updates); // ONE atomic update: group + indexes + invites + activity
  createdGroups.push({ db: owner.db, id: groupId });
  return group;
}

async function readGroup(u: TUser, gid: string): Promise<Group> {
  const s = await get(ref(u.db, `groups/${gid}`));
  return { ...(s.val() as Group), id: gid };
}

async function addMember(actor: TUser, gid: string, member: NewMember) {
  const group = await readGroup(actor, gid);
  const { updates, memberId } = buildAddMember({ group, member, actor, activityId: key(actor.db, 'activities'), now: NOW(), makeGuestId: guestId });
  await apply(actor, updates);
  return memberId;
}

async function addExpense(actor: TUser, e: Partial<Expense> & Pick<Expense, 'description' | 'amount' | 'paidBy' | 'splits'>) {
  const id = key(actor.db, 'expenses');
  const expense: Expense = {
    currency: 'INR',
    date: '2026-11-28',
    category: 'food',
    splitType: 'EXACT',
    ...e,
    id,
    createdBy: actor.uid,
    createdAt: NOW(),
  };
  await apply(actor, buildAddExpense({ expense, actor, activityId: key(actor.db, 'activities'), now: NOW() }));
  createdExpenses.push({ db: actor.db, id });
  return expense;
}

async function addSettlement(actor: TUser, s: Pick<Settlement, 'from' | 'to' | 'amount'> & Partial<Settlement>) {
  const id = key(actor.db, 'settlements');
  const settlement: Settlement = { date: '2026-11-28', currency: 'INR', ...s, id, createdBy: actor.uid, createdAt: NOW() };
  await apply(actor, buildAddSettlement({ settlement, actor, fromName: 'A', toName: 'B', activityId: key(actor.db, 'activities'), now: NOW() }));
  createdSettlements.push({ db: actor.db, id });
  return settlement;
}

async function claimInvites(u: TUser) {
  const k = emailToKey(u.email)!;
  const snap = await get(ref(u.db, `invites/${k}`));
  if (!snap.exists()) return 0;
  let n = 0;
  for (const [groupId, invite] of Object.entries(snap.val() as Record<string, { memberId: string }>)) {
    await apply(u, buildJoinFromInvite({ groupId, actor: u }));
    const [eSnap, sSnap] = await Promise.all([
      get(query(ref(u.db, 'expenses'), orderByChild('groupId'), equalTo(groupId))),
      get(query(ref(u.db, 'settlements'), orderByChild('groupId'), equalTo(groupId))),
    ]);
    const list = <T,>(s: DataSnapshot) => Object.entries((s.val() || {}) as Record<string, T>).map(([id, v]) => ({ ...(v as any), id }));
    await apply(
      u,
      buildClaimInvite({ groupId, placeholderId: invite.memberId, actor: u, emailKey: k, expenses: list<Expense>(eSnap), settlements: list<Settlement>(sSnap) })
    );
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
async function succeeds(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch {
    return false;
  }
}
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

  console.log('\n1. Group with 3 registered members, created in ONE atomic update');
  check('A can find B by email', (await findUserByEmail(A, B.email)) === B.uid);
  check('Email lookup cannot dump all users', !(await canRead(A, 'users')));
  const g1 = await createGroup(A, 'Trip', [{ id: B.uid, name: B.name, email: B.email }, { id: C.uid, name: C.name, email: C.email }, { name: 'Guest G', isGuest: true }]);
  for (const u of [A, B, C]) check(`${u.label} sees group "Trip" in their list`, (await myGroupIds(u)).includes(g1.id));
  check('Group stores its currency (INR)', (await readGroup(A, g1.id)).currency === 'INR');
  check('E (outsider) does not see group', !(await myGroupIds(E)).includes(g1.id));
  check('E cannot read the group directly', !(await canRead(E, `groups/${g1.id}`)));
  const guestKey = Object.keys(g1.members).find((k) => k.startsWith('guest_'))!;

  console.log('\n2. Expenses by different members appear for everyone in the group (live)');
  const liveB = waitLive(query(ref(B.db, 'expenses'), orderByChild('groupId'), equalTo(g1.id)), (s) => s.size >= 1);
  const liveC = waitLive(query(ref(C.db, 'expenses'), orderByChild('groupId'), equalTo(g1.id)), (s) => s.size >= 1);
  const e1 = await addExpense(A, { groupId: g1.id, description: 'Hotel', amount: 9000, paidBy: { [A.uid]: 9000 }, splits: { [A.uid]: 3000, [B.uid]: 3000, [C.uid]: 3000 } });
  check("B receives A's expense in real time", await liveB);
  check("C receives A's expense in real time", await liveC);
  const e2 = await addExpense(B, { groupId: g1.id, description: 'Dinner', amount: 6000, paidBy: { [B.uid]: 6000 }, splits: { [A.uid]: 3000, [B.uid]: 3000 } });
  const e3 = await addExpense(C, { groupId: g1.id, description: 'Taxi', amount: 1500, paidBy: { [C.uid]: 1500 }, splits: { [C.uid]: 500, [guestKey]: 1000 } });
  for (const u of [A, B, C]) {
    const ids = await groupExpenseIds(u, g1.id);
    check(`${u.label} sees all 3 group expenses`, [e1.id, e2.id, e3.id].every((id) => has(ids, id)), JSON.stringify(ids));
  }
  check('E is denied the group\'s expenses', (await groupExpenseIds(E, g1.id)) === 'DENIED');
  check('E cannot add an expense to the group', !(await succeeds(() => addExpense(E, { groupId: g1.id, description: 'x', amount: 1, paidBy: { [E.uid]: 1 }, splits: { [E.uid]: 1 } }))));
  const acts = await get(query(ref(B.db, 'activities'), orderByChild('groupId'), equalTo(g1.id)));
  const types = Object.values(acts.val() || {}).map((a: any) => a.type);
  check('Activity uses correct types (group_created + expense_added)', types.includes('group_created') && types.includes('expense_added'), JSON.stringify(types));

  console.log('\n3. Validation rules reject bad data');
  const bad = (over: Partial<Expense>) => () => addExpense(A, { groupId: g1.id, description: 'Bad', amount: 100, paidBy: { [A.uid]: 100 }, splits: { [A.uid]: 100 }, ...over });
  check('Negative amount rejected', !(await succeeds(bad({ amount: -5 }))));
  check('Unsupported currency rejected', !(await succeeds(bad({ currency: 'XYZ' as any }))));
  check('Badly formatted date rejected', !(await succeeds(bad({ date: '28/11/2026' }))));
  check('Empty description rejected', !(await succeeds(bad({ description: '' }))));
  check('Text where a split amount should be is rejected', !(await succeeds(bad({ splits: { [A.uid]: 'lots' as any } }))));
  check('Settlement to yourself rejected', !(await succeeds(() => addSettlement(A, { groupId: g1.id, from: A.uid, to: A.uid, amount: 10 }))));
  check('Valid expense still accepted', await succeeds(bad({ description: 'Good one' })));

  console.log('\n4. Settlement, edit and delete propagate');
  const s1 = await addSettlement(B, { groupId: g1.id, from: B.uid, to: A.uid, amount: 1000 });
  for (const u of [A, B, C]) {
    const s = await get(query(ref(u.db, 'settlements'), orderByChild('groupId'), equalTo(g1.id)));
    check(`${u.label} sees the settlement`, s.exists() && Object.keys(s.val()).includes(s1.id));
  }
  const liveEdit = waitLive(ref(C.db, `expenses/${e1.id}`), (s) => s.val()?.description === 'Hotel (edited)');
  await apply(B, buildUpdateExpense({ existing: e1, changes: { description: 'Hotel (edited)' }, actor: B, activityId: key(B.db, 'activities'), now: NOW() }).updates);
  check("B (member) edits A's expense and C sees it live", await liveEdit);
  const liveDel = waitLive(query(ref(A.db, 'expenses'), orderByChild('groupId'), equalTo(g1.id)), (s) => !s.hasChild(e3.id));
  await apply(C, buildDeleteExpense({ existing: e3, actor: C, activityId: key(C.db, 'activities'), now: NOW() }));
  check('C deletes an expense and A sees it disappear live', await liveDel);

  console.log('\n5. Receipt photos follow the expense\'s access rules');
  const tinyJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
  await apply(A, buildSetReceipt({ expenseId: e1.id, dataUri: tinyJpeg, actor: A, now: NOW() }));
  createdReceipts.push({ db: A.db, id: e1.id });
  check('C (group member) can view the receipt', (await get(ref(C.db, `receipts/${e1.id}/data`))).val() === tinyJpeg);
  check('E (outsider) cannot view the receipt', !(await canRead(E, `receipts/${e1.id}`)));
  check('Non-image data is rejected as a receipt', !(await succeeds(() => apply(A, buildSetReceipt({ expenseId: e2.id, dataUri: 'hello', actor: A, now: NOW() })))));

  console.log('\n6. Group settings: rename, remove, leave');
  await apply(A, buildUpdateGroup({ group: await readGroup(A, g1.id), changes: { name: 'Goa Trip' }, actor: A, activityId: key(A.db, 'activities'), now: NOW() }));
  check('Rename is visible to B', (await readGroup(B, g1.id)).name === 'Goa Trip');
  check('Empty group name rejected by rules', !(await succeeds(() => update(ref(A.db), { [`groups/${g1.id}/name`]: '' }))));
  const removeGuest = buildRemoveMember({ group: await readGroup(A, g1.id), memberId: guestKey, actor: A, activityId: key(A.db, 'activities'), now: NOW() });
  await apply(A, removeGuest);
  check('Guest removed from the group', !(await readGroup(B, g1.id)).members[guestKey]);
  await apply(C, buildRemoveMember({ group: await readGroup(C, g1.id), memberId: C.uid, actor: C, activityId: key(C.db, 'activities'), now: NOW() }));
  check('C left: no longer in C\'s group list', !(await myGroupIds(C)).includes(g1.id));
  check('C left: can no longer read the group', !(await canRead(C, `groups/${g1.id}`)));
  check('C left: can no longer read its expenses', (await groupExpenseIds(C, g1.id)) === 'DENIED');
  check('C left: A and B still see the group', (await myGroupIds(A)).includes(g1.id) && (await myGroupIds(B)).includes(g1.id));

  console.log('\n7. Member added later sees the full history');
  const g2 = await createGroup(A, 'Flat', [{ id: B.uid, name: B.name, email: B.email }], 'EUR');
  const e4 = await addExpense(A, { groupId: g2.id, currency: 'EUR', description: 'Rent', amount: 20000, paidBy: { [A.uid]: 20000 }, splits: { [A.uid]: 10000, [B.uid]: 10000 } });
  check('C cannot see "Flat" before being added', (await groupExpenseIds(C, g2.id)) === 'DENIED');
  const liveList = waitLive(ref(C.db, `userGroups/${C.uid}`), (s) => s.hasChild(g2.id));
  await addMember(B, g2.id, { id: C.uid, name: C.name, email: C.email });
  check("C's group list updates live when B adds them", await liveList);
  check('C now sees the expense that existed before they joined', has(await groupExpenseIds(C, g2.id), e4.id));

  console.log('\n8. Invite by email before the person has an account');
  const g3 = await createGroup(A, 'Party', [{ name: 'Friend D', email: dEmail }, { id: B.uid, name: B.name, email: B.email }]);
  const dPending = Object.keys(g3.members).find((k) => k.startsWith('pending_'))!;
  const e5 = await addExpense(A, { groupId: g3.id, description: 'Snacks', amount: 3000, paidBy: { [A.uid]: 1000, [dPending]: 2000 }, splits: { [A.uid]: 1000, [B.uid]: 1000, [dPending]: 1000 } });
  await addSettlement(B, { groupId: g3.id, from: B.uid, to: dPending, amount: 500 });
  const D = await makeUser('D', dEmail);
  check('D does not see "Party" before claiming', !(await myGroupIds(D)).includes(g3.id));
  check('D claims the invite on sign-in', (await claimInvites(D)) === 1);
  check('D now sees "Party" in their list', (await myGroupIds(D)).includes(g3.id));
  const exp5 = (await get(ref(D.db, `expenses/${e5.id}`))).val();
  check("Expense now uses D's real account", exp5?.paidBy?.[D.uid] === 2000 && exp5?.splits?.[D.uid] === 1000 && !exp5?.splits?.[dPending]);
  const gD = await readGroup(D, g3.id);
  check('Placeholder removed, D is a real member', !!gD.members[D.uid] && !gD.members[dPending]);
  const setD = await get(query(ref(D.db, 'settlements'), orderByChild('groupId'), equalTo(g3.id)));
  check("Settlement now points to D's real account", Object.values(setD.val() || {}).some((s: any) => s.to === D.uid));
  check('Invite is consumed', !(await get(ref(D.db, `invites/${emailToKey(dEmail)}`))).exists());
  check("E cannot read someone else's invites", !(await canRead(E, `invites/${emailToKey(B.email)}`)));

  console.log('\n9. Expense between just 2 users, no group');
  const liveP = waitLive(ref(B.db, `userExpenses/${B.uid}`), (s) => s.size >= 1);
  const e6 = await addExpense(A, { description: 'Coffee', amount: 800, paidBy: { [A.uid]: 800 }, splits: { [A.uid]: 400, [B.uid]: 400 } });
  check('B gets the 1-to-1 expense in real time', await liveP);
  check('C (not involved) does not get it', !(await personalExpenseIds(C)).includes(e6.id));
  check('C cannot read it directly', !(await canRead(C, `expenses/${e6.id}`)));
  // Stale visibility fix: add C, then take C out again
  const withC = buildUpdateExpense({ existing: e6, changes: { splits: { [A.uid]: 300, [B.uid]: 250, [C.uid]: 250 } }, actor: A, activityId: key(A.db, 'activities'), now: NOW() });
  await apply(A, withC.updates);
  check('Adding C to the split shows it to C', (await personalExpenseIds(C)).includes(e6.id));
  const withoutC = buildUpdateExpense({ existing: withC.merged, changes: { splits: { [A.uid]: 400, [B.uid]: 400 } }, actor: A, activityId: key(A.db, 'activities'), now: NOW() });
  await apply(A, withoutC.updates);
  check('Removing C from the split removes it from C\'s list', !(await personalExpenseIds(C)).includes(e6.id));
  check('...and C can no longer read it', !(await canRead(C, `expenses/${e6.id}`)));

  console.log('\n10. Recurring expenses');
  const rent = await addExpense(A, {
    groupId: g2.id,
    currency: 'EUR',
    description: 'Monthly rent',
    amount: 50000,
    date: '2026-09-01',
    paidBy: { [A.uid]: 50000 },
    splits: { [A.uid]: 25000, [B.uid]: 25000 },
    recurrence: { frequency: 'monthly', nextDate: '2026-10-01' },
  });
  const built = buildRecurringCopies({ template: rent, today: '2026-11-29', actor: B, now: NOW() })!;
  await apply(B, built.updates); // generated by another member (B)
  built.created.forEach((id) => createdExpenses.push({ db: A.db, id }));
  const g2Exp = await groupExpenseIds(A, g2.id);
  check('B generated the due copies (Oct + Nov) and A sees them', built.created.length === 2 && built.created.every((id) => has(g2Exp, id)), JSON.stringify(built.created));
  check('Template advanced to Dec 1', (await get(ref(A.db, `expenses/${rent.id}/recurrence/nextDate`))).val() === '2026-12-01');
  const again = buildRecurringCopies({ template: rent, today: '2026-11-29', actor: C, now: NOW() })!;
  check('A second member generating the same copies at once cannot duplicate them', !(await succeeds(() => apply(C, again.updates))));
  check('Still exactly 2 copies', (await groupExpenseIds(A, g2.id) as string[]).filter((id) => id.startsWith(`${rent.id}_r`)).length === 2);

  console.log('\n11. Deleting a group removes it for everyone, atomically');
  const g3Group = await readGroup(A, g3.id);
  const g3Exp = await get(query(ref(A.db, 'expenses'), orderByChild('groupId'), equalTo(g3.id)));
  const g3Set = await get(query(ref(A.db, 'settlements'), orderByChild('groupId'), equalTo(g3.id)));
  await apply(
    A,
    buildDeleteGroup({
      group: g3Group,
      expenses: Object.keys(g3Exp.val() || {}).map((id) => ({ id })),
      settlements: Object.keys(g3Set.val() || {}).map((id) => ({ id })),
      actor: A,
      activityId: key(A.db, 'activities'),
      now: NOW(),
    })
  );
  check('Group gone from B and D lists', !(await myGroupIds(B)).includes(g3.id) && !(await myGroupIds(D)).includes(g3.id));
  // A deleted record is either missing or no longer readable (its group is gone).
  const gone = async (u: TUser, p: string) => {
    try {
      return !(await get(ref(u.db, p))).exists();
    } catch {
      return true;
    }
  };
  check('Its expense is gone', await gone(A, `expenses/${e5.id}`));
  check('Its group record is gone', await gone(A, `groups/${g3.id}`));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  return failed.length;
}

async function teardown() {
  console.log('\nCleaning up test data and accounts...');
  const tryRemove = async (db: Database, p: string) => {
    try {
      await remove(ref(db, p));
    } catch {}
  };
  for (const r of createdReceipts) await tryRemove(r.db, `receipts/${r.id}`);
  for (const e of createdExpenses) await tryRemove(e.db, `expenses/${e.id}`);
  for (const s of createdSettlements) await tryRemove(s.db, `settlements/${s.id}`);
  for (const g of createdGroups) await tryRemove(g.db, `groups/${g.id}`);
  for (const u of users) {
    for (const indexRoot of ['userGroups', 'userExpenses', 'userSettlements']) {
      try {
        const snap = await get(ref(u.db, `${indexRoot}/${u.uid}`));
        for (const k of Object.keys(snap.val() || {})) await tryRemove(u.db, `${indexRoot}/${u.uid}/${k}`);
      } catch {}
    }
    await tryRemove(u.db, `users/${u.uid}`);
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
