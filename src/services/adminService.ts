import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  createFirestoreGiftCode,
  type ActiveUserScreen,
} from './firestoreService';
import { normalizeSiteConfig, type SiteConfig } from '../types/siteConfig';
import type {
  DepositMethod,
  DepositOrder,
  GiftCodeRecord,
  GiftType,
  WithdrawCategory,
  WithdrawChannel,
  WithdrawalOrder,
  WingoBetType,
  WingoMode,
} from '../types/auth';

export const ADMIN_EMAIL = 'mdpc651@gmail.com';

export type RecordSource = 'firestore' | 'express';

export interface AdminUserRecord {
  id: string;
  uid: string;
  displayName: string;
  phone: string;
  email: string | null;
  personalInviteCode: string;
  invitedBy: string | null;
  balance: number;
  needToBet: number;
  isBanned: boolean;
  createdAt: string;
  lastLoginAt: string;
  source: RecordSource;
}

export interface AdminDepositRecord extends DepositOrder {
  source: RecordSource;
}

export interface AdminWithdrawalRecord extends WithdrawalOrder {
  adminNote?: string;
  source: RecordSource;
}

export interface AdminGiftCodeRecord extends GiftCodeRecord {
  source: RecordSource;
}

export interface AdminPresenceRecord {
  userId: string;
  uid: string;
  displayName: string;
  currentScreen: ActiveUserScreen;
  isOnline: boolean;
  lastActiveAt: string;
  source: RecordSource;
}

export interface AdminWingoLiveBetRecord {
  betDocId: string;
  betId: string;
  ownerAuthUid: string;
  memberUid: string;
  mode: WingoMode;
  periodNumber: string;
  betType: WingoBetType;
  betValue: string;
  amount: number;
  status: 'Pending' | 'Won' | 'Lost';
  resultNumber: number;
  payout: number;
  createdAt: string;
  source: RecordSource;
}

export interface AdminWingoOverrideRecord {
  overrideId: string;
  mode: WingoMode;
  periodNumber: string;
  number: number;
  revealAfter: string;
  updatedAt: string;
}

