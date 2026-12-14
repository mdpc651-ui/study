import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { getLiveSiteConfig } from './siteConfigService';
import { resolveWingoPeriodsLocally } from './wingoFallback';
import type {
  DepositMethod,
  DepositOrder,
  GiftCodeRecord,
  GiftRedemptionRecord,
  GiftType,
  ReferralLevelStats,
  ReferralMemberSummary,
  ReferralSummaryResponse,
  SavedWithdrawAccount,
  UserProfile,
  WithdrawCategory,
  WithdrawChannel,
  WithdrawalOrder,
  WingoBetRecord,
  WingoBetType,
  WingoMode,
} from '../types/auth';

interface FirestoreUserNode {
  ownerAuthUid: string;
  uid: string;
  displayName: string;
  personalInviteCode: string;
  invitedBy: string;
  l1InviterUid: string;
  l2InviterUid: string;
  l3InviterUid: string;
  isBanned?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface FirestorePrivateInfo {
  ownerAuthUid: string;
  email: string;
  phone: string;
  balance: number;
  needToBet?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

function timestampToIso(ts?: Timestamp | null): string {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  return new Date().toISOString();
}

function generateMemberUid(): string {
  const num = 100000000 + Math.floor(Math.random() * 899999999);
  return String(num);
}

function generateSixDigitInviteCode(): string {
  const num = 100000 + Math.floor(Math.random() * 900000);
  return String(num);
}

function formatOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const rand = Math.random().toString(16).slice(2, 9).padEnd(7, '0');
  return `RC${y}${m}${d}${h}${min}${s}${rand}`;
}

function buildUserProfile(
  authUid: string,
  node: FirestoreUserNode,
  priv: FirestorePrivateInfo
): UserProfile {
  return {
    id: authUid,
    uid: node.uid,
    countryCode: '+880',
    phone: priv.phone || '',
    fullPhone: priv.phone ? priv.phone : node.displayName,
    email: priv.email || null,
    invitedBy: node.invitedBy || null,
    personalInviteCode: node.personalInviteCode,
    balance: typeof priv.balance === 'number' ? priv.balance : 0,
    needToBet: typeof priv.needToBet === 'number' ? priv.needToBet : 0,
    isBanned: Boolean(node.isBanned),
    createdAt: timestampToIso(node.createdAt),
    lastLoginAt: timestampToIso(priv.updatedAt || node.updatedAt),
  };
}

export async function ensureFirestoreUserProfile(
  firebaseUser: FirebaseUser,
  invitedByCode?: string,
  meta?: { phone?: string }
): Promise<{ profile: UserProfile; signupBonus?: number }> {
  const userDocPath = `users/${firebaseUser.uid}`;
  const privateDocPath = `users/${firebaseUser.uid}/private/info`;
  const rawEmail = (firebaseUser.email || '').trim().toLowerCase();
  const safeEmail = rawEmail.endsWith('@phone.zyrobet.app') ? '' : rawEmail.slice(0, 160);
  const safePhone = (meta?.phone || firebaseUser.phoneNumber || '').trim().slice(0, 24);

  let nodeSnap;
  try {
    nodeSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userDocPath);
  }

  if (nodeSnap.exists()) {
    let privSnap;
    try {
      privSnap = await getDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, privateDocPath);
    }

    const nodeData = nodeSnap.data() as FirestoreUserNode;
    if (privSnap.exists()) {
      const privData = privSnap.data() as FirestorePrivateInfo;
      return { profile: buildUserProfile(firebaseUser.uid, nodeData, privData) };
    }

    const siteCfg = await getLiveSiteConfig();
    const signupBonus = siteCfg.signupBonus;
    const newPriv: FirestorePrivateInfo = {
      ownerAuthUid: firebaseUser.uid,
      email: safeEmail,
      phone: safePhone,
      balance: signupBonus,
      needToBet: 0,
    };
    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
        ...newPriv,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, privateDocPath);
    }
    return {
      profile: buildUserProfile(firebaseUser.uid, nodeData, newPriv),
      signupBonus,
    };
  }

  // Resolve 3-level inviter lineage if invitedByCode matches a real inviteCodes/{code} document
  const cleanInvite = (invitedByCode || '').trim().replace(/\D/g, '').slice(0, 12);
  let l1InviterUid = '';
  let l2InviterUid = '';
  let l3InviterUid = '';

  if (/^[0-9]{6,12}$/.test(cleanInvite)) {
    const invitePath = `inviteCodes/${cleanInvite}`;
    try {
      const invSnap = await getDoc(doc(db, 'inviteCodes', cleanInvite));
      if (invSnap.exists()) {
        const invData = invSnap.data() as {
          ownerAuthUid?: string;
          l1InviterUid?: string;
          l2InviterUid?: string;
        };
        if (invData.ownerAuthUid && invData.ownerAuthUid !== firebaseUser.uid) {
          l1InviterUid = invData.ownerAuthUid;
          l2InviterUid = invData.l1InviterUid || '';
          l3InviterUid = invData.l2InviterUid || '';
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, invitePath);
    }
  }

  // Generate an unused 6-digit personal invite code
  let personalInviteCode = generateSixDigitInviteCode();
  for (let i = 0; i < 8; i += 1) {
    try {
      const checkSnap = await getDoc(doc(db, 'inviteCodes', personalInviteCode));
      if (!checkSnap.exists()) break;
      personalInviteCode = generateSixDigitInviteCode();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `inviteCodes/${personalInviteCode}`);
    }
  }

  const memberUid = generateMemberUid();
  const displayName = (
    firebaseUser.displayName ||
    safePhone ||
    `Member ${memberUid.slice(-4)}`
  ).slice(0, 64);

  const newNode: FirestoreUserNode = {
    ownerAuthUid: firebaseUser.uid,
    uid: memberUid,
    displayName,
    personalInviteCode,
    invitedBy: cleanInvite,
    l1InviterUid,
    l2InviterUid,
    l3InviterUid,
  };

  try {
    await setDoc(doc(db, 'users', firebaseUser.uid), {
      ...newNode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, userDocPath);
  }

  const siteCfg = await getLiveSiteConfig();
  const signupBonus = siteCfg.signupBonus;
  const newPriv: FirestorePrivateInfo = {
    ownerAuthUid: firebaseUser.uid,
    email: safeEmail,
    phone: safePhone,
    balance: signupBonus,
    needToBet: 0,
  };

  try {
    await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
      ...newPriv,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, privateDocPath);
  }

  try {
    await setDoc(doc(db, 'inviteCodes', personalInviteCode), {
      code: personalInviteCode,
      ownerAuthUid: firebaseUser.uid,
      l1InviterUid,
      l2InviterUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `inviteCodes/${personalInviteCode}`);
  }

  return {
    profile: buildUserProfile(firebaseUser.uid, newNode, newPriv),
    signupBonus,
  };
}

