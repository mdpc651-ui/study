import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, RotateCw, X, Copy, Check, BookOpen, FileText, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { DepositMethod, DepositOrder, UserProfile } from '../types/auth';
import { auth } from '../firebase';
import {
  createFirestoreDepositOrder,
  fetchFirestoreUserProfile,
  submitFirestoreDepositReceipt,
  subscribeFirestoreDeposits,
} from '../services/firestoreService';
import { PayServiceGateway } from './PayServiceGateway';
import { useSiteConfig } from '../services/siteConfigService';

interface DepositScreenProps {
  user: UserProfile;
  token: string;
  onBack: () => void;
  onUserUpdated: (updater: UserProfile | ((prev: UserProfile) => UserProfile)) => void;
}

interface DepositChannel {
  id: string;
  name: string;
  rangeLabel: string;
  min: number;
  max: number;
}

const NAGAD_ICON_URL = 'https://i.postimg.cc/hzGx5kG0/pay-Name-Icon2-20250425144805vkly.png';
const BKASH_ICON_URL = 'https://i.postimg.cc/WF4rHB4n/pay-Name-Icon-20250425144747c11y.png';

const CHANNELS_BY_METHOD: Record<DepositMethod, DepositChannel[]> = {
  Nagad: [
    { id: 'popopay-na', name: 'PopoPay-PSNA', rangeLabel: 'Balance:120 - 25K', min: 120, max: 25000 },
    { id: 'oppay-na', name: 'OPPAY-NA', rangeLabel: 'Balance:120 - 50K', min: 120, max: 50000 },
    { id: 'gopayps-nagad', name: 'GoPayPS-NAGAD', rangeLabel: 'Balance:120 - 50K', min: 120, max: 50000 },
    { id: 'starpago-na', name: 'StarPago-NA', rangeLabel: 'Balance:120 - 50K', min: 120, max: 50000 },
    { id: 'ttpay-nagad', name: 'TTPay-NAGAD', rangeLabel: 'Balance:120 - 50K', min: 120, max: 50000 },
    { id: 'gopay-na', name: 'GOPAY-NA', rangeLabel: 'Balance:120 - 50K', min: 120, max: 50000 },
    { id: 'rolezpay-na', name: 'RolezPayPS-NA', rangeLabel: 'Balance:120 - 20K', min: 120, max: 20000 },
  ],
  bKash: [
    { id: 'popopay-bk', name: 'PopoPay-PSBK', rangeLabel: 'Balance:500 - 25K', min: 500, max: 25000 },
    { id: 'oppay-bk', name: 'OPPAY-BK', rangeLabel: 'Balance:500 - 50K', min: 500, max: 50000 },
    { id: 'gopayps-bkash', name: 'GoPayPS-BKASH', rangeLabel: 'Balance:500 - 50K', min: 500, max: 50000 },
    { id: 'starpago-bk', name: 'StarPago-BK', rangeLabel: 'Balance:500 - 50K', min: 500, max: 50000 },
    { id: 'ttpay-bkash', name: 'TTPay-BKASH', rangeLabel: 'Balance:500 - 50K', min: 500, max: 50000 },
    { id: 'gopay-bk', name: 'GOPAY-BK', rangeLabel: 'Balance:500 - 50K', min: 500, max: 50000 },
    { id: 'rolezpay-bk', name: 'RolezPayPS-BK', rangeLabel: 'Balance:500 - 20K', min: 500, max: 20000 },
  ],
};

const PRESET_AMOUNTS: { value: number; label: string }[] = [
  { value: 120, label: '120' },
  { value: 300, label: '300' },
  { value: 500, label: '500' },
  { value: 700, label: '700' },
  { value: 1000, label: '1K' },
  { value: 2000, label: '2K' },
  { value: 3000, label: '3K' },
  { value: 5000, label: '5K' },
  { value: 10000, label: '10K' },
  { value: 15000, label: '15K' },
  { value: 20000, label: '20K' },
  { value: 25000, label: '25K' },
];

function formatOrderTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const MethodIcon: React.FC<{ method: DepositMethod }> = ({ method }) => {
  const [failed, setFailed] = useState(false);
  const src = method === 'Nagad' ? NAGAD_ICON_URL : BKASH_ICON_URL;

  if (failed) {
    return (
      <span
        className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-sm text-white ${
          method === 'Nagad' ? 'bg-[#F15A22]' : 'bg-[#E2136E]'
        }`}
      >
        {method === 'Nagad' ? 'N' : 'bK'}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={method}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-10 h-10 object-contain rounded-lg"
    />
  );
};

export const DepositScreen: React.FC<DepositScreenProps> = ({
  user,
  token,
  onBack,
  onUserUpdated,
}) => {
  const siteConfig = useSiteConfig();
  const [method, setMethod] = useState<DepositMethod>('Nagad');
  const [channelId, setChannelId] = useState<string>(CHANNELS_BY_METHOD.Nagad[0].id);
  const [amountInput, setAmountInput] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);

  const [history, setHistory] = useState<DepositOrder[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedOrderNo, setCopiedOrderNo] = useState<string | null>(null);

  const [receiptOrder, setReceiptOrder] = useState<DepositOrder | null>(null);
  const [gatewayVerifying, setGatewayVerifying] = useState(false);
  const [trxIdInput, setTrxIdInput] = useState('');
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [showRefreshToast, setShowRefreshToast] = useState(false);

  const historyRef = useRef<HTMLElement>(null);

  const methodMin = method === 'bKash' ? siteConfig.bkashMinDeposit : siteConfig.nagadMinDeposit;
  const methodMax = method === 'bKash' ? siteConfig.bkashMaxDeposit : siteConfig.nagadMaxDeposit;
  const isMethodEnabled = method === 'bKash' ? siteConfig.bkashEnabled : siteConfig.nagadEnabled;

  const formatLimitBadge = (val: number) =>
    val >= 1000 && val % 1000 === 0 ? `${val / 1000}K` : String(val);

  const channels = CHANNELS_BY_METHOD[method].map((ch) => {
    const effectiveMin = methodMin;
    const effectiveMax = Math.max(effectiveMin, Math.min(methodMax, ch.max));
    return {
      ...ch,
      min: effectiveMin,
      max: effectiveMax,
      rangeLabel: `Balance:${formatLimitBadge(effectiveMin)} - ${formatLimitBadge(effectiveMax)}`,
    };
  });
  const selectedChannel = channels.find((c) => c.id === channelId) || channels[0];
  const realBalance = typeof user.balance === 'number' ? user.balance : 0;

  const presetAmounts = PRESET_AMOUNTS.some((p) => p.value === selectedChannel.min)
    ? PRESET_AMOUNTS
    : [
        ...PRESET_AMOUNTS,
        { value: selectedChannel.min, label: formatLimitBadge(selectedChannel.min) },
      ].sort((a, b) => a.value - b.value);

  const parsedAmount = Number(amountInput);
  const isAmountValid =
    isMethodEnabled &&
    amountInput.trim().length > 0 &&
    Number.isFinite(parsedAmount) &&
    parsedAmount >= selectedChannel.min &&
    parsedAmount <= selectedChannel.max;

  const fetchHistory = async () => {
    if (token === 'firebase') return;
    try {
      const res = await fetch('/api/deposits', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { deposits?: DepositOrder[] };
        setHistory(Array.isArray(data.deposits) ? data.deposits : []);
      }
    } catch {
      // ignore transient network failure
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (token === 'firebase') {
      if (!auth.currentUser) {
        setLoadingHistory(false);
        return;
      }
      setLoadingHistory(true);
      const unsub = subscribeFirestoreDeposits(auth.currentUser.uid, (orders) => {
        setHistory(orders);
        setLoadingHistory(false);
      });
      return () => unsub();
    }
    void fetchHistory();
  }, [token, user.id]);

  const handleMethodChange = (nextMethod: DepositMethod) => {
    setMethod(nextMethod);
    setChannelId(CHANNELS_BY_METHOD[nextMethod][0].id);
    setErrorMsg(null);
  };

  const handleRefreshBalance = async () => {
    if (refreshing) return;
    setRefreshing(true);
    let ok = false;
    try {
      if (token === 'firebase' && auth.currentUser) {
        const profile = await fetchFirestoreUserProfile(auth.currentUser);
        onUserUpdated(profile);
        ok = true;
      } else {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { user?: UserProfile };
          if (data.user) {
            onUserUpdated(data.user);
          }
          ok = true;
        }
        await fetchHistory();
      }
    } catch {
      // ignore transient errors
    } finally {
      setTimeout(() => {
        setRefreshing(false);
        if (ok) {
          setShowRefreshToast(true);
          setTimeout(() => setShowRefreshToast(false), 1600);
        }
      }, 300);
    }
  };

  const handleCreateDeposit = async () => {
    setErrorMsg(null);
    if (!isMethodEnabled) {
      setErrorMsg(`${method} deposit is temporarily unavailable.`);
      return;
    }
    if (!isAmountValid) {
      setErrorMsg(
        `Please enter an amount between ৳${selectedChannel.min.toLocaleString()} and ৳${selectedChannel.max.toLocaleString()}.`
      );
      return;
    }

    setCreatingOrder(true);
    const minLoadingDelay = new Promise((resolve) => setTimeout(resolve, 650));
    try {
      if (token === 'firebase' && auth.currentUser) {
        const [newOrder] = await Promise.all([
          createFirestoreDepositOrder(
            auth.currentUser.uid,
            method,
            selectedChannel.name,
            parsedAmount
          ),
          minLoadingDelay,
        ]);
        setAmountInput('');
        setReceiptOrder(newOrder);
        setGatewayVerifying(false);
        setTrxIdInput('');
        setReceiptError(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        const [res] = await Promise.all([
          fetch('/api/deposits', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              method,
              channel: selectedChannel.name,
              amount: parsedAmount,
              minAmount: selectedChannel.min,
              maxAmount: selectedChannel.max,
            }),
          }),
          minLoadingDelay,
        ]);
        const data = (await res.json()) as { deposit?: DepositOrder; error?: string };
        if (!res.ok || !data.deposit) {
          setErrorMsg(data.error || 'Could not create deposit order.');
          return;
        }

        setHistory((prev) => [data.deposit as DepositOrder, ...prev]);
        setAmountInput('');
        setReceiptOrder(data.deposit);
        setGatewayVerifying(false);
        setTrxIdInput('');
        setReceiptError(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to create deposit order. Please check your connection or verify your account.';
      setErrorMsg(msg);
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleCopyOrder = async (orderNumber: string) => {
    try {
      await navigator.clipboard.writeText(orderNumber);
      setCopiedOrderNo(orderNumber);
      setTimeout(() => setCopiedOrderNo(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptOrder) return;
    setReceiptError(null);
    const cleanTrxId = trxIdInput.trim();
    if (cleanTrxId.length < 4) {
      setReceiptError('অনুগ্রহ করে সঠিক TrxID নাম্বার লিখুন।');
      return;
    }

    setReceiptBusy(true);
    try {
      if (token === 'firebase' && auth.currentUser) {
        const result = await submitFirestoreDepositReceipt(
          auth.currentUser.uid,
          receiptOrder.orderNumber,
          cleanTrxId
        );
        onUserUpdated((prev) => ({
          ...prev,
          needToBet: result.needToBet,
          ...(typeof result.balance === 'number' ? { balance: result.balance } : {}),
        }));
        setReceiptOrder({
          ...receiptOrder,
          status: result.autoApproved ? 'Complete' : 'Submitted',
          trxId: cleanTrxId,
        });
        setGatewayVerifying(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        const res = await fetch(`/api/deposits/${encodeURIComponent(receiptOrder.orderNumber)}/receipt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ trxId: cleanTrxId }),
        });
        const data = (await res.json()) as {
          deposit?: DepositOrder;
          needToBet?: number;
          balance?: number;
          autoApproved?: boolean;
          error?: string;
        };
        if (!res.ok || !data.deposit) {
          setReceiptError(data.error || 'Could not submit receipt.');
          return;
        }

        setHistory((prev) =>
          prev.map((item) =>
            item.orderNumber === data.deposit?.orderNumber ? (data.deposit as DepositOrder) : item
          )
        );
        onUserUpdated((prev) => ({
          ...prev,
          ...(typeof data.needToBet === 'number' ? { needToBet: data.needToBet } : {}),
          ...(typeof data.balance === 'number' ? { balance: data.balance } : {}),
        }));
        setReceiptOrder(data.deposit);
        setGatewayVerifying(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to submit receipt. Please try again.';
      setReceiptError(msg);
    } finally {
      setReceiptBusy(false);
    }
  };

  if (receiptOrder) {
    return (
      <PayServiceGateway
        order={receiptOrder}
        trxIdInput={trxIdInput}
        onChangeTrxId={(val) => {
          setTrxIdInput(val);
          setReceiptError(null);
        }}
        submitting={receiptBusy}
        errorMsg={receiptError}
        verifying={gatewayVerifying}
        onSubmitTrxId={handleSubmitReceipt}
        onReturnToMerchant={() => {
          setReceiptOrder(null);
          setGatewayVerifying(false);
          setTrxIdInput('');
          setReceiptError(null);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#F4F5FA] flex flex-col pb-24">
      {/* Top Bar matching Deposit screenshot */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#ECEEF4]">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-[52px] flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-full text-[#1E2330] hover:bg-slate-100 cursor-pointer"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2]" />
          </button>

          <h1 className="font-display text-[17px] font-bold text-[#111318]">Deposit</h1>

          <button
            type="button"
            onClick={() => historyRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="min-h-[40px] px-1 text-[13px] font-medium text-[#1E2330] hover:text-[#D9A711] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Deposit history
          </button>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto px-3 sm:px-6 pt-3 space-y-3.5">
        <div className="w-full max-w-[640px] space-y-3.5">
          {/* Yellow Balance Card */}
          <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#F4CA31] via-[#ECC024] to-[#E5B218] p-4 min-h-[126px] text-white shadow-[0_6px_18px_rgba(234,185,31,0.22)]">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-10 w-52 h-52 rounded-full bg-white/10"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-14 -bottom-16 w-48 h-48 rounded-full bg-white/10"
            />

            <div className="relative z-10 flex items-center gap-2 text-[14px] font-medium text-white/95">
              <svg viewBox="0 0 24 24" fill="none" className="w-4.5 h-4.5 shrink-0" aria-hidden="true">
                <rect x="2.5" y="5" width="19" height="14" rx="2.8" fill="#FDE68A" />
                <rect x="14.5" y="10" width="7" height="4" rx="2" fill="#F59E0B" />
              </svg>
              <span>Balance</span>
            </div>

            <div className="relative z-10 mt-2.5 flex items-center gap-2.5">
              <span className="font-display text-[26px] font-extrabold tracking-tight tabular-nums leading-none">
                ৳{realBalance.toFixed(2)}
              </span>
              <button
                type="button"
                onClick={handleRefreshBalance}
                aria-label="Refresh balance"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-full hover:bg-white/15 transition-colors cursor-pointer"
              >
                <RotateCw className={`w-4.5 h-4.5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </section>

          {/* Payment Method Selector: Nagad & bKash ONLY */}
          <section className="grid grid-cols-2 gap-3 max-w-[300px]">
            {(['Nagad', 'bKash'] as DepositMethod[]).map((item) => {
              const active = method === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleMethodChange(item)}
                  className={`h-[92px] rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                    active
                      ? 'bg-gradient-to-b from-[#F5C72E] to-[#EBB91C] text-white shadow-[0_6px_16px_rgba(234,185,31,0.28)]'
                      : 'bg-white text-[#3B404D] shadow-[0_2px_10px_rgba(16,24,40,0.04)] hover:bg-[#FAFBFD]'
                  }`}
                >
                  <MethodIcon method={item} />
                  <span className="text-[13.5px] font-semibold leading-none">{item}</span>
                </button>
              );
            })}
          </section>

          {/* Select channel Card */}
          <section className="bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.03)] space-y-3.5">
            <div className="flex items-center gap-2">
              <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 shrink-0" aria-hidden="true">
                <rect x="2.5" y="5" width="19" height="14" rx="2.8" fill="#EAB91F" />
                <rect x="2.5" y="8" width="19" height="2.8" fill="#FCE588" />
                <rect x="5" y="13.5" width="5" height="2" rx="1" fill="#FFFFFF" />
              </svg>
              <h2 className="font-display text-[15.5px] font-bold text-[#1E2330]">Select channel</h2>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {channels.map((ch) => {
                const active = selectedChannel.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setChannelId(ch.id);
                      setErrorMsg(null);
                    }}
                    className={`rounded-xl px-3.5 py-2.5 text-left transition-all cursor-pointer active:scale-[0.99] ${
                      active
                        ? 'bg-gradient-to-r from-[#F4C62A] to-[#E9B71A] text-white shadow-[0_4px_12px_rgba(234,185,31,0.22)]'
                        : 'bg-[#F5F6FA] text-[#5A6070] hover:bg-[#ECEEF5]'
                    }`}
                  >
                    <p className="text-[13px] font-semibold truncate">{ch.name}</p>
                    <p
                      className={`text-[11.5px] mt-0.5 tabular-nums truncate ${
                        active ? 'text-white/90' : 'text-[#7D8496]'
                      }`}
                    >
                      {ch.rangeLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Deposit amount Card */}
          <section className="bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.03)] space-y-3.5">
            <div className="flex items-center gap-2">
              <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 shrink-0" aria-hidden="true">
                <rect x="3" y="6" width="18" height="13" rx="2.8" fill="#EAB91F" />
                <circle cx="16" cy="12.5" r="2.1" fill="#FFFFFF" />
                <path d="M6 6L14 3.5V6H6Z" fill="#F6D96B" />
              </svg>
              <h2 className="font-display text-[15.5px] font-bold text-[#1E2330]">Deposit amount</h2>
            </div>

            {!isMethodEnabled && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-medium text-amber-800">
                {method} ডিপোজিট সাময়িকভাবে বন্ধ আছে। অনুগ্রহ করে অন্য মাধ্যম ব্যবহার করুন।
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              {presetAmounts.map((preset) => {
                const active = parsedAmount === preset.value;
                const disabled =
                  !isMethodEnabled ||
                  preset.value < selectedChannel.min ||
                  preset.value > selectedChannel.max;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setAmountInput(String(preset.value));
                      setErrorMsg(null);
                    }}
                    className={`h-10 rounded-xl border text-[13.5px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer tabular-nums ${
                      active
                        ? 'border-[#EAB91F] bg-[#FFFBEB] text-[#C99600]'
                        : 'border-[#EAECEF] bg-white text-[#D9A711] hover:border-[#EAB91F]/60'
                    } disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    <span className="text-[#9CA3AF] font-normal">৳</span>
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="h-12 rounded-full bg-[#F2F3F7] px-4 flex items-center gap-3">
              <span className="font-display text-lg font-bold text-[#EAB91F] shrink-0">৳</span>
              <span className="h-5 w-px bg-[#D8DCE6] shrink-0" aria-hidden="true" />
              <input
                type="number"
                inputMode="numeric"
                min={selectedChannel.min}
                max={selectedChannel.max}
                disabled={!isMethodEnabled}
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder={`৳${selectedChannel.min.toFixed(2)} - ৳${selectedChannel.max.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                })}`}
                className="w-full bg-transparent text-[14px] font-semibold text-[#1E2330] placeholder:text-[#9CA3AF] placeholder:font-normal tabular-nums focus:outline-none disabled:opacity-60"
              />
              {amountInput.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountInput('')}
                  aria-label="Clear amount"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full text-[#9CA3AF] hover:text-[#4B5563] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs text-red-600 px-1">
                {errorMsg}
              </p>
            )}
          </section>

          {/* Recharge instructions Card */}
          <section className="bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.03)] space-y-3">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4.5 h-4.5 text-[#EAB91F]" />
              <h2 className="font-display text-[15.5px] font-bold text-[#1E2330]">
                Recharge instructions
              </h2>
            </div>

            <div className="border border-[#ECEEF5] rounded-xl p-3.5 space-y-2.5 text-[12.5px] leading-relaxed text-[#6B7280]">
              {[
                'If the transfer time is up, please fill out the deposit form again.',
                'The transfer amount must match the order you created, otherwise the money cannot be credited successfully.',
                'If you transfer the wrong amount, our company will not be responsible for the lost amount!',
                'Note: do not cancel the deposit order after the money has been transferred.',
              ].map((line) => (
                <div key={line} className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 w-1.5 h-1.5 rotate-45 bg-[#EAB91F] shrink-0"
                    aria-hidden="true"
                  />
                  <p>{line}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Real Deposit history Section (Zero fake/random records) */}
          <section ref={historyRef} className="pt-1 pb-4 space-y-3">
            <div className="flex items-center gap-2 px-1">
              <FileText className="w-4.5 h-4.5 text-[#EAB91F]" />
              <h2 className="font-display text-[15.5px] font-bold text-[#1E2330]">
                Deposit history
              </h2>
            </div>

            {loadingHistory ? (
              <div className="bg-white rounded-2xl p-6 text-center text-xs text-[#7D8496]">
                Loading deposit history...
              </div>
            ) : history.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center text-xs text-[#7D8496] shadow-[0_2px_10px_rgba(16,24,40,0.03)]">
                No deposit orders yet.
              </div>
            ) : (
              <div className="space-y-3">
                {history.map((order) => {
                  const displayStatus =
                    order.status === 'Complete'
                      ? 'Complete'
                      : order.status === 'Failed'
                      ? 'Failed'
                      : 'Pending';
                  const statusClass =
                    displayStatus === 'Complete'
                      ? 'text-[#16A34A] bg-[#ECFDF5] border-[#BBF7D0]'
                      : displayStatus === 'Failed'
                      ? 'text-[#EF4444] bg-[#FEF2F2] border-[#FECACA]'
                      : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';

                  return (
                    <article
                      key={order.orderNumber}
                      className="bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.03)] space-y-3"
                    >
                      <div className="flex items-center justify-between pb-2.5 border-b border-[#F1F3F8]">
                        <span className="px-3.5 py-1 rounded-md bg-[#16A34A] text-white text-xs font-semibold">
                          Deposit
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${statusClass}`}
                        >
                          {displayStatus}
                        </span>
                      </div>

                      <div className="space-y-2 text-[13px]">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[#7D8496]">Order amount</span>
                          <span className="font-semibold text-[#E68A1E] tabular-nums">
                            ৳{order.amount.toFixed(2)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[#7D8496]">Type</span>
                          <span className="font-medium text-[#4B5563]">{order.channel}</span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[#7D8496]">Time</span>
                          <span className="text-[#6B7280] tabular-nums">
                            {formatOrderTime(order.createdAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[#7D8496] shrink-0">Order number</span>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[#4B5563] tabular-nums truncate text-xs">
                              {order.orderNumber}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyOrder(order.orderNumber)}
                              aria-label="Copy order number"
                              className="p-1 text-[#9CA3AF] hover:text-[#4B5563] cursor-pointer shrink-0"
                            >
                              {copiedOrderNo === order.orderNumber ? (
                                <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {order.trxId && (
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[#7D8496]">TrxID</span>
                            <span className="text-[#1E2330] font-medium tabular-nums">
                              {order.trxId}
                            </span>
                          </div>
                        )}
                      </div>

                      {order.status === 'Submitted' && (
                        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[11.5px] font-medium text-[#92400E] text-center">
                          অ্যাডমিন অনুমোদনের অপেক্ষায় (Pending)
                        </div>
                      )}

                      {order.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptOrder(order);
                            setGatewayVerifying(false);
                            setTrxIdInput('');
                            setReceiptError(null);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="w-full h-10 rounded-full bg-[#F4C427] hover:bg-[#E7B61A] text-white font-semibold text-sm transition-colors cursor-pointer"
                        >
                          Submit Receipt
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Sticky Bottom Deposit Summary Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#ECEEF4] shadow-[0_-4px_16px_rgba(16,24,40,0.05)]">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0 text-[12.5px] leading-snug text-[#1E2330]">
            <p className="truncate font-medium">
              Recharge Method · <span className="font-semibold">{method}</span>
            </p>
            <p className="truncate font-medium">
              Channel · <span className="font-semibold">{selectedChannel.name}</span>
            </p>
          </div>

          <button
            type="button"
            disabled={creatingOrder}
            onClick={handleCreateDeposit}
            className={`min-h-[42px] px-7 rounded-lg font-display font-semibold text-sm transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isAmountValid
                ? 'bg-gradient-to-r from-[#F4C62A] to-[#E9B71A] text-white shadow-[0_4px_12px_rgba(234,185,31,0.3)] hover:brightness-95'
                : 'bg-[#D3D6E0] text-[#7D8496]'
            } disabled:opacity-70`}
          >
            {creatingOrder ? '...' : 'Deposit'}
          </button>
        </div>
      </div>

      {/* Loading Pay Service Gateway Overlay */}
      <AnimatePresence>
        {creatingOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
          >
            <div className="bg-[#2F333D]/95 text-white rounded-2xl px-6 py-5 flex flex-col items-center gap-2.5 shadow-2xl min-w-[180px] text-center">
              <Loader2 className="w-8 h-8 animate-spin text-[#F4C62A]" />
              <span className="text-[13px] font-semibold">পেমেন্ট পেজ লোড হচ্ছে...</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Refresh Success Toast */}
      <AnimatePresence>
        {showRefreshToast && (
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
