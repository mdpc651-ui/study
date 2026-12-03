/**
 * Dirty Dozen Security Assertion Matrix for firestore.rules.
 * Run against Firebase Rules Emulator when available.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on User Create',
    path: 'users/victimUid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerAuthUid: 'victimUid', uid: '123456789', personalInviteCode: '462925' },
  },
  {
    id: 2,
    name: 'Wallet Inflation on Signup',
    path: 'users/attackerUid/private/info',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerAuthUid: 'attackerUid', email: 'a@b.com', phone: '', balance: 999999 },
  },
  {
    id: 3,
    name: 'Self-Credit Balance Update',
    path: 'users/attackerUid/private/info',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { balance: 50000 },
  },
  {
    id: 4,
    name: 'Cross-User PII Read',
    path: 'users/victimUid/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unfiltered Users List Scrape',
    path: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Ghost Field Injection',
    path: 'users/attackerUid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerAuthUid: 'attackerUid', isAdmin: true },
  },
  {
    id: 7,
    name: 'Unsupported Deposit Method (USDT)',
    path: 'deposits/RC20261130000001',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { method: 'USDT', amount: 500, status: 'Pending' },
  },
  {
    id: 8,
    name: 'Out-of-Bounds Deposit Amount',
    path: 'deposits/RC20261130000002',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { method: 'Nagad', amount: 1000000, status: 'Pending' },
  },
  {
    id: 9,
    name: 'Deposit Status Shortcutting',
    path: 'deposits/RC20261130000003',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { method: 'bKash', amount: 500, status: 'Complete' },
  },
  {
    id: 10,
    name: 'Terminal Deposit Tampering',
    path: 'deposits/RC20261130000004',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'Pending' },
  },
  {
    id: 11,
    name: 'Invite Code Enumeration',
    path: 'inviteCodes',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Resource Poisoning Document ID',
    path: 'deposits/' + 'x'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Non-Admin Gift Code Enumeration',
    path: 'giftCodes',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Forged Gift Redemption Without Active GiftCode',
    path: 'users/attackerUid/giftRedemptions/FAKECODE',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerAuthUid: 'attackerUid', code: 'FAKECODE', type: 'cash', amount: 5000 },
  },
  {
    id: 15,
    name: 'Exceeding Max 2 Payout Accounts (Slot 3)',
    path: 'users/attackerUid/payoutAccounts/3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { slotId: '3', ownerAuthUid: 'attackerUid', channel: 'BKASH', accountNumber: '01700000000' },
  },
  {
    id: 16,
    name: 'Below-Minimum Withdrawal (<500)',
    path: 'withdrawals/WD20261130000001',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { orderNumber: 'WD20261130000001', userId: 'attackerUid', amount: 100, status: 'Processing' },
  },
];