export async function fetchFirestoreUserProfile(firebaseUser: FirebaseUser): Promise<UserProfile> {
  const { profile } = await ensureFirestoreUserProfile(firebaseUser);
  return profile;
}

export function subscribeFirestorePrivateInfo(
  authUid: string,
  onData: (patch: { balance: number; needToBet: number; email: string | null; phone: string }) => void
): Unsubscribe {
  const privateDocPath = `users/${authUid}/private/info`;
  return onSnapshot(
    doc(db, 'users', authUid, 'private', 'info'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as FirestorePrivateInfo;
      onData({
        balance: typeof data.balance === 'number' ? data.balance : 0,
        needToBet: typeof data.needToBet === 'number' ? data.needToBet : 0,
        email: data.email || null,
        phone: data.phone || '',
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, privateDocPath);
    }
  );
}

export function subscribeFirestoreUserNode(
  authUid: string,
  onData: (patch: { isBanned: boolean }) => void
): Unsubscribe {
  const userDocPath = `users/${authUid}`;
  return onSnapshot(
    doc(db, 'users', authUid),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as FirestoreUserNode;
      onData({
        isBanned: Boolean(data.isBanned),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, userDocPath);
    }
  );
}

export type ActiveUserScreen = 'home' | 'wingo' | 'deposit' | 'withdraw' | 'refer' | 'gift';

export async function upsertFirestoreUserPresence(
  authUid: string,
  input: {
    uid: string;
    displayName: string;
    currentScreen: ActiveUserScreen;
    isOnline: boolean;
  }
): Promise<void> {
  const safeUid = /^[0-9]{6,20}$/.test(input.uid) ? input.uid : '100000';
  const safeDisplayName = (input.displayName || `Member ${safeUid.slice(-4)}`).trim().slice(0, 64) || 'Member';
  try {
    await setDoc(doc(db, 'userPresence', authUid), {
      ownerAuthUid: authUid,
      uid: safeUid,
      displayName: safeDisplayName,
      currentScreen: input.currentScreen,
      isOnline: input.isOnline,
      lastActiveAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking heartbeat: ignore transient offline/quota/disconnect errors
  }
}

export async function updateFirestoreEmail(
  authUid: string,
  email: string
): Promise<void> {
  const trimmed = email.trim().toLowerCase().slice(0, 160);
  const privateDocPath = `users/${authUid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', authUid, 'private', 'info'), {
      email: trimmed,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, privateDocPath);
  }
}

export function subscribeFirestoreDeposits(
  authUid: string,
  onOrders: (orders: DepositOrder[]) => void
): Unsubscribe {
  const depositsPath = 'deposits';
  const q = query(collection(db, depositsPath), where('userId', '==', authUid));
  return onSnapshot(
    q,
    (snap) => {
      const orders: DepositOrder[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            orderNumber: string;
            userId: string;
            method: DepositMethod;
            channel: string;
            amount: number;
            status: DepositOrder['status'];
            trxId: string;
            createdAt?: Timestamp;
          };
          return {
            orderNumber: data.orderNumber,
            userId: data.userId,
            method: data.method,
            channel: data.channel,
            amount: data.amount,
            status: data.status,
            trxId: data.trxId ? data.trxId : null,
            createdAt: timestampToIso(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onOrders(orders);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, depositsPath);
    }
  );
}

export async function createFirestoreDepositOrder(
  authUid: string,
  method: DepositMethod,
  channel: string,
  amount: number
): Promise<DepositOrder> {
  const siteCfg = await getLiveSiteConfig();
  const methodEnabled = method === 'bKash' ? siteCfg.bkashEnabled : siteCfg.nagadEnabled;
  if (!methodEnabled) {
    throw new Error(`${method} deposit is temporarily unavailable.`);
  }

  const orderNumber = formatOrderNumber();
  const cleanChannel = channel.trim().slice(0, 64);
  const cleanAmount = Number(amount.toFixed(2));
  const minAmount = method === 'bKash' ? siteCfg.bkashMinDeposit : siteCfg.nagadMinDeposit;
  const maxAmount = method === 'bKash' ? siteCfg.bkashMaxDeposit : siteCfg.nagadMaxDeposit;
  if (!Number.isFinite(cleanAmount) || cleanAmount < minAmount || cleanAmount > maxAmount) {
    throw new Error(
      `${method} deposit amount must be between ৳${minAmount.toLocaleString()} and ৳${maxAmount.toLocaleString()}.`
    );
  }

  let l1InviterUid = '';
  let l2InviterUid = '';
  let l3InviterUid = '';

  try {
    const userSnap = await getDoc(doc(db, 'users', authUid));
    if (userSnap.exists()) {
      const u = userSnap.data() as FirestoreUserNode;
      l1InviterUid = u.l1InviterUid || '';
      l2InviterUid = u.l2InviterUid || '';
      l3InviterUid = u.l3InviterUid || '';
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${authUid}`);
  }

  const orderDocPath = `deposits/${orderNumber}`;
  try {
    await setDoc(doc(db, 'deposits', orderNumber), {
      orderNumber,
      userId: authUid,
      method,
      channel: cleanChannel,
      amount: cleanAmount,
      status: 'Pending',
      trxId: '',
      l1InviterUid,
      l2InviterUid,
      l3InviterUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, orderDocPath);
  }

  return {
    orderNumber,
    userId: authUid,
    method,
    channel: cleanChannel,
    amount: cleanAmount,
    status: 'Pending',
    trxId: null,
    createdAt: new Date().toISOString(),
  };
}

export async function submitFirestoreDepositReceipt(
  authUid: string,
  orderNumber: string,
  trxId: string
): Promise<{ needToBet: number; balance?: number; autoApproved: boolean }> {
  const cleanTrxId = trxId.trim().slice(0, 64);
  const depositRef = doc(db, 'deposits', orderNumber);
  const privateRef = doc(db, 'users', authUid, 'private', 'info');

  const [siteCfg, depositSnap, privSnap] = await Promise.all([
    getLiveSiteConfig(),
    getDoc(depositRef).catch((err) => handleFirestoreError(err, OperationType.GET, `deposits/${orderNumber}`)),
    getDoc(privateRef).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `users/${authUid}/private/info`)
    ),
  ]);

  if (!depositSnap.exists()) {
    throw new Error('Deposit order not found.');
  }
  const depData = depositSnap.data() as { amount: number; status: string };
  if (depData.status !== 'Pending') {
    throw new Error('Receipt has already been submitted for this order.');
  }

  if (!privSnap.exists()) {
    throw new Error('Account wallet profile not found.');
  }
  const privData = privSnap.data() as FirestorePrivateInfo;
  const currentNeedToBet = typeof privData.needToBet === 'number' ? privData.needToBet : 0;
  const nextNeedToBet = Number((currentNeedToBet + depData.amount).toFixed(2));
  const autoApproved = Boolean(siteCfg.autoDepositEnabled);
  const currentBalance = typeof privData.balance === 'number' ? privData.balance : 0;
  const nextBalance = Math.min(100000000, Number((currentBalance + depData.amount).toFixed(2)));

  const batch = writeBatch(db);
  batch.update(depositRef, {
    trxId: cleanTrxId,
    status: autoApproved ? 'Complete' : 'Submitted',
    updatedAt: serverTimestamp(),
  });
  batch.update(privateRef, {
    ...(autoApproved ? { balance: nextBalance } : {}),
    needToBet: nextNeedToBet,
    lastDepositOrder: orderNumber,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deposits/${orderNumber}`);
  }

  return {
    needToBet: nextNeedToBet,
    ...(autoApproved ? { balance: nextBalance } : {}),
    autoApproved,
  };
}

export async function fetchFirestoreReferrals(
  authUid: string,
  personalInviteCode: string,
  filters: { level: string; date: string; uid: string }
): Promise<ReferralSummaryResponse> {
  const queryLevelNodes = async (field: 'l1InviterUid' | 'l2InviterUid' | 'l3InviterUid') => {
    try {
      const snap = await getDocs(query(collection(db, 'users'), where(field, '==', authUid)));
      return snap.docs.map((d) => d.data() as FirestoreUserNode);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  };

  const queryLevelDeposits = async (field: 'l1InviterUid' | 'l2InviterUid' | 'l3InviterUid') => {
    try {
      const snap = await getDocs(query(collection(db, 'deposits'), where(field, '==', authUid)));
      return snap.docs.map((d) => {
        const data = d.data() as {
          userId: string;
          amount: number;
          status: DepositOrder['status'];
          createdAt?: Timestamp;
        };
        return {
          userId: data.userId,
          amount: data.amount,
          status: data.status,
          createdAt: timestampToIso(data.createdAt),
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'deposits');
    }
  };

  const [l1Nodes, l2Nodes, l3Nodes, l1Deps, l2Deps, l3Deps] = await Promise.all([
    queryLevelNodes('l1InviterUid'),
    queryLevelNodes('l2InviterUid'),
    queryLevelNodes('l3InviterUid'),
    queryLevelDeposits('l1InviterUid'),
    queryLevelDeposits('l2InviterUid'),
    queryLevelDeposits('l3InviterUid'),
  ]);

  const completedDepsByUser = new Map<string, Array<{ amount: number; createdAt: string }>>();
  const availableDatesSet = new Set<string>();

  for (const dep of [...l1Deps, ...l2Deps, ...l3Deps]) {
    if (dep.status !== 'Complete') continue;
    const list = completedDepsByUser.get(dep.userId) || [];
    list.push({ amount: dep.amount, createdAt: dep.createdAt });
    completedDepsByUser.set(dep.userId, list);
    const depDate = dep.createdAt.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(depDate)) availableDatesSet.add(depDate);
  }
  for (const [k, list] of completedDepsByUser.entries()) {
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    completedDepsByUser.set(k, list);
  }

  for (const n of [...l1Nodes, ...l2Nodes, ...l3Nodes]) {
    const regDate = timestampToIso(n.createdAt).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(regDate)) availableDatesSet.add(regDate);
  }

  const levelFilter =
    filters.level === '1' || filters.level === '2' || filters.level === '3'
      ? Number(filters.level)
      : null;
  const dateFilter = /^\d{4}-\d{2}-\d{2}$/.test(filters.date) ? filters.date : null;
  const uidFilter = filters.uid.trim();

  const buildLevel = (levelNum: 1 | 2 | 3, nodes: FirestoreUserNode[]) => {
    const matched = uidFilter ? nodes.filter((n) => n.uid.includes(uidFilter)) : nodes;

    let numberOfRegister = 0;
    let depositedTraders = 0;
    let depositNumber = 0;
    let depositAmount = 0;
    let firstDepositCount = 0;
    let firstDepositAmount = 0;
    const memberRows: ReferralMemberSummary[] = [];

    for (const member of matched) {
      const createdIso = timestampToIso(member.createdAt);
      const regDate = createdIso.slice(0, 10);
      const matchesRegDate = !dateFilter || regDate === dateFilter;
      if (matchesRegDate) numberOfRegister += 1;

      const allDeps = completedDepsByUser.get(member.ownerAuthUid) || [];
      const firstDep = allDeps.length > 0 ? allDeps[0] : null;
      const filteredDeps = dateFilter
        ? allDeps.filter((d) => d.createdAt.slice(0, 10) === dateFilter)
        : allDeps;

      if (filteredDeps.length > 0) {
        depositedTraders += 1;
        depositNumber += filteredDeps.length;
        for (const dep of filteredDeps) depositAmount += dep.amount;
      }

      const firstDepMatchesDate =
        firstDep !== null && (!dateFilter || firstDep.createdAt.slice(0, 10) === dateFilter);
      if (firstDep && firstDepMatchesDate) {
        firstDepositCount += 1;
        firstDepositAmount += firstDep.amount;
      }

      if (matchesRegDate || filteredDeps.length > 0) {
        const sum = filteredDeps.reduce((acc, d) => acc + d.amount, 0);
        memberRows.push({
          uid: member.uid,
          level: levelNum,
          maskedPhone: member.displayName,
          createdAt: createdIso,
          depositCount: filteredDeps.length,
          depositAmount: Number(sum.toFixed(2)),
          firstDepositAmount: firstDep && firstDepMatchesDate ? Number(firstDep.amount.toFixed(2)) : 0,
        });
      }
    }

    const stats: ReferralLevelStats = {
      level: levelNum,
      numberOfRegister,
      depositedTraders,
      depositNumber,
      depositAmount: Number(depositAmount.toFixed(2)),
      numberOfTraders: 0,
      totalTrade: 0,
      firstDepositCount,
      firstDepositAmount: Number(firstDepositAmount.toFixed(2)),
    };

    return { stats, memberRows };
  };

  const results = [buildLevel(1, l1Nodes), buildLevel(2, l2Nodes), buildLevel(3, l3Nodes)].filter(
    (item) => levelFilter === null || item.stats.level === levelFilter
  );

  return {
    invitationCode: personalInviteCode,
    levels: results.map((r) => r.stats),
    members: results.flatMap((r) => r.memberRows).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    availableDates: Array.from(availableDatesSet).sort((a, b) => b.localeCompare(a)),
  };
}

export function subscribeFirestoreGiftHistory(
  authUid: string,
  onHistory: (history: GiftRedemptionRecord[]) => void
): Unsubscribe {
  const path = `users/${authUid}/giftRedemptions`;
  const q = query(collection(db, 'users', authUid, 'giftRedemptions'), where('ownerAuthUid', '==', authUid));
  return onSnapshot(
    q,
    (snap) => {
      const items: GiftRedemptionRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            code: string;
            type: GiftType;
            amount: number;
            minSpend: number;
            status: 'Received' | 'Coupon Saved';
            claimedAt?: Timestamp;
          };
          return {
            id: `${authUid}_${data.code}`,
            code: data.code,
            type: data.type,
            amount: data.amount,
            minSpend: data.minSpend,
            status: data.status,
            claimedAt: timestampToIso(data.claimedAt),
          };
        })
        .sort((a, b) => b.claimedAt.localeCompare(a.claimedAt));
      onHistory(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function redeemFirestoreGiftCode(
  authUid: string,
  rawCode: string
): Promise<{ redemption: GiftRedemptionRecord; balance?: number }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9_\-]{4,32}$/.test(code)) {
    throw new Error('Please enter a valid gift code (4-32 characters).');
  }

  let giftSnap;
  try {
    giftSnap = await getDoc(doc(db, 'giftCodes', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `giftCodes/${code}`);
  }

  if (!giftSnap.exists()) {
    throw new Error('Gift code not found. Please check and try again.');
  }

  const giftData = giftSnap.data() as {
    code: string;
    type: GiftType;
    amount: number;
    minSpend: number;
    maxClaims: number;
    isActive: boolean;
    expiresAt?: Timestamp;
  };

  if (!giftData.isActive) {
    throw new Error('This gift code is no longer active.');
  }
  if (giftData.expiresAt && giftData.expiresAt.toMillis() <= Date.now()) {
    throw new Error('This gift code has expired.');
  }

  const redemptionRef = doc(db, 'users', authUid, 'giftRedemptions', code);
  let existingClaimSnap;
  try {
    existingClaimSnap = await getDoc(redemptionRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${authUid}/giftRedemptions/${code}`);
  }

  if (existingClaimSnap.exists()) {
    throw new Error('You have already redeemed this gift code.');
  }

  const status: GiftRedemptionRecord['status'] =
    giftData.type === 'cash' ? 'Received' : 'Coupon Saved';

  if (giftData.type === 'cash') {
    const privateRef = doc(db, 'users', authUid, 'private', 'info');
    let privSnap;
    try {
      privSnap = await getDoc(privateRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${authUid}/private/info`);
    }
    if (!privSnap.exists()) {
      throw new Error('Account wallet profile not found.');
    }
    const privData = privSnap.data() as FirestorePrivateInfo;
    const currentBalance = typeof privData.balance === 'number' ? privData.balance : 0;
    const nextBalance = Number((currentBalance + giftData.amount).toFixed(2));

    const batch = writeBatch(db);
    batch.set(redemptionRef, {
      ownerAuthUid: authUid,
      code,
      type: 'cash',
      amount: giftData.amount,
      minSpend: giftData.minSpend,
      status: 'Received',
      claimedAt: serverTimestamp(),
    });
    batch.update(privateRef, {
      balance: nextBalance,
      lastGiftCode: code,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${authUid}/giftRedemptions/${code}`);
    }

    return {
      redemption: {
        id: `${authUid}_${code}`,
        code,
        type: 'cash',
        amount: giftData.amount,
        minSpend: giftData.minSpend,
        status: 'Received',
        claimedAt: new Date().toISOString(),
      },
      balance: nextBalance,
    };
  }

  try {
    await setDoc(redemptionRef, {
      ownerAuthUid: authUid,
      code,
      type: 'coupon',
      amount: giftData.amount,
      minSpend: giftData.minSpend,
      status,
      claimedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${authUid}/giftRedemptions/${code}`);
  }

  return {
    redemption: {
      id: `${authUid}_${code}`,
      code,
      type: 'coupon',
      amount: giftData.amount,
      minSpend: giftData.minSpend,
      status,
      claimedAt: new Date().toISOString(),
    },
  };
}

export async function fetchAdminFirestoreGiftCodes(): Promise<GiftCodeRecord[]> {
  try {
    const snap = await getDocs(collection(db, 'giftCodes'));
    return snap.docs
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
          code: data.code,
          type: data.type,
          amount: data.amount,
          minSpend: data.minSpend,
          maxClaims: data.maxClaims,
          claimedCount: 0,
          isActive: data.isActive,
          expiresAt: timestampToIso(data.expiresAt),
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'giftCodes');
  }
}

export async function createFirestoreGiftCode(input: {
  code: string;
  type: GiftType;
  amount: number;
  minSpend: number;
  maxClaims: number;
  validDays: number;
}): Promise<GiftCodeRecord> {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9_\-]{4,32}$/.test(code)) {
    throw new Error('Gift code must be 4-32 letters, numbers, hyphens, or underscores.');
  }
  const amount = Number(Number(input.amount).toFixed(2));
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
    throw new Error('Amount must be between 1 and 100,000.');
  }
  const minSpend = input.type === 'coupon' ? Math.max(0, Number(Number(input.minSpend || 0).toFixed(2))) : 0;
  const maxClaims = Math.max(1, Math.min(1000000, Math.floor(input.maxClaims || 100)));
  const validDays = Math.max(1, Math.min(365, Math.floor(input.validDays || 30)));
  const expiresDate = new Date(Date.now() + validDays * 24 * 60 * 60 * 1000);

  const giftRef = doc(db, 'giftCodes', code);
  try {
    const existingSnap = await getDoc(giftRef);
    if (existingSnap.exists()) {
      throw new Error('A gift code with this code already exists.');
    }
    await setDoc(giftRef, {
      code,
      type: input.type,
      amount,
      minSpend,
      maxClaims,
      isActive: true,
      expiresAt: Timestamp.fromDate(expiresDate),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'A gift code with this code already exists.') {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `giftCodes/${code}`);
  }

  return {
    code,
    type: input.type,
    amount,
    minSpend,
    maxClaims,
    claimedCount: 0,
    isActive: true,
    expiresAt: expiresDate.toISOString(),
    createdAt: new Date().toISOString(),
  };
}

function maskPayoutAccount(channel: WithdrawChannel, accountNumber: string): string {
  if (channel === 'USDT-TRC20') {
    if (accountNumber.length <= 10) return accountNumber;
    return `${accountNumber.slice(0, 5)}****${accountNumber.slice(-4)}`;
  }
  if (accountNumber.length <= 6) return accountNumber;
  return `${accountNumber.slice(0, 3)}****${accountNumber.slice(-3)}`;
}

function formatWithdrawOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const rand = Math.random().toString(16).slice(2, 9).padEnd(7, '0');
  return `WD${y}${m}${d}${h}${min}${s}${rand}`;
}

export function subscribeFirestorePayoutAccounts(
  authUid: string,
  onAccounts: (accounts: SavedWithdrawAccount[]) => void
): Unsubscribe {
  const path = `users/${authUid}/payoutAccounts`;
  const q = query(
    collection(db, 'users', authUid, 'payoutAccounts'),
    where('ownerAuthUid', '==', authUid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: SavedWithdrawAccount[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            slotId: string;
            ownerAuthUid: string;
            category: WithdrawCategory;
            channel: WithdrawChannel;
            fullName: string;
            accountNumber: string;
            maskedAccount: string;
            createdAt?: Timestamp;
          };
          return {
            id: data.slotId,
            userId: data.ownerAuthUid,
            category: data.category,
            channel: data.channel,
            fullName: data.fullName,
            accountNumber: data.accountNumber,
            maskedAccount: data.maskedAccount,
            createdAt: timestampToIso(data.createdAt),
          };
        })
        .sort((a, b) => a.id.localeCompare(b.id));
      onAccounts(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveFirestorePayoutAccount(
  authUid: string,
  input: {
    category: WithdrawCategory;
    channel: WithdrawChannel;
    fullName: string;
    accountNumber: string;
  }
): Promise<SavedWithdrawAccount> {
  let existingAccounts: SavedWithdrawAccount[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, 'users', authUid, 'payoutAccounts'), where('ownerAuthUid', '==', authUid))
    );
    existingAccounts = snap.docs
      .map((d) => {
        const data = d.data() as {
          slotId: string;
          ownerAuthUid: string;
          category: WithdrawCategory;
          channel: WithdrawChannel;
          fullName: string;
          accountNumber: string;
          maskedAccount: string;
          createdAt?: Timestamp;
        };
        return {
          id: data.slotId,
          userId: data.ownerAuthUid,
          category: data.category,
          channel: data.channel,
          fullName: data.fullName,
          accountNumber: data.accountNumber,
          maskedAccount: data.maskedAccount,
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${authUid}/payoutAccounts`);
  }

  if (existingAccounts.length >= 2) {
    throw new Error('Maximum 2 payout accounts can be saved.');
  }

  const rawAccount = input.accountNumber.trim();
  let normalizedAccount = '';
  let cleanFullName = '';

  if (input.category === 'e-wallet') {
    const digits = rawAccount.replace(/\D/g, '');
    const bdPhone = digits.length === 10 && digits.startsWith('1') ? `0${digits}` : digits;
    if (!/^01[3-9]\d{8}$/.test(bdPhone)) {
      throw new Error('Please enter a valid 11-digit BD mobile number (01XXXXXXXXX).');
    }
    normalizedAccount = bdPhone;

    const trimmedName = input.fullName.trim().slice(0, 80);
    if (trimmedName.length < 2) {
      throw new Error('Please enter your full name.');
    }
    const firstEWallet = existingAccounts.find((a) => a.category === 'e-wallet');
    if (firstEWallet && firstEWallet.fullName.toLowerCase() !== trimmedName.toLowerCase()) {
      throw new Error(
        `Full name is locked to "${firstEWallet.fullName}" from your first payout account.`
      );
    }
    cleanFullName = firstEWallet ? firstEWallet.fullName : trimmedName;
  } else {
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(rawAccount)) {
      throw new Error('Please enter a valid USDT TRC20 address (starts with T, 34 chars).');
    }
    normalizedAccount = rawAccount;
    cleanFullName = 'USDT TRC20';
  }

  if (existingAccounts.some((a) => a.channel === input.channel && a.accountNumber === normalizedAccount)) {
    throw new Error('This payout account is already saved.');
  }

  const slotId = existingAccounts.some((a) => a.id === '1') ? '2' : '1';
  const maskedAccount = maskPayoutAccount(input.channel, normalizedAccount);
  const path = `users/${authUid}/payoutAccounts/${slotId}`;

  try {
    await setDoc(doc(db, 'users', authUid, 'payoutAccounts', slotId), {
      slotId,
      ownerAuthUid: authUid,
      category: input.category,
      channel: input.channel,
      fullName: cleanFullName,
      accountNumber: normalizedAccount,
      maskedAccount,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: slotId,
    userId: authUid,
    category: input.category,
    channel: input.channel,
    fullName: cleanFullName,
    accountNumber: normalizedAccount,
    maskedAccount,
    createdAt: new Date().toISOString(),
  };
}

export function subscribeFirestoreWithdrawals(
  authUid: string,
  onOrders: (orders: WithdrawalOrder[]) => void
): Unsubscribe {
  const path = 'withdrawals';
  const q = query(collection(db, path), where('userId', '==', authUid));
  return onSnapshot(
    q,
    (snap) => {
      const orders: WithdrawalOrder[] = snap.docs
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
            createdAt?: Timestamp;
          };
          return {
            orderNumber: data.orderNumber,
            userId: data.userId,
            accountId: data.accountId,
            category: data.category,
            channel: data.channel,
            fullName: data.fullName,
            accountNumber: data.accountNumber,
            maskedAccount: data.maskedAccount,
            amount: data.amount,
            receivedAmount: data.receivedAmount,
            status: data.status,
            createdAt: timestampToIso(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onOrders(orders);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function createFirestoreWithdrawalOrder(
  authUid: string,
  account: SavedWithdrawAccount,
  rawAmount: number,
  currentWithdrawals: WithdrawalOrder[]
): Promise<{ withdrawal: WithdrawalOrder; balance: number }> {
  const siteCfg = await getLiveSiteConfig();
  if (!siteCfg.withdrawEnabled) {
    throw new Error('Withdrawals are temporarily paused by admin.');
  }

  const amount = Number(Number(rawAmount).toFixed(2));
  if (!Number.isFinite(amount) || amount < siteCfg.minWithdraw || amount > siteCfg.maxWithdraw) {
    throw new Error(
      `Withdrawal amount must be between ৳${siteCfg.minWithdraw.toLocaleString()} and ৳${siteCfg.maxWithdraw.toLocaleString()}.`
    );
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const usedToday = currentWithdrawals.filter((w) => w.createdAt.slice(0, 10) === todayStr).length;
  if (usedToday >= siteCfg.dailyWithdrawLimit) {
    throw new Error(`Daily remaining withdrawal limit (${siteCfg.dailyWithdrawLimit} times) reached.`);
  }

  const privateRef = doc(db, 'users', authUid, 'private', 'info');
  let privSnap;
  try {
    privSnap = await getDoc(privateRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${authUid}/private/info`);
  }
  if (!privSnap.exists()) {
    throw new Error('Account wallet profile not found.');
  }

  const privData = privSnap.data() as FirestorePrivateInfo;
  const needToBet = typeof privData.needToBet === 'number' ? privData.needToBet : 0;
  if (needToBet > 0) {
    throw new Error(`Need to bet ৳${needToBet.toFixed(2)} more to be able to withdraw.`);
  }

  const currentBalance = typeof privData.balance === 'number' ? privData.balance : 0;
  if (currentBalance < amount) {
    throw new Error('Insufficient wallet balance.');
  }

  const nextBalance = Number((currentBalance - amount).toFixed(2));
  const orderNumber = formatWithdrawOrderNumber();
  const withdrawRef = doc(db, 'withdrawals', orderNumber);

  const batch = writeBatch(db);
  batch.set(withdrawRef, {
    orderNumber,
    userId: authUid,
    accountId: account.id,
    category: account.category,
    channel: account.channel,
    fullName: account.fullName,
    accountNumber: account.accountNumber,
    maskedAccount: account.maskedAccount,
    amount,
    receivedAmount: amount,
    status: 'Processing',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(privateRef, {
    balance: nextBalance,
    lastWithdrawOrder: orderNumber,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${orderNumber}`);
  }

  return {
    withdrawal: {
      orderNumber,
      userId: authUid,
      accountId: account.id,
      category: account.category,
      channel: account.channel,
      fullName: account.fullName,
      accountNumber: account.accountNumber,
      maskedAccount: account.maskedAccount,
      amount,
      receivedAmount: amount,
      status: 'Processing',
      createdAt: new Date().toISOString(),
    },
    balance: nextBalance,
  };
}

function evaluateWingoPayout(
  betType: WingoBetType,
  betValue: string,
  amount: number,
  resultNumber: number
): number {
  const contract = Number((amount * 0.98).toFixed(2));
  if (betType === 'number') {
    return Number(betValue) === resultNumber ? Number((contract * 9).toFixed(2)) : 0;
  }
  if (betType === 'size') {
    const resultSize = resultNumber >= 5 ? 'Big' : 'Small';
    return betValue === resultSize ? Number((contract * 2).toFixed(2)) : 0;
  }
  if (betType === 'color') {
    if (betValue === 'Violet') {
      return resultNumber === 0 || resultNumber === 5 ? Number((contract * 4.5).toFixed(2)) : 0;
    }
    if (betValue === 'Green') {
      if (resultNumber === 5) return Number((contract * 1.5).toFixed(2));
      if ([1, 3, 7, 9].includes(resultNumber)) return Number((contract * 2).toFixed(2));
      return 0;
    }
    if (betValue === 'Red') {
      if (resultNumber === 0) return Number((contract * 1.5).toFixed(2));
      if ([2, 4, 6, 8].includes(resultNumber)) return Number((contract * 2).toFixed(2));
      return 0;
    }
  }
  return 0;
}

export function subscribeFirestoreWingoBets(
  authUid: string,
  onBets: (bets: WingoBetRecord[]) => void
): Unsubscribe {
  const path = `users/${authUid}/wingoBets`;
  const q = query(collection(db, path), where('ownerAuthUid', '==', authUid));
  return onSnapshot(
    q,
    (snap) => {
      const list: WingoBetRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            betId: string;
            mode: WingoMode;
            periodNumber: string;
            betType: WingoBetType;
            betValue: string;
            amount: number;
            contractAmount: number;
            status: 'Pending' | 'Won' | 'Lost';
            resultNumber: number;
            payout: number;
            createdAt?: Timestamp;
            settledAt?: Timestamp;
          };
          return {
            betId: data.betId,
            mode: data.mode,
            periodNumber: data.periodNumber,
            betType: data.betType,
            betValue: data.betValue,
            amount: data.amount,
            contractAmount: data.contractAmount,
            status: data.status,
            resultNumber: data.resultNumber,
            payout: data.payout,
            createdAt: timestampToIso(data.createdAt),
            settledAt: data.settledAt ? timestampToIso(data.settledAt) : undefined,
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onBets(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function placeFirestoreWingoBet(
  authUid: string,
  input: {
    memberUid?: string;
    mode: WingoMode;
    periodNumber: string;
    betType: WingoBetType;
    betValue: string;
    amount: number;
  }
): Promise<{ bet: WingoBetRecord; balance: number; needToBet: number }> {
  const siteCfg = await getLiveSiteConfig();
  if (!siteCfg.wingoEnabled) {
    throw new Error('Win Go trading is temporarily paused by admin.');
  }

  const amount = Number(Number(input.amount).toFixed(2));
  if (!Number.isFinite(amount) || amount < siteCfg.wingoMinBet || amount > siteCfg.wingoMaxBet) {
    throw new Error(
      `Trade amount must be between ৳${siteCfg.wingoMinBet} and ৳${siteCfg.wingoMaxBet.toLocaleString()}.`
    );
  }

  if (!/^[0-9]{10,32}$/.test(input.periodNumber)) {
    throw new Error('Invalid Win Go period number.');
  }

  const betId = `${input.mode}_${input.periodNumber}`;
  const betRef = doc(db, 'users', authUid, 'wingoBets', betId);
  try {
    const existingBetSnap = await getDoc(betRef);
    if (existingBetSnap.exists()) {
      throw new Error('প্রতি রাউন্ডে ১ বারের বেশি বেট করা যাবে না। নতুন রাউন্ডের জন্য অপেক্ষা করুন।');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('১ বারের বেশি')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `users/${authUid}/wingoBets/${betId}`);
  }

  let resolvedMemberUid =
    input.memberUid && /^[0-9]{6,20}$/.test(input.memberUid) ? input.memberUid : '';
  if (!resolvedMemberUid) {
    try {
      const nodeSnap = await getDoc(doc(db, 'users', authUid));
      if (nodeSnap.exists()) {
        const nodeUid = (nodeSnap.data() as FirestoreUserNode).uid;
        if (nodeUid && /^[0-9]{6,20}$/.test(nodeUid)) {
          resolvedMemberUid = nodeUid;
        }
      }
    } catch {
      // fall back below
    }
  }
  if (!resolvedMemberUid) resolvedMemberUid = '100000';

  const privateRef = doc(db, 'users', authUid, 'private', 'info');
  let privSnap;
  try {
    privSnap = await getDoc(privateRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${authUid}/private/info`);
  }
  if (!privSnap.exists()) {
    throw new Error('Account wallet profile not found.');
  }

  const privData = privSnap.data() as FirestorePrivateInfo;
  const currentBalance = typeof privData.balance === 'number' ? privData.balance : 0;
  if (currentBalance < amount) {
    throw new Error('Insufficient wallet balance. Please deposit first.');
  }

  const currentNeed = typeof privData.needToBet === 'number' ? privData.needToBet : 0;
  const nextBalance = Number((currentBalance - amount).toFixed(2));
  const nextNeedToBet = Number(Math.max(0, currentNeed - amount).toFixed(2));
  const contractAmount = Number((amount * 0.98).toFixed(2));

  const liveBetDocId = `${authUid}_${betId}`;
  const liveBetRef = doc(db, 'wingoLiveBets', liveBetDocId);

  const batch = writeBatch(db);
  batch.set(betRef, {
    betId,
    ownerAuthUid: authUid,
    mode: input.mode,
    periodNumber: input.periodNumber,
    betType: input.betType,
    betValue: input.betValue,
    amount,
    contractAmount,
    status: 'Pending',
    resultNumber: -1,
    payout: 0,
    createdAt: serverTimestamp(),
  });
  batch.set(liveBetRef, {
    betDocId: liveBetDocId,
    betId,
    ownerAuthUid: authUid,
    memberUid: resolvedMemberUid,
    mode: input.mode,
    periodNumber: input.periodNumber,
    betType: input.betType,
    betValue: input.betValue,
    amount,
    status: 'Pending',
    resultNumber: -1,
    payout: 0,
    createdAt: serverTimestamp(),
  });
  batch.update(privateRef, {
    balance: nextBalance,
    needToBet: nextNeedToBet,
    lastWingoBet: betId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    const existingAfterErr = await getDoc(betRef).catch(() => null);
    if (existingAfterErr?.exists()) {
      throw new Error('প্রতি রাউন্ডে ১ বারের বেশি বেট করা যাবে না। নতুন রাউন্ডের জন্য অপেক্ষা করুন।');
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${authUid}/wingoBets/${betId}`);
  }

  // Register bet with server period resolver so Win Go 45% win rate stays synced with Game History
  try {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    void fetch('/api/wingo/register-period-bet', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        betId,
        userId: authUid,
        mode: input.mode,
        periodNumber: input.periodNumber,
        betType: input.betType,
        betValue: input.betValue,
        amount,
      }),
    });
  } catch {
    // non-fatal; resolve-periods also accepts bet payloads
  }

  return {
    bet: {
      betId,
      mode: input.mode,
      periodNumber: input.periodNumber,
      betType: input.betType,
      betValue: input.betValue,
      amount,
      contractAmount,
      status: 'Pending',
      resultNumber: -1,
      payout: 0,
      createdAt: new Date().toISOString(),
    },
    balance: nextBalance,
    needToBet: nextNeedToBet,
  };
}

export async function settleFirestoreWingoBets(
  authUid: string,
  pendingBets: WingoBetRecord[]
): Promise<WingoBetRecord[]> {
  if (pendingBets.length === 0) return [];

  const uniqueQueries: Array<{ mode: WingoMode; periodNumber: string }> = [];
  const seen = new Set<string>();
  for (const bet of pendingBets) {
    const key = `${bet.mode}:${bet.periodNumber}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueQueries.push({ mode: bet.mode, periodNumber: bet.periodNumber });
    }
  }

  let resolvedMap: Record<
    string,
    { periodNumber: string; mode: WingoMode; number: number }
  > = {};

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch('/api/wingo/resolve-periods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        queries: uniqueQueries,
        bets: pendingBets.map((b) => ({
          betId: b.betId,
          userId: authUid,
          mode: b.mode,
          periodNumber: b.periodNumber,
          betType: b.betType,
          betValue: b.betValue,
          amount: b.amount,
        })),
      }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        results?: Record<
          string,
          { periodNumber: string; mode: WingoMode; number: number }
        >;
      };
      if (data.results && typeof data.results === 'object') {
        resolvedMap = data.results;
      }
    }
  } catch {
    // static / zero-billing fallback below
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (Object.keys(resolvedMap).length === 0) {
    resolvedMap = await resolveWingoPeriodsLocally(
      pendingBets.map((b) => ({
        mode: b.mode,
        periodNumber: b.periodNumber,
        betType: b.betType,
        betValue: b.betValue,
        amount: b.amount,
      }))
    );
  }

  const settledList: WingoBetRecord[] = [];
  const privateRef = doc(db, 'users', authUid, 'private', 'info');

  for (const bet of pendingBets) {
    const outcome = resolvedMap[`${bet.mode}:${bet.periodNumber}`];
    if (!outcome) continue;

    const payout = evaluateWingoPayout(bet.betType, bet.betValue, bet.amount, outcome.number);
    const nextStatus: 'Won' | 'Lost' = payout > 0 ? 'Won' : 'Lost';
    const betRef = doc(db, 'users', authUid, 'wingoBets', bet.betId);
    const liveBetRef = doc(db, 'wingoLiveBets', `${authUid}_${bet.betId}`);
    const liveSnap = await getDoc(liveBetRef).catch(() => null);

    if (nextStatus === 'Won') {
      let privSnap;
      try {
        privSnap = await getDoc(privateRef);
      } catch {
        continue;
      }
      if (!privSnap.exists()) continue;
      const curBal = Number((privSnap.data() as FirestorePrivateInfo).balance || 0);
      const nextBal = Number((curBal + payout).toFixed(2));

      const batch = writeBatch(db);
      batch.update(betRef, {
        status: 'Won',
        resultNumber: outcome.number,
        payout,
        settledAt: serverTimestamp(),
      });
      if (liveSnap?.exists()) {
        batch.update(liveBetRef, {
          status: 'Won',
          resultNumber: outcome.number,
          payout,
          settledAt: serverTimestamp(),
        });
      }
      batch.update(privateRef, {
        balance: nextBal,
        lastWingoBet: bet.betId,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        settledList.push({
          ...bet,
          status: 'Won',
          resultNumber: outcome.number,
          payout,
          settledAt: new Date().toISOString(),
        });
      } catch {
        // ignore if already settled concurrently
      }
    } else {
      try {
        if (liveSnap?.exists()) {
          const batch = writeBatch(db);
          batch.update(betRef, {
            status: 'Lost',
            resultNumber: outcome.number,
            payout: 0,
            settledAt: serverTimestamp(),
          });
          batch.update(liveBetRef, {
            status: 'Lost',
            resultNumber: outcome.number,
            payout: 0,
            settledAt: serverTimestamp(),
          });
          await batch.commit();
        } else {
          await updateDoc(betRef, {
            status: 'Lost',
            resultNumber: outcome.number,
            payout: 0,
            settledAt: serverTimestamp(),
          });
        }
        settledList.push({
          ...bet,
          status: 'Lost',
          resultNumber: outcome.number,
          payout: 0,
          settledAt: new Date().toISOString(),
        });
      } catch {
        // ignore if already settled concurrently
      }
    }
  }

  return settledList;
}

