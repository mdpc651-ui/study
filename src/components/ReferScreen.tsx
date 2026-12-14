import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronDown,
  Search,
  Copy,
  Check,
  SlidersHorizontal,
  X,
  UserPlus,
  RotateCw,
  LogOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  ReferralLevelStats,
  ReferralMemberSummary,
  ReferralSummaryResponse,
  UserProfile,
} from '../types/auth';
import { auth } from '../firebase';
import { fetchFirestoreReferrals } from '../services/firestoreService';
import { useSiteConfig } from '../services/siteConfigService';
import { sanitizeReferralDomain } from '../types/siteConfig';

interface ReferScreenProps {
  user: UserProfile;
  token: string;
  onBack: () => void;
  onLogout: () => void;
}

const DEFAULT_LEVELS: ReferralLevelStats[] = [1, 2, 3].map((lvl) => ({
  level: lvl as 1 | 2 | 3,
  numberOfRegister: 0,
  depositedTraders: 0,
  depositNumber: 0,
  depositAmount: 0,
  numberOfTraders: 0,
  totalTrade: 0,
  firstDepositCount: 0,
  firstDepositAmount: 0,
}));

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayIso(): string {
  const now = new Date(Date.now() - 86400000);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const ReferScreen: React.FC<ReferScreenProps> = ({ user, token, onBack, onLogout }) => {
  const [uidInput, setUidInput] = useState('');
  const [appliedUid, setAppliedUid] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | '1' | '2' | '3'>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');

  const [levels, setLevels] = useState<ReferralLevelStats[]>(DEFAULT_LEVELS);
  const [members, setMembers] = useState<ReferralMemberSummary[]>([]);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [invitationCode, setInvitationCode] = useState(user.personalInviteCode);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const fetchReferrals = useCallback(
    async (opts?: { uid?: string; level?: string; date?: string }) => {
      const uidVal = opts?.uid !== undefined ? opts.uid : appliedUid;
      const levelVal = opts?.level !== undefined ? opts.level : levelFilter;
      const dateVal = opts?.date !== undefined ? opts.date : dateFilter;

      setLoading(true);
      setErrorMsg(null);
      try {
        let data: ReferralSummaryResponse;
        if (token === 'firebase' && auth.currentUser) {
          data = await fetchFirestoreReferrals(
            auth.currentUser.uid,
            user.personalInviteCode,
            { level: levelVal, date: dateVal, uid: uidVal }
          );
        } else {
          const params = new URLSearchParams();
          if (levelVal && levelVal !== 'all') params.set('level', levelVal);
          if (dateVal && dateVal !== 'all') params.set('date', dateVal);
          if (uidVal.trim()) params.set('uid', uidVal.trim());

          const res = await fetch(`/api/referrals?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) {
            throw new Error('Could not load referral statistics.');
          }
          data = (await res.json()) as ReferralSummaryResponse;
        }
        setInvitationCode(data.invitationCode || user.personalInviteCode);
        setLevels(Array.isArray(data.levels) && data.levels.length > 0 ? data.levels : []);
        setMembers(Array.isArray(data.members) ? data.members : []);
        setAvailableDates(Array.isArray(data.availableDates) ? data.availableDates : []);
      } catch {
        setErrorMsg('Unable to refresh referral data. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [token, appliedUid, levelFilter, dateFilter, user.personalInviteCode]
  );

  useEffect(() => {
    fetchReferrals();
  }, [fetchReferrals]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedUid(uidInput.trim());
  };

  const handleClearSearch = () => {
    setUidInput('');
    setAppliedUid('');
  };

  const siteConfig = useSiteConfig();
  const configuredReferralOrigin = sanitizeReferralDomain(siteConfig.referralDomain);

  const shareOrigin = (() => {
    if (configuredReferralOrigin) {
      return configuredReferralOrigin;
    }
    if (typeof window === 'undefined') {
      return 'https://ais-pre-ezk47nv73gekex6wnpalgk-570885706750.asia-northeast1.run.app';
    }
    const { protocol, hostname, origin } = window.location;
    if (
      protocol === 'file:' ||
      protocol === 'capacitor:' ||
      (protocol === 'https:' && hostname === 'localhost')
    ) {
      return 'https://ais-pre-ezk47nv73gekex6wnpalgk-570885706750.asia-northeast1.run.app';
    }
    return origin;
  })();

  const referralLink = `${shareOrigin}/register?invitationCode=${encodeURIComponent(
    invitationCode
  )}`;

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(invitationCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const todayIso = getTodayIso();
  const yesterdayIso = getYesterdayIso();
  const uniqueDates = Array.from(new Set([todayIso, yesterdayIso, ...availableDates]));

  return (
    <div className="w-full bg-[#F8F9FB] min-h-[calc(100vh-132px)]">
      {/* Sub-header below main ZYROBET header */}
      <header className="w-full bg-white border-b border-[#ECEEF4] sticky top-[58px] z-30">
        <div className="max-w-5xl mx-auto px-2.5 sm:px-6 h-[52px] grid grid-cols-[44px_1fr_44px] items-center">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Home"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#1E2330] hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <h1 className="font-display font-bold text-[16px] text-[#1E2330] text-center truncate">
            Onboarded data
          </h1>

          <button
            type="button"
            onClick={() => setFilterDrawerOpen(true)}
            aria-label="Filter and onboarded members"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl cursor-pointer"
          >
            <span className="w-8 h-8 rounded-lg bg-[#FFF5D1] border border-[#F2DC88] flex items-center justify-center text-[#B88400]">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-3.5 pb-8">
        <div className="w-full max-w-[640px] space-y-3">
          {/* Search onboard UID bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="w-full bg-white border border-[#ECEEF5] rounded-full p-1 pl-4 flex items-center gap-2 shadow-[0_2px_8px_rgba(16,24,40,0.03)]"
          >
            <input
              type="text"
              inputMode="numeric"
              value={uidInput}
              onChange={(e) => setUidInput(e.target.value)}
              placeholder="Search onboard UID"
              className="flex-1 min-w-0 bg-transparent text-[13px] text-[#1E2330] placeholder:text-[#8E95A5] focus:outline-none"
            />
            {uidInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear UID search"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[#8E95A5] hover:text-[#1E2330] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Search UID"
              className="h-9 w-14 rounded-full bg-gradient-to-r from-[#F4C62A] to-[#E6B318] text-[#1E2330] flex items-center justify-center shadow-[0_2px_8px_rgba(230,179,24,0.28)] hover:brightness-95 active:scale-[0.97] transition-all cursor-pointer shrink-0"
            >
              <Search className="w-4 h-4 stroke-[2.25]" />
            </button>
          </form>

          {/* Filter Dropdown Row: All levels & Date */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="relative">
              <select
                aria-label="Filter by level"
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value as 'all' | '1' | '2' | '3')}
                className="w-full h-11 pl-3.5 pr-9 bg-white border border-[#ECEEF5] rounded-xl text-[13px] font-semibold text-[#1E2330] appearance-none focus:outline-none focus:ring-2 focus:ring-[#EAB91F] cursor-pointer shadow-[0_2px_6px_rgba(16,24,40,0.03)]"
              >
                <option value="all">All levels</option>
                <option value="1">Level 1</option>
                <option value="2">Level 2</option>
                <option value="3">Level 3</option>
              </select>
              <ChevronDown className="w-4 h-4 text-[#7D8496] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </div>

            <div className="relative">
              <select
                aria-label="Filter by date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full h-11 pl-3.5 pr-9 bg-white border border-[#ECEEF5] rounded-xl text-[13px] font-semibold text-[#1E2330] appearance-none focus:outline-none focus:ring-2 focus:ring-[#EAB91F] cursor-pointer shadow-[0_2px_6px_rgba(16,24,40,0.03)] tabular-nums"
              >
                <option value="all">All dates</option>
                {uniqueDates.map((d) => (
                  <option key={d} value={d}>
                    {d === todayIso ? `Today (${d})` : d}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#7D8496] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* INVITATION LINK Primary CTA */}
          <button
            type="button"
            onClick={handleCopyInviteLink}
            className="w-full h-12 rounded-full bg-gradient-to-r from-[#F4C62A] via-[#ECC026] to-[#E6B318] text-[#1E2330] font-display font-extrabold text-[14px] tracking-wide flex items-center justify-center gap-2 shadow-[0_6px_16px_rgba(230,179,24,0.28)] hover:brightness-95 active:scale-[0.99] transition-all cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>INVITATION LINK COPIED</span>
              </>
            ) : (
              <span>INVITATION LINK</span>
            )}
          </button>

          {/* Invitation Code & Direct Referral Link Card */}
          <div className="w-full bg-white border border-[#ECEEF5] rounded-xl px-3.5 py-2.5 space-y-2 shadow-[0_2px_8px_rgba(16,24,40,0.03)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[#FFF5D1] flex items-center justify-center text-[#B88400] shrink-0">
                  <UserPlus className="w-4 h-4" />
                </span>
                <span className="text-[13px] font-semibold text-[#1E2330] whitespace-nowrap">
                  Invitation Code
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="font-display font-bold text-[14px] text-[#1E2330] tabular-nums tracking-wide">
                  {invitationCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyInviteCode}
                  aria-label="Copy invitation code"
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-[#F8F9FB] border border-[#ECEEF5] flex items-center justify-center text-[#5A6070] hover:bg-[#FFF5D1] hover:text-[#1E2330] transition-colors cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[#F0F2F7] flex items-center justify-between gap-2">
              <p className="text-[11px] text-[#7D8496] truncate tabular-nums">
                {referralLink}
              </p>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="text-[11px] font-bold text-[#B88400] hover:text-[#936800] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedLink ? 'Copied' : 'Copy link'}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-red-700">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => fetchReferrals()}
                className="inline-flex items-center gap-1 font-semibold underline cursor-pointer shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Level 1, Level 2, Level 3 Statistics Cards (White & Yellow/Gold Theme) */}
          <div className="space-y-3.5 pt-0.5">
            {(loading && levels.length === 0 ? DEFAULT_LEVELS : levels).map((stat) => (
              <section
                key={stat.level}
                className="w-full rounded-2xl bg-gradient-to-br from-[#F7CF46] via-[#ECC026] to-[#E3AE10] border border-[#DFAA0B]/40 shadow-[0_6px_18px_rgba(230,179,24,0.18)] overflow-hidden"
              >
                <div className="px-4 py-2.5 border-b border-[#8C6800]/15 flex items-center justify-between">
                  <h2 className="font-display font-bold text-[14px] text-[#1D1808]">
                    Level {stat.level} statistics
                  </h2>
                  {loading && (
                    <span className="text-[11px] font-medium text-[#4A3A0A]">Updating...</span>
                  )}
                </div>

                <div className="grid grid-cols-2">
                  {/* Row 1 */}
                  <div className="px-3 py-3 text-center border-b border-r border-[#8C6800]/15">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.numberOfRegister}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1">
                      Number of register
                    </p>
                  </div>
                  <div className="px-3 py-3 text-center border-b border-[#8C6800]/15">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.depositedTraders}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1">
                      Deposited traders
                    </p>
                  </div>

                  {/* Row 2 */}
                  <div className="px-3 py-3 text-center border-b border-r border-[#8C6800]/15">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.depositNumber}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1">
                      Deposit number
                    </p>
                  </div>
                  <div className="px-3 py-3 text-center border-b border-[#8C6800]/15">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.depositAmount.toFixed(2)}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1">
                      Deposit amount
                    </p>
                  </div>

                  {/* Row 3 */}
                  <div className="px-3 py-3 text-center border-b border-r border-[#8C6800]/15">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.numberOfTraders}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1">
                      Number of traders
                    </p>
                  </div>
                  <div className="px-3 py-3 text-center border-b border-[#8C6800]/15">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.totalTrade.toFixed(2)}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1">
                      Total trade
                    </p>
                  </div>

                  {/* Row 4 */}
                  <div className="px-3 py-3 text-center border-r border-[#8C6800]/15">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.firstDepositCount}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1 leading-snug">
                      Number of people making first deposit
                    </p>
                  </div>
                  <div className="px-3 py-3 text-center">
                    <p className="font-display font-extrabold text-[17px] text-[#1D1808] tabular-nums leading-tight">
                      {stat.firstDepositAmount.toFixed(2)}
                    </p>
                    <p className="text-[11px] font-medium text-[#463608] mt-1 leading-snug">
                      First deposit amount
                    </p>
                  </div>
                </div>
              </section>
            ))}
          </div>

          {/* Real Onboarded Members List */}
          <section className="bg-white border border-[#ECEEF5] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(16,24,40,0.03)]">
            <div className="px-4 py-3 border-b border-[#ECEEF5] flex items-center justify-between">
              <h3 className="font-display font-bold text-[14px] text-[#1E2330]">
                Onboarded members
              </h3>
              <span className="text-xs font-medium text-[#7D8496] tabular-nums">
                {members.length} {members.length === 1 ? 'member' : 'members'}
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-center text-xs text-[#7D8496]">
                Loading onboarded records...
              </div>
            ) : members.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-xs font-medium text-[#5A6070]">
                  No onboarded members match this filter.
                </p>
                <p className="text-[11px] text-[#8E95A5]">
                  Share your invitation link or code so new members register under your team.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#F0F2F7]">
                {members.map((member) => (
                  <div
                    key={`${member.level}-${member.uid}`}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-[#1E2330] tabular-nums">
                        UID {member.uid}
                      </p>
                      <p className="text-[11px] text-[#7D8496] mt-0.5 tabular-nums truncate">
                        Level {member.level} · {member.maskedPhone} · {formatDateShort(member.createdAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-display text-[13px] font-bold text-[#C28E00] tabular-nums">
                        ৳ {member.depositAmount.toFixed(2)}
                      </p>
                      <p className="text-[11px] text-[#8E95A5] tabular-nums">
                        {member.depositCount} {member.depositCount === 1 ? 'deposit' : 'deposits'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Bottom Log Out Button */}
          <div className="pt-2">
            <button
              type="button"
              onClick={onLogout}
              className="w-full h-12 rounded-full bg-white border border-[#F3D1D1] text-[#ED252C] font-display font-bold text-[14px] flex items-center justify-center gap-2 shadow-[0_2px_8px_rgba(237,37,44,0.06)] hover:bg-red-50 active:scale-[0.99] transition-all cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Custom Date Modal */}
      <AnimatePresence>
        {filterDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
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
                  Filter Onboarded Data
                </span>
                <button
                  type="button"
                  onClick={() => setFilterDrawerOpen(false)}
                  aria-label="Close filter modal"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1E2330]">
                    Custom Date
                  </label>
                  <input
                    type="date"
                    value={dateFilter === 'all' ? '' : dateFilter}
                    onChange={(e) => setDateFilter(e.target.value || 'all')}
                    className="w-full h-10 px-3 rounded-xl bg-[#F8F9FB] border border-[#ECEEF5] text-xs text-[#1E2330] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUidInput('');
                      setAppliedUid('');
                      setLevelFilter('all');
                      setDateFilter('all');
                      setFilterDrawerOpen(false);
                    }}
                    className="flex-1 h-10 rounded-xl bg-[#F2F4F8] text-[#1E2330] font-semibold text-xs hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    Reset All
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterDrawerOpen(false)}
                    className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#F4C62A] to-[#E6B318] text-[#1E2330] font-bold text-xs hover:brightness-95 transition-all cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
