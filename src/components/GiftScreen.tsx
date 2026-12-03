import React, { useEffect, useState } from 'react';
import { BookOpen, Calendar, ChevronLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import type { GiftRedemptionRecord, UserProfile } from '../types/auth';
import { auth } from '../firebase';
import {
  redeemFirestoreGiftCode,
  subscribeFirestoreGiftHistory,
} from '../services/firestoreService';

interface GiftScreenProps {
  user: UserProfile;
  token: string;
  onBack: () => void;
  onBalanceUpdated: (nextBalance: number) => void;
}

const CROWN_REMOTE_URL = 'https://i.postimg.cc/d381g8SH/redeem-Crown-BVSxo-0H.png';
const CROWN_LOCAL_FALLBACK = '/assets/aistudio/redeemCrown-BVSxo-0H_2816ad1b.png';

function formatClaimedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${h}:${min}`;
}

export const GiftScreen: React.FC<GiftScreenProps> = ({
  user,
  token,
  onBack,
  onBalanceUpdated,
}) => {
  const [crownSrc, setCrownSrc] = useState(CROWN_REMOTE_URL);
  const [giftCodeInput, setGiftCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [history, setHistory] = useState<GiftRedemptionRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  useEffect(() => {
    let active = true;

    if (token === 'firebase' && auth.currentUser) {
      setLoadingHistory(true);
      const unsub = subscribeFirestoreGiftHistory(auth.currentUser.uid, (items) => {
        if (!active) return;
        setHistory(items);
        setLoadingHistory(false);
      });
      return () => {
        active = false;
        unsub();
      };
    }

    const loadExpressHistory = async () => {
      setLoadingHistory(true);
      try {
        const res = await fetch('/api/gifts/history', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          if (active) setLoadingHistory(false);
          return;
        }
        const data = (await res.json()) as {
          history?: GiftRedemptionRecord[];
        };
        if (active) {
          setHistory(Array.isArray(data.history) ? data.history : []);
          setLoadingHistory(false);
        }
      } catch {
        if (active) setLoadingHistory(false);
      }
    };

    void loadExpressHistory();
    return () => {
      active = false;
    };
  }, [token, user.id]);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanCode = giftCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setFeedback({ ok: false, msg: 'Please enter a gift code.' });
      return;
    }

    setFeedback(null);
    setSubmitting(true);

    try {
      if (token === 'firebase' && auth.currentUser) {
        const result = await redeemFirestoreGiftCode(auth.currentUser.uid, cleanCode);
        if (typeof result.balance === 'number') {
          onBalanceUpdated(result.balance);
        }
        setGiftCodeInput('');
        setFeedback({
          ok: true,
          msg:
            result.redemption.type === 'cash'
              ? `Success! ৳${result.redemption.amount.toFixed(2)} credited to your wallet.`
              : `Coupon saved! ৳${result.redemption.amount.toFixed(2)} added to My Top-Up Coupons.`,
        });
      } else {
        const res = await fetch('/api/gifts/redeem', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ code: cleanCode }),
        });
        const data = (await res.json()) as {
          redemption?: GiftRedemptionRecord;
          balance?: number;
          error?: string;
        };
        if (!res.ok || !data.redemption) {
          setFeedback({ ok: false, msg: data.error || 'Could not redeem gift code.' });
        } else {
          setHistory((prev) => [data.redemption!, ...prev]);
          if (typeof data.balance === 'number') {
            onBalanceUpdated(data.balance);
          }
          setGiftCodeInput('');
          setFeedback({
            ok: true,
            msg:
              data.redemption.type === 'cash'
                ? `Success! ৳${data.redemption.amount.toFixed(2)} credited to your wallet.`
                : `Coupon saved! ৳${data.redemption.amount.toFixed(2)} added to My Top-Up Coupons.`,
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to redeem gift code.';
      setFeedback({ ok: false, msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full min-h-[calc(100vh-132px)] bg-[#F4F5FA] pb-6">
      <div className="w-full max-w-[640px] mx-auto">
        {/* Top Yellow Gradient Hero */}
        <div className="relative overflow-hidden bg-gradient-to-b from-[#F4CA31] to-[#EAB91F] px-4 pt-3 pb-12">
          <div className="relative z-10 flex items-center justify-between">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Home"
              className="w-9 h-9 -ml-1.5 rounded-full flex items-center justify-center text-[#111318] hover:bg-black/10 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2]" />
            </button>
          </div>

          <div className="relative z-10 mt-3 pr-32">
            <h1 className="font-display italic font-extrabold text-white text-[26px] leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
              Hi
            </h1>
            <p className="font-display italic font-bold text-white/95 text-[15px] mt-1">
              We have a gift for you
            </p>
          </div>

          {/* Crown Graphic */}
          <img
            src={crownSrc}
            alt="Gift Crown"
            referrerPolicy="no-referrer"
            onError={() => {
              if (crownSrc !== CROWN_LOCAL_FALLBACK) {
                setCrownSrc(CROWN_LOCAL_FALLBACK);
              }
            }}
            className="pointer-events-none select-none absolute right-2 -bottom-4 w-36 h-36 sm:w-40 sm:h-40 object-contain opacity-95"
          />
        </div>

        {/* Main Card Stack */}
        <div className="px-3.5 space-y-3.5 -mt-5 relative z-10">
          {/* Card 1: Enter Gift Code */}
          <form
            onSubmit={handleRedeem}
            className="bg-white rounded-2xl shadow-[0_4px_16px_rgba(16,24,40,0.05)] p-4 space-y-3.5"
          >
            <h2 className="font-display italic font-bold text-[#111318] text-[15px]">
              Please enter the gift code below
            </h2>

            <input
              type="text"
              value={giftCodeInput}
              onChange={(e) => setGiftCodeInput(e.target.value)}
              placeholder="Please enter gift code"
              maxLength={32}
              autoCapitalize="characters"
              className="w-full h-11 px-4 rounded-xl bg-[#F4F5F7] text-sm text-[#111318] placeholder:italic placeholder:text-[#A3AAB8] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
            />

            {feedback && (
              <div
                className={`rounded-xl px-3 py-2 text-xs flex items-start gap-2 ${
                  feedback.ok
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {feedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                )}
                <span>{feedback.msg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-full bg-gradient-to-r from-[#F6CF3E] to-[#EAB91F] text-white font-display italic font-semibold text-[15px] shadow-[0_4px_12px_rgba(234,185,31,0.3)] hover:brightness-95 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
            >
              {submitting ? 'Receiving...' : 'Receive'}
            </button>
          </form>

          {/* Card 2: History */}
          <div className="bg-white rounded-2xl shadow-[0_4px_16px_rgba(16,24,40,0.05)] p-4">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-[#F4CA31] flex items-center justify-center shrink-0">
                <Calendar className="w-3.5 h-3.5 text-white stroke-[2.4]" />
              </span>
              <h2 className="font-display italic font-bold text-[#111318] text-[15px]">
                History
              </h2>
            </div>

            {loadingHistory ? (
              <div className="py-10 text-center text-xs text-[#9CA3AF] italic">
                Loading history...
              </div>
            ) : history.length === 0 ? (
              <div className="py-6 flex flex-col items-center justify-center">
                <svg
                  viewBox="0 0 180 120"
                  fill="none"
                  className="w-44 h-28"
                  aria-hidden="true"
                >
                  <path
                    d="M18 82C32 62 54 64 72 78C90 62 118 58 142 74C152 80 162 82 168 82H18Z"
                    fill="#F2F3F7"
                  />
                  <rect x="64" y="30" width="46" height="58" rx="4" fill="#DCDFE8" />
                  <path
                    d="M104 30H114C117 30 119 32 119 35V40H104V30Z"
                    fill="#C9CDD8"
                  />
                  <path
                    d="M54 80H100C102 80 104 82 104 84V88H56C53 88 51 85 52 82L54 80Z"
                    fill="#C9CDD8"
                  />
                  <rect x="115" y="72" width="22" height="16" rx="2" fill="#D5D8E2" />
                  <path d="M40 72L45 84H35L40 72Z" fill="#D5D8E2" />
                  <rect x="39" y="84" width="2" height="5" fill="#C9CDD8" />
                  <path d="M148 75L152 84H144L148 75Z" fill="#D5D8E2" />
                  <rect x="147.2" y="84" width="1.6" height="4" fill="#C9CDD8" />
                </svg>
                <p className="text-xs italic text-[#A3AAB8] mt-1">No data</p>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[#F1F2F6]">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111318] tracking-wide truncate">
                        {item.code}
                      </p>
                      <p className="text-[11px] text-[#7D8496] mt-0.5 tabular-nums">
                        {item.type === 'cash'
                          ? 'Cash Gift'
                          : `Top-Up Coupon (Min ৳${item.minSpend.toFixed(0)})`}{' '}
                        • {formatClaimedDate(item.claimedAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-extrabold text-[#111318] tabular-nums">
                        +৳ {item.amount.toFixed(2)}
                      </p>
                      <p
                        className={`text-[11px] font-semibold mt-0.5 ${
                          item.status === 'Received' ? 'text-emerald-600' : 'text-[#D49B00]'
                        }`}
                      >
                        {item.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 3: Redemption Notes */}
          <div className="bg-white rounded-2xl shadow-[0_4px_16px_rgba(16,24,40,0.05)] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-[#F4CA31] flex items-center justify-center shrink-0">
                <BookOpen className="w-3.5 h-3.5 text-white stroke-[2.4]" />
              </span>
              <h2 className="font-display italic font-bold text-[#111318] text-[15px]">
                Redemption Notes
              </h2>
            </div>

            <div className="border border-[#ECEEF4] rounded-xl p-3.5 space-y-2.5 text-[12px] leading-relaxed text-[#7D8496] italic">
              <div className="flex items-start gap-2">
                <span className="text-[#F4CA31] text-[11px] leading-[18px] shrink-0">◆</span>
                <p>
                  One code claims one gift. Cash is credited directly; coupons go to &ldquo;My Top-Up
                  Coupons&rdquo;.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-[#F4CA31] text-[11px] leading-[18px] shrink-0">◆</span>
                <p>
                  Coupons have a spending threshold and a validity period, please use them before they
                  expire.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
