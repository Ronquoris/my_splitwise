# 💸 MySplitwise

A private, simple Splitwise-style expense sharing app for a small group of friends, built for **iOS and Android from ONE codebase** using **React Native**, **Expo** (managed workflow, Expo Router), and **Firebase Realtime Database**.

Share it as an Android APK (EAS build) or open the web version on any phone, including iPhone: **https://mysplitwise-d4fc1.web.app**. No app store needed.

### New in 1.1
- **Currency per group** (default ₹ INR); dashboard totals are shown per currency, never mixed.
- **Group settings**: rename, change currency (until the first expense), remove members, leave, delete. Removing/leaving is blocked until that person is settled up.
- **Receipt photos** on expenses, **weekly/monthly repeating expenses** (copies are added automatically when due).
- **Search and CSV export** on the Expenses tab.
- **Push notifications** when others add or change things (see setup below), **forgot password**, **offline start** with your last synced data, and a status bar for sync errors / offline / demo mode.
- Every action is saved as **one atomic update** (record + indexes + activity), built by pure functions in [`src/logic/writes.ts`](src/logic/writes.ts); security rules also **validate the data**.
- Offline demo mode only appears in builds **without** Firebase keys.

---

## 📱 Features

1. **Friends & Groups (live multi-user sync)**:
   - Create groups (e.g. *"Trip to Goa"*, *"Flat 402"*).
   - Add friends by email address — the group appears on their phone instantly.
   - **Invite by email before they sign up**: they join automatically when they register, and expenses recorded for them move to their account.
   - Name-only **guest** members (e.g. *"Rahul (Guest)"*) for people who will never use the app.
   - Every member sees every expense, settlement, edit and delete in the group in real time; 1-to-1 expenses (no group) are visible only to the people involved.
2. **Flexible Expense Splitting**:
   - Description, total amount (stored in integer cents/paise), date, and category.
   - **Paid by**: Single payer or multiple payers with custom contributed amounts.
   - **Split Modes**:
     - **Equal (`=`)**: Divided evenly with exact penny remainder distribution.
     - **Exact (`123`)**: Custom exact amounts per person.
     - **Percentage (`%`)**: Percentages summing to 100% with fractional cent quota allocation.
     - **Shares**: Ratio/shares per person (e.g. 1 share vs 2 shares).
   - Edit and delete expenses with realtime recalculation of all balances.
3. **Smart Balances Engine (Client-Side)**:
   - **Dashboard**: Net balance hero card, Total I Am Owed (green), and Total I Owe (red).
   - **Per-person balances**: *"Rahul owes you ₹450.00"* / *"You owe Amit ₹1200.00"*.
   - **Per-group balances**: View balances specifically within a selected group.
   - **Simplify Debts**: Cash-flow minimization algorithm that mathematically eliminates circular and multi-party intermediate debts into the minimal number of transfers.
4. **Settle Up**:
   - Record a payment between two friends as a dedicated history transaction that instantly updates balances.
5. **My Expenses & Visual Breakdown**:
   - Comprehensive filter bar: filter by **Month**, **Category**, **Group**, or **Friend**.
   - Breakdown of **What You Paid** vs **Your Share**.
   - Monthly category spending chart with interactive legend.
6. **Realtime Activity Feed**:
   - History of all added, modified, deleted expenses and settlements.
7. **Mobile UX**:
   - Safe area handling on notch and dynamic island devices.
   - `KeyboardAvoidingView` with numeric keypads (`decimal-pad`).
   - Accessible **44pt minimum tap targets**.
   - Automatic **Light & Dark mode** following system settings.
   - Pull-to-refresh and realtime Firebase subscriptions with automatic listener cleanup.

---

## 🛠 Tech Stack

- **Framework**: React Native with Expo SDK 58 (Managed Workflow).
- **Navigation**: Expo Router (v4/v5 file-based routing) with bottom tabs and modal sheets.
- **Language**: TypeScript (strict mode, 100% type safety).
- **Backend**: Firebase Realtime Database (modular JS SDK v9+).
- **Authentication**: Firebase Authentication (Email & Password).
- **Auth Persistence**: `initializeAuth` with `getReactNativePersistence(AsyncStorage)`.
- **Testing**: Jest + `ts-jest` for pure business logic unit tests.

---

## 🗄 Flat Data Model

Amounts are stored as **integers in the smallest currency unit** (e.g. $10.50 = `1050` cents) to avoid floating-point rounding errors. Balances are **computed purely on the client**; derived balances are never stored in the database.

- **`users/{uid}`**:
  ```json
  { "id": "uid", "name": "Alex Johnson", "email": "alex@test.com" }
  ```
