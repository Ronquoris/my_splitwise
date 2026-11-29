# Improvement prompt (Nov 2026)

You are improving MySplitwise (Expo SDK 58 + Firebase Realtime Database). Implement all of the
following, keep multi-user sync working, and verify each item before calling it done.

## Bugs and gaps
1. **Visible sync status** – show a banner when a save/load fails (with retry/dismiss) and when the
   device is offline (`.info/connected`).
2. **Forgot password** – "Forgot password?" on the login screen using Firebase password-reset email.
3. **Stale 1-to-1 visibility** – when a non-group expense is edited and someone is removed from it,
   remove them from the `userExpenses` index too.
4. **No silent demo mode** – fall back to demo only when Firebase keys are placeholders; hide demo
   buttons in real builds; show a clear "Demo mode" banner when it is active.
5. **Data validation in security rules** – amounts must be positive numbers, descriptions/names
   bounded strings, dates `YYYY-MM-DD`, currency from the supported list, split values numbers.

## Features
6. **Currency per group** (default INR) – stored on group, expense and settlement; every amount is
   formatted in its own currency; dashboard totals are shown per currency (never mixed).
7. **Group management** – rename, change currency (only while the group has no expenses), remove a
   member (creator), leave a group, delete a group (creator). Block removing/leaving while that
   person's balance in the group is not zero.
8. **Push notifications** – register Expo push tokens; notify other group members when an expense,
   settlement or member change happens. Fall back to local notifications while the app is running.
   Document the one-time FCM credential step that needs the owner's Google account.
9. **Over-the-air updates** – `npm run update:preview` publishes JS fixes to installed apps; bump the
   app version so old APKs without the new native modules never receive incompatible updates.
10. **Receipt photos** – attach a compressed photo to an expense, stored in `receipts/{expenseId}`
    with the same access rules as the expense; view it on the expense screen.
11. **Recurring expenses** – weekly/monthly; the next copy is created automatically when due,
    idempotently (deterministic ids), by whichever member opens the app.
12. **Search + CSV export** on the expenses screen.
13. **iPhone access** – publish the web app on Firebase Hosting (TestFlight needs a paid Apple
    account – document only).

## Under the hood
14. **Atomic writes** – every user action becomes a single multi-path update (record + indexes +
    activity), built by pure functions in `src/logic/writes.ts`; rules accept index writes made in
    the same update.
15. **Correct activity types** – group_created, member_added, member_removed, member_left,
    group_updated, group_deleted, with their own icons.
16. **Align Expo package versions** (`expo install --fix`).
17. **Offline** – cache the last synced data per user so the app opens with data offline; writes
    never leave the UI stuck waiting for the server.
18. **Tests** – unit tests for the write builders, CSV, recurrence and per-currency balances; the
    multi-user Firebase test uses the same builders as the app and covers the new features and the
    validation rules. Web confirm dialogs must work (React Native Web ignores multi-button alerts).

Finish: deploy rules + hosting, build a new Android APK, new QR codes, update README, push to GitHub.
