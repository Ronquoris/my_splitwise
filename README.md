# 💸 MySplitwise

A private, simple Splitwise-style expense sharing app for a small group of friends, built for **iOS and Android from ONE codebase** using **React Native**, **Expo** (managed workflow, Expo Router), and **Firebase Realtime Database**.

Runs natively in **Expo Go** with zero custom native modules, allowing friends to test and use it immediately without needing app store approval.

---

## 📱 Features

1. **Friends & Groups**:
   - Create groups (e.g. *"Trip to Goa"*, *"Flat 402"*).
   - Add friends by email address.
   - Support name-only **guest** members (e.g. *"Rahul (Guest)"*) who haven't signed up yet.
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
   - **Per-person balances**: *"Rahul owes you $4.50"* / *"You owe Amit $12.00"*.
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
The database URL is preconfigured in `src/config/firebase.ts`:
`https://mysplitwise-d4fc1-default-rtdb.firebaseio.com/`

You can customize your Firebase web app keys in `.env` (copy from `.env.example`):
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

To deploy via the Firebase CLI:
```bash
npm install -g firebase-tools
firebase login
firebase use mysplitwise-d4fc1
firebase deploy --only database
```
*Alternatively, copy the contents of `database.rules.json` into the **Realtime Database > Rules** tab in the Firebase Console.*

### 5. Seed Sample Data
Populate the database with realistic friends, groups (*Trip to Goa*, *Flat 402*), expenses across different categories, and a settlement payment:
```bash
npm run seed
```

### 6. Run the App
Start the Expo development server:
```bash
npx expo start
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

---

## 👥 Sharing the App with Friends

Because this app uses standard React Native and Expo Go compatible modules without custom native binaries, you can share it with friends easily:

### 🤖 Android: Free Standalone APK (No Play Store needed)
You can generate a direct installable `.apk` file that your friends can download and install:

1. Install EAS CLI:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Build the preview APK:
   ```bash
   eas build -p android --profile preview
   ```
3. Once the build finishes on Expo servers (usually 3–5 minutes), EAS will give you a public URL (e.g. `https://expo.dev/artifacts/eas/...apk`).
4. **Send that URL or the APK file directly to your friends via WhatsApp / Telegram / Email**. They can tap "Install" and open the app directly.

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