- **`groups/{groupId}`**:
  ```json
  {
    "id": "group_123",
    "name": "Trip to Goa",
    "createdBy": "uid",
    "createdAt": 1730000000000,
    "members": {
      "uid_1": { "name": "Alex", "email": "alex@test.com", "isGuest": false },
      "guest_2": { "name": "Rahul", "isGuest": true }
    }
  }
  ```
- **`expenses/{expenseId}`**:
  ```json
  {
    "id": "exp_456",
    "groupId": "group_123",
    "description": "Seafood Dinner",
    "amount": 9000,
    "currency": "USD",
    "date": "2026-10-27",
    "category": "food",
    "paidBy": { "uid_1": 9000 },
    "splits": { "uid_1": 4500, "guest_2": 4500 },
    "splitType": "EQUAL",
    "createdBy": "uid_1",
    "createdAt": 1730000000000
  }
  ```
- **`settlements/{settlementId}`**:
  ```json
  {
    "id": "set_789",
    "from": "guest_2",
    "to": "uid_1",
    "amount": 4500,
    "date": "2026-10-27",
    "groupId": "group_123",
    "createdBy": "uid_1",
    "createdAt": 1730000000000
  }
  ```
- **`activities/{activityId}`**:
  ```json
  {
    "id": "act_101",
    "type": "expense_added",
    "description": "Added expense \"Seafood Dinner\" ($90.00)",
    "actorId": "uid_1",
    "actorName": "Alex",
    "groupId": "group_123",
    "createdAt": 1730000000000
  }
  ```

### Index nodes (how each user finds their data)

Realtime Database rules do not filter collections, so a client can never read all of `/groups` or `/expenses`. Instead each user listens to small index nodes and per-group queries:

| Node | Purpose |
|---|---|
| `userGroups/{uid}/{groupId}: true` | Groups the user belongs to. Written for every registered member when a group is created or a member is added. |
| `expenses` query `orderByChild('groupId').equalTo(groupId)` | All expenses of a group — allowed only for members (query-based rule). Same for `settlements` and `activities`. |
| `userExpenses/{uid}/{expenseId}: true` | Expenses outside any group, indexed for each participant. Same shape for `userSettlements`. |
| `invites/{emailKey}/{groupId}` | Pending invite for an email that has no account yet (`emailKey` = lowercase email with `.` → `,`). Claimed on sign-in. |

All of this lives in [`src/context/DataContext.tsx`](src/context/DataContext.tsx); the matching security rules are in [`database.rules.json`](database.rules.json).

---

## 🚀 Getting Started

