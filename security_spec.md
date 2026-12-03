# ZYRO BET Firestore Security Specification

## 1. Data Invariants
1. A `/users/{userId}` document may only be created by the verified owner (`request.auth.uid == userId`) with server timestamps (`request.time`), a valid numeric `uid` (`6-20` digits), and a valid `personalInviteCode` (`6-12` digits).
2. Wallet balance and PII (`email`, `phone`) live exclusively in `/users/{userId}/private/info`, which requires the parent `/users/{userId}` to exist and restricts all reads strictly to `isOwner(userId)` or `isAdmin()`.
3. On initial `/users/{userId}/private/info` creation, `balance` MUST equal `48` (the 48 BDT signup bonus). Clients cannot self-modify `balance` on update.
4. `/inviteCodes/{code}` records are immutable once created (`allow update, delete: if false`) and cannot be listed (`allow list: if false`).
5. `/deposits/{orderNumber}` only accepts `method` in `['Nagad', 'bKash']`, `amount` in `[100, 50000]`, starts strictly in `status == 'Pending'` with `trxId == ''`, and only allows a single owner transition from `'Pending'` -> `'Submitted'` via `affectedKeys().hasOnly(['trxId', 'status', 'updatedAt'])`. Once `'Complete'` or `'Failed'`, non-admins cannot mutate the order.
6. `/giftCodes/{code}` can only be created/updated/deleted/listed by admins. Members may only `get` a single code if they know it.
7. `/users/{userId}/giftRedemptions/{code}` enforces one claim per user per code (`!exists(...)` + parent `/users/{userId}` Master Gate + valid active `/giftCodes/{code}`), and cash balance credits on `/users/{userId}/private/info` require atomic batch creation of a valid `giftRedemptions/{code}` document (`existsAfter`/`getAfter`) matching the exact gift `amount`.
8. `/users/{userId}/payoutAccounts/{slotId}` restricts `slotId` strictly to `['1', '2']` (guaranteeing at most 2 saved payout numbers per user), enforces locked `fullName` consistency with slot `'1'` when slot `'2'` is an `e-wallet`, and isolates PII to owner/admin.
9. Deposit receipt submission (`Pending` -> `Submitted`) atomically increments `/users/{userId}/private/info.needToBet` by the deposited order `amount` (`existsAfter`/`getAfter`).
10. `/withdrawals/{orderNumber}` enforces minimum `amount >= 500`, maximum `25000`, saved `payoutAccounts/{accountId}` ownership, `needToBet == 0`, and atomic wallet `balance` deduction on `/users/{userId}/private/info`.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing on User Create**: `users/victimUid` created by `attackerUid` with `ownerAuthUid: "victimUid"`.
2. **Wallet Inflation on Signup**: `users/attackerUid/private/info` created with `balance: 999999` instead of `48`.
3. **Self-Credit Balance Update**: `users/attackerUid/private/info` updated with `{ balance: 50000, updatedAt: serverTimestamp() }`.
4. **Cross-User PII Read**: `attackerUid` attempts `getDoc(doc(db, 'users/victimUid/private/info'))`.
5. **Unauthenticated List Scraping**: Unauthenticated or non-lineage user calls `getDocs(collection(db, 'users'))`.
6. **Shadow Ghost Field Injection**: `users/attackerUid` created with `{ ..., isAdmin: true }`.
7. **Unsupported Deposit Currency/Method**: `deposits/RC001` created with `method: "USDT"`.
8. **Out-of-Bounds Deposit Amount**: `deposits/RC002` created with `amount: 1000000` or `amount: -50`.
9. **Deposit Status Shortcutting**: `deposits/RC003` created directly with `status: "Complete"`.
10. **Terminal Deposit Tampering**: Owner attempts to update a `'Complete'` or `'Submitted'` deposit order back to `'Pending'`.
11. **Invite Code Hijack**: Attacker tries to overwrite an existing `inviteCodes/462925` or list `collection(db, 'inviteCodes')`.
12. **Resource Poisoning ID**: Writing to `/deposits/` with a 500-character document ID containing invalid characters.