function tsToIso(ts?: Timestamp | null): string {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function getAdminBearerToken(expressAdminToken?: string | null): Promise<string | null> {
  if (auth.currentUser && auth.currentUser.email?.toLowerCase() === ADMIN_EMAIL && auth.currentUser.emailVerified) {
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }
  return expressAdminToken || null;
}

export function subscribeAdminDeposits(
  onData: (items: AdminDepositRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'deposits';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items: AdminDepositRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            orderNumber: string;
            userId: string;
            method: DepositMethod;
            channel: string;
            amount: number;
            status: DepositOrder['status'];
            trxId: string;
            adminNote?: string;
            createdAt?: Timestamp;
          };
          return {
            orderNumber: data.orderNumber || d.id,
            userId: data.userId,
            method: data.method,
            channel: data.channel,
            amount: Number(data.amount) || 0,
            status: data.status,
            trxId: data.trxId ? data.trxId : null,
            adminNote: data.adminNote,
            createdAt: tsToIso(data.createdAt),
            source: 'firestore' as const,
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeAdminWithdrawals(
  onData: (items: AdminWithdrawalRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'withdrawals';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items: AdminWithdrawalRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            orderNumber: string;
            userId: string;
            accountId: string;
            category: WithdrawCategory;
            channel: WithdrawChannel;
            fullName: string;
            accountNumber?: string;
            maskedAccount: string;
            amount: number;
            receivedAmount: number;
            status: WithdrawalOrder['status'];
            adminNote?: string;
            createdAt?: Timestamp;
          };
          return {
            orderNumber: data.orderNumber || d.id,
            userId: data.userId,
            accountId: data.accountId,
            category: data.category,
            channel: data.channel,
            fullName: data.fullName,
            accountNumber: data.accountNumber,
            maskedAccount: data.maskedAccount,
            amount: Number(data.amount) || 0,
            receivedAmount: Number(data.receivedAmount) || 0,
            status: data.status,
            adminNote: data.adminNote,
            createdAt: tsToIso(data.createdAt),
            source: 'firestore' as const,
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function resolveMissingFirestoreWithdrawalAccounts(
  orders: AdminWithdrawalRecord[]
): Promise<Record<string, string>> {
  const keysToFetch = new Map<string, { userId: string; accountId: string }>();
  for (const w of orders) {
    if (w.source !== 'firestore' || w.accountNumber || !w.userId || !w.accountId) continue;
    const key = `${w.userId}:${w.accountId}`;
    if (!keysToFetch.has(key)) {
      keysToFetch.set(key, { userId: w.userId, accountId: w.accountId });
    }
  }
  if (keysToFetch.size === 0) return {};

  const resolved: Record<string, string> = {};
  await Promise.all(
    Array.from(keysToFetch.entries()).map(async ([key, refInfo]) => {
      try {
        const snap = await getDoc(doc(db, 'users', refInfo.userId, 'payoutAccounts', refInfo.accountId));
        if (snap.exists()) {
          const data = snap.data() as { accountNumber?: string };
          if (typeof data.accountNumber === 'string' && data.accountNumber.trim()) {
            resolved[key] = data.accountNumber.trim();
          }
        }
      } catch {
        // non-fatal if slot not found
      }
    })
  );
  return resolved;
}

export function subscribeAdminPresence(
  onData: (items: AdminPresenceRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'userPresence';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items: AdminPresenceRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            ownerAuthUid: string;
            uid: string;
            displayName: string;
            currentScreen: ActiveUserScreen;
            isOnline: boolean;
            lastActiveAt?: Timestamp;
          };
          return {
            userId: data.ownerAuthUid || d.id,
            uid: data.uid || '',
            displayName: data.displayName || 'Member',
            currentScreen: data.currentScreen || 'home',
            isOnline: Boolean(data.isOnline),
            lastActiveAt: tsToIso(data.lastActiveAt),
            source: 'firestore' as const,
          };
        })
        .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeAdminWingoLiveBets(
  onData: (items: AdminWingoLiveBetRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'wingoLiveBets';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items: AdminWingoLiveBetRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            betDocId: string;
            betId: string;
            ownerAuthUid: string;
            memberUid: string;
            mode: WingoMode;
            periodNumber: string;
            betType: WingoBetType;
            betValue: string;
            amount: number;
            status: 'Pending' | 'Won' | 'Lost';
            resultNumber: number;
            payout: number;
            createdAt?: Timestamp;
          };
          return {
            betDocId: data.betDocId || d.id,
            betId: data.betId,
            ownerAuthUid: data.ownerAuthUid,
            memberUid: data.memberUid,
            mode: data.mode,
            periodNumber: data.periodNumber,
            betType: data.betType,
            betValue: data.betValue,
            amount: Number(data.amount) || 0,
            status: data.status,
            resultNumber: typeof data.resultNumber === 'number' ? data.resultNumber : -1,
            payout: Number(data.payout) || 0,
            createdAt: tsToIso(data.createdAt),
            source: 'firestore' as const,
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeAdminWingoOverrides(
  onData: (items: AdminWingoOverrideRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'wingoOverrides';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items: AdminWingoOverrideRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            mode: WingoMode;
            periodNumber: string;
            number: number;
            revealAfter?: Timestamp;
            updatedAt?: Timestamp;
          };
          return {
            overrideId: d.id,
            mode: data.mode,
            periodNumber: data.periodNumber,
            number: Number(data.number),
            revealAfter: tsToIso(data.revealAfter),
            updatedAt: tsToIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeAdminGiftCodes(
  onData: (items: AdminGiftCodeRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'giftCodes';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items: AdminGiftCodeRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            code: string;
            type: GiftType;
            amount: number;
            minSpend: number;
            maxClaims: number;
            isActive: boolean;
            expiresAt?: Timestamp;
            createdAt?: Timestamp;
          };
          return {
            code: data.code || d.id,
            type: data.type,
            amount: Number(data.amount) || 0,
            minSpend: Number(data.minSpend) || 0,
            maxClaims: Number(data.maxClaims) || 100,
            claimedCount: 0,
            isActive: Boolean(data.isActive),
            expiresAt: tsToIso(data.expiresAt),
            createdAt: tsToIso(data.createdAt),
            source: 'firestore' as const,
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function fetchAdminFirestoreUsers(): Promise<AdminUserRecord[]> {
  let nodeDocs;
  try {
    const snap = await getDocs(collection(db, 'users'));
    nodeDocs = snap.docs;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  const results = await Promise.all(
    nodeDocs.map(async (d) => {
      const node = d.data() as {
        ownerAuthUid?: string;
        uid?: string;
        displayName?: string;
        personalInviteCode?: string;
        invitedBy?: string;
        isBanned?: boolean;
        createdAt?: Timestamp;
        updatedAt?: Timestamp;
      };
      const authUid = node.ownerAuthUid || d.id;
      let priv: {
        email?: string;
        phone?: string;
        balance?: number;
        needToBet?: number;
        updatedAt?: Timestamp;
      } = {};
      try {
        const privSnap = await getDoc(doc(db, 'users', authUid, 'private', 'info'));
        if (privSnap.exists()) {
          priv = privSnap.data() as typeof priv;
        }
      } catch {
        // non-fatal if private subdoc hasn't been initialized yet
      }

      return {
        id: authUid,
        uid: node.uid || '',
        displayName: node.displayName || `Member ${(node.uid || '').slice(-4)}`,
        phone: priv.phone || '',
        email: priv.email || null,
        personalInviteCode: node.personalInviteCode || '',
        invitedBy: node.invitedBy || null,
        balance: typeof priv.balance === 'number' ? priv.balance : 0,
        needToBet: typeof priv.needToBet === 'number' ? priv.needToBet : 0,
        isBanned: Boolean(node.isBanned),
        createdAt: tsToIso(node.createdAt),
        lastLoginAt: tsToIso(priv.updatedAt || node.updatedAt),
        source: 'firestore' as const,
      };
    })
  );

  return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function decideAdminDeposit(
  order: AdminDepositRecord,
  decision: 'Complete' | 'Failed',
  adminNote: string,
  expressToken?: string | null
): Promise<void> {
  const cleanNote = adminNote.trim().slice(0, 300);

  if (order.source === 'express') {
    const bearer = await getAdminBearerToken(expressToken);
    if (!bearer) throw new Error('Admin session token missing.');
    const res = await fetch(`/api/admin/deposits/${encodeURIComponent(order.orderNumber)}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ status: decision, ...(cleanNote ? { adminNote: cleanNote } : {}) }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Could not update deposit order.');
    return;
  }

  const depositRef = doc(db, 'deposits', order.orderNumber);
  const privateRef = doc(db, 'users', order.userId, 'private', 'info');

  try {
    await runTransaction(db, async (tx) => {
      const depSnap = await tx.get(depositRef);
      if (!depSnap.exists()) {
        throw new Error('Deposit order not found.');
      }
      const depData = depSnap.data() as { status: string; amount: number; adminNote?: string };
      if (depData.status === 'Complete' || depData.status === 'Failed') {
        throw new Error(`Deposit order is already marked as ${depData.status}.`);
      }

      if (decision === 'Complete') {
        const privSnap = await tx.get(privateRef);
        if (!privSnap.exists()) {
          throw new Error('Member wallet profile not found.');
        }
        const privData = privSnap.data() as { balance?: number };
        const currentBal = typeof privData.balance === 'number' ? privData.balance : 0;
        const nextBal = Number((currentBal + Number(depData.amount || 0)).toFixed(2));
        tx.update(privateRef, {
          balance: Math.min(100000000, Math.max(0, nextBal)),
          updatedAt: serverTimestamp(),
        });
      }

      const depUpdate: Record<string, unknown> = {
        status: decision,
        updatedAt: serverTimestamp(),
      };
      if (cleanNote) {
        depUpdate.adminNote = cleanNote;
      } else if (depData.adminNote) {
        depUpdate.adminNote = depData.adminNote;
      }
      tx.update(depositRef, depUpdate);
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already marked') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `deposits/${order.orderNumber}`);
  }
}

export async function decideAdminWithdrawal(
  order: AdminWithdrawalRecord,
  decision: 'Complete' | 'Failed',
  adminNote: string,
  expressToken?: string | null
): Promise<void> {
  const cleanNote = adminNote.trim().slice(0, 300);

  if (order.source === 'express') {
    const bearer = await getAdminBearerToken(expressToken);
    if (!bearer) throw new Error('Admin session token missing.');
    const res = await fetch(`/api/admin/withdrawals/${encodeURIComponent(order.orderNumber)}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ status: decision, ...(cleanNote ? { adminNote: cleanNote } : {}) }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Could not update withdrawal order.');
    return;
  }

  const withdrawRef = doc(db, 'withdrawals', order.orderNumber);
  const privateRef = doc(db, 'users', order.userId, 'private', 'info');

  try {
    await runTransaction(db, async (tx) => {
      const wdSnap = await tx.get(withdrawRef);
      if (!wdSnap.exists()) {
        throw new Error('Withdrawal order not found.');
      }
      const wdData = wdSnap.data() as { status: string; amount: number; adminNote?: string };
      if (wdData.status !== 'Processing') {
        throw new Error(`Withdrawal order is already ${wdData.status}.`);
      }

      if (decision === 'Failed') {
        const privSnap = await tx.get(privateRef);
        if (!privSnap.exists()) {
          throw new Error('Member wallet profile not found.');
        }
        const privData = privSnap.data() as { balance?: number };
        const currentBal = typeof privData.balance === 'number' ? privData.balance : 0;
        const refundedBal = Number((currentBal + Number(wdData.amount || 0)).toFixed(2));
        tx.update(privateRef, {
          balance: Math.min(100000000, Math.max(0, refundedBal)),
          updatedAt: serverTimestamp(),
        });
      }

      const wdUpdate: Record<string, unknown> = {
        status: decision,
        updatedAt: serverTimestamp(),
      };
      if (cleanNote) {
        wdUpdate.adminNote = cleanNote;
      } else if (wdData.adminNote) {
        wdUpdate.adminNote = wdData.adminNote;
      }
      tx.update(withdrawRef, wdUpdate);
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already') || err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${order.orderNumber}`);
  }
}

export async function adjustAdminUserBalance(
  user: AdminUserRecord,
  input: { delta?: number; setBalance?: number; needToBet?: number },
  expressToken?: string | null
): Promise<number> {
  if (user.source === 'express') {
    const bearer = await getAdminBearerToken(expressToken);
    if (!bearer) throw new Error('Admin session token missing.');
    const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/balance`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify(input),
    });
    const data = (await res.json()) as { user?: { balance: number }; error?: string };
    if (!res.ok || !data.user) throw new Error(data.error || 'Could not update balance.');
    return data.user.balance;
  }

  const privateRef = doc(db, 'users', user.id, 'private', 'info');
  let finalBalance = user.balance;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(privateRef);
      if (!snap.exists()) {
        throw new Error('Member wallet profile not found.');
      }
      const data = snap.data() as { balance?: number; needToBet?: number };
      const curBal = typeof data.balance === 'number' ? data.balance : 0;
      let nextBal = curBal;
      if (typeof input.setBalance === 'number' && Number.isFinite(input.setBalance)) {
        nextBal = Number(input.setBalance.toFixed(2));
      } else if (typeof input.delta === 'number' && Number.isFinite(input.delta)) {
        nextBal = Number((curBal + input.delta).toFixed(2));
      }
      if (nextBal < 0 || nextBal > 100000000) {
        throw new Error('Resulting balance must be between ৳0 and ৳100,000,000.');
      }
      const updatePayload: Record<string, unknown> = {
        balance: nextBal,
        updatedAt: serverTimestamp(),
      };
      if (typeof input.needToBet === 'number' && Number.isFinite(input.needToBet)) {
        updatePayload.needToBet = Math.max(0, Math.min(100000000, Number(input.needToBet.toFixed(2))));
      }
      tx.update(privateRef, updatePayload);
      finalBalance = nextBal;
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{') && (err.message.includes('Resulting balance') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.id}/private/info`);
  }
  return finalBalance;
}

export async function toggleAdminUserBan(
  user: AdminUserRecord,
  isBanned: boolean,
  expressToken?: string | null
): Promise<void> {
  if (user.source === 'express') {
    const bearer = await getAdminBearerToken(expressToken);
    if (!bearer) throw new Error('Admin session token missing.');
    const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/ban`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ isBanned }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Could not update account status.');
    return;
  }

  try {
    await updateDoc(doc(db, 'users', user.id), {
      isBanned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.id}`);
  }
}

export async function saveAdminSiteConfig(
  rawConfig: SiteConfig,
  mode: 'firebase' | 'express',
  expressToken?: string | null
): Promise<SiteConfig> {
  const normalized = normalizeSiteConfig(rawConfig as unknown as Partial<Record<keyof SiteConfig, unknown>>);

  if (mode === 'firebase') {
    try {
      await setDoc(doc(db, 'appConfig', 'site'), {
        ...normalized,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appConfig/site');
    }
  }

  const bearer = await getAdminBearerToken(expressToken);
  if (bearer) {
    const res = await fetch('/api/admin/site-config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify(normalized),
    });
    if (!res.ok && mode === 'express') {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Could not save site configuration.');
    }
  }

  return normalized;
}

export async function createAdminGiftCode(
  input: {
    code: string;
    type: GiftType;
    amount: number;
    minSpend: number;
    maxClaims: number;
    validDays: number;
  },
  mode: 'firebase' | 'express',
  expressToken?: string | null
): Promise<AdminGiftCodeRecord> {
  if (mode === 'firebase') {
    const created = await createFirestoreGiftCode(input);
    return { ...created, source: 'firestore' };
  }

  const bearer = await getAdminBearerToken(expressToken);
  if (!bearer) throw new Error('Admin session token missing.');
  const res = await fetch('/api/admin/gift-codes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as { giftCode?: GiftCodeRecord; error?: string };
  if (!res.ok || !data.giftCode) throw new Error(data.error || 'Could not create gift code.');
  return { ...data.giftCode, source: 'express' };
}

export async function toggleAdminGiftCode(
  gift: AdminGiftCodeRecord,
  isActive: boolean,
  expressToken?: string | null
): Promise<void> {
  if (gift.source === 'express') {
    const bearer = await getAdminBearerToken(expressToken);
    if (!bearer) throw new Error('Admin session token missing.');
    const res = await fetch(`/api/admin/gift-codes/${encodeURIComponent(gift.code)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ isActive }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Could not update gift code.');
    return;
  }

  try {
    await updateDoc(doc(db, 'giftCodes', gift.code), {
      isActive,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `giftCodes/${gift.code}`);
  }
}

export async function setAdminWingoOverride(
  input: {
    mode: WingoMode;
    periodNumber: string;
    number: number;
    endTimeMs: number;
  },
  authMode: 'firebase' | 'express',
  expressToken?: string | null
): Promise<void> {
  const overrideId = `${input.mode}_${input.periodNumber}`;
  if (authMode === 'firebase') {
    try {
      await setDoc(doc(db, 'wingoOverrides', overrideId), {
        mode: input.mode,
        periodNumber: input.periodNumber,
        number: input.number,
        revealAfter: Timestamp.fromMillis(input.endTimeMs),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `wingoOverrides/${overrideId}`);
    }
  }

  const bearer = await getAdminBearerToken(expressToken);
  if (bearer) {
    const res = await fetch('/api/admin/wingo/override', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({
        mode: input.mode,
        periodNumber: input.periodNumber,
        number: input.number,
      }),
    });
    if (!res.ok && authMode === 'express') {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Could not set Win Go override.');
    }
  }
}

export async function clearAdminWingoOverride(
  mode: WingoMode,
  periodNumber: string,
  authMode: 'firebase' | 'express',
  expressToken?: string | null
): Promise<void> {
  const overrideId = `${mode}_${periodNumber}`;
  if (authMode === 'firebase') {
    try {
      await deleteDoc(doc(db, 'wingoOverrides', overrideId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `wingoOverrides/${overrideId}`);
    }
  }

  const bearer = await getAdminBearerToken(expressToken);
  if (bearer) {
    await fetch(`/api/admin/wingo/override/${encodeURIComponent(mode)}/${encodeURIComponent(periodNumber)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bearer}` },
    }).catch(() => undefined);
  }
}

export interface ExpressOverviewPayload {
  siteConfig?: SiteConfig;
  users: AdminUserRecord[];
  deposits: AdminDepositRecord[];
  withdrawals: AdminWithdrawalRecord[];
  giftCodes: AdminGiftCodeRecord[];
  presence: AdminPresenceRecord[];
  wingoBets: AdminWingoLiveBetRecord[];
  periodBets: Record<
    string,
    Array<{ betId: string; userId: string; betType: WingoBetType; betValue: string; amount: number }>
  >;
  pendingOverrides: Record<string, number>;
}

export async function fetchExpressAdminOverview(
  expressToken?: string | null
): Promise<ExpressOverviewPayload | null> {
  const bearer = await getAdminBearerToken(expressToken);
  if (!bearer) return null;
  try {
    const res = await fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as {
      siteConfig?: SiteConfig;
      users?: Array<Omit<AdminUserRecord, 'source' | 'displayName'> & { fullPhone?: string }>;
      deposits?: Array<Omit<AdminDepositRecord, 'source'>>;
      withdrawals?: Array<Omit<AdminWithdrawalRecord, 'source'>>;
      giftCodes?: Array<Omit<AdminGiftCodeRecord, 'source'>>;
      presence?: Array<Omit<AdminPresenceRecord, 'source'>>;
      wingoBets?: Array<
        Omit<AdminWingoLiveBetRecord, 'source' | 'betDocId' | 'ownerAuthUid'> & { userId: string }
      >;
      periodBets?: ExpressOverviewPayload['periodBets'];
      pendingOverrides?: Record<string, number>;
    };

    return {
      siteConfig: raw.siteConfig,
      users: (raw.users || []).map((u) => ({
        id: u.id,
        uid: u.uid,
        displayName: u.fullPhone || `Member ${u.uid.slice(-4)}`,
        phone: u.phone || '',
        email: u.email || null,
        personalInviteCode: u.personalInviteCode || '',
        invitedBy: u.invitedBy || null,
        balance: Number(u.balance) || 0,
        needToBet: Number(u.needToBet) || 0,
        isBanned: Boolean(u.isBanned),
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        source: 'express',
      })),
      deposits: (raw.deposits || []).map((d) => ({ ...d, source: 'express' })),
      withdrawals: (raw.withdrawals || []).map((w) => ({ ...w, source: 'express' })),
      giftCodes: (raw.giftCodes || []).map((g) => ({ ...g, source: 'express' })),
      presence: (raw.presence || []).map((p) => ({ ...p, source: 'express' })),
      wingoBets: (raw.wingoBets || []).map((b) => ({
        betDocId: `${b.userId}_${b.betId}`,
        betId: b.betId,
        ownerAuthUid: b.userId,
        memberUid: b.memberUid || '100000',
        mode: b.mode,
        periodNumber: b.periodNumber,
        betType: b.betType,
        betValue: b.betValue,
        amount: Number(b.amount) || 0,
        status: b.status,
        resultNumber: typeof b.resultNumber === 'number' ? b.resultNumber : -1,
        payout: Number(b.payout) || 0,
        createdAt: b.createdAt,
        source: 'express',
      })),
      periodBets: raw.periodBets || {},
      pendingOverrides: raw.pendingOverrides || {},
    };
  } catch {
    return null;
  }
}