### 1. Prerequisites
- Node.js 18+ installed on your machine.
- Expo Go app installed on your physical device ([iOS App Store](https://apps.apple.com/app/expo-go/id982107779) / [Android Play Store](https://play.google.com/store/apps/details?id=host.exp.exponent)).

### 2. Install Dependencies
```bash
npm install
```

### 3. Firebase Configuration
Create `.env` (copy from `.env.example`) with your Firebase web app's config. `.env` is git-ignored — never commit it.

> ⚠️ Without real keys the app silently falls back to **offline demo mode** (local sample data, nothing syncs between users).

You can print the config with the Firebase CLI:
```powershell
npx.cmd firebase-tools apps:sdkconfig WEB --project mysplitwise-d4fc1
```

Also enable **Authentication → Sign-in method → Email/Password** in the Firebase Console.
```bash
EXPO_PUBLIC_FIREBASE_API_KEY=your_api_key
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=mysplitwise-d4fc1.firebaseapp.com
EXPO_PUBLIC_FIREBASE_DATABASE_URL=https://mysplitwise-d4fc1-default-rtdb.firebaseio.com/
EXPO_PUBLIC_FIREBASE_PROJECT_ID=mysplitwise-d4fc1
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=mysplitwise-d4fc1.appspot.com
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
EXPO_PUBLIC_FIREBASE_APP_ID=your_app_id
```

### 4. Deploy Firebase Security Rules
Security rules are defined in `database.rules.json`. They restrict access so users can only read and write groups, expenses, and settlements where they are group members or direct participants.

To deploy via the Firebase CLI (`.firebaserc` already points at `mysplitwise-d4fc1`):
```powershell
npx.cmd firebase-tools login
npx.cmd firebase-tools deploy --only database
```
*On Windows PowerShell use `npx.cmd` — plain `npx` is blocked when script execution is disabled.*

> `npm run seed` writes demo data without signing in, so it is rejected by these rules. Use the in-app demo login buttons to try the app with sample data instead.

### 5. Run the App
Start the Expo development server:
```powershell
npx.cmd expo start
```
- **Android**: Scan the terminal QR code with the Expo Go app.
- **iOS**: Scan the terminal QR code with the native iOS Camera app to open Expo Go.
- **Web**: Press `w` in the terminal to open the app in your browser.

---

## 🧪 Unit Tests

Pure unit tests cover split allocations, remainder penny distribution, pairwise balance netting, circular debt elimination, and debt simplification:

```bash
npm test
```

Test coverage includes:
- `calculateEqualSplit`: Clean division and odd-cent remainder distribution.
- `calculateExactSplit`: Matching and mismatched totals validation.
- `calculatePercentageSplit`: Quota rounding with exact penny guarantee.
- `calculateSharesSplit`: Proportional integer ratio allocations.
- `calculateNetBalances`: Expense additions and settlement offsets.
- `calculatePairwiseBalances`: Direct and reciprocal debt netting.
- `simplifyDebts`: 3-person chains (A→B→C reduced to A→C) and circular elimination.
- Invite helpers (`tests/members.test.ts`): email keys and moving a placeholder member onto a real account.

### Multi-user sync test (real Firebase)

Creates throwaway accounts in the Firebase project, saves data with the same write builders as the app, and runs 62 checks (group members, members added later, email invites, 1-to-1 expenses, outsiders blocked, live updates, validation rules, receipts, remove/leave/delete group, recurring copies without duplicates), then deletes the accounts and data:

```powershell
npm run test:sync
```
Requires `.env` and deployed rules.

---

## 🔔 Push notifications (one-time setup)

The app registers each phone's Expo push token and notifies the other people involved. On Android, Expo needs a Firebase Cloud Messaging key once:

1. Firebase Console → Project settings → **Service accounts** → **Generate new private key** (keep this file private, never commit it).
2. Upload it to Expo:
   ```powershell
   npx.cmd eas-cli credentials -p android
   ```
   Choose the `preview` build profile → **Google Service Account** → **Manage your Google Service Account Key for Push Notifications (FCM V1)** → upload the JSON.

`google-services.json` (already in the repo) is the public Android client config. Until the key is uploaded, phones only get local notifications while the app is in the background.

## 🌐 Web version (iPhone)

```powershell
npx.cmd expo export -p web
npx.cmd firebase-tools deploy --only hosting
```
Served at https://mysplitwise-d4fc1.web.app. App routes are not cached, so every deploy shows up immediately.

## ⚡ Over-the-air updates

JavaScript-only fixes can be sent to installed APKs without reinstalling:
```powershell
npm run update:preview -- "Short description of the fix"
```
Updates only reach builds with the same app `version` (currently 1.1.0). Bump `version` in `app.json` and build a new APK whenever native modules change.

## 👥 Sharing the App with Friends

Because this app uses standard React Native and Expo Go compatible modules without custom native binaries, you can share it with friends easily:

### 🤖 Android: Free Standalone APK (No Play Store needed)
You can generate a direct installable `.apk` file that your friends can download and install:

1. Install EAS CLI:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Make sure the Firebase keys exist as EAS environment variables (builds can't read your local `.env`). The `preview` profile uses the `preview` environment:
   ```powershell
   npx.cmd eas-cli env:list --environment preview
   ```
3. Build the preview APK:
   ```powershell
   npx.cmd eas-cli build -p android --profile preview
   ```
4. Once the build finishes on Expo servers (often 10–20 minutes on the free tier), EAS gives you a build page with an **Install** button and a direct `https://expo.dev/artifacts/eas/...apk` link. Each build has its own link, so regenerate any QR code after rebuilding.
5. **Send that URL or the APK file directly to your friends via WhatsApp / Telegram / Email**. They can tap "Install" and open the app directly.

---

### 🍎 iOS Options

#### Option A: Expo Go (100% Free, Instant)
1. Have your friends download **Expo Go** from the Apple App Store.
2. Publish an update to EAS or run a shared Expo server:
   ```bash
   npx expo start --tunnel
   ```
3. Send your friends the link or have them scan the QR code. They can run and use the full app inside Expo Go.

#### Option B: TestFlight (Standalone iOS App)
If you have an **Apple Developer Account** ($99/year):
1. Configure iOS credentials with EAS:
   ```bash
   eas build -p ios --profile preview
   ```
2. Upload the build to Apple App Store Connect:
   ```bash
   eas submit -p ios
   ```
3. Add your friends' email addresses under **TestFlight Internal or External Testing**. They will receive an email invite to install the standalone app via TestFlight.

