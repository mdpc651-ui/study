import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCode2,
  Gift,
  Globe,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Power,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../firebase';
import { ZyroLogo } from './ZyroLogo';
import { useSiteConfig } from '../services/siteConfigService';
import { sanitizeReferralDomain, type SiteConfig } from '../types/siteConfig';
import { buildClientWingoState } from '../services/wingoFallback';
import type { GiftType, WingoMode, WingoStateResponse } from '../types/auth';
import {
  ADMIN_EMAIL,
  adjustAdminUserBalance,
  clearAdminWingoOverride,
  createAdminGiftCode,
  decideAdminDeposit,
  decideAdminWithdrawal,
  fetchAdminFirestoreUsers,
  fetchExpressAdminOverview,
  resolveMissingFirestoreWithdrawalAccounts,
  saveAdminSiteConfig,
  setAdminWingoOverride,
  subscribeAdminDeposits,
  subscribeAdminGiftCodes,
  subscribeAdminPresence,
  subscribeAdminWingoLiveBets,
  subscribeAdminWingoOverrides,
  subscribeAdminWithdrawals,
  toggleAdminGiftCode,
  toggleAdminUserBan,
  type AdminDepositRecord,
  type AdminGiftCodeRecord,
  type AdminPresenceRecord,
  type AdminUserRecord,
  type AdminWingoLiveBetRecord,
  type AdminWingoOverrideRecord,
  type AdminWithdrawalRecord,
} from '../services/adminService';

type AdminTab = 'overview' | 'deposits' | 'withdrawals' | 'wingo' | 'users' | 'gifts' | 'settings';

const EXPRESS_ADMIN_TOKEN_KEY = 'zyro_bet_admin_express_token';

interface AdminPanelScreenProps {
  onBackToSite: () => void;
  onOpenAdminAppDownload?: () => void;
}

