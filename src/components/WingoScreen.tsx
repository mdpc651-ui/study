import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  FileText,
  X,
  Check,
  Volume2,
  Minus,
  Plus,
  Trophy,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  UserProfile,
  WingoBetRecord,
  WingoBetType,
  WingoColor,
  WingoMode,
  WingoPeriodResult,
  WingoStateResponse,
} from '../types/auth';
import { ZyroLogo } from './ZyroLogo';
import { auth } from '../firebase';
import {
  fetchFirestoreUserProfile,
  placeFirestoreWingoBet,
  settleFirestoreWingoBets,
  subscribeFirestoreWingoBets,
} from '../services/firestoreService';
import { useSiteConfig } from '../services/siteConfigService';
import { buildClientWingoState } from '../services/wingoFallback';

const BALLS_REMOTE_URL = 'https://i.postimg.cc/RhvSbGNt/IMG-20261130-184511-420.jpg';
const BALLS_LOCAL_FALLBACK = '/assets/wingo_balls_0_9.jpg';
const WIN_POPUP_REMOTE_URL = 'https://i.postimg.cc/PqvzJDY7/1796192705961-background-removed.png';
const WIN_POPUP_LOCAL_FALLBACK = '/assets/aistudio/1796192705961-background-removed_55cac4ba.png';

const MODE_OPTIONS: Array<{ id: WingoMode; line1: string; line2: string; label: string }> = [
  { id: '30s', line1: 'WinGo', line2: '30sec', label: 'WinGo 30sec' },
  { id: '1m', line1: 'WinGo', line2: '1Min', label: 'WinGo 1Min' },
  { id: '3m', line1: 'WinGo', line2: '3Min', label: 'WinGo 3Min' },
  { id: '5m', line1: 'WinGo', line2: '5Min', label: 'WinGo 5Min' },
];

const MULTIPLIERS = [1, 5, 10, 20, 50, 100];

interface WingoScreenProps {
  user: UserProfile;
  token: string;
  onBack: () => void;
  onGoDeposit: () => void;
  onGoWithdraw: () => void;
  onUserUpdated: (updater: UserProfile | ((prev: UserProfile) => UserProfile)) => void;
}

function WingoBallBadge({ num, size = 'sm' }: { num: number; size?: 'xs' | 'sm' | 'md' }) {
  const isZero = num === 0;
  const isFive = num === 5;
  const isGreen = [1, 3, 7, 9].includes(num);

  let ringBg = 'linear-gradient(145deg, #FF6464 0%, #E62E2E 100%)';
  let numColor = '#D92626';
  if (isZero) {
    ringBg = 'linear-gradient(135deg, #F04444 0% 50%, #A944F6 50% 100%)';
    numColor = '#9333EA';
  } else if (isFive) {
    ringBg = 'linear-gradient(135deg, #25C26E 0% 50%, #A944F6 50% 100%)';
    numColor = '#9333EA';
  } else if (isGreen) {
    ringBg = 'linear-gradient(145deg, #32D07A 0%, #159F53 100%)';
    numColor = '#159F53';
  }

  const sizeClass =
    size === 'xs'
      ? 'w-5 h-5 text-[11px]'
      : size === 'md'
      ? 'w-11 h-11 text-[18px]'
      : 'w-7 h-7 text-[13px]';

  const innerSize =
    size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-7 h-7' : 'w-[18px] h-[18px]';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full shrink-0 shadow-[0_2px_5px_rgba(0,0,0,0.18)] ${sizeClass}`}
      style={{ background: ringBg }}
    >
      <span
        className={`rounded-full bg-white/95 flex items-center justify-center font-display font-extrabold leading-none ${innerSize}`}
        style={{ color: numColor }}
      >
        {num}
      </span>
    </span>
  );
}

function ColorDot({ color }: { color: WingoColor }) {
  const bg =
    color === 'Green' ? '#18B660' : color === 'Red' ? '#FB5B5B' : '#B659FE';
  return <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: bg }} />;
}

function getWinResultMeta(num: number) {
  const sizeBn = num >= 5 ? 'বড়' : 'ছোট';
  if (num === 0) {
    return {
      colorLabel: 'Red·Violet',
      chipBg: 'linear-gradient(135deg, #FB4E4E 0% 55%, #A855F7 55% 100%)',
      sizeBn,
    };
  }
  if (num === 5) {
    return {
      colorLabel: 'Green·Violet',
      chipBg: 'linear-gradient(135deg, #16A34A 0% 55%, #A855F7 55% 100%)',
      sizeBn,
    };
  }
  if ([1, 3, 7, 9].includes(num)) {
    return {
      colorLabel: 'Green',
      chipBg: '#16A34A',
      sizeBn,
    };
  }
  return {
    colorLabel: 'Red',
    chipBg: '#FA5252',
    sizeBn,
  };
}

function formatHistoryTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh}:${min}`;
}

export const WingoScreen: React.FC<WingoScreenProps> = ({
  user,
  token,
  onBack,
  onGoDeposit,
  onGoWithdraw,
  onUserUpdated,
}) => {
  const [mode, setMode] = useState<WingoMode>('30s');
  const [historyTab, setHistoryTab] = useState<'game' | 'chart' | 'my'>('game');
  const [page, setPage] = useState(1);

  const [wingoState, setWingoState] = useState<WingoStateResponse | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(30);
  const serverOffsetMsRef = useRef<number>(0);
  const endTimeMsRef = useRef<number>(0);
  const lastFetchedPeriodRef = useRef<string>('');
  const roundRollTriggeredRef = useRef<string>('');

  const [ballsSrc, setBallsSrc] = useState(BALLS_REMOTE_URL);
  const [selectedMultiplier, setSelectedMultiplier] = useState<number>(1);
  const [randomHighlight, setRandomHighlight] = useState<number | null>(null);

  // Bet slip drawer state
  const [betSheet, setBetSheet] = useState<{
    betType: WingoBetType;
    betValue: string;
  } | null>(null);
  const [betAmountInput, setBetAmountInput] = useState<string>('10');
  const [agreedPresale, setAgreedPresale] = useState(true);
  const [placingBet, setPlacingBet] = useState(false);
  const [betError, setBetError] = useState<string | null>(null);

  // User bets & settlement result popup
  const [myBets, setMyBets] = useState<WingoBetRecord[]>([]);
  const [settledPopup, setSettledPopup] = useState<WingoBetRecord | null>(null);
  const [winPopupBgSrc, setWinPopupBgSrc] = useState(WIN_POPUP_REMOTE_URL);
  const [winPopupBgFailed, setWinPopupBgFailed] = useState(false);
  const [winPopupAutoClose, setWinPopupAutoClose] = useState(true);
  const myBetsRef = useRef<WingoBetRecord[]>([]);
  myBetsRef.current = myBets;
  const shownPopupBetIdsRef = useRef<Set<string>>(new Set());
  const settledBetIdsRef = useRef<Set<string>>(new Set());
  const settlingRef = useRef(false);

  // Header & notice UI state
  const [refreshingBal, setRefreshingBal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [showAnnouncement, setShowAnnouncement] = useState(false);

  const siteConfig = useSiteConfig();
  const minBet = siteConfig.wingoMinBet;
  const maxBet = siteConfig.wingoMaxBet;
  const wingoEnabled = siteConfig.wingoEnabled;
  const realBalance = typeof user.balance === 'number' ? user.balance : 0;
  const currentPeriodNumber = wingoState?.currentPeriod.periodNumber || 'Loading...';
  const currentPeriodBet = useMemo(
    () =>
      wingoState?.currentPeriod.periodNumber
        ? myBets.find(
            (b) => b.mode === mode && b.periodNumber === wingoState.currentPeriod.periodNumber
          ) || null
        : null,
    [mode, myBets, wingoState?.currentPeriod.periodNumber]
  );
  const hasBetCurrentPeriod = currentPeriodBet !== null;
  const bettingClosed = remainingSeconds <= 5 || !wingoState || !wingoEnabled;

  const showCenteredToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 1600);
  }, []);

  const refreshWalletProfile = useCallback(async () => {
    try {
      if (token === 'firebase' && auth.currentUser) {
        const profile = await fetchFirestoreUserProfile(auth.currentUser);
        onUserUpdated(profile);
        return true;
      }
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { user?: UserProfile };
        if (data.user) onUserUpdated(data.user);
        return true;
      }
    } catch {
      // ignore transient errors
    }
    return false;
  }, [onUserUpdated, token]);

  const handleRefreshBalance = async () => {
    if (refreshingBal) return;
    setRefreshingBal(true);
    const ok = await refreshWalletProfile();
    window.setTimeout(() => {
      setRefreshingBal(false);
      if (ok) showCenteredToast('Refresh success');
    }, 280);
  };

  // Subscribe or fetch My Bets & settle completed rounds
  const syncAndSettleMyBets = useCallback(
    async (activeMode?: WingoMode) => {
      if (settlingRef.current) return;
      settlingRef.current = true;
      try {
        if (token === 'firebase') {
          const pending = myBetsRef.current.filter(
            (b) => b.status === 'Pending' && !settledBetIdsRef.current.has(b.betId)
          );
          if (pending.length > 0 && auth.currentUser) {
            const settled = await settleFirestoreWingoBets(auth.currentUser.uid, pending);
            if (settled.length > 0) {
              settled.forEach((s) => settledBetIdsRef.current.add(s.betId));
              await refreshWalletProfile();
              settled.forEach((s) => {
                if (s.status !== 'Won') shownPopupBetIdsRef.current.add(s.betId);
              });
              const firstWon = settled.find(
                (s) => s.status === 'Won' && !shownPopupBetIdsRef.current.has(s.betId)
              );
              if (firstWon) {
                shownPopupBetIdsRef.current.add(firstWon.betId);
                setSettledPopup(firstWon);
              }
            }
          }
          return;
        }

        const qs = activeMode ? `?mode=${activeMode}` : '';
        const res = await fetch(`/api/wingo/my-history${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          bets?: WingoBetRecord[];
          newlySettled?: WingoBetRecord[];
          balance?: number;
          needToBet?: number;
        };
        if (Array.isArray(data.bets)) {
          setMyBets(data.bets);
        }
        if (typeof data.balance === 'number') {
          const nextBal = data.balance;
          const nextNeed = data.needToBet;
          onUserUpdated((prev) => ({
            ...prev,
            balance: nextBal,
            needToBet: typeof nextNeed === 'number' ? nextNeed : prev.needToBet,
          }));
        }
        if (Array.isArray(data.newlySettled) && data.newlySettled.length > 0) {
          data.newlySettled.forEach((s) => {
            if (s.status !== 'Won') shownPopupBetIdsRef.current.add(s.betId);
          });
          const firstWon = data.newlySettled.find(
            (s) => s.status === 'Won' && !shownPopupBetIdsRef.current.has(s.betId)
          );
          if (firstWon) {
            shownPopupBetIdsRef.current.add(firstWon.betId);
            setSettledPopup(firstWon);
          }
        }
      } catch {
        // ignore transient network errors
      } finally {
        settlingRef.current = false;
      }
    },
    [onUserUpdated, refreshWalletProfile, token]
  );

  // Firebase live subscription to user's wingoBets
  useEffect(() => {
    if (token !== 'firebase' || !user.id) return;
    const unsub = subscribeFirestoreWingoBets(user.id, (bets) => {
      setMyBets(bets);
    });
    return () => unsub();
  }, [token, user.id]);

  // Reset and run 3s auto-close when a Win celebration popup appears
  useEffect(() => {
    if (!settledPopup || settledPopup.status !== 'Won') return;
    setWinPopupAutoClose(true);
  }, [settledPopup]);

  useEffect(() => {
    if (!settledPopup || settledPopup.status !== 'Won' || !winPopupAutoClose) return;
    const timer = window.setTimeout(() => {
      setSettledPopup(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [settledPopup, winPopupAutoClose]);

  // Fetch global synchronized state from server (or client/Firestore engine on zero-billing static host)
  const fetchWingoState = useCallback(
    async (targetMode: WingoMode, targetPage: number) => {
      let data: WingoStateResponse | null = null;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(`/api/wingo/state?mode=${targetMode}&page=${targetPage}`, {
          signal: controller.signal,
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          data = (await res.json()) as WingoStateResponse;
        }
      } catch {
        // fall back to client/Firestore engine below
      } finally {
        window.clearTimeout(timeoutId);
      }

      if (!data) {
        data = await buildClientWingoState(targetMode, targetPage);
      }

      serverOffsetMsRef.current = data.serverNowMs - Date.now();
      endTimeMsRef.current = data.currentPeriod.endTimeMs;
      lastFetchedPeriodRef.current = data.currentPeriod.periodNumber;
      setWingoState(data);

      const remSec = Math.max(
        0,
        Math.ceil((data.currentPeriod.endTimeMs - (Date.now() + serverOffsetMsRef.current)) / 1000)
      );
      setRemainingSeconds(remSec);
    },
    []
  );

  useEffect(() => {
    void fetchWingoState(mode, page);
    void syncAndSettleMyBets(mode);
  }, [mode, page, fetchWingoState, syncAndSettleMyBets]);

  // Immediately settle any Firebase pending bets from previously ended rounds once snapshot arrives
  useEffect(() => {
    if (token !== 'firebase' || !wingoState?.currentPeriod.periodNumber) return;
    const hasEndedPending = myBets.some(
      (b) =>
        b.status === 'Pending' &&
        !settledBetIdsRef.current.has(b.betId) &&
        b.periodNumber !== wingoState.currentPeriod.periodNumber
    );
    if (hasEndedPending) {
      void syncAndSettleMyBets(mode);
    }
  }, [mode, myBets, syncAndSettleMyBets, token, wingoState?.currentPeriod.periodNumber]);

  // High-precision synchronized countdown & auto-rollover loop (never stops)
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!endTimeMsRef.current) return;
      const estimatedServerNow = Date.now() + serverOffsetMsRef.current;
      const remMs = endTimeMsRef.current - estimatedServerNow;
      const remSec = Math.max(0, Math.ceil(remMs / 1000));
      setRemainingSeconds(remSec);

      // Auto-close bet sheet cleanly when entering last 5 seconds lock window
      if (remSec <= 5) {
        setBetSheet(null);
      }

      // Period rolled over! Immediately fetch new period & settle pending bets
      if (remMs <= -60 && roundRollTriggeredRef.current !== lastFetchedPeriodRef.current) {
        roundRollTriggeredRef.current = lastFetchedPeriodRef.current;
        void fetchWingoState(mode, page).then(() => {
          void syncAndSettleMyBets(mode);
        });
      }
    }, 200);

    return () => window.clearInterval(interval);
  }, [fetchWingoState, mode, page, syncAndSettleMyBets]);

  // Periodic background sync every 8s to guarantee 100% alignment across clients
  useEffect(() => {
    const syncTimer = window.setInterval(() => {
      void fetchWingoState(mode, page);
      void syncAndSettleMyBets(mode);
    }, 8000);
    return () => window.clearInterval(syncTimer);
  }, [fetchWingoState, mode, page, syncAndSettleMyBets]);

  const handleModeSwitch = (nextMode: WingoMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setPage(1);
    setBetSheet(null);
    setBetError(null);
  };

  const openBetSelection = (betType: WingoBetType, betValue: string) => {
    if (!wingoEnabled) {
      showCenteredToast('Trading paused by admin');
      return;
    }
    if (bettingClosed) return;
    if (hasBetCurrentPeriod) {
      showCenteredToast('প্রতি রাউন্ডে ১ বারের বেশি বেট করা যাবে না');
      return;
    }
    setBetError(null);
    const defaultBase = Math.max(minBet, 10);
    const initialAmt =
      selectedMultiplier > 1
        ? Math.min(maxBet, Math.max(minBet, 10 * selectedMultiplier))
        : defaultBase;
    setBetAmountInput(String(initialAmt));
    setBetSheet({ betType, betValue });
  };

  const handleRandomPick = () => {
    if (bettingClosed || randomHighlight !== null) return;
    if (hasBetCurrentPeriod) {
      showCenteredToast('প্রতি রাউন্ডে ১ বারের বেশি বেট করা যাবে না');
      return;
    }
    let steps = 0;
    const timer = window.setInterval(() => {
      const rand = Math.floor(Math.random() * 10);
      setRandomHighlight(rand);
      steps += 1;
      if (steps >= 7) {
        window.clearInterval(timer);
        const finalDigit = Math.floor(Math.random() * 10);
        setRandomHighlight(finalDigit);
        window.setTimeout(() => {
          setRandomHighlight(null);
          if (endTimeMsRef.current - (Date.now() + serverOffsetMsRef.current) > 5000) {
            openBetSelection('number', String(finalDigit));
          }
        }, 220);
      }
    }, 85);
  };

  const parsedBetAmount = Number(betAmountInput);
  const totalBetCost =
    betAmountInput.trim().length > 0 && Number.isFinite(parsedBetAmount) && parsedBetAmount > 0
      ? Number(parsedBetAmount.toFixed(2))
      : 0;

  const handleConfirmBet = async () => {
    if (!betSheet || !wingoState || placingBet) return;
    if (!wingoEnabled) {
      setBetError('Win Go trading is temporarily paused by admin.');
      return;
    }
    if (bettingClosed) {
      setBetError('Market is locked in the last 5 seconds.');
      return;
    }
    if (hasBetCurrentPeriod) {
      setBetError('প্রতি রাউন্ডে ১ বারের বেশি বেট করা যাবে না। নতুন রাউন্ডের জন্য অপেক্ষা করুন।');
      return;
    }
    if (!agreedPresale) {
      setBetError('Please agree to the Presale rules.');
      return;
    }

    if (!Number.isFinite(parsedBetAmount) || totalBetCost < minBet || totalBetCost > maxBet) {
      setBetError(`Minimum trade amount is ৳${minBet.toFixed(2)} (max ৳${maxBet.toLocaleString()}).`);
      return;
    }
    if (totalBetCost > realBalance) {
      setBetError('Insufficient wallet balance. Please deposit first.');
      return;
    }

    setBetError(null);
    setPlacingBet(true);
    try {
      if (token === 'firebase' && auth.currentUser) {
        const res = await placeFirestoreWingoBet(auth.currentUser.uid, {
          memberUid: user.uid,
          mode,
          periodNumber: wingoState.currentPeriod.periodNumber,
          betType: betSheet.betType,
          betValue: betSheet.betValue,
          amount: totalBetCost,
        });
        onUserUpdated((prev) => ({
          ...prev,
          balance: res.balance,
          needToBet: res.needToBet,
        }));
      } else {
        const res = await fetch('/api/wingo/bet', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mode,
            periodNumber: wingoState.currentPeriod.periodNumber,
            betType: betSheet.betType,
            betValue: betSheet.betValue,
            amount: totalBetCost,
          }),
        });
        const data = (await res.json()) as {
          bet?: WingoBetRecord;
          balance?: number;
          needToBet?: number;
          error?: string;
        };
        if (!res.ok || !data.bet) {
          setBetError(data.error || 'Could not place bet.');
          return;
        }
        const nextBal = data.balance;
        const nextNeed = data.needToBet;
        onUserUpdated((prev) => ({
          ...prev,
          balance: typeof nextBal === 'number' ? nextBal : prev.balance,
          needToBet: typeof nextNeed === 'number' ? nextNeed : prev.needToBet,
        }));
        setMyBets((prev) => [data.bet as WingoBetRecord, ...prev]);
      }

      setBetSheet(null);
      showCenteredToast('Bet succeed');
    } catch (err) {
      setBetError(err instanceof Error ? err.message : 'Network error. Try again.');
    } finally {
      setPlacingBet(false);
    }
  };

  // Format countdown digits: MM : SS
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const m1 = String(Math.floor(mins / 10));
  const m2 = String(mins % 10);
  const s1 = String(Math.floor(secs / 10));
  const s2 = String(secs % 10);

  const activeModeLabel = MODE_OPTIONS.find((m) => m.id === mode)?.label || 'WinGo 30sec';

  // Compute Chart statistics from the last 100 periods
  const chartStats = useMemo(() => {
    const list = wingoState?.chartHistory || [];
    const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const missing = digits.map((d) => {
      const idx = list.findIndex((item) => item.number === d);
      return idx === -1 ? list.length : idx;
    });
    const frequency = digits.map((d) => list.filter((item) => item.number === d).length);
    const avgMissing = digits.map((d) => {
      const freq = frequency[d];
      return freq > 0 ? Math.max(0, Math.round((list.length - freq) / freq)) : list.length;
    });
    const maxConsecutive = digits.map((d) => {
      let best = 0;
      let run = 0;
      for (const item of list) {
        if (item.number === d) {
          run += 1;
          if (run > best) best = run;
        } else {
          run = 0;
        }
      }
      return best;
    });
    return { missing, avgMissing, frequency, maxConsecutive };
  }, [wingoState?.chartHistory]);

  const filteredMyBets = useMemo(
    () => myBets.filter((b) => b.mode === mode),
    [myBets, mode]
  );

  // Sheet header & button theme color
  const sheetTheme = useMemo(() => {
    const pick = (gradient: string, solid: string, fillHex: string) => ({
      gradient,
      solid,
      fillHex,
    });
    if (!betSheet) return pick('from-[#18B660] to-[#139E52]', 'bg-[#18B660]', '#16AB59');
    if (betSheet.betValue === 'Green') return pick('from-[#18B660] to-[#139E52]', 'bg-[#18B660]', '#16AB59');
    if (betSheet.betValue === 'Violet') return pick('from-[#B659FE] to-[#983EE3]', 'bg-[#B659FE]', '#A74BF0');
    if (betSheet.betValue === 'Red') return pick('from-[#FB5B5B] to-[#E63939]', 'bg-[#FB5B5B]', '#F14A4A');
    if (betSheet.betValue === 'Big') return pick('from-[#FFA82E] to-[#FF9420]', 'bg-[#FF9C29]', '#FF9E27');
    if (betSheet.betValue === 'Small') return pick('from-[#6BA4FF] to-[#4A89F3]', 'bg-[#5A97FA]', '#5B96F9');
    const n = Number(betSheet.betValue);
    if (n === 0 || n === 5) return pick('from-[#A944F6] to-[#7D2AE8]', 'bg-[#9333EA]', '#9337EF');
    return n % 2 === 1
      ? pick('from-[#18B660] to-[#139E52]', 'bg-[#18B660]', '#16AB59')
      : pick('from-[#FB5B5B] to-[#E63939]', 'bg-[#FB5B5B]', '#F14A4A');
  }, [betSheet]);

  return (
    <div className="min-h-screen w-full bg-[#F5F6FA] pb-10">
      {/* Top Header with centered ZYROBET logo and no Deposit button */}
      <header className="w-full h-[58px] bg-white border-b border-[#ECEEF4] sticky top-0 z-40 flex items-center">
        <div className="w-full max-w-5xl mx-auto px-2.5 sm:px-6 grid grid-cols-[44px_1fr_44px] items-center">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Home"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#1E2330] hover:bg-slate-100 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={onBack}
            className="justify-self-center flex items-center min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED252C] rounded-lg px-1"
            aria-label="ZYROBET Home"
          >
            <ZyroLogo variant="brand" size="lg" />
          </button>

          <button
            type="button"
            onClick={() => setShowHowToPlay(true)}
            aria-label="Game Rules"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#1E2330] hover:bg-slate-100 active:scale-95 transition-all cursor-pointer justify-self-end"
          >
            <FileText className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Gold Hero Top Backdrop + Wallet Card */}
      <div className="bg-gradient-to-b from-[#F4C427] to-[#F7D14A] rounded-b-[28px] px-3 pt-3 pb-4">
        <div className="max-w-md mx-auto space-y-2.5">
          {/* White Wallet Card */}
          <div className="bg-white rounded-2xl px-4 py-3.5 shadow-[0_6px_18px_rgba(180,120,0,0.14)] text-center">
            <div className="flex items-center justify-center gap-2">
              <span className="font-display text-[22px] font-extrabold text-[#1E2330] tabular-nums leading-none">
                ৳{realBalance.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={handleRefreshBalance}
                aria-label="Refresh balance"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#7A8294] hover:bg-slate-100 cursor-pointer"
              >
                <RotateCw className={`w-4 h-4 ${refreshingBal ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="mt-1 flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[#2A3142]">
              <span className="w-4 h-4 rounded bg-[#F4C427] inline-flex items-center justify-center text-white text-[10px] font-bold">
                ৳
              </span>
              <span>Wallet balance</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={onGoWithdraw}
                className="h-9 rounded-full bg-[#FB5B5B] hover:brightness-95 active:scale-[0.98] text-white font-display italic font-bold text-[14px] shadow-[0_3px_10px_rgba(251,91,91,0.3)] transition-all cursor-pointer"
              >
                Withdraw
              </button>
              <button
                type="button"
                onClick={onGoDeposit}
                className="h-9 rounded-full bg-[#18B660] hover:brightness-95 active:scale-[0.98] text-white font-display italic font-bold text-[14px] shadow-[0_3px_10px_rgba(24,182,96,0.3)] transition-all cursor-pointer"
              >
                Deposit
              </button>
            </div>
          </div>

          {/* Announcement Pill Bar */}
          <div className="bg-white rounded-full px-3 py-1.5 flex items-center justify-between gap-2 shadow-[0_3px_10px_rgba(0,0,0,0.06)]">
            <div className="flex items-center gap-2 min-w-0">
              <Volume2 className="w-4 h-4 text-[#F4C427] shrink-0" />
              <p className="text-[11.5px] text-[#3B404D] truncate">
                Win Go 30sec, 1Min, 3Min &amp; 5Min live draws synchronized for all members.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAnnouncement(true)}
              className="px-3.5 py-1 rounded-full bg-[#F4C427] text-white font-display italic font-bold text-[11.5px] shrink-0 cursor-pointer"
            >
              Detail
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-md mx-auto px-3 -mt-1 space-y-3">
        {/* 4 Time Mode Tabs (30sec / 1Min / 3Min / 5Min) */}
        <div className="bg-white rounded-2xl p-1.5 shadow-[0_4px_14px_rgba(16,24,40,0.06)] grid grid-cols-4 gap-1">
          {MODE_OPTIONS.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleModeSwitch(item.id)}
                className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-b from-[#F7D03E] to-[#EAB818] text-white shadow-[0_4px_10px_rgba(234,184,24,0.3)]'
                    : 'text-[#6B7280] hover:bg-[#F8F9FB]'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${
                    active
                      ? 'bg-[#FFE788] border-white text-[#946800]'
                      : 'bg-[#E5E7EB] border-[#D1D5DB] text-[#6B7280]'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="font-display italic font-bold text-[11.5px] leading-tight text-center">
                  {item.line1}
                  <br />
                  {item.line2}
                </span>
              </button>
            );
          })}
        </div>

        {/* Perforated Yellow Ticket Card (How to play + Recent 5 + Countdown + Period ID) */}
        <div className="relative rounded-2xl bg-gradient-to-r from-[#F6CE3B] via-[#F2C32A] to-[#EEB81A] px-3.5 py-3.5 text-white shadow-[0_6px_16px_rgba(234,184,24,0.28)] overflow-hidden">
          {/* Top & Bottom Perforation Notches */}
          <span className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#F5F6FA]" />
          <span className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-4 h-4 rounded-full bg-[#F5F6FA]" />
          <span className="absolute top-2.5 bottom-2.5 left-1/2 -translate-x-1/2 border-l border-dashed border-white/55" />

          <div className="grid grid-cols-2 gap-3 items-center relative z-10">
            {/* Left Side: How to play + Active Mode + 5 Recent Balls */}
            <div className="pr-1 space-y-2">
              <button
                type="button"
                onClick={() => setShowHowToPlay(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/80 text-[11.5px] font-display italic font-bold text-white hover:bg-white/15 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>How to play</span>
              </button>

              <p className="font-display italic font-bold text-[12px] text-white/95">
                {activeModeLabel}
              </p>

              <div className="flex items-center gap-1.5 pt-0.5">
                {(wingoState?.recent5 || []).map((item) => (
                  <WingoBallBadge key={item.periodNumber} num={item.number} size="sm" />
                ))}
                {!wingoState && (
                  <span className="text-[11px] text-white/85">Loading draws...</span>
                )}
              </div>
            </div>

            {/* Right Side: Time Remaining Digits + Period Number */}
            <div className="pl-2 flex flex-col items-end justify-center space-y-1.5">
              <p className="font-display italic font-bold text-[12.5px] text-white">
                Time remaining
              </p>

              <div className="flex items-center gap-1">
                <span className="w-6 h-8 rounded bg-white text-[#1E2330] font-display italic font-extrabold text-[18px] flex items-center justify-center shadow-sm tabular-nums">
                  {m1}
                </span>
                <span className="w-6 h-8 rounded bg-white text-[#1E2330] font-display italic font-extrabold text-[18px] flex items-center justify-center shadow-sm tabular-nums">
                  {m2}
                </span>
                <span className="w-3 h-8 rounded bg-white text-[#1E2330] font-display font-extrabold text-[17px] flex items-center justify-center shadow-sm">
                  :
                </span>
                <span
                  className={`w-6 h-8 rounded bg-white font-display italic font-extrabold text-[18px] flex items-center justify-center shadow-sm tabular-nums ${
                    remainingSeconds <= 5 ? 'text-[#ED252C]' : 'text-[#1E2330]'
                  }`}
                >
                  {s1}
                </span>
                <span
                  className={`w-6 h-8 rounded bg-white font-display italic font-extrabold text-[18px] flex items-center justify-center shadow-sm tabular-nums ${
                    remainingSeconds <= 5 ? 'text-[#ED252C]' : 'text-[#1E2330]'
                  }`}
                >
                  {s2}
                </span>
              </div>

              <p className="font-display italic font-bold text-[13px] tracking-tight text-white tabular-nums">
                {currentPeriodNumber}
              </p>
            </div>
          </div>
        </div>

        {/* Betting Panel with Last-5-Seconds Dark Countdown Lock Overlay */}
        <div className="relative bg-white rounded-2xl p-3 shadow-[0_4px_14px_rgba(16,24,40,0.06)] space-y-3 overflow-hidden">
          {currentPeriodBet && (
            <div className="rounded-xl bg-[#FFFBEB] border border-[#F6D96B] px-3 py-2 flex items-center justify-between gap-2 text-[11.5px]">
              <span className="font-semibold text-[#8A6100]">
                এই রাউন্ডে বেট করা হয়েছে (সর্বোচ্চ ১ বার)
              </span>
              <span className="font-display font-bold text-[#1E2330] shrink-0 tabular-nums">
                {currentPeriodBet.betValue} • ৳{currentPeriodBet.amount.toFixed(2)}
              </span>
            </div>
          )}
          {/* 3 Color Buttons */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={bettingClosed}
              onClick={() => openBetSelection('color', 'Green')}
              className="h-10 rounded-tr-xl rounded-bl-xl rounded-tl-md rounded-br-md bg-[#18B660] hover:brightness-95 active:scale-[0.98] text-white font-display italic font-bold text-[14px] shadow-[0_3px_10px_rgba(24,182,96,0.28)] cursor-pointer"
            >
              Green
            </button>
            <button
              type="button"
              disabled={bettingClosed}
              onClick={() => openBetSelection('color', 'Violet')}
              className="h-10 rounded-xl bg-[#B659FE] hover:brightness-95 active:scale-[0.98] text-white font-display italic font-bold text-[14px] shadow-[0_3px_10px_rgba(182,89,254,0.28)] cursor-pointer"
            >
              Violet
            </button>
            <button
              type="button"
              disabled={bettingClosed}
              onClick={() => openBetSelection('color', 'Red')}
              className="h-10 rounded-tl-xl rounded-br-xl rounded-tr-md rounded-bl-md bg-[#FB5B5B] hover:brightness-95 active:scale-[0.98] text-white font-display italic font-bold text-[14px] shadow-[0_3px_10px_rgba(251,91,91,0.28)] cursor-pointer"
            >
              Red
            </button>
          </div>

          {/* 0-9 Number Balls Box using User Provided Image URL */}
          <div className="relative rounded-xl bg-[#F4F5F8] overflow-hidden">
            <img
              src={ballsSrc}
              alt="Win Go 0 to 9 Number Balls"
              referrerPolicy="no-referrer"
              onError={() => {
                if (ballsSrc !== BALLS_LOCAL_FALLBACK) {
                  setBallsSrc(BALLS_LOCAL_FALLBACK);
                }
              }}
              className="w-full h-auto block select-none"
            />
            <div className="absolute inset-0 grid grid-cols-5 grid-rows-2 p-1 gap-1">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => {
                const highlighted = randomHighlight === digit;
                return (
                  <button
                    key={digit}
                    type="button"
                    disabled={bettingClosed}
                    onClick={() => openBetSelection('number', String(digit))}
                    aria-label={`Bet on number ${digit}`}
                    className={`w-full h-full rounded-full cursor-pointer transition-all ${
                      highlighted
                        ? 'ring-4 ring-[#F4C427] bg-[#F4C427]/20 scale-105'
                        : 'hover:bg-black/5 active:scale-95'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Random + Multiplier Pills */}
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              disabled={bettingClosed}
              onClick={handleRandomPick}
              className="h-8 px-2.5 rounded-lg border border-[#FB5B5B] text-[#FB5B5B] font-display italic font-bold text-[12px] hover:bg-red-50 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              Random
            </button>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {MULTIPLIERS.map((mult) => {
                const active = selectedMultiplier === mult;
                return (
                  <button
                    key={mult}
                    type="button"
                    disabled={bettingClosed}
                    onClick={() => setSelectedMultiplier(mult)}
                    className={`h-8 min-w-[36px] px-1.5 rounded-lg font-display italic font-bold text-[12px] transition-all cursor-pointer shrink-0 ${
                      active
                        ? 'bg-[#18B660] text-white shadow-sm'
                        : 'bg-[#F3F4F6] text-[#4B5563] hover:bg-[#E5E7EB]'
                    }`}
                  >
                    X{mult}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Big / Small Split Pill Bar */}
          <div className="grid grid-cols-2 rounded-full overflow-hidden shadow-[0_3px_10px_rgba(0,0,0,0.1)]">
            <button
              type="button"
              disabled={bettingClosed}
              onClick={() => openBetSelection('size', 'Big')}
              className="h-10 bg-[#FFA82E] hover:brightness-95 active:scale-[0.99] text-white font-display italic font-bold text-[15px] cursor-pointer"
            >
              Big
            </button>
            <button
              type="button"
              disabled={bettingClosed}
              onClick={() => openBetSelection('size', 'Small')}
              className="h-10 bg-[#6BA4FF] hover:brightness-95 active:scale-[0.99] text-white font-display italic font-bold text-[15px] cursor-pointer"
            >
              Small
            </button>
          </div>

          {/* Last 5 Seconds Market Closed Overlay (exact match to Screenshot 3) */}
          <AnimatePresence>
            {remainingSeconds <= 5 && wingoState && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                className="absolute inset-0 z-20 bg-black/60 flex items-center justify-center gap-4 px-5 select-none"
              >
                <div className="w-[106px] h-[142px] rounded-2xl bg-white shadow-2xl flex items-center justify-center">
                  <span className="font-display italic font-black text-[92px] leading-none text-[#F4C427]">
                    {s1}
                  </span>
                </div>
                <div className="w-[106px] h-[142px] rounded-2xl bg-white shadow-2xl flex items-center justify-center">
                  <span className="font-display italic font-black text-[92px] leading-none text-[#F4C427]">
                    {s2}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom History Switcher Tabs: Game history | Chart | My history */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setHistoryTab('game')}
            className={`h-9 rounded-xl font-display italic font-bold text-[13px] transition-all cursor-pointer ${
              historyTab === 'game'
                ? 'bg-gradient-to-r from-[#F7CE38] to-[#EEB81A] text-white shadow-[0_3px_10px_rgba(234,184,24,0.28)]'
                : 'bg-white text-[#4B5563] shadow-sm'
            }`}
          >
            Game history
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab('chart')}
            className={`h-9 rounded-xl font-display italic font-bold text-[13px] transition-all cursor-pointer ${
              historyTab === 'chart'
                ? 'bg-gradient-to-r from-[#F7CE38] to-[#EEB81A] text-white shadow-[0_3px_10px_rgba(234,184,24,0.28)]'
                : 'bg-white text-[#4B5563] shadow-sm'
            }`}
          >
            Chart
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab('my')}
            className={`h-9 rounded-xl font-display italic font-bold text-[13px] transition-all cursor-pointer ${
              historyTab === 'my'
                ? 'bg-gradient-to-r from-[#F7CE38] to-[#EEB81A] text-white shadow-[0_3px_10px_rgba(234,184,24,0.28)]'
                : 'bg-white text-[#4B5563] shadow-sm'
            }`}
          >
            My history
          </button>
        </div>

        {/* Tab 1: Game History Table */}
        {historyTab === 'game' && (
          <div className="space-y-3">
            <div className="bg-white rounded-2xl overflow-hidden shadow-[0_4px_14px_rgba(16,24,40,0.05)]">
              <div className="bg-[#F4C427] text-white grid grid-cols-[1.5fr_0.75fr_0.95fr_0.75fr] px-3 py-2.5 text-center font-display italic font-bold text-[12.5px]">
                <span className="text-left pl-1">Period</span>
                <span>Number</span>
                <span>Big Small</span>
                <span>Color</span>
              </div>

              <div className="divide-y divide-slate-100">
                {(wingoState?.history || []).map((row) => {
                  const numColorClass =
                    row.number === 0
                      ? 'bg-gradient-to-b from-[#FB5B5B] to-[#B659FE] bg-clip-text text-transparent'
                      : row.number === 5
                      ? 'bg-gradient-to-b from-[#18B660] to-[#B659FE] bg-clip-text text-transparent'
                      : [1, 3, 7, 9].includes(row.number)
                      ? 'text-[#18B660]'
                      : 'text-[#FB5B5B]';

                  return (
                    <div
                      key={row.periodNumber}
                      className="grid grid-cols-[1.5fr_0.75fr_0.95fr_0.75fr] items-center px-3 py-2.5 text-center"
                    >
                      <span className="text-left pl-1 font-display italic font-bold text-[12px] text-[#1E2330] tabular-nums">
                        {row.periodNumber}
                      </span>
                      <span className={`font-display italic font-black text-[19px] leading-none ${numColorClass}`}>
                        {row.number}
                      </span>
                      <span className="font-display italic font-bold text-[12.5px] text-[#1E2330]">
                        {row.bigSmall}
                      </span>
                      <div className="flex items-center justify-center gap-1.5">
                        {row.colors.map((c) => (
                          <ColorDot key={c} color={c} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pagination Footer */}
            <div className="bg-white rounded-2xl px-4 py-2.5 shadow-sm flex items-center justify-center gap-8">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="w-9 h-9 rounded-lg bg-[#F3F4F6] disabled:opacity-45 text-[#4B5563] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="font-display italic font-bold text-[13px] text-[#4B5563] tabular-nums">
                {page}/{wingoState?.totalPages || 50}
              </span>
              <button
                type="button"
                disabled={page >= (wingoState?.totalPages || 50)}
                onClick={() => setPage((p) => Math.min(wingoState?.totalPages || 50, p + 1))}
                aria-label="Next page"
                className="w-9 h-9 rounded-lg bg-[#F4C427] disabled:opacity-45 text-white flex items-center justify-center shadow-sm cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Chart Trend View */}
        {historyTab === 'chart' && (
          <div className="bg-white rounded-2xl overflow-hidden shadow-[0_4px_14px_rgba(16,24,40,0.05)]">
            <div className="bg-[#F4C427] text-white grid grid-cols-[1.35fr_2fr] px-3 py-2.5 font-display italic font-bold text-[12.5px]">
              <span>Period</span>
              <span className="text-center">Number (0-9 Trend)</span>
            </div>

            {/* 100-Period Statistic Summary */}
            <div className="p-3 border-b border-slate-100 space-y-1.5 text-[10.5px]">
              <p className="font-semibold text-[#1E2330] text-[11.5px] mb-1">
                Statistic (last 100 Periods)
              </p>
              <div className="grid grid-cols-[90px_repeat(10,minmax(0,1fr))] items-center gap-0.5 text-center">
                <span className="text-left text-[#6B7280] font-medium">Winning no.</span>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                  <span
                    key={d}
                    className="w-4.5 h-4.5 mx-auto rounded-full border border-[#FB5B5B] text-[#FB5B5B] font-bold flex items-center justify-center"
                  >
                    {d}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-[90px_repeat(10,minmax(0,1fr))] items-center gap-0.5 text-center text-[#6B7280]">
                <span className="text-left font-medium">Missing</span>
                {chartStats.missing.map((v, idx) => (
                  <span key={idx} className="tabular-nums">{v}</span>
                ))}
              </div>
              <div className="grid grid-cols-[90px_repeat(10,minmax(0,1fr))] items-center gap-0.5 text-center text-[#6B7280]">
                <span className="text-left font-medium">Avg missing</span>
                {chartStats.avgMissing.map((v, idx) => (
                  <span key={idx} className="tabular-nums">{v}</span>
                ))}
              </div>
              <div className="grid grid-cols-[90px_repeat(10,minmax(0,1fr))] items-center gap-0.5 text-center text-[#1E2330] font-semibold">
                <span className="text-left text-[#6B7280] font-medium">Frequency</span>
                {chartStats.frequency.map((v, idx) => (
                  <span key={idx} className="tabular-nums">{v}</span>
                ))}
              </div>
              <div className="grid grid-cols-[90px_repeat(10,minmax(0,1fr))] items-center gap-0.5 text-center text-[#6B7280]">
                <span className="text-left font-medium">Max consec.</span>
                {chartStats.maxConsecutive.map((v, idx) => (
                  <span key={idx} className="tabular-nums">{v}</span>
                ))}
              </div>
            </div>

            {/* Trend Rows */}
            <div className="divide-y divide-slate-100">
              {(wingoState?.history || []).map((row) => (
                <div
                  key={row.periodNumber}
                  className="grid grid-cols-[1.25fr_2fr_22px] items-center px-2.5 py-2 gap-1"
                >
                  <span className="text-[11px] font-display italic font-bold text-[#1E2330] tabular-nums truncate">
                    {row.periodNumber}
                  </span>
                  <div className="grid grid-cols-10 gap-0.5 items-center text-center">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                      const hit = row.number === d;
                      if (hit) {
                        const hitBg =
                          d === 0
                            ? 'bg-gradient-to-br from-[#FB5B5B] to-[#B659FE] text-white'
                            : d === 5
                            ? 'bg-gradient-to-br from-[#18B660] to-[#B659FE] text-white'
                            : [1, 3, 7, 9].includes(d)
                            ? 'bg-[#18B660] text-white'
                            : 'bg-[#FB5B5B] text-white';
                        return (
                          <span
                            key={d}
                            className={`w-4.5 h-4.5 mx-auto rounded-full text-[10px] font-extrabold flex items-center justify-center shadow-sm ${hitBg}`}
                          >
                            {d}
                          </span>
                        );
                      }
                      return (
                        <span
                          key={d}
                          className="w-4.5 h-4.5 mx-auto rounded-full border border-slate-200 text-[9.5px] text-slate-400 flex items-center justify-center"
                        >
                          {d}
                        </span>
                      );
                    })}
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center ${
                      row.bigSmall === 'Big' ? 'bg-[#FFA82E]' : 'bg-[#6BA4FF]'
                    }`}
                  >
                    {row.bigSmall === 'Big' ? 'B' : 'S'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 3: My Betting History */}
        {historyTab === 'my' && (
          <div className="bg-white rounded-2xl shadow-[0_4px_14px_rgba(16,24,40,0.05)] overflow-hidden">
            {filteredMyBets.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5">
                <p className="text-[13px] font-semibold text-[#5A6070]">
                  No bets placed in {activeModeLabel} yet
                </p>
                <p className="text-[11.5px] text-[#8E96A8]">
                  Select Green, Violet, Red, Big, Small, or 0–9 above to place a prediction.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredMyBets.map((bet) => {
                  const val = bet.betValue;
                  const upperVal = val.toUpperCase();
                  let tileStyle = 'bg-[#1E2330] text-[15px]';
                  if (val === 'Big') {
                    tileStyle = 'bg-[#FF9F43] text-[12px]';
                  } else if (val === 'Small') {
                    tileStyle = 'bg-[#2B78F6] text-[10.5px]';
                  } else if (val === 'Green') {
                    tileStyle = 'bg-[#18B660] text-[10.5px]';
                  } else if (val === 'Red') {
                    tileStyle = 'bg-[#FB5B5B] text-[12px]';
                  } else if (val === 'Violet') {
                    tileStyle = 'bg-[#B659FE] text-[10px]';
                  } else {
                    const num = Number(val);
                    if (num === 0) {
                      tileStyle = 'bg-gradient-to-br from-[#FB5B5B] to-[#B659FE] text-[17px]';
                    } else if (num === 5) {
                      tileStyle = 'bg-gradient-to-br from-[#18B660] to-[#B659FE] text-[17px]';
                    } else if ([1, 3, 7, 9].includes(num)) {
                      tileStyle = 'bg-[#18B660] text-[17px]';
                    } else {
                      tileStyle = 'bg-[#FB5B5B] text-[17px]';
                    }
                  }

                  const timeText = formatHistoryTimestamp(bet.createdAt);

                  return (
                    <div
                      key={bet.betId}
                      className="px-3.5 py-3 flex items-center justify-between gap-3 bg-white"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-11 h-11 rounded-[10px] ${tileStyle} text-white font-extrabold tracking-tight flex items-center justify-center shrink-0 select-none`}
                        >
                          {upperVal}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[14px] font-bold text-[#1E2330] tabular-nums leading-snug truncate">
                            {bet.periodNumber}
                          </p>
                          <p className="text-[11.5px] text-[#6B7280] tabular-nums mt-0.5 leading-tight">
                            {timeText || `৳${bet.amount.toFixed(2)}`}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end">
                        {bet.status === 'Pending' ? (
                          <>
                            <span className="inline-flex items-center justify-center min-w-[66px] px-2.5 py-[2px] rounded-[6px] border border-[#E5A000]/75 text-[#B88400] text-[11px] font-medium leading-tight">
                              Pending
                            </span>
                            <span className="text-[13.5px] font-bold text-[#6B7280] tabular-nums mt-1 leading-tight">
                              ৳{bet.amount.toFixed(2)}
                            </span>
                          </>
                        ) : bet.status === 'Won' ? (
                          <>
                            <span className="inline-flex items-center justify-center min-w-[66px] px-2.5 py-[2px] rounded-[6px] border border-[#18B660]/75 text-[#18B660] text-[11px] font-medium leading-tight">
                              Success
                            </span>
                            <span className="text-[13.5px] font-bold text-[#18B660] tabular-nums mt-1 leading-tight">
                              +{bet.payout.toFixed(2)}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center justify-center min-w-[66px] px-2.5 py-[2px] rounded-[6px] border border-[#FB5B5B]/75 text-[#FB5B5B] text-[11px] font-medium leading-tight">
                              Failed
                            </span>
                            <span className="text-[13.5px] font-bold text-[#FB5B5B] tabular-nums mt-1 leading-tight">
                              -{bet.amount.toFixed(2)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bet Confirmation Bottom Sheet */}
      <AnimatePresence>
        {betSheet && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => !placingBet && setBetSheet(null)}
            className="fixed inset-0 z-50 bg-black/45 flex items-end justify-center"
          >
            <motion.div
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white rounded-t-[24px] overflow-hidden shadow-2xl"
            >
              {/* Colored V-Notch Header Banner */}
              <div className="relative">
                <div className={`bg-gradient-to-b ${sheetTheme.gradient} px-5 pt-4 pb-3 text-white text-center`}>
                  <p className="font-display italic font-bold text-[15.5px]">{activeModeLabel}</p>
                  <div className="mt-2.5 mx-auto max-w-[270px] py-1.5 rounded-lg bg-white text-[#1E2330] font-display font-extrabold text-[14px] shadow-sm">
                    Select {betSheet.betValue.toUpperCase()}
                  </div>
                </div>
                <svg
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                  className="w-full h-4 block -mt-px"
                  aria-hidden="true"
                >
                  <polygon points="0,0 100,0 50,10" fill={sheetTheme.fillHex} />
                </svg>
              </div>

              {/* Custom Amount Controls */}
              <div className="px-4 pt-3 pb-4 space-y-3 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-[15px] text-[#1E2330]">Amount</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const cur = Number(betAmountInput);
                        const next =
                          Number.isFinite(cur) && cur > minBet
                            ? Math.max(minBet, Math.floor(cur - 1))
                            : minBet;
                        setBetAmountInput(String(next));
                        setBetError(null);
                      }}
                      aria-label="Decrease amount"
                      className={`w-9 h-9 rounded-lg ${sheetTheme.solid} text-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform`}
                    >
                      <Minus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={minBet}
                      max={maxBet}
                      step="1"
                      value={betAmountInput}
                      onChange={(e) => {
                        setBetAmountInput(e.target.value);
                        setBetError(null);
                      }}
                      placeholder={String(minBet)}
                      className="w-24 h-9 px-2 rounded-lg bg-[#F2F3F7] text-center font-display font-bold text-[15px] text-[#1E2330] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#F4C427]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const cur = Number(betAmountInput);
                        const base =
                          Number.isFinite(cur) && cur >= minBet ? Math.floor(cur) : minBet - 1;
                        const next = Math.min(maxBet, base + 1);
                        setBetAmountInput(String(next));
                        setBetError(null);
                      }}
                      aria-label="Increase amount"
                      className={`w-9 h-9 rounded-lg ${sheetTheme.solid} text-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform`}
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6B7280]">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={agreedPresale}
                      onChange={(e) => setAgreedPresale(e.target.checked)}
                      className="w-4 h-4 accent-[#18B660] rounded"
                    />
                    <span>
                      I agree <strong className="text-[#FB5B5B]">《Pre-sale rules》</strong>
                    </span>
                  </label>
                  <span className="font-medium text-[#6B7280] tabular-nums">Min ৳{minBet}</span>
                </div>

                {betError && (
                  <p className="text-[12px] font-medium text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                    {betError}
                  </p>
                )}
              </div>

              {/* Action Footer */}
              <div className="grid grid-cols-[1fr_1.45fr] h-12 border-t border-slate-100">
                <button
                  type="button"
                  disabled={placingBet}
                  onClick={() => setBetSheet(null)}
                  className="bg-white hover:bg-slate-50 text-[#1E2330] font-semibold text-[14px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={placingBet || bettingClosed}
                  onClick={handleConfirmBet}
                  className={`${sheetTheme.solid} hover:brightness-95 disabled:opacity-60 text-white font-bold text-[14px] cursor-pointer tabular-nums`}
                >
                  {placingBet ? 'Placing...' : `Total amount ৳${totalBetCost.toFixed(2)}`}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Round Result Win Celebration Modal (No popup on Loss) */}
      <AnimatePresence>
        {settledPopup && settledPopup.status === 'Won' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setSettledPopup(null)}
          >
            <motion.div
              initial={{ scale: 0.88, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex flex-col items-center w-full max-w-[332px] select-none"
            >
              <div className="relative w-full aspect-[848/1247]">
                {!winPopupBgFailed ? (
                  <img
                    src={winPopupBgSrc}
                    alt="জ্যাকপট আঘাত"
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (winPopupBgSrc !== WIN_POPUP_LOCAL_FALLBACK) {
                        setWinPopupBgSrc(WIN_POPUP_LOCAL_FALLBACK);
                      } else {
                        setWinPopupBgFailed(true);
                      }
                    }}
                    className="w-full h-full object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.35)] pointer-events-none"
                  />
                ) : (
                  <div className="w-full h-full rounded-3xl bg-gradient-to-b from-[#FF8C52] to-[#F44336] shadow-2xl border border-white/25 flex flex-col items-center pt-10 px-4 text-white">
                    <Trophy className="w-12 h-12 text-amber-200 mb-2" />
                    <h3 className="text-[22px] font-bold">জ্যাকপট আঘাত</h3>
                    <p className="text-[13px] opacity-90 mt-8 self-start ml-3">লটারির ফলাফল</p>
                    <div className="w-[82%] h-[22%] mt-6 rounded-xl bg-white shadow-inner" />
                  </div>
                )}

                {/* Result Badges next to "লটারির ফলাফল" */}
                {(() => {
                  const meta = getWinResultMeta(settledPopup.resultNumber);
                  const modeLabel =
                    MODE_OPTIONS.find((m) => m.id === settledPopup.mode)?.label || 'WinGo 30sec';
                  return (
                    <>
                      <div className="absolute top-[47.8%] -translate-y-1/2 left-[45%] right-[11%] flex items-center gap-1.5">
                        <span
                          className="inline-flex items-center justify-center rounded-[5px] px-2 py-[3px] text-[10.5px] font-bold italic text-white leading-none shadow-xs border border-white/25 whitespace-nowrap"
                          style={{ background: meta.chipBg }}
                        >
                          {meta.colorLabel}
                        </span>
                        <span
                          className="inline-flex items-center justify-center w-[22px] h-[22px] rounded-full text-[11px] font-extrabold text-white leading-none shadow-xs border border-white/25 shrink-0 tabular-nums"
                          style={{ background: meta.chipBg }}
                        >
                          {settledPopup.resultNumber}
                        </span>
                        <span
                          className="inline-flex items-center justify-center rounded-[5px] px-2 py-[3px] text-[10.5px] font-bold text-white leading-none shadow-xs border border-white/25 whitespace-nowrap"
                          style={{ background: meta.chipBg }}
                        >
                          {meta.sizeBn}
                        </span>
                      </div>

                      {/* White Receipt Ticket Bonus Details */}
                      <div className="absolute top-[58.2%] bottom-[25.5%] left-[17%] right-[17%] flex flex-col items-center justify-center text-center px-2">
                        <p className="text-[13px] font-bold text-[#F54E4E] leading-tight">
                          বোনাস
                        </p>
                        <p className="font-display font-black text-[23px] leading-tight text-[#F54E4E] tabular-nums mt-0.5">
                          ৳{settledPopup.payout.toFixed(2)}
                        </p>
                        <p className="text-[11px] font-semibold italic text-[#5B606A] leading-tight mt-1 whitespace-nowrap">
                          সমস্যা: {modeLabel}
                        </p>
                        <p className="text-[11px] font-bold italic text-[#5B606A] tabular-nums leading-tight mt-0.5 whitespace-nowrap">
                          {settledPopup.periodNumber}
                        </p>
                      </div>
                    </>
                  );
                })()}

                {/* Interactive 3s Auto-Close Toggle Hotspot */}
                <button
                  type="button"
                  aria-label="Toggle 3s auto-close"
                  onClick={() => setWinPopupAutoClose((prev) => !prev)}
                  className="absolute bottom-[9.5%] left-[12%] w-[58%] min-h-[44px] flex items-center justify-end pr-2 cursor-pointer"
                >
                  {!winPopupAutoClose && (
                    <span className="text-[10px] font-semibold text-white/95 bg-black/25 px-1.5 py-0.5 rounded">
                      স্থগিত
                    </span>
                  )}
                </button>
              </div>

              {/* Circular Dismiss Button */}
              <button
                type="button"
                aria-label="Close win popup"
                onClick={() => setSettledPopup(null)}
                className="mt-1 w-11 h-11 rounded-full border-2 border-white/85 bg-black/35 text-white flex items-center justify-center shadow-lg hover:bg-black/55 active:scale-95 transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* How to play Rules Modal */}
      <AnimatePresence>
        {showHowToPlay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowHowToPlay(false)}
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-white rounded-2xl overflow-hidden shadow-xl"
            >
              <div className="bg-[#F4C427] px-4 py-3 flex items-center justify-between text-white">
                <span className="font-display italic font-bold text-[15px]">How to play</span>
                <button
                  type="button"
                  onClick={() => setShowHowToPlay(false)}
                  className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 text-[12px] text-[#374151] space-y-2 leading-relaxed max-h-[65vh] overflow-y-auto">
                <p>1. Choose 30sec, 1Min, 3Min, or 5Min Win Go draw interval. Minimum trade amount is ৳{minBet.toFixed(2)}, maximum 1 bet per round (period), and betting closes automatically during the last 5 seconds of every round.</p>
                <p>2. 2% platform service fee applies on stakes (e.g. ৳100 bet = ৳98 contract amount).</p>
                <p>3. <strong>Green</strong> (1, 3, 7, 9): pays 2x (1.5x if result is 5).</p>
                <p>4. <strong>Red</strong> (2, 4, 6, 8): pays 2x (1.5x if result is 0).</p>
                <p>5. <strong>Violet</strong> (0 or 5): pays 4.5x.</p>
                <p>6. <strong>Number (0–9)</strong>: pays 9x on exact match.</p>
                <p>7. <strong>Big (5–9) / Small (0–4)</strong>: pays 2x.</p>
              </div>
              <div className="p-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowHowToPlay(false)}
                  className="w-full h-9 rounded-full bg-[#F4C427] text-white font-bold text-[13px] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Announcement Detail Modal */}
      <AnimatePresence>
        {showAnnouncement && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAnnouncement(false)}
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-white rounded-2xl overflow-hidden shadow-xl"
            >
              <div className="bg-[#F4C427] px-4 py-3 flex items-center justify-between text-white">
                <span className="font-display italic font-bold text-[15px]">Notice</span>
                <button
                  type="button"
                  onClick={() => setShowAnnouncement(false)}
                  className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="p-4 text-[12.5px] text-[#374151] leading-relaxed">
                All Win Go periods and winning draws are synchronized globally on ZYROBET servers. Every member sees identical periods, timers, and results in real time.
              </p>
              <div className="p-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAnnouncement(false)}
                  className="w-full h-9 rounded-full bg-[#F4C427] text-white font-bold text-[13px] cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Toast ("Refresh success" / "Bet succeed") */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center"
          >
            <div className="bg-[#383838]/95 text-white rounded-2xl px-6 py-4 flex flex-col items-center gap-2 shadow-2xl min-w-[140px] max-w-[280px] text-center">
              <Check className="w-7 h-7 stroke-[2.8]" />
              <span className="text-[13px] font-semibold leading-snug">
                {toastMsg}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
