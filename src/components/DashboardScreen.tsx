import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, LogOut, X, Mail, RotateCw, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Language, UserProfile } from '../types/auth';
import type { TranslationDict } from '../i18n/translations';
import { WinningInfoFeed } from './WinningInfoFeed';
import { BottomNav, type DashboardTab } from './BottomNav';
import { DepositScreen } from './DepositScreen';
import { ReferScreen } from './ReferScreen';
import { GiftScreen } from './GiftScreen';
import { WithdrawScreen } from './WithdrawScreen';
import { WingoScreen } from './WingoScreen';
import { ZyroLogo } from './ZyroLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { auth } from '../firebase';
import {
  fetchFirestoreUserProfile,
  updateFirestoreEmail,
  type ActiveUserScreen,
} from '../services/firestoreService';
import { useSiteConfig } from '../services/siteConfigService';

interface DashboardScreenProps {
  user: UserProfile;
  token: string;
  lang: Language;
  t: TranslationDict;
  onToggleLang: () => void;
  onUserUpdated: (updater: UserProfile | ((prev: UserProfile) => UserProfile)) => void;
  onLogout: () => void;
  onScreenChange?: (screen: ActiveUserScreen) => void;
}

const VIP_WHEEL_REMOTE_URL = 'https://i.postimg.cc/jjdsZVbc/IMG-20261130-155506-477.jpg';
const VIP_WHEEL_LOCAL_FALLBACK = '/assets/aistudio/IMG_20261130_155506_477_76758125.jpg';
const PROMO_BANNER_REMOTE_URL = 'https://i.postimg.cc/SKkZpJMM/IMG-20261130-124549-369.jpg';
const PROMO_BANNER_LOCAL_FALLBACK = '/assets/aistudio/IMG_20261130_124549_369_38572401.jpg';
const LOTTERY_GAMES_REMOTE_URL = 'https://i.postimg.cc/DyCjK2cm/IMG-20261130-125703-235.jpg';
const LOTTERY_GAMES_LOCAL_FALLBACK = '/assets/aistudio/IMG_20261130_125703_235_fb323ef5.jpg';

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  user,
  token,
  onUserUpdated,
  onLogout,
  onScreenChange,
}) => {
  const siteConfig = useSiteConfig();
  const [activeTab, setActiveTab] = useState<DashboardTab>('home');
  const [showDeposit, setShowDeposit] = useState(false);
  const [depositReturnToWingo, setDepositReturnToWingo] = useState(false);
  const [showWingo, setShowWingo] = useState(false);

  useEffect(() => {
    const currentScreen: ActiveUserScreen = showDeposit
      ? 'deposit'
      : showWingo
      ? 'wingo'
      : activeTab;
    onScreenChange?.(currentScreen);
  }, [activeTab, onScreenChange, showDeposit, showWingo]);
  const [bannerSrc, setBannerSrc] = useState(VIP_WHEEL_REMOTE_URL);
  const [promoSrc, setPromoSrc] = useState(PROMO_BANNER_REMOTE_URL);
  const [lotterySrc, setLotterySrc] = useState(LOTTERY_GAMES_REMOTE_URL);
  const [activeNotice, setActiveNotice] = useState<
    | 'deposit'
    | 'withdraw'
    | 'wheel'
    | 'vip'
    | 'promo'
    | 'detail'
    | 'wingo'
    | 'k3'
    | '5d'
    | 'trxwingo'
    | 'account'
    | null
  >(null);
  const [refreshingBalance, setRefreshingBalance] = useState(false);
  const [showRefreshSuccess, setShowRefreshSuccess] = useState(false);
  const refreshToastTimerRef = useRef<number | null>(null);
  const [emailInput, setEmailInput] = useState(user.email || '');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const realBalance = typeof user.balance === 'number' ? user.balance : 0;

  const triggerRefreshSuccessToast = () => {
    if (refreshToastTimerRef.current !== null) {
      window.clearTimeout(refreshToastTimerRef.current);
    }
    setShowRefreshSuccess(true);
    refreshToastTimerRef.current = window.setTimeout(() => {
      setShowRefreshSuccess(false);
      refreshToastTimerRef.current = null;
    }, 1600);
  };

  const handleSelectTab = (tab: DashboardTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRefreshBalance = async () => {
    if (refreshingBalance) return;
    setRefreshingBalance(true);
    let refreshedOk = false;
    try {
      if (token === 'firebase' && auth.currentUser) {
        const profile = await fetchFirestoreUserProfile(auth.currentUser);
        onUserUpdated(profile);
        refreshedOk = true;
      } else {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { user?: UserProfile };
          if (data.user) {
            onUserUpdated(data.user);
          }
          refreshedOk = true;
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      setTimeout(() => {
        setRefreshingBalance(false);
        if (refreshedOk) {
          triggerRefreshSuccessToast();
        }
      }, 300);
    }
  };

  const handleBindEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailFeedback(null);
    setEmailBusy(true);
    try {
      if (token === 'firebase' && auth.currentUser) {
        const trimmed = emailInput.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
          setEmailFeedback({ ok: false, msg: 'Please enter a valid email address.' });
        } else {
          await updateFirestoreEmail(auth.currentUser.uid, trimmed);
          onUserUpdated((prev) => ({ ...prev, email: trimmed }));
          setEmailFeedback({ ok: true, msg: 'Email saved to your Firebase profile.' });
        }
      } else {
        const res = await fetch('/api/auth/bind-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ email: emailInput }),
        });
        const data = (await res.json()) as { user?: UserProfile; error?: string };
        if (!res.ok || !data.user) {
          setEmailFeedback({ ok: false, msg: data.error || 'Could not save email.' });
        } else {
          onUserUpdated(data.user);
          setEmailFeedback({ ok: true, msg: 'Email saved! You can now log in via Email too.' });
        }
      }
    } catch (err) {
      const msg = err instanceof Error && !err.message.startsWith('{')
        ? err.message
        : 'Could not save email. Please try again.';
      setEmailFeedback({ ok: false, msg });
    } finally {
      setEmailBusy(false);
    }
  };

  const openDeposit = (fromWingo = false) => {
    setDepositReturnToWingo(fromWingo);
    setShowWingo(false);
    setShowDeposit(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openWingo = () => {
    setShowDeposit(false);
    setDepositReturnToWingo(false);
    setShowWingo(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (user.isBanned) {
    return (
      <div className="min-h-screen w-full bg-[#F7F8FF] flex items-center justify-center p-5">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl text-center space-y-4 border border-red-100">
          <ZyroLogo variant="brand" size="lg" className="mx-auto" />
          <h2 className="font-display text-lg font-bold text-[#DC2626]">Account Suspended</h2>
          <p className="text-xs text-[#5A6070] leading-relaxed">
            Your account (UID: {user.uid}) has been restricted by administration. Please contact customer support.
          </p>
          <button
            type="button"
            onClick={onLogout}
            className="w-full h-10 rounded-xl bg-[#ED252C] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log out</span>
          </button>
        </div>
      </div>
    );
  }

  if (siteConfig.maintenanceMode) {
    return (
      <div className="min-h-screen w-full bg-[#F7F8FF] flex items-center justify-center p-5">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl text-center space-y-4 border border-amber-100">
          <ZyroLogo variant="brand" size="lg" className="mx-auto" />
          <h2 className="font-display text-lg font-bold text-[#1E2330]">Scheduled Maintenance</h2>
          <p className="text-xs text-[#5A6070] leading-relaxed">{siteConfig.maintenanceMessage}</p>
          <button
            type="button"
            onClick={onLogout}
            className="w-full h-10 rounded-xl bg-[#1E2330] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log out</span>
          </button>
        </div>
      </div>
    );
  }

  if (showDeposit) {
    return (
      <motion.div
        key="deposit-view"
        initial={{ opacity: 0, x: 14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      >
        <DepositScreen
          user={user}
          token={token}
          onBack={() => {
            setShowDeposit(false);
            if (depositReturnToWingo) {
              setDepositReturnToWingo(false);
              setShowWingo(true);
            }
          }}
          onUserUpdated={onUserUpdated}
        />
      </motion.div>
    );
  }

  if (showWingo) {
    return (
      <motion.div
        key="wingo-view"
        initial={{ opacity: 0, x: 14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      >
        <WingoScreen
          user={user}
          token={token}
          onBack={() => setShowWingo(false)}
          onGoDeposit={() => openDeposit(true)}
          onGoWithdraw={() => {
            setShowWingo(false);
            handleSelectTab('withdraw');
          }}
          onUserUpdated={onUserUpdated}
        />
      </motion.div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-white flex flex-col pb-24">
      {/* Persistent Top Header across all 4 tabs (Home, Refer, Gift, Withdraw) */}
      <header className="w-full h-[58px] bg-white border-b border-[#ECEEF4] sticky top-0 z-40 flex items-center">
        <div className="w-full max-w-5xl mx-auto px-3.5 sm:px-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setEmailFeedback(null);
              setEmailInput(user.email || '');
              setActiveNotice('account');
            }}
            className="flex items-center min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED252C] rounded-lg pr-1"
            aria-label="ZYROBET Account"
          >
            <ZyroLogo variant="brand" size="lg" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => openDeposit(false)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-gradient-to-b from-[#FF6A6C] to-[#F34548] text-white font-medium text-[14px] flex items-center gap-1 shadow-[0_2px_8px_rgba(243,69,72,0.28)] hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowDown className="w-4 h-4 stroke-[2.5]" />
              <span>Deposit</span>
            </button>
          </div>
        </div>
      </header>

      {activeTab === 'home' && (
        <motion.div
          key="tab-home"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Wheel of fortune & VIP privileges banner directly below header */}
          <div className="w-full max-w-5xl mx-auto px-2.5 sm:px-6 pt-2.5">
            <div className="relative w-full max-w-[640px] overflow-hidden rounded-xl">
              <img
                src={bannerSrc}
                alt="Wheel of fortune and VIP privileges"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (bannerSrc !== VIP_WHEEL_LOCAL_FALLBACK) {
                    setBannerSrc(VIP_WHEEL_LOCAL_FALLBACK);
                  }
                }}
                className="w-full h-auto block select-none object-cover"
              />
              <div className="absolute inset-0 grid grid-cols-2">
                <button
                  type="button"
                  onClick={() => setActiveNotice('wheel')}
                  aria-label="Wheel of fortune"
                  className="w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
                />
                <button
                  type="button"
                  onClick={() => setActiveNotice('vip')}
                  aria-label="VIP privileges"
                  className="w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
                />
              </div>
            </div>
          </div>

          {/* Main promotional banner directly below Wheel & VIP */}
          <div className="w-full max-w-5xl mx-auto px-2.5 sm:px-6 pt-2.5">
            <button
              type="button"
              onClick={() => setActiveNotice('promo')}
              aria-label="ZYROBET Play and Win Banner"
              className="block w-full max-w-[640px] overflow-hidden rounded-xl shadow-[0_4px_14px_rgba(16,24,40,0.08)] hover:brightness-[0.98] active:scale-[0.995] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED252C]"
            >
              <img
                src={promoSrc}
                alt="ZYROBET খেলুন এবং জিতুন"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (promoSrc !== PROMO_BANNER_LOCAL_FALLBACK) {
                    setPromoSrc(PROMO_BANNER_LOCAL_FALLBACK);
                  }
                }}
                className="w-full h-auto block select-none object-cover"
              />
            </button>
          </div>

          {/* Announcement Bar + Wallet Balance Row below promo banner */}
          <section className="w-full max-w-5xl mx-auto px-2.5 sm:px-6 pt-3 pb-4">
            <div className="w-full max-w-[640px] space-y-4">
              {/* Announcement Bar */}
              <div className="w-full rounded-full bg-[#FFFDF0] border border-[#EED982] pl-3.5 pr-1.5 py-1.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    className="w-5 h-5 text-[#111318] shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 9.5H7.8L12.5 5.5V18.5L7.8 14.5H4C3.45 14.5 3 14.05 3 13.5V10.5C3 9.95 3.45 9.5 4 9.5Z"
                      fill="currentColor"
                    />
                    <path
                      d="M15.5 8.8C16.4 9.7 16.9 10.8 16.9 12C16.9 13.2 16.4 14.3 15.5 15.2"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M18.2 6.5C19.7 8 20.5 9.9 20.5 12C20.5 14.1 19.7 16 18.2 17.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                  <p className="text-[13px] text-[#1E2330] truncate">
                    {siteConfig.announcementText}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveNotice('detail')}
                  className="min-h-[34px] px-4 py-1 rounded-full bg-[#F4C427] hover:bg-[#E7B61A] text-[#111318] font-semibold text-[13px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Detail
                </button>
              </div>

              {/* Wallet Balance & Withdraw / Deposit Action Buttons */}
              <div className="flex items-center justify-between gap-3 px-1">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] text-[#3B404D] font-medium">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      className="w-4.5 h-4.5 shrink-0"
                      aria-hidden="true"
                    >
                      <rect x="2.5" y="5" width="19" height="14" rx="3" fill="#F1522A" />
                      <path
                        d="M15 10.5H21.5V13.5H15C14.17 13.5 13.5 12.83 13.5 12C13.5 11.17 14.17 10.5 15 10.5Z"
                        fill="#FF9B7D"
                      />
                      <circle cx="15.5" cy="12" r="0.9" fill="#FFFFFF" />
                    </svg>
                    <span>Wallet balance</span>
                  </div>

                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-display text-[22px] font-extrabold text-[#111318] tabular-nums leading-none">
                      ৳ {realBalance.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={handleRefreshBalance}
                      aria-label="Refresh wallet balance"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full text-[#3B404D] hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <RotateCw
                        className={`w-4 h-4 stroke-[2.2] ${refreshingBalance ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSelectTab('withdraw')}
                    className="relative overflow-hidden min-w-[92px] h-[56px] px-3.5 rounded-xl bg-gradient-to-br from-[#FFA448] via-[#FF9136] to-[#FF7F2A] text-white flex flex-col items-center justify-center gap-0.5 shadow-[0_4px_12px_rgba(255,145,54,0.28)] hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-15 bg-[radial-gradient(circle_at_50%_20%,#ffffff_0%,transparent_65%)]"
                    />
                    <ArrowUp className="w-4 h-4 stroke-[2.5] relative z-10" />
                    <span className="text-[13px] font-medium leading-tight relative z-10">
                      Withdraw
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDeposit(false)}
                    className="relative overflow-hidden min-w-[92px] h-[56px] px-3.5 rounded-xl bg-gradient-to-br from-[#FF6165] via-[#FA484D] to-[#F1353B] text-white flex flex-col items-center justify-center gap-0.5 shadow-[0_4px_12px_rgba(241,53,59,0.28)] hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-15 bg-[radial-gradient(circle_at_50%_20%,#ffffff_0%,transparent_65%)]"
                    />
                    <ArrowDown className="w-4 h-4 stroke-[2.5] relative z-10" />
                    <span className="text-[13px] font-medium leading-tight relative z-10">
                      Deposit
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Lottery 4-Game System below Wallet Balance */}
          <section className="w-full max-w-5xl mx-auto px-1.5 sm:px-6 pt-2 pb-4">
            <div className="relative w-full max-w-[640px] overflow-hidden rounded-xl">
              <img
                src={lotterySrc}
                alt="Lottery Games: Win Go, K3, 5D, Trx Wingo"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (lotterySrc !== LOTTERY_GAMES_LOCAL_FALLBACK) {
                    setLotterySrc(LOTTERY_GAMES_LOCAL_FALLBACK);
                  }
                }}
                className="w-full h-auto block select-none object-cover"
              />
              <div className="absolute top-[11%] bottom-0 inset-x-0 grid grid-cols-2 grid-rows-2 gap-2.5 p-1">
                <button
                  type="button"
                  onClick={openWingo}
                  aria-label="Play Win Go"
                  className="w-full h-full rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAB91F]"
                />
                <button
                  type="button"
                  onClick={() => setActiveNotice('k3')}
                  aria-label="Play K3"
                  className="w-full h-full rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAB91F]"
                />
                <button
                  type="button"
                  onClick={() => setActiveNotice('5d')}
                  aria-label="Play 5D"
                  className="w-full h-full rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAB91F]"
                />
                <button
                  type="button"
                  onClick={() => setActiveNotice('trxwingo')}
                  aria-label="Play Trx Wingo"
                  className="w-full h-full rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAB91F]"
                />
              </div>
            </div>
          </section>

          {/* Member Winning Information Feed (Win Go with 4% tax deducted) */}
          <WinningInfoFeed />
        </motion.div>
      )}

      {activeTab === 'refer' && (
        <motion.div
          key="tab-refer"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          <ReferScreen
            user={user}
            token={token}
            onBack={() => handleSelectTab('home')}
            onLogout={onLogout}
          />
        </motion.div>
      )}

      {activeTab === 'gift' && (
        <motion.div
          key="tab-gift"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          <GiftScreen
            user={user}
            token={token}
            onBack={() => handleSelectTab('home')}
            onBalanceUpdated={(nextBalance) =>
              onUserUpdated((prev) => ({ ...prev, balance: nextBalance }))
            }
          />
        </motion.div>
      )}

      {activeTab === 'withdraw' && (
        <motion.div
          key="tab-withdraw"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          <WithdrawScreen
            user={user}
            token={token}
            onBack={() => handleSelectTab('home')}
            onUserUpdated={onUserUpdated}
          />
        </motion.div>
      )}

      {/* Remaining dashboard workspace below */}
      <main
        className={
          activeTab === 'refer'
            ? 'flex-1 bg-[#F8F9FB]'
            : activeTab === 'gift' || activeTab === 'withdraw'
            ? 'flex-1 bg-[#F4F5FA]'
            : 'flex-1 bg-white'
        }
      />

      {/* Fixed Bottom Navigation (Home, Refer, Gift, Withdraw) */}
      <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      {/* Lightweight modal for interactive controls */}
      <AnimatePresence>
        {activeNotice && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-xs bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden"
            >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="font-display font-bold text-sm text-[#1E2330]">
                {activeNotice === 'deposit' && 'Deposit'}
                {activeNotice === 'withdraw' && 'Withdraw'}
                {activeNotice === 'wheel' && 'Wheel of fortune'}
                {activeNotice === 'vip' && 'VIP privileges'}
                {activeNotice === 'promo' && 'ZYROBET Promotion'}
                {activeNotice === 'detail' && 'Security Announcement'}
                {activeNotice === 'wingo' && 'Win Go'}
                {activeNotice === 'k3' && 'K3'}
                {activeNotice === '5d' && '5D'}
                {activeNotice === 'trxwingo' && 'Trx Wingo'}
                {activeNotice === 'account' && 'ZYROBET Account'}
              </span>
              <button
                type="button"
                onClick={() => setActiveNotice(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 text-sm text-[#5A6070]">
              {activeNotice === 'account' ? (
                <>
                  <div className="space-y-1 text-xs bg-[#F7F8FF] p-3 rounded-xl">
                    <p className="text-[#7D8496]">
                      UID: <span className="font-semibold text-[#1E2330] tabular-nums">{user.uid}</span>
                    </p>
                    <p className="text-[#7D8496]">
                      Phone: <span className="font-semibold text-[#1E2330] tabular-nums">{user.fullPhone}</span>
                    </p>
                    <p className="text-[#7D8496] truncate">
                      Email: <span className="font-semibold text-[#1E2330]">{user.email || 'Not linked'}</span>
                    </p>
                  </div>

                  <form onSubmit={handleBindEmail} className="space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-[#1E2330]">
                      <Mail className="w-3.5 h-3.5 text-[#ED252C]" />
                      <span>Link Email (for Email Login)</span>
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="you@example.com"
                        className="flex-1 min-w-0 h-9 px-2.5 bg-[#F7F8FF] rounded-lg text-xs text-[#1E2330] focus:outline-none focus:ring-2 focus:ring-[#ED252C]"
                      />
                      <button
                        type="submit"
                        disabled={emailBusy}
                        className="px-3 h-9 rounded-lg bg-[#1E2330] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {emailBusy ? '...' : 'Save'}
                      </button>
                    </div>
                    {emailFeedback && (
                      <p className={`text-[11px] ${emailFeedback.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                        {emailFeedback.msg}
                      </p>
                    )}
                  </form>

                  <PWAInstallButton variant="card" />

                  {user.email?.toLowerCase() === 'mdpc651@gmail.com' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNotice(null);
                        window.location.hash = '#/admin';
                      }}
                      className="w-full h-10 rounded-xl bg-slate-900 text-white font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-slate-800 transition-all cursor-pointer"
                    >
                      <span>Open Admin Panel (#/admin)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onLogout}
                    className="w-full h-10 rounded-xl bg-[#ED252C] text-white font-semibold text-xs flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Log out</span>
                  </button>
                </>
              ) : (
                <p className="text-xs leading-relaxed">
                  {activeNotice === 'deposit' &&
                    `Current wallet balance: ৳ ${realBalance.toFixed(2)}. Deposit channels will be configured in the next update.`}
                  {activeNotice === 'withdraw' &&
                    `Available balance: ৳ ${realBalance.toFixed(2)}. Withdrawals will be configured in the next update.`}
                  {activeNotice === 'wheel' && 'Wheel of fortune feature will be configured in the next update.'}
                  {activeNotice === 'vip' && 'VIP privileges feature will be configured in the next update.'}
                  {activeNotice === 'promo' && 'Promotion & game entry will be configured in the next update.'}
                  {activeNotice === 'detail' && siteConfig.announcementText}
                  {(activeNotice === 'wingo' ||
                    activeNotice === 'k3' ||
                    activeNotice === '5d' ||
                    activeNotice === 'trxwingo') &&
                    `Game room selected (${activeNotice.toUpperCase()}). Real wallet balance: ৳ ${realBalance.toFixed(2)}. Game play logic will be connected in the next update.`}
                </p>
              )}
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
      {/* Centered Refresh Success Toast */}
      <AnimatePresence>
        {showRefreshSuccess && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center"
          >
            <div className="bg-[#383838]/95 text-white rounded-2xl px-6 py-4 flex flex-col items-center gap-2 shadow-2xl min-w-[140px] text-center">
              <Check className="w-7 h-7 stroke-[2.8]" />
              <span className="text-[13px] font-semibold leading-snug whitespace-nowrap">
                Refresh success
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