const WINGO_DIGIT_STYLE: Record<number, { label: string; bg: string; badge: string }> = {
  0: { label: 'Red + Violet', bg: 'from-[#EF4444] to-[#8B5CF6]', badge: 'Small' },
  1: { label: 'Green', bg: 'from-[#10B981] to-[#059669]', badge: 'Small' },
  2: { label: 'Red', bg: 'from-[#EF4444] to-[#DC2626]', badge: 'Small' },
  3: { label: 'Green', bg: 'from-[#10B981] to-[#059669]', badge: 'Small' },
  4: { label: 'Red', bg: 'from-[#EF4444] to-[#DC2626]', badge: 'Small' },
  5: { label: 'Green + Violet', bg: 'from-[#10B981] to-[#8B5CF6]', badge: 'Big' },
  6: { label: 'Red', bg: 'from-[#EF4444] to-[#DC2626]', badge: 'Big' },
  7: { label: 'Green', bg: 'from-[#10B981] to-[#059669]', badge: 'Big' },
  8: { label: 'Red', bg: 'from-[#EF4444] to-[#DC2626]', badge: 'Big' },
  9: { label: 'Green', bg: 'from-[#10B981] to-[#059669]', badge: 'Big' },
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatMoney(amount: number): string {
  return `৳${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const AdminPanelScreen: React.FC<AdminPanelScreenProps> = ({
  onBackToSite,
  onOpenAdminAppDownload,
}) => {
  const liveSiteConfig = useSiteConfig();

  // Admin auth state (Firebase Google/Verified Email OR Express Admin Token)
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [expressAdminToken, setExpressAdminToken] = useState<string | null>(() =>
    localStorage.getItem(EXPRESS_ADMIN_TOKEN_KEY)
  );
  const [expressAdminEmail, setExpressAdminEmail] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [loginEmail, setLoginEmail] = useState(ADMIN_EMAIL);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Firestore real-time state
  const [fsDeposits, setFsDeposits] = useState<AdminDepositRecord[]>([]);
  const [fsWithdrawals, setFsWithdrawals] = useState<AdminWithdrawalRecord[]>([]);
  const [fsPresence, setFsPresence] = useState<AdminPresenceRecord[]>([]);
  const [fsWingoBets, setFsWingoBets] = useState<AdminWingoLiveBetRecord[]>([]);
  const [fsWingoOverrides, setFsWingoOverrides] = useState<AdminWingoOverrideRecord[]>([]);
  const [fsGiftCodes, setFsGiftCodes] = useState<AdminGiftCodeRecord[]>([]);
  const [fsUsers, setFsUsers] = useState<AdminUserRecord[]>([]);
  const [fsResolvedAccounts, setFsResolvedAccounts] = useState<Record<string, string>>({});

  // Express synced overview state
  const [exDeposits, setExDeposits] = useState<AdminDepositRecord[]>([]);
  const [exWithdrawals, setExWithdrawals] = useState<AdminWithdrawalRecord[]>([]);
  const [exPresence, setExPresence] = useState<AdminPresenceRecord[]>([]);
  const [exWingoBets, setExWingoBets] = useState<AdminWingoLiveBetRecord[]>([]);
  const [exGiftCodes, setExGiftCodes] = useState<AdminGiftCodeRecord[]>([]);
  const [exUsers, setExUsers] = useState<AdminUserRecord[]>([]);
  const [exPendingOverrides, setExPendingOverrides] = useState<Record<string, number>>({});
  const [exPeriodBets, setExPeriodBets] = useState<
    Record<string, Array<{ betId: string; userId: string; betType: string; betValue: string; amount: number }>>
  >({});
  const [refreshingData, setRefreshingData] = useState(false);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  // Tab filters & action modals
  const [depositFilter, setDepositFilter] = useState<'all' | 'pending' | 'Complete' | 'Failed'>('pending');
  const [depositSearch, setDepositSearch] = useState('');
  const [depositNotes, setDepositNotes] = useState<Record<string, string>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const [withdrawFilter, setWithdrawFilter] = useState<'all' | 'Processing' | 'Complete' | 'Failed'>('Processing');
  const [withdrawSearch, setWithdrawSearch] = useState('');
  const [withdrawNotes, setWithdrawNotes] = useState<Record<string, string>>({});

  const [userSearch, setUserSearch] = useState('');
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [balMode, setBalMode] = useState<'add' | 'deduct' | 'exact'>('add');
  const [balAmount, setBalAmount] = useState('');
  const [balNeedToBet, setBalNeedToBet] = useState('');
  const [userActionBusy, setUserActionBusy] = useState(false);

  // Win Go state
  const [wingoMode, setWingoMode] = useState<WingoMode>('30s');
  const [wingoState, setWingoState] = useState<WingoStateResponse | null>(null);
  const [wingoOverrideBusy, setWingoOverrideBusy] = useState(false);

  // Gift code creation form
  const [giftCodeInput, setGiftCodeInput] = useState('');
  const [giftType, setGiftType] = useState<GiftType>('cash');
  const [giftAmount, setGiftAmount] = useState('50');
  const [giftMinSpend, setGiftMinSpend] = useState('0');
  const [giftMaxClaims, setGiftMaxClaims] = useState('100');
  const [giftValidDays, setGiftValidDays] = useState('30');
  const [giftBusy, setGiftBusy] = useState(false);

  // Site & payment config form state
  const [configDraft, setConfigDraft] = useState<SiteConfig>(liveSiteConfig);
  const [configDirty, setConfigDirty] = useState(false);
  const [configSaving, setConfigSaving] = useState(false);
  const [fullHtmlText, setFullHtmlText] = useState<string | null>(null);
  const [htmlLoading, setHtmlLoading] = useState(false);
  const [htmlLoadError, setHtmlLoadError] = useState<string | null>(null);
  const [htmlCopied, setHtmlCopied] = useState(false);
  const [showHtmlBox, setShowHtmlBox] = useState(false);
  const htmlTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const showToast = useCallback((ok: boolean, msg: string) => {
    setToast({ ok, msg });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!configDirty) {
      setConfigDraft(liveSiteConfig);
    }
  }, [configDirty, liveSiteConfig]);

  // Live 1s clock for online threshold & Win Go countdown
  useEffect(() => {
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Preload single-file HTML when Settings tab opens so Copy/Download work synchronously on click
  useEffect(() => {
    if (activeTab !== 'settings' || fullHtmlText !== null || htmlLoading) return;
    let cancelled = false;
    setHtmlLoading(true);
    setHtmlLoadError(null);
    fetch('/api/single-html')
      .then(async (res) => {
        if (!res.ok) throw new Error('Single HTML export is only available from the live server.');
        return res.text();
      })
      .then((text) => {
        if (!cancelled) {
          setFullHtmlText(text);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setHtmlLoadError(
            err instanceof Error ? err.message : 'Could not load full HTML export.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setHtmlLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, fullHtmlText, htmlLoading]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  // Verify stored Express Admin token if present
  useEffect(() => {
    if (!expressAdminToken) {
      setExpressAdminEmail(null);
      return;
    }
    let cancelled = false;
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${expressAdminToken}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Invalid');
        return (await res.json()) as { user?: { email?: string | null } };
      })
      .then((data) => {
        if (cancelled) return;
        const email = data.user?.email?.toLowerCase() || null;
        if (email === ADMIN_EMAIL) {
          setExpressAdminEmail(email);
        } else {
          localStorage.removeItem(EXPRESS_ADMIN_TOKEN_KEY);
          setExpressAdminToken(null);
          setExpressAdminEmail(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem(EXPRESS_ADMIN_TOKEN_KEY);
          setExpressAdminToken(null);
          setExpressAdminEmail(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [expressAdminToken]);

  const isFirebaseAdmin =
    Boolean(fbUser) &&
    fbUser?.email?.toLowerCase() === ADMIN_EMAIL &&
    fbUser.emailVerified === true;
  const isExpressAdmin = Boolean(expressAdminToken) && expressAdminEmail === ADMIN_EMAIL;
  const isAuthorizedAdmin = isFirebaseAdmin || isExpressAdmin;
  const primaryAdminMode: 'firebase' | 'express' = isFirebaseAdmin ? 'firebase' : 'express';

  // Fetch Express admin overview & refresh Firestore users
  const refreshAllData = useCallback(async () => {
    if (!isAuthorizedAdmin) return;
    setRefreshingData(true);
    try {
      const tasks: Promise<void>[] = [];
      if (isFirebaseAdmin) {
        tasks.push(
          fetchAdminFirestoreUsers()
            .then((list) => setFsUsers(list))
            .catch(() => undefined)
        );
      }
      tasks.push(
        fetchExpressAdminOverview(expressAdminToken).then((ov) => {
          if (!ov) return;
          setExUsers(ov.users);
          setExDeposits(ov.deposits);
          setExWithdrawals(ov.withdrawals);
          setExGiftCodes(ov.giftCodes);
          setExPresence(ov.presence);
          setExWingoBets(ov.wingoBets);
          setExPendingOverrides(ov.pendingOverrides);
          setExPeriodBets(ov.periodBets);
        })
      );
      await Promise.all(tasks);
    } finally {
      setRefreshingData(false);
    }
  }, [expressAdminToken, isAuthorizedAdmin, isFirebaseAdmin]);

  // Attach real-time Firestore admin subscriptions when signed in as verified Firebase admin
  useEffect(() => {
    if (!isFirebaseAdmin) return;

    const handleErr = (err: Error) => {
      showToast(false, err.message.startsWith('{') ? 'Firestore permission check failed for admin view.' : err.message);
    };

    const unsubs = [
      subscribeAdminDeposits(setFsDeposits, handleErr),
      subscribeAdminWithdrawals(setFsWithdrawals, handleErr),
      subscribeAdminPresence(setFsPresence, handleErr),
      subscribeAdminWingoLiveBets(setFsWingoBets, handleErr),
      subscribeAdminWingoOverrides(setFsWingoOverrides, handleErr),
      subscribeAdminGiftCodes(setFsGiftCodes, handleErr),
    ];

    void refreshAllData();
    const timer = window.setInterval(() => void refreshAllData(), 15000);

    return () => {
      for (const u of unsubs) u();
      window.clearInterval(timer);
    };
  }, [isFirebaseAdmin, refreshAllData, showToast]);

  // Hydrate historical Firestore withdrawals missing embedded accountNumber from user payoutAccounts
  useEffect(() => {
    if (!isFirebaseAdmin || fsWithdrawals.length === 0) return;
    let cancelled = false;
    void resolveMissingFirestoreWithdrawalAccounts(fsWithdrawals).then((resolved) => {
      if (cancelled || Object.keys(resolved).length === 0) return;
      setFsResolvedAccounts((prev) => ({ ...prev, ...resolved }));
    });
    return () => {
      cancelled = true;
    };
  }, [fsWithdrawals, isFirebaseAdmin]);

  // Express-only polling if logged in via Express Admin token without Firebase
  useEffect(() => {
    if (!isExpressAdmin || isFirebaseAdmin) return;
    void refreshAllData();
    const timer = window.setInterval(() => void refreshAllData(), 10000);
    return () => window.clearInterval(timer);
  }, [isExpressAdmin, isFirebaseAdmin, refreshAllData]);

  // Live Win Go server state polling for countdown & active period (falls back to client engine on static host)
  const loadWingoState = useCallback(async (mode: WingoMode) => {
    let data: WingoStateResponse | null = null;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`/api/wingo/state?mode=${mode}&page=1`, {
        signal: controller.signal,
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        data = (await res.json()) as WingoStateResponse;
      }
    } catch {
      // fall back to client/Firestore engine
    } finally {
      window.clearTimeout(timeoutId);
    }
    if (!data) {
      data = await buildClientWingoState(mode, 1);
    }
    setWingoState(data);
  }, []);

  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    void loadWingoState(wingoMode);
    const timer = window.setInterval(() => void loadWingoState(wingoMode), 2500);
    return () => window.clearInterval(timer);
  }, [isAuthorizedAdmin, loadWingoState, wingoMode]);

  // Merged datasets across Firestore + Express
  const allUsers = useMemo(() => {
    const seen = new Set<string>();
    const combined: AdminUserRecord[] = [];
    for (const u of [...fsUsers, ...exUsers]) {
      const key = `${u.source}:${u.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(u);
      }
    }
    return combined.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [exUsers, fsUsers]);

  const userLookupById = useMemo(() => {
    const map = new Map<string, AdminUserRecord>();
    for (const u of allUsers) {
      map.set(u.id, u);
    }
    return map;
  }, [allUsers]);

  const allDeposits = useMemo(() => {
    const map = new Map<string, AdminDepositRecord>();
    for (const d of [...fsDeposits, ...exDeposits]) {
      if (!map.has(`${d.source}:${d.orderNumber}`)) {
        map.set(`${d.source}:${d.orderNumber}`, d);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [exDeposits, fsDeposits]);

  const allWithdrawals = useMemo(() => {
    const map = new Map<string, AdminWithdrawalRecord>();
    for (const w of [...fsWithdrawals, ...exWithdrawals]) {
      const key = `${w.source}:${w.orderNumber}`;
      if (!map.has(key)) {
        const hydratedNumber =
          w.accountNumber ||
          (w.source === 'firestore' ? fsResolvedAccounts[`${w.userId}:${w.accountId}`] : undefined);
        map.set(key, {
          ...w,
          ...(hydratedNumber ? { accountNumber: hydratedNumber } : {}),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [exWithdrawals, fsResolvedAccounts, fsWithdrawals]);

  const allGiftCodes = useMemo(() => {
    const map = new Map<string, AdminGiftCodeRecord>();
    for (const g of [...fsGiftCodes, ...exGiftCodes]) {
      if (!map.has(`${g.source}:${g.code}`)) {
        map.set(`${g.source}:${g.code}`, g);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [exGiftCodes, fsGiftCodes]);

  const allPresence = useMemo(() => {
    const map = new Map<string, AdminPresenceRecord>();
    for (const p of [...fsPresence, ...exPresence]) {
      const existing = map.get(p.userId);
      if (!existing || p.lastActiveAt > existing.lastActiveAt) {
        map.set(p.userId, p);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
  }, [exPresence, fsPresence]);

  const onlineMembers = useMemo(
    () =>
      allPresence.filter((p) => {
        if (!p.isOnline) return false;
        const ts = Date.parse(p.lastActiveAt);
        return Number.isFinite(ts) && nowTickMs - ts <= 90000;
      }),
    [allPresence, nowTickMs]
  );

  // Today's KPI aggregates
  const todayIsoDate = new Date(nowTickMs).toISOString().slice(0, 10);
  const kpis = useMemo(() => {
    const todayDeposits = allDeposits.filter((d) => d.createdAt.slice(0, 10) === todayIsoDate);
    const todayCompletedDeposits = todayDeposits.filter((d) => d.status === 'Complete');
    const pendingDeposits = allDeposits.filter(
      (d) => d.status === 'Submitted' || d.status === 'Pending'
    );

    const todayWithdraws = allWithdrawals.filter((w) => w.createdAt.slice(0, 10) === todayIsoDate);
    const todayCompletedWithdraws = todayWithdraws.filter((w) => w.status === 'Complete');
    const pendingWithdraws = allWithdrawals.filter((w) => w.status === 'Processing');

    const totalMemberBalance = allUsers.reduce((acc, u) => acc + (Number(u.balance) || 0), 0);

    return {
      onlineCount: onlineMembers.length,
      todayDepositTotal: todayCompletedDeposits.reduce((acc, d) => acc + d.amount, 0),
      todayDepositSubmittedTotal: todayDeposits.reduce((acc, d) => acc + d.amount, 0),
      todayDepositCount: todayCompletedDeposits.length,
      todayDepositAllCount: todayDeposits.length,
      pendingDepositCount: pendingDeposits.length,
      todayWithdrawTotal: todayCompletedWithdraws.reduce((acc, w) => acc + w.amount, 0),
      todayWithdrawRequestedTotal: todayWithdraws.reduce((acc, w) => acc + w.amount, 0),
      todayWithdrawCount: todayCompletedWithdraws.length,
      pendingWithdrawCount: pendingWithdraws.length,
      totalUsers: allUsers.length,
      totalMemberBalance,
    };
  }, [allDeposits, allUsers, allWithdrawals, onlineMembers.length, todayIsoDate]);

  // Active Win Go period & live stake aggregations
  const wingoRemainingSec = useMemo(() => {
    if (!wingoState) return 0;
    return Math.max(0, Math.ceil((wingoState.currentPeriod.endTimeMs - nowTickMs) / 1000));
  }, [nowTickMs, wingoState]);

  const activePeriodNumber = wingoState?.currentPeriod.periodNumber || '';
  const activePeriodKey = `${wingoMode}:${activePeriodNumber}`;
  const activeOverrideId = `${wingoMode}_${activePeriodNumber}`;

  const activeOverrideNumber = useMemo(() => {
    const fsOv = fsWingoOverrides.find((o) => o.overrideId === activeOverrideId);
    if (fsOv) return fsOv.number;
    const exOv = exPendingOverrides[activePeriodKey];
    return typeof exOv === 'number' ? exOv : null;
  }, [activeOverrideId, activePeriodKey, exPendingOverrides, fsWingoOverrides]);

  const activePeriodBets = useMemo(() => {
    if (!activePeriodNumber) return [];
    const seen = new Set<string>();
    const list: AdminWingoLiveBetRecord[] = [];
    for (const b of [...fsWingoBets, ...exWingoBets]) {
      if (b.mode !== wingoMode || b.periodNumber !== activePeriodNumber) continue;
      if (seen.has(b.betId)) continue;
      seen.add(b.betId);
      list.push(b);
    }
    const storeBets = exPeriodBets[activePeriodKey] || [];
    for (const sb of storeBets) {
      if (seen.has(sb.betId)) continue;
      seen.add(sb.betId);
      list.push({
        betDocId: `${sb.userId}_${sb.betId}`,
        betId: sb.betId,
        ownerAuthUid: sb.userId,
        memberUid: userLookupById.get(sb.userId)?.uid || 'Member',
        mode: wingoMode,
        periodNumber: activePeriodNumber,
        betType: (sb.betType === 'color' || sb.betType === 'number' || sb.betType === 'size'
          ? sb.betType
          : 'size'),
        betValue: sb.betValue,
        amount: Number(sb.amount) || 0,
        status: 'Pending',
        resultNumber: -1,
        payout: 0,
        createdAt: new Date().toISOString(),
        source: 'express',
      });
    }
    return list;
  }, [activePeriodKey, activePeriodNumber, exPeriodBets, exWingoBets, fsWingoBets, userLookupById, wingoMode]);

  const activeStakeSummary = useMemo(() => {
    const options: Record<string, { amount: number; count: number }> = {
      Big: { amount: 0, count: 0 },
      Small: { amount: 0, count: 0 },
      Green: { amount: 0, count: 0 },
      Violet: { amount: 0, count: 0 },
      Red: { amount: 0, count: 0 },
    };
    for (let d = 0; d <= 9; d += 1) {
      options[String(d)] = { amount: 0, count: 0 };
    }
    let totalStake = 0;
    for (const b of activePeriodBets) {
      totalStake += b.amount;
      if (!options[b.betValue]) options[b.betValue] = { amount: 0, count: 0 };
      options[b.betValue].amount += b.amount;
      options[b.betValue].count += 1;
    }
    return { options, totalStake };
  }, [activePeriodBets]);

  // Filtered lists
  const filteredDeposits = useMemo(() => {
    const q = depositSearch.trim().toLowerCase();
    return allDeposits.filter((d) => {
      if (depositFilter === 'pending' && d.status !== 'Pending' && d.status !== 'Submitted') return false;
      if (depositFilter === 'Complete' && d.status !== 'Complete') return false;
      if (depositFilter === 'Failed' && d.status !== 'Failed') return false;
      if (!q) return true;
      const member = userLookupById.get(d.userId);
      return (
        d.orderNumber.toLowerCase().includes(q) ||
        (d.trxId || '').toLowerCase().includes(q) ||
        d.userId.toLowerCase().includes(q) ||
        (member?.uid || '').toLowerCase().includes(q) ||
        (member?.phone || '').toLowerCase().includes(q)
      );
    });
  }, [allDeposits, depositFilter, depositSearch, userLookupById]);

  const filteredWithdrawals = useMemo(() => {
    const q = withdrawSearch.trim().toLowerCase();
    return allWithdrawals.filter((w) => {
      if (withdrawFilter !== 'all' && w.status !== withdrawFilter) return false;
      if (!q) return true;
      const member = userLookupById.get(w.userId);
      return (
        w.orderNumber.toLowerCase().includes(q) ||
        w.fullName.toLowerCase().includes(q) ||
        (w.accountNumber || '').toLowerCase().includes(q) ||
        w.maskedAccount.toLowerCase().includes(q) ||
        (member?.uid || '').toLowerCase().includes(q)
      );
    });
  }, [allWithdrawals, userLookupById, withdrawFilter, withdrawSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return allUsers;
    return allUsers.filter(
      (u) =>
        u.uid.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.personalInviteCode.toLowerCase().includes(q)
    );
  }, [allUsers, userSearch]);

  // Handlers
  const handleCopy = (text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedText(text);
    window.setTimeout(() => setCopiedText(null), 1400);
  };

  const handleGoogleAdminSignIn = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (googleBusy) return;
    setAuthError(null);
    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setAuthError('Please enter your Admin Gmail address.');
      return;
    }
    if (cleanEmail !== ADMIN_EMAIL) {
      setAuthError(`Only ${ADMIN_EMAIL} is authorized for Admin Panel access.`);
      return;
    }
    setGoogleBusy(true);
    try {
      googleProvider.setCustomParameters({ login_hint: cleanEmail });
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.email?.toLowerCase() !== ADMIN_EMAIL) {
        await signOut(auth);
        setAuthError(
          `Signed in as ${cred.user.email || 'unknown'}. Only authorized administrator (${ADMIN_EMAIL}) can access this panel.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        setAuthError('Browser popup blocked. Please allow popups or open the Admin link directly in Chrome.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('This domain is not authorized in Firebase Auth → Settings → Authorized domains.');
      } else if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Google verification failed. Open the Admin link in Chrome and try again.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleAdminSignOut = async () => {
    localStorage.removeItem(EXPRESS_ADMIN_TOKEN_KEY);
    setExpressAdminToken(null);
    setExpressAdminEmail(null);
    if (auth.currentUser) {
      await signOut(auth).catch(() => undefined);
    }
  };

  const handleDepositDecision = async (order: AdminDepositRecord, decision: 'Complete' | 'Failed') => {
    setBusyOrderId(order.orderNumber);
    try {
      await decideAdminDeposit(order, decision, depositNotes[order.orderNumber] || '', expressAdminToken);
      showToast(
        true,
        decision === 'Complete'
          ? `Deposit ${order.orderNumber} accepted & ${formatMoney(order.amount)} added to wallet.`
          : `Deposit ${order.orderNumber} marked Failed.`
      );
      await refreshAllData();
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Failed to update deposit.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleWithdrawalDecision = async (order: AdminWithdrawalRecord, decision: 'Complete' | 'Failed') => {
    setBusyOrderId(order.orderNumber);
    try {
      await decideAdminWithdrawal(order, decision, withdrawNotes[order.orderNumber] || '', expressAdminToken);
      showToast(
        true,
        decision === 'Complete'
          ? `Withdrawal ${order.orderNumber} approved (${formatMoney(order.amount)}).`
          : `Withdrawal ${order.orderNumber} rejected & ${formatMoney(order.amount)} refunded.`
      );
      await refreshAllData();
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Failed to update withdrawal.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSaveConfig = async (overrideDraft?: SiteConfig) => {
    const payload = overrideDraft || configDraft;
    setConfigSaving(true);
    try {
      const saved = await saveAdminSiteConfig(payload, primaryAdminMode, expressAdminToken);
      setConfigDraft(saved);
      setConfigDirty(false);
      showToast(true, 'Platform settings saved & synced live.');
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setConfigSaving(false);
    }
  };

  const handleToggleMaintenanceQuick = async () => {
    const nextConfig: SiteConfig = {
      ...configDraft,
      maintenanceMode: !liveSiteConfig.maintenanceMode,
    };
    await handleSaveConfig(nextConfig);
  };

  const handleToggleAutoDepositQuick = async () => {
    const nextEnabled = !liveSiteConfig.autoDepositEnabled;
    const nextConfig: SiteConfig = {
      ...liveSiteConfig,
      ...configDraft,
      autoDepositEnabled: nextEnabled,
    };
    await handleSaveConfig(nextConfig);
  };

  const handleCopyFullHtml = () => {
    if (!fullHtmlText) {
      showToast(false, htmlLoadError || 'HTML is still loading, please wait a moment.');
      return;
    }

    let copiedOk = false;
    if (htmlTextareaRef.current) {
      try {
        htmlTextareaRef.current.focus();
        htmlTextareaRef.current.select();
        htmlTextareaRef.current.setSelectionRange(0, fullHtmlText.length);
        copiedOk = document.execCommand('copy');
      } catch {
        copiedOk = false;
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(fullHtmlText)
        .then(() => {
          setHtmlCopied(true);
          showToast(true, 'Full single-file HTML code copied!');
          window.setTimeout(() => setHtmlCopied(false), 2500);
        })
        .catch(() => {
          if (copiedOk) {
            setHtmlCopied(true);
            showToast(true, 'Full single-file HTML code copied!');
            window.setTimeout(() => setHtmlCopied(false), 2500);
          } else {
            setShowHtmlBox(true);
            showToast(false, 'Tap inside the HTML box below and choose Select All -> Copy.');
          }
        });
      return;
    }

    if (copiedOk) {
      setHtmlCopied(true);
      showToast(true, 'Full single-file HTML code copied!');
      window.setTimeout(() => setHtmlCopied(false), 2500);
    } else {
      setShowHtmlBox(true);
      showToast(false, 'Tap inside the HTML box below and choose Select All -> Copy.');
    }
  };

  const handleDownloadFullHtml = () => {
    if (!fullHtmlText) {
      window.location.href = '/download/index.html';
      return;
    }
    const blob = new Blob([fullHtmlText], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = 'index.html';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  };

  const handleSetWingoOverride = async (num: number) => {
    if (!wingoState || wingoOverrideBusy) return;
    setWingoOverrideBusy(true);
    try {
      await setAdminWingoOverride(
        {
          mode: wingoMode,
          periodNumber: wingoState.currentPeriod.periodNumber,
          number: num,
          endTimeMs: wingoState.currentPeriod.endTimeMs,
        },
        primaryAdminMode,
        expressAdminToken
      );
      await refreshAllData();
      showToast(true, `Locked outcome #${num} for ${wingoMode} period ${wingoState.currentPeriod.periodNumber}.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Could not set override.');
    } finally {
      setWingoOverrideBusy(false);
    }
  };

  const handleClearWingoOverride = async () => {
    if (!wingoState || wingoOverrideBusy) return;
    setWingoOverrideBusy(true);
    try {
      await clearAdminWingoOverride(
        wingoMode,
        wingoState.currentPeriod.periodNumber,
        primaryAdminMode,
        expressAdminToken
      );
      await refreshAllData();
      showToast(true, 'Manual Win Go override cleared (using configured Win Rate %).');
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Could not clear override.');
    } finally {
      setWingoOverrideBusy(false);
    }
  };

  const handleBalanceModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || userActionBusy) return;
    const rawNum = Number(balAmount);
    const parsedNeed = balNeedToBet.trim() === '' ? undefined : Number(balNeedToBet);
    if ((balAmount.trim() !== '' && !Number.isFinite(rawNum)) || (parsedNeed !== undefined && !Number.isFinite(parsedNeed))) {
      showToast(false, 'Please enter valid numbers.');
      return;
    }
    setUserActionBusy(true);
    try {
      const input: { delta?: number; setBalance?: number; needToBet?: number } = {};
      if (balAmount.trim() !== '') {
        if (balMode === 'add') input.delta = Math.abs(rawNum);
        else if (balMode === 'deduct') input.delta = -Math.abs(rawNum);
        else input.setBalance = rawNum;
      }
      if (parsedNeed !== undefined) input.needToBet = parsedNeed;
      const nextBal = await adjustAdminUserBalance(editingUser, input, expressAdminToken);
      setEditingUser(null);
      await refreshAllData();
      showToast(true, `Updated UID ${editingUser.uid} balance to ${formatMoney(nextBal)}.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Balance adjustment failed.');
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleToggleBan = async (user: AdminUserRecord) => {
    try {
      await toggleAdminUserBan(user, !user.isBanned, expressAdminToken);
      await refreshAllData();
      showToast(true, `UID ${user.uid} is now ${!user.isBanned ? 'Suspended' : 'Active'}.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Failed to change account status.');
    }
  };

  const handleCreateGiftCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (giftBusy) return;
    setGiftBusy(true);
    try {
      const created = await createAdminGiftCode(
        {
          code: giftCodeInput,
          type: giftType,
          amount: Number(giftAmount),
          minSpend: Number(giftMinSpend || 0),
          maxClaims: Number(giftMaxClaims || 100),
          validDays: Number(giftValidDays || 30),
        },
        primaryAdminMode,
        expressAdminToken
      );
      setGiftCodeInput('');
      await refreshAllData();
      showToast(true, `Gift code "${created.code}" created (${formatMoney(created.amount)}).`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Could not create gift code.');
    } finally {
      setGiftBusy(false);
    }
  };

  const handleToggleGift = async (gift: AdminGiftCodeRecord) => {
    try {
      await toggleAdminGiftCode(gift, !gift.isActive, expressAdminToken);
      await refreshAllData();
      showToast(true, `Gift code ${gift.code} ${!gift.isActive ? 'activated' : 'paused'}.`);
    } catch (err) {
      showToast(false, err instanceof Error ? err.message : 'Could not update gift code.');
    }
  };

  const generateRandomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'ZYRO';
    for (let i = 0; i < 6; i += 1) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    setGiftCodeInput(out);
  };

  // Auth loading state
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F4F6FB] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <ZyroLogo variant="brand" size="lg" />
          <p className="text-xs text-slate-500">Verifying Admin session...</p>
        </div>
      </div>
    );
  }

  // Admin Login Gate
  if (!isAuthorizedAdmin) {
    const signedInNonAdmin =
      fbUser && (fbUser.email?.toLowerCase() !== ADMIN_EMAIL || !fbUser.emailVerified);

    return (
      <div className="min-h-screen bg-[#F4F6FB] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-900">ZYRO BET Admin Console</h1>
                <p className="text-xs text-slate-500">Authorized Operator Portal</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToSite}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
            >
              User App
            </button>
          </div>

          {signedInNonAdmin && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-2">
              <p className="font-semibold">
                Currently signed in as: {fbUser?.email || 'Phone Member'}
                {fbUser?.email?.toLowerCase() === ADMIN_EMAIL && !fbUser.emailVerified
                  ? ' (Email unverified — Google sign-in required for Firestore Admin rules)'
                  : ''}
              </p>
              <button
                type="button"
                onClick={handleAdminSignOut}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
              >
                Sign out current account
              </button>
            </div>
          )}

          {authError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleGoogleAdminSignIn} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin Gmail (পাসওয়ার্ড ছাড়াই অ্যাডমিন চালু করুন)
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder={ADMIN_EMAIL}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={googleBusy}
              className="w-full h-11 rounded-xl border border-slate-200 bg-slate-900 text-white font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              <span>{googleBusy ? 'Verifying Gmail...' : 'Verify Gmail & Open Admin Panel'}</span>
            </button>

            <p className="text-[11px] text-slate-500 text-center leading-relaxed">
              কোনো পাসওয়ার্ড লাগবে না — আপনার অনুমোদিত অ্যাডমিন Gmail দিয়ে Google ভেরিফিকেশন সম্পন্ন করলেই অ্যাডমিন প্যানেল চালু হবে।
            </p>
          </form>

          {onOpenAdminAppDownload && (
            <button
              type="button"
              onClick={onOpenAdminAppDownload}
              className="w-full h-10 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 font-semibold text-xs flex items-center justify-center gap-2 hover:bg-amber-100 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Admin App ডাউনলোড ও ইনস্টল করুন</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'deposits',
      label: 'Deposits',
      icon: ArrowDownToLine,
      badge: kpis.pendingDepositCount > 0 ? kpis.pendingDepositCount : undefined,
    },
    {
      id: 'withdrawals',
      label: 'Withdrawals',
      icon: ArrowUpFromLine,
      badge: kpis.pendingWithdrawCount > 0 ? kpis.pendingWithdrawCount : undefined,
    },
    { id: 'wingo', label: 'Win Go Control', icon: Trophy },
    { id: 'users', label: 'Users & Wallet', icon: Users },
    { id: 'gifts', label: 'Gift Codes', icon: Gift },
    { id: 'settings', label: 'Site & Payment', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6FB] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center font-bold text-sm">
              Z
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 leading-tight">ZYRO ADMIN</div>
              <div className="text-[11px] text-slate-500">Control Center</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full h-10 px-3 rounded-lg flex items-center justify-between text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums ${
                      active ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div className="font-semibold text-slate-800 truncate">{ADMIN_EMAIL}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Site Status:{' '}
              <span className={liveSiteConfig.maintenanceMode ? 'text-red-600 font-semibold' : 'text-emerald-600 font-semibold'}>
                {liveSiteConfig.maintenanceMode ? 'CLOSED' : 'OPEN'}
              </span>
            </div>
          </div>
          {onOpenAdminAppDownload && (
            <button
              type="button"
              onClick={onOpenAdminAppDownload}
              className="w-full h-9 rounded-lg border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-900 hover:bg-amber-100 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Admin App</span>
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onBackToSite}
              className="h-9 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              User App
            </button>
            <button
              type="button"
              onClick={handleAdminSignOut}
              className="h-9 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-sm text-slate-900">ZYRO ADMIN</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-10 px-3 rounded-lg flex items-center justify-between text-sm font-medium cursor-pointer ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onBackToSite}
                className="h-9 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                User App
              </button>
              <button
                type="button"
                onClick={handleAdminSignOut}
                className="h-9 rounded-lg border border-red-200 text-xs font-semibold text-red-600 cursor-pointer"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h2>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Real-time control across User App, Win Go engine, Deposits &amp; Payouts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleMaintenanceQuick}
              disabled={configSaving}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                liveSiteConfig.maintenanceMode
                  ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{liveSiteConfig.maintenanceMode ? 'Site Closed (Click to Open)' : 'Site Live'}</span>
            </button>

            <button
              type="button"
              onClick={() => void refreshAllData()}
              disabled={refreshingData}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        {/* Mobile Quick Tab Bar */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="px-1.5 rounded bg-amber-400 text-slate-950 text-[10px] font-bold">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Toast Feedback */}
        {toast && (
          <div className="px-4 lg:px-6 pt-4">
            <div
              role="status"
              className={`rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-3 ${
                toast.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{toast.msg}</span>
              </span>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="p-4 lg:p-6 space-y-6 flex-1">
          {/* ============================================================== */}
          {/* TAB 1: OVERVIEW                                                */}
          {/* ============================================================== */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Maintenance Control Card */}
              <div
                className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  liveSiteConfig.maintenanceMode
                    ? 'bg-red-50 border-red-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      liveSiteConfig.maintenanceMode
                        ? 'bg-red-600 text-white'
                        : 'bg-emerald-50 border border-emerald-200 text-emerald-600'
                    }`}
                  >
                    <Power className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {liveSiteConfig.maintenanceMode
                        ? 'সাইট এখন বন্ধ আছে (Maintenance Mode ON)'
                        : 'সাইট সম্পূর্ণ চালু আছে (Site Active)'}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {liveSiteConfig.maintenanceMode
                        ? 'User App is currently locked for all members. Only Admin Panel remains open.'
                        : 'All members can deposit, withdraw, play Win Go, and redeem gifts normally.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleMaintenanceQuick}
                  disabled={configSaving}
                  className={`h-10 px-4 rounded-lg font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                    liveSiteConfig.maintenanceMode
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-red-600 text-white hover:bg-red-700'
                  }`}
                >
                  {liveSiteConfig.maintenanceMode ? 'Reopen User Site' : 'Close Site Now'}
                </button>
              </div>

              {/* 6 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Active Online Users</span>
                    <Activity className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                    {kpis.onlineCount}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Live heartbeat within last 90 seconds
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Today&apos;s Accepted Deposits</span>
                    <ArrowDownToLine className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                    {formatMoney(kpis.todayDepositTotal)}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {kpis.todayDepositCount} accepted ({formatMoney(kpis.todayDepositSubmittedTotal)} submitted today)
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Today&apos;s Approved Withdrawals</span>
                    <ArrowUpFromLine className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                    {formatMoney(kpis.todayWithdrawTotal)}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {kpis.todayWithdrawCount} paid ({formatMoney(kpis.todayWithdrawRequestedTotal)} requested today)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDepositFilter('pending');
                    setActiveTab('deposits');
                  }}
                  className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-amber-400 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Pending Deposit Orders</span>
                    <Clock className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-amber-600 tabular-nums">
                    {kpis.pendingDepositCount}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Click to verify TrxID &amp; credit wallet</p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setWithdrawFilter('Processing');
                    setActiveTab('withdrawals');
                  }}
                  className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-blue-400 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Pending Withdrawals</span>
                    <Wallet className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-blue-600 tabular-nums">
                    {kpis.pendingWithdrawCount}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Click to approve or refund requests</p>
                </button>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Total Registered Members</span>
                    <Users className="w-4 h-4 text-slate-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                    {kpis.totalUsers}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    Total Wallet Liability: {formatMoney(kpis.totalMemberBalance)}
                  </p>
                </div>
              </div>

              {/* Active Users & Active Win Go Snapshot */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Live Online Members</h3>
                      <p className="text-xs text-slate-500">
                        Currently active users and which screen they are viewing
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md tabular-nums">
                      {onlineMembers.length} Online
                    </span>
                  </div>
                  {onlineMembers.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No members currently online in the last 90 seconds.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                            <th className="py-2.5 px-4 font-semibold">Member UID</th>
                            <th className="py-2.5 px-4 font-semibold">User</th>
                            <th className="py-2.5 px-4 font-semibold">Current Screen</th>
                            <th className="py-2.5 px-4 font-semibold text-right">Seen</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {onlineMembers.map((p) => {
                            const secAgo = Math.max(
                              0,
                              Math.floor((nowTickMs - Date.parse(p.lastActiveAt)) / 1000)
                            );
                            return (
                              <tr key={p.userId} className="hover:bg-slate-50">
                                <td className="py-2.5 px-4 font-semibold text-slate-900 tabular-nums">
                                  {p.uid}
                                </td>
                                <td className="py-2.5 px-4 text-slate-700">{p.displayName}</td>
                                <td className="py-2.5 px-4 uppercase font-semibold text-blue-700">
                                  {p.currentScreen}
                                </td>
                                <td className="py-2.5 px-4 text-right text-slate-500 tabular-nums">
                                  {secAgo}s ago
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Live Win Go Pulse Card */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Win Go ({wingoMode}) Current Round Pulse
                      </h3>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Period: {activePeriodNumber || 'Loading...'} · Timer: {wingoRemainingSec}s
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('wingo')}
                      className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Open Win Go Control
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {(['Big', 'Small', 'Green', 'Red', 'Violet'] as const).map((opt) => {
                      const entry = activeStakeSummary.options[opt] || { amount: 0, count: 0 };
                      return (
                        <div key={opt} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                          <div className="text-[11px] font-semibold text-slate-500">{opt}</div>
                          <div className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
                            {formatMoney(entry.amount)}
                          </div>
                          <div className="text-[10px] text-slate-500 tabular-nums">
                            {entry.count} bets
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-xs text-slate-600 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span>
                      Win Rate Target: <strong className="tabular-nums">{liveSiteConfig.wingoWinRate}%</strong>
                    </span>
                    <span>
                      Total Period Stake:{' '}
                      <strong className="tabular-nums">{formatMoney(activeStakeSummary.totalStake)}</strong>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: DEPOSITS MANAGEMENT                                     */}
          {/* ============================================================== */}
          {activeTab === 'deposits' && (
            <div className="space-y-4">
              {/* Auto-Deposit Instant Approval Switch */}
              <div
                className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  liveSiteConfig.autoDepositEnabled
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Auto-Deposit Mode (অটো ডিপোজিট সিস্টেম)
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                        liveSiteConfig.autoDepositEnabled
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                    >
                      {liveSiteConfig.autoDepositEnabled ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {liveSiteConfig.autoDepositEnabled
                      ? 'চালু আছে — ইউজাররা ডিপোজিটে গিয়ে যেকোনো TrxID বসালেই অ্যাডমিন অনুমোদন ছাড়াই সাথে সাথে অটো ডিপোজিট Complete হয়ে ব্যালেন্সে টাকা যোগ হবে।'
                      : 'বন্ধ আছে — ইউজার TrxID জমা দিলে Pending থাকবে এবং আপনি Accept করলে ব্যালেন্সে টাকা যোগ হবে।'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={configSaving}
                  onClick={() => void handleToggleAutoDepositQuick()}
                  className={`h-9 px-4 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-60 ${
                    liveSiteConfig.autoDepositEnabled
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {configSaving
                    ? 'Updating...'
                    : liveSiteConfig.autoDepositEnabled
                    ? 'Turn OFF Auto-Deposit'
                    : 'Turn ON Auto-Deposit'}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'pending', label: `Pending (${kpis.pendingDepositCount})` },
                      { id: 'all', label: `All (${allDeposits.length})` },
                      { id: 'Complete', label: 'Complete' },
                      { id: 'Failed', label: 'Failed' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDepositFilter(tab.id)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        depositFilter === tab.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full md:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={depositSearch}
                    onChange={(e) => setDepositSearch(e.target.value)}
                    placeholder="Search Order, TrxID, UID..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {filteredDeposits.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No deposit orders match this filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-3 px-4 font-semibold">Order &amp; Time</th>
                          <th className="py-3 px-4 font-semibold">Member</th>
                          <th className="py-3 px-4 font-semibold">Method / TrxID</th>
                          <th className="py-3 px-4 font-semibold text-right">Amount</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold">Decision</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredDeposits.map((order) => {
                          const member = userLookupById.get(order.userId);
                          const canDecide = order.status === 'Pending' || order.status === 'Submitted';
                          const isBusy = busyOrderId === order.orderNumber;
                          return (
                            <tr key={`${order.source}:${order.orderNumber}`} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 align-top">
                                <div className="font-mono font-semibold text-slate-900">
                                  {order.orderNumber}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {formatDateTime(order.createdAt)} · {order.source}
                                </div>
                              </td>
                              <td className="py-3 px-4 align-top">
                                <div className="font-semibold text-slate-900 tabular-nums">
                                  UID: {member?.uid || 'Unknown'}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {member?.displayName || order.userId.slice(0, 12)}
                                </div>
                              </td>
                              <td className="py-3 px-4 align-top">
                                <div className="font-semibold text-slate-800">
                                  {order.method} · <span className="text-slate-500 font-normal">{order.channel}</span>
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5">
                                  <span className="font-mono text-slate-900">
                                    {order.trxId || 'No TrxID yet'}
                                  </span>
                                  {order.trxId && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(order.trxId || '')}
                                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                      title="Copy TrxID"
                                    >
                                      {copiedText === order.trxId ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-4 align-top text-right font-bold text-slate-900 tabular-nums">
                                {formatMoney(order.amount)}
                              </td>
                              <td className="py-3 px-4 align-top">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded font-semibold text-[11px] border ${
                                    order.status === 'Complete'
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : order.status === 'Failed'
                                      ? 'bg-red-50 border-red-200 text-red-700'
                                      : 'bg-amber-50 border-amber-200 text-amber-800'
                                  }`}
                                >
                                  {order.status}
                                </span>
                                {order.adminNote && (
                                  <div className="text-[11px] text-slate-500 mt-1 max-w-[160px] truncate">
                                    {order.adminNote}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 align-top">
                                {canDecide ? (
                                  <div className="space-y-1.5 min-w-[200px]">
                                    <input
                                      type="text"
                                      value={depositNotes[order.orderNumber] || ''}
                                      onChange={(e) =>
                                        setDepositNotes((prev) => ({
                                          ...prev,
                                          [order.orderNumber]: e.target.value,
                                        }))
                                      }
                                      placeholder="Optional note..."
                                      className="w-full h-7 px-2 rounded border border-slate-200 text-[11px] bg-white"
                                    />
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleDepositDecision(order, 'Complete')}
                                        className="flex-1 h-7 px-2.5 rounded bg-emerald-600 text-white font-semibold text-[11px] hover:bg-emerald-700 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center justify-center gap-1"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Accept</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleDepositDecision(order, 'Failed')}
                                        className="flex-1 h-7 px-2.5 rounded bg-red-600 text-white font-semibold text-[11px] hover:bg-red-700 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center justify-center gap-1"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>Reject</span>
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Finalized</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: WITHDRAWALS MANAGEMENT                                  */}
          {/* ============================================================== */}
          {activeTab === 'withdrawals' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'Processing', label: `Processing (${kpis.pendingWithdrawCount})` },
                      { id: 'all', label: `All (${allWithdrawals.length})` },
                      { id: 'Complete', label: 'Complete' },
                      { id: 'Failed', label: 'Failed / Refunded' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setWithdrawFilter(tab.id)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        withdrawFilter === tab.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full md:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={withdrawSearch}
                    onChange={(e) => setWithdrawSearch(e.target.value)}
                    placeholder="Search Order, Account, UID..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {filteredWithdrawals.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No withdrawal orders match this filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-3 px-4 font-semibold">Order &amp; Time</th>
                          <th className="py-3 px-4 font-semibold">Member</th>
                          <th className="py-3 px-4 font-semibold">Payout Details</th>
                          <th className="py-3 px-4 font-semibold text-right">Amount</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold">Decision</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredWithdrawals.map((order) => {
                          const member = userLookupById.get(order.userId);
                          const canDecide = order.status === 'Processing';
                          const isBusy = busyOrderId === order.orderNumber;
                          return (
                            <tr key={`${order.source}:${order.orderNumber}`} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 align-top">
                                <div className="font-mono font-semibold text-slate-900">
                                  {order.orderNumber}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {formatDateTime(order.createdAt)} · {order.source}
                                </div>
                              </td>
                              <td className="py-3 px-4 align-top">
                                <div className="font-semibold text-slate-900 tabular-nums">
                                  UID: {member?.uid || 'Unknown'}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {member?.displayName || order.userId.slice(0, 12)}
                                </div>
                              </td>
                              <td className="py-3 px-4 align-top">
                                <div className="font-semibold text-slate-800">{order.channel}</div>
                                <div className="text-[11px] text-slate-600">{order.fullName}</div>
                                {(() => {
                                  const fullNumber = order.accountNumber || order.maskedAccount;
                                  return (
                                    <div className="mt-1 flex items-center gap-1.5">
                                      <span className="font-mono font-semibold text-xs text-slate-900 select-all">
                                        {fullNumber}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCopy(fullNumber)}
                                        title="Copy payout number"
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer shrink-0"
                                      >
                                        {copiedText === fullNumber ? (
                                          <>
                                            <Check className="w-3 h-3 text-emerald-600" />
                                            <span className="text-emerald-700">Copied</span>
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="w-3 h-3" />
                                            <span>Copy</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="py-3 px-4 align-top text-right font-bold text-slate-900 tabular-nums">
                                {formatMoney(order.amount)}
                              </td>
                              <td className="py-3 px-4 align-top">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded font-semibold text-[11px] border ${
                                    order.status === 'Complete'
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : order.status === 'Failed'
                                      ? 'bg-red-50 border-red-200 text-red-700'
                                      : 'bg-blue-50 border-blue-200 text-blue-700'
                                  }`}
                                >
                                  {order.status}
                                </span>
                                {order.adminNote && (
                                  <div className="text-[11px] text-slate-500 mt-1 max-w-[160px] truncate">
                                    {order.adminNote}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 align-top">
                                {canDecide ? (
                                  <div className="space-y-1.5 min-w-[205px]">
                                    <input
                                      type="text"
                                      value={withdrawNotes[order.orderNumber] || ''}
                                      onChange={(e) =>
                                        setWithdrawNotes((prev) => ({
                                          ...prev,
                                          [order.orderNumber]: e.target.value,
                                        }))
                                      }
                                      placeholder="Optional payout note..."
                                      className="w-full h-7 px-2 rounded border border-slate-200 text-[11px] bg-white"
                                    />
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleWithdrawalDecision(order, 'Complete')}
                                        className="flex-1 h-7 px-2.5 rounded bg-emerald-600 text-white font-semibold text-[11px] hover:bg-emerald-700 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center justify-center gap-1"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Approve</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleWithdrawalDecision(order, 'Failed')}
                                        className="flex-1 h-7 px-2.5 rounded bg-red-600 text-white font-semibold text-[11px] hover:bg-red-700 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center justify-center gap-1"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>Reject &amp; Refund</span>
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Finalized</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: WIN GO GAME CONTROL & LIVE BETTING                      */}
          {/* ============================================================== */}
          {activeTab === 'wingo' && (
            <div className="space-y-6">
              {/* Mode Switcher + Timer */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  {(['30s', '1m', '3m', '5m'] as WingoMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setWingoMode(m)}
                      className={`h-9 px-4 rounded-lg text-xs font-bold uppercase cursor-pointer whitespace-nowrap ${
                        wingoMode === m
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      WinGo {m}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div>
                    <span className="text-slate-500">Current Period: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {activePeriodNumber || '---'}
                    </span>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-mono font-bold tabular-nums">
                    00:{String(wingoRemainingSec).padStart(2, '0')}
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                      wingoRemainingSec <= 5
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}
                  >
                    {wingoRemainingSec <= 5 ? 'Settling / Locked' : 'Betting Open'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {/* Manual Result Override */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Manual Next Result Override (0–9)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Pick a winning number for Period {activePeriodNumber || '---'}. Applied the moment the timer ends.
                      </p>
                    </div>
                    {activeOverrideNumber !== null && (
                      <button
                        type="button"
                        disabled={wingoOverrideBusy}
                        onClick={handleClearWingoOverride}
                        className="h-8 px-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Clear (#{activeOverrideNumber})
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-5 gap-2.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
                      const st = WINGO_DIGIT_STYLE[num];
                      const selected = activeOverrideNumber === num;
                      const stakeInfo = activeStakeSummary.options[String(num)] || { amount: 0, count: 0 };
                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={!activePeriodNumber || wingoOverrideBusy}
                          onClick={() => void handleSetWingoOverride(num)}
                          className={`rounded-xl border p-2.5 text-center transition-all cursor-pointer ${
                            selected
                              ? 'border-slate-900 bg-slate-900 text-white ring-2 ring-amber-400'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-400'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 mx-auto rounded-full bg-gradient-to-br ${st.bg} text-white font-bold text-base flex items-center justify-center tabular-nums`}
                          >
                            {num}
                          </div>
                          <div className={`mt-1.5 text-[10px] font-semibold ${selected ? 'text-amber-300' : 'text-slate-600'}`}>
                            {st.badge} · {st.label.split(' ')[0]}
                          </div>
                          <div className={`text-[10px] tabular-nums ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                            {formatMoney(stakeInfo.amount)}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Engine Config Quick Save */}
                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">Win Go Engine Controls</span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfigDraft((prev) => ({ ...prev, wingoEnabled: !prev.wingoEnabled }));
                          setConfigDirty(true);
                        }}
                        className={`h-7 px-3 rounded-md text-xs font-semibold border cursor-pointer ${
                          configDraft.wingoEnabled
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-red-50 border-red-200 text-red-700'
                        }`}
                      >
                        {configDraft.wingoEnabled ? 'Game ON' : 'Game PAUSED'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Player Win Rate (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={configDraft.wingoWinRate}
                          onChange={(e) => {
                            setConfigDraft((prev) => ({
                              ...prev,
                              wingoWinRate: Number(e.target.value),
                            }));
                            setConfigDirty(true);
                          }}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Min Bet (৳)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={configDraft.wingoMinBet}
                          onChange={(e) => {
                            setConfigDraft((prev) => ({
                              ...prev,
                              wingoMinBet: Number(e.target.value),
                            }));
                            setConfigDirty(true);
                          }}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Max Bet (৳)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={configDraft.wingoMaxBet}
                          onChange={(e) => {
                            setConfigDraft((prev) => ({
                              ...prev,
                              wingoMaxBet: Number(e.target.value),
                            }));
                            setConfigDirty(true);
                          }}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={configSaving}
                      onClick={() => void handleSaveConfig()}
                      className="w-full h-9 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                    >
                      {configSaving ? 'Saving Win Go Config...' : 'Save Win Go Engine Settings'}
                    </button>
                  </div>
                </div>

                {/* Live Bet Breakdown & Ticket Feed */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Live Betting Exposure ({wingoMode})
                      </h3>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Total Staked: {formatMoney(activeStakeSummary.totalStake)} across {activePeriodBets.length} tickets
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-2">
                    {(['Big', 'Small', 'Green', 'Violet', 'Red'] as const).map((choice) => {
                      const stat = activeStakeSummary.options[choice] || { amount: 0, count: 0 };
                      return (
                        <div key={choice} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-center">
                          <div className="text-[11px] font-bold text-slate-700">{choice}</div>
                          <div className="mt-1 text-xs font-bold text-slate-900 tabular-nums">
                            {formatMoney(stat.amount)}
                          </div>
                          <div className="text-[10px] text-slate-500 tabular-nums">{stat.count} bets</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      Current Round Tickets
                    </div>
                    {activePeriodBets.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No bets placed yet for period {activePeriodNumber || '---'}.
                      </div>
                    ) : (
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                        {activePeriodBets.map((bet) => (
                          <div
                            key={bet.betId}
                            className="px-3 py-2 flex items-center justify-between text-xs"
                          >
                            <div>
                              <span className="font-semibold text-slate-900 tabular-nums">
                                UID {bet.memberUid}
                              </span>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span className="font-bold text-blue-700 uppercase">
                                {bet.betValue}
                              </span>
                              <span className="ml-1.5 text-[10px] text-slate-400">
                                ({bet.betType})
                              </span>
                            </div>
                            <div className="font-bold text-slate-900 tabular-nums">
                              {formatMoney(bet.amount)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 5: USERS & WALLET MANAGEMENT                               */}
          {/* ============================================================== */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Showing <strong className="text-slate-900 tabular-nums">{filteredUsers.length}</strong> of{' '}
                  <strong className="text-slate-900 tabular-nums">{allUsers.length}</strong> registered members
                </div>
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search UID, phone, email, invite code..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {filteredUsers.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No members match your search.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-3 px-4 font-semibold">Member UID</th>
                          <th className="py-3 px-4 font-semibold">Contact</th>
                          <th className="py-3 px-4 font-semibold text-right">Balance</th>
                          <th className="py-3 px-4 font-semibold text-right">Turnover Left</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredUsers.map((u) => (
                          <tr key={`${u.source}:${u.id}`} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900 tabular-nums">{u.uid}</div>
                              <div className="text-[11px] text-slate-500">
                                Code: {u.personalInviteCode} · {u.source}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-medium text-slate-900">{u.phone || u.displayName}</div>
                              <div className="text-[11px] text-slate-500">{u.email || 'No email'}</div>
                            </td>
                            <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                              {formatMoney(u.balance)}
                            </td>
                            <td className="py-3 px-4 text-right text-slate-600 tabular-nums">
                              {formatMoney(u.needToBet)}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                  u.isBanned
                                    ? 'bg-red-50 border-red-200 text-red-700'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                }`}
                              >
                                {u.isBanned ? 'Suspended' : 'Active'}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUser(u);
                                    setBalMode('add');
                                    setBalAmount('');
                                    setBalNeedToBet(String(u.needToBet));
                                  }}
                                  className="h-7 px-2.5 rounded bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  Edit Balance
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleBan(u)}
                                  className={`h-7 px-2.5 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1 ${
                                    u.isBanned
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                      : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                                  }`}
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>{u.isBanned ? 'Unban' : 'Ban'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Balance Adjustment Modal */}
              {editingUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
                  <form
                    onSubmit={handleBalanceModalSubmit}
                    className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          Adjust Wallet · UID {editingUser.uid}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          Current Balance: {formatMoney(editingUser.balance)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingUser(null)}
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'add', label: 'Add (+)' },
                          { id: 'deduct', label: 'Deduct (-)' },
                          { id: 'exact', label: 'Set Exact' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setBalMode(m.id)}
                          className={`h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                            balMode === m.id
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {balMode === 'exact'
                          ? 'New Exact Balance (৳)'
                          : balMode === 'add'
                          ? 'Amount to Credit (৳)'
                          : 'Amount to Deduct (৳)'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={balAmount}
                        onChange={(e) => setBalAmount(e.target.value)}
                        placeholder="e.g. 500"
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Remaining Turnover / Need To Bet (৳)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={balNeedToBet}
                        onChange={(e) => setBalNeedToBet(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm tabular-nums"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingUser(null)}
                        className="flex-1 h-10 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={userActionBusy}
                        className="flex-1 h-10 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                      >
                        {userActionBusy ? 'Saving...' : 'Apply Changes'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 6: GIFT CODE GENERATOR & LIST                              */}
          {/* ============================================================== */}
          {activeTab === 'gifts' && (
            <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-6 items-start">
              <form
                onSubmit={handleCreateGiftCode}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <h3 className="text-sm font-bold text-slate-900">Create New Gift Code</h3>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gift Code</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      value={giftCodeInput}
                      onChange={(e) => setGiftCodeInput(e.target.value.toUpperCase())}
                      placeholder="e.g. ZYRO500"
                      className="flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono uppercase"
                    />
                    <button
                      type="button"
                      onClick={generateRandomCode}
                      className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                    >
                      Generate
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGiftType('cash')}
                    className={`h-9 rounded-lg text-xs font-semibold border cursor-pointer ${
                      giftType === 'cash'
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    Cash Bonus (৳)
                  </button>
                  <button
                    type="button"
                    onClick={() => setGiftType('coupon')}
                    className={`h-9 rounded-lg text-xs font-semibold border cursor-pointer ${
                      giftType === 'coupon'
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    Top-Up Coupon
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Amount (৳)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      required
                      value={giftAmount}
                      onChange={(e) => setGiftAmount(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Max Claims
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000000}
                      required
                      value={giftMaxClaims}
                      onChange={(e) => setGiftMaxClaims(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Valid Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      required
                      value={giftValidDays}
                      onChange={(e) => setGiftValidDays(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                  {giftType === 'coupon' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Min Deposit (৳)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={giftMinSpend}
                        onChange={(e) => setGiftMinSpend(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={giftBusy}
                  className="w-full h-10 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                >
                  {giftBusy ? 'Creating Code...' : 'Create Gift Code'}
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Active &amp; Past Gift Codes</h3>
                  <span className="text-xs text-slate-500 tabular-nums">{allGiftCodes.length} codes</span>
                </div>
                {allGiftCodes.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No gift codes created yet. Create one using the form.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-2.5 px-4 font-semibold">Code</th>
                          <th className="py-2.5 px-4 font-semibold">Type</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Reward</th>
                          <th className="py-2.5 px-4 font-semibold">Expires</th>
                          <th className="py-2.5 px-4 font-semibold">Status</th>
                          <th className="py-2.5 px-4 font-semibold">Toggle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {allGiftCodes.map((g) => (
                          <tr key={`${g.source}:${g.code}`} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-900">
                              <span className="inline-flex items-center gap-1.5">
                                {g.code}
                                <button
                                  type="button"
                                  onClick={() => handleCopy(g.code)}
                                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </span>
                            </td>
                            <td className="py-2.5 px-4 capitalize text-slate-700">{g.type}</td>
                            <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                              {formatMoney(g.amount)}
                            </td>
                            <td className="py-2.5 px-4 text-slate-500">{formatDateTime(g.expiresAt)}</td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                  g.isActive
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-slate-100 border-slate-200 text-slate-600'
                                }`}
                              >
                                {g.isActive ? 'Active' : 'Paused'}
                              </span>
                            </td>
                            <td className="py-2.5 px-4">
                              <button
                                type="button"
                                onClick={() => void handleToggleGift(g)}
                                className="h-7 px-2.5 rounded border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                              >
                                {g.isActive ? 'Pause' : 'Activate'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 7: SITE, BKASH / NAGAD NUMBERS, DEPOSIT LIMITS & SITE LOCK */}
          {/* ============================================================== */}
          {activeTab === 'settings' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveConfig();
              }}
              className="space-y-6 max-w-4xl"
            >
              {/* Auto-Deposit Toggle Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Auto-Deposit Approval (অটো ডিপোজিট সিস্টেম)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    When enabled, submitting any TrxID immediately marks deposits Complete and credits balance.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfigDraft((prev) => ({
                      ...prev,
                      autoDepositEnabled: !prev.autoDepositEnabled,
                    }));
                    setConfigDirty(true);
                  }}
                  className={`h-9 px-4 rounded-lg text-xs font-bold border cursor-pointer whitespace-nowrap shrink-0 ${
                    configDraft.autoDepositEnabled
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  {configDraft.autoDepositEnabled ? 'Auto-Deposit ON' : 'Auto-Deposit OFF (Manual)'}
                </button>
              </div>

              {/* Payment Wallets & Deposit Limits */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* bKash Card */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">bKash Deposit Settings</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setConfigDraft((prev) => ({ ...prev, bkashEnabled: !prev.bkashEnabled }));
                        setConfigDirty(true);
                      }}
                      className={`h-7 px-2.5 rounded text-[11px] font-semibold border cursor-pointer ${
                        configDraft.bkashEnabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {configDraft.bkashEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      bKash Agent / Personal Number
                    </label>
                    <input
                      type="text"
                      value={configDraft.bkashNumber}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({ ...prev, bkashNumber: e.target.value }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Min Deposit (৳)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={50000}
                        value={configDraft.bkashMinDeposit}
                        onChange={(e) => {
                          setConfigDraft((prev) => ({
                            ...prev,
                            bkashMinDeposit: Number(e.target.value),
                          }));
                          setConfigDirty(true);
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Max Deposit (৳)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={100000}
                        value={configDraft.bkashMaxDeposit}
                        onChange={(e) => {
                          setConfigDraft((prev) => ({
                            ...prev,
                            bkashMaxDeposit: Number(e.target.value),
                          }));
                          setConfigDirty(true);
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* Nagad Card */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">Nagad Deposit Settings</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setConfigDraft((prev) => ({ ...prev, nagadEnabled: !prev.nagadEnabled }));
                        setConfigDirty(true);
                      }}
                      className={`h-7 px-2.5 rounded text-[11px] font-semibold border cursor-pointer ${
                        configDraft.nagadEnabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {configDraft.nagadEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nagad Agent / Personal Number
                    </label>
                    <input
                      type="text"
                      value={configDraft.nagadNumber}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({ ...prev, nagadNumber: e.target.value }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Min Deposit (৳)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={50000}
                        value={configDraft.nagadMinDeposit}
                        onChange={(e) => {
                          setConfigDraft((prev) => ({
                            ...prev,
                            nagadMinDeposit: Number(e.target.value),
                          }));
                          setConfigDirty(true);
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Max Deposit (৳)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={100000}
                        value={configDraft.nagadMaxDeposit}
                        onChange={(e) => {
                          setConfigDraft((prev) => ({
                            ...prev,
                            nagadMaxDeposit: Number(e.target.value),
                          }));
                          setConfigDirty(true);
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Withdraw & Signup Settings */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Withdrawal &amp; Member Bonus Controls</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setConfigDraft((prev) => ({ ...prev, withdrawEnabled: !prev.withdrawEnabled }));
                      setConfigDirty(true);
                    }}
                    className={`h-7 px-2.5 rounded text-[11px] font-semibold border cursor-pointer ${
                      configDraft.withdrawEnabled
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {configDraft.withdrawEnabled ? 'Withdrawals ON' : 'Withdrawals PAUSED'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Min Withdraw (৳)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={25000}
                      value={configDraft.minWithdraw}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({ ...prev, minWithdraw: Number(e.target.value) }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Max Withdraw (৳)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={100000}
                      value={configDraft.maxWithdraw}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({ ...prev, maxWithdraw: Number(e.target.value) }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Daily Limit (Count)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={configDraft.dailyWithdrawLimit}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({
                          ...prev,
                          dailyWithdrawLimit: Number(e.target.value),
                        }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Signup Bonus (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={configDraft.signupBonus}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({ ...prev, signupBonus: Number(e.target.value) }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Official Telegram Support Link
                    </label>
                    <input
                      type="url"
                      value={configDraft.telegramUrl}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({ ...prev, telegramUrl: e.target.value }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Announcement Ticker Text
                    </label>
                    <input
                      type="text"
                      value={configDraft.announcementText}
                      onChange={(e) => {
                        setConfigDraft((prev) => ({ ...prev, announcementText: e.target.value }));
                        setConfigDirty(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Referral Link & Firebase / Custom Domain */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Referral Link Domain (Firebase / Custom .com)
                    </h3>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500">
                    Project: <strong className="text-slate-700">{firebaseConfig.projectId}</strong>
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Active Referral Origin URL (Leave empty for Auto / Current Site URL)
                  </label>
                  <input
                    type="text"
                    value={configDraft.referralDomain}
                    onChange={(e) => {
                      setConfigDraft((prev) => ({ ...prev, referralDomain: e.target.value }));
                      setConfigDirty(true);
                    }}
                    placeholder={`Auto (${typeof window !== 'undefined' ? window.location.origin : `https://${firebaseConfig.projectId}.web.app`})`}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-mono"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfigDraft((prev) => ({ ...prev, referralDomain: '' }));
                      setConfigDirty(true);
                    }}
                    className={`h-8 px-3 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      !sanitizeReferralDomain(configDraft.referralDomain)
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Auto (Current Live URL)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfigDraft((prev) => ({
                        ...prev,
                        referralDomain: `https://${firebaseConfig.projectId}.web.app`,
                      }));
                      setConfigDirty(true);
                    }}
                    className={`h-8 px-3 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      sanitizeReferralDomain(configDraft.referralDomain) ===
                      `https://${firebaseConfig.projectId}.web.app`
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                    }`}
                  >
                    Firebase ({firebaseConfig.projectId}.web.app)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfigDraft((prev) => ({
                        ...prev,
                        referralDomain: `https://${firebaseConfig.projectId}.firebaseapp.com`,
                      }));
                      setConfigDirty(true);
                    }}
                    className={`h-8 px-3 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      sanitizeReferralDomain(configDraft.referralDomain) ===
                      `https://${firebaseConfig.projectId}.firebaseapp.com`
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                    }`}
                  >
                    Firebase ({firebaseConfig.projectId}.firebaseapp.com)
                  </button>
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 space-y-1">
                  <div>
                    <span className="font-semibold text-slate-700">Preview Link: </span>
                    <span className="font-mono break-all text-slate-900">
                      {(sanitizeReferralDomain(configDraft.referralDomain) ||
                        (typeof window !== 'undefined'
                          ? window.location.origin
                          : `https://${firebaseConfig.projectId}.web.app`)) +
                        '/register?invitationCode=123456'}
                    </span>
                  </div>
                  <p className="text-slate-500">
                    Firebase Hosting (<span className="font-mono">{firebaseConfig.projectId}.web.app</span>) ব্যবহার করতে চাইলে প্রজেক্টটি <span className="font-mono">firebase deploy --only hosting</span> দিয়ে ডিপ্লয় করে তারপর এখানে সিলেক্ট করে সেভ করুন। ভবিষ্যতে নিজের <span className="font-mono">.com</span> ডোমেইন কিনলে এখানে বসিয়ে সেভ করলেই রেফার লিংক আপডেট হবে।
                  </p>
                </div>
              </div>

              {/* Site Close / Maintenance Mode */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-red-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Site Close / Maintenance Mode
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setConfigDraft((prev) => ({
                        ...prev,
                        maintenanceMode: !prev.maintenanceMode,
                      }));
                      setConfigDirty(true);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                      configDraft.maintenanceMode
                        ? 'bg-red-600 border-red-600 text-white'
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    {configDraft.maintenanceMode ? 'Maintenance ON (Site Closed)' : 'Maintenance OFF (Site Open)'}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Maintenance Notice Shown to Users
                  </label>
                  <textarea
                    rows={2}
                    value={configDraft.maintenanceMessage}
                    onChange={(e) => {
                      setConfigDraft((prev) => ({ ...prev, maintenanceMessage: e.target.value }));
                      setConfigDirty(true);
                    }}
                    className="w-full p-3 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* Full Site Single-File HTML Export */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-indigo-600" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Full Site HTML Export (এক ফাইল index.html)
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {htmlLoading
                        ? 'পুরো সাইটের HTML কোড লোড হচ্ছে...'
                        : fullHtmlText
                        ? `পুরো সাইট প্রস্তুত (${(fullHtmlText.length / (1024 * 1024)).toFixed(2)} MB) — কপি বা ডাউনলোড করে সরাসরি ব্যবহার করুন।`
                        : htmlLoadError || 'পুরো সাইটের সম্পূর্ণ HTML কোড এক ক্লিকে কপি বা ডাউনলোড করুন।'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyFullHtml}
                      disabled={htmlLoading || !fullHtmlText}
                      className="h-9 px-3.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {htmlCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>
                        {htmlLoading
                          ? 'Loading HTML...'
                          : htmlCopied
                          ? 'Full HTML Copied!'
                          : 'Copy Full HTML Code'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadFullHtml}
                      className="h-9 px-3.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 text-xs font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download index.html</span>
                    </button>
                    {fullHtmlText && (
                      <button
                        type="button"
                        onClick={() => setShowHtmlBox((prev) => !prev)}
                        className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        {showHtmlBox ? 'Hide Code' : 'View HTML Code'}
                      </button>
                    )}
                  </div>
                </div>

                {fullHtmlText && (
                  <textarea
                    ref={htmlTextareaRef}
                    readOnly
                    value={fullHtmlText}
                    onClick={(e) => e.currentTarget.select()}
                    rows={showHtmlBox ? 10 : 1}
                    aria-label="Full Site HTML Code"
                    className={
                      showHtmlBox
                        ? 'w-full p-3 rounded-lg border border-slate-200 bg-slate-950 text-emerald-300 font-mono text-[11px] leading-relaxed'
                        : 'sr-only'
                    }
                  />
                )}

                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900 space-y-1">
                  <p className="font-bold">Billing ছাড়াই ফ্রি পাবলিক করার উপায় (No Card Required):</p>
                  <p>
                    1) উপরে <strong>Download index.html</strong> ক্লিক করে ফাইলটি নামান (সব ফিচার — Login, Win Go, Deposit/Withdraw, Refer, Gift, Support ও Admin Panel — সরাসরি Firebase-এর ফ্রি প্ল্যানে চলবে)।
                    2) ফাইলটি একটি ফোল্ডারে রেখে <strong>app.netlify.com/drop</strong>, <strong>Cloudflare Pages</strong> বা <strong>Firebase Hosting (Spark Free)</strong>-এ আপলোড করুন।
                    3) নতুন ডোমেইনটি Firebase Console → Authentication → Settings → Authorized domains-এ যোগ করলেই সাইট ১০০% পাবলিক হয়ে যাবে!
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3">
                {configDirty && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfigDraft(liveSiteConfig);
                      setConfigDirty(false);
                    }}
                    className="h-10 px-4 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Reset Unsaved Changes
                  </button>
                )}
                <button
                  type="submit"
                  disabled={configSaving}
                  className="h-10 px-6 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                >
                  {configSaving ? 'Saving All Settings...' : 'Save & Apply All Settings'}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
};
