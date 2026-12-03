import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCw,
  Check,
  FileText,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  SavedWithdrawAccount,
  UserProfile,
  WithdrawCategory,
  WithdrawChannel,
  WithdrawalOrder,
} from '../types/auth';
import { auth } from '../firebase';
import {
  createFirestoreWithdrawalOrder,
  fetchFirestoreUserProfile,
  saveFirestorePayoutAccount,
  subscribeFirestorePayoutAccounts,
  subscribeFirestoreWithdrawals,
} from '../services/firestoreService';
import { useSiteConfig } from '../services/siteConfigService';

interface WithdrawScreenProps {
  user: UserProfile;
  token: string;
  onBack: () => void;
  onUserUpdated: (updater: UserProfile | ((prev: UserProfile) => UserProfile)) => void;
}

type SubView = 'main' | 'methods' | 'add' | 'history';

const MAX_ACCOUNTS = 2;

function formatWithdrawTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

const EWalletSvg: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="8" width="20" height="15" rx="3.5" fill="#4B7BF5" />
    <path d="M7 8L17.5 4.5C18.6 4.1 19.7 4.9 19.7 6.1V8H7Z" fill="#93B4FF" />
    <rect x="16" y="13.5" width="8.5" height="4.5" rx="2.25" fill="#DCE7FF" />
    <circle cx="18.5" cy="15.75" r="1.1" fill="#4B7BF5" />
  </svg>
);

const UsdtSvg: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <circle cx="14" cy="14" r="11" fill="#16A37A" />
    <path
      d="M9 9.5H19V11.8H15.2V13.4C17.4 13.55 19 14.1 19 14.75C19 15.4 17.4 15.95 15.2 16.1V19.5H12.8V16.1C10.6 15.95 9 15.4 9 14.75C9 14.1 10.6 13.55 12.8 13.4V11.8H9V9.5ZM14 15.4C16.2 15.4 17.6 15.05 17.6 14.75C17.6 14.45 16.2 14.1 14 14.1C11.8 14.1 10.4 14.45 10.4 14.75C10.4 15.05 11.8 15.4 14 15.4Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const WithdrawScreen: React.FC<WithdrawScreenProps> = ({
  user,
  token,
  onBack,
  onUserUpdated,
}) => {
  const [subView, setSubView] = useState<SubView>('main');
  const [category, setCategory] = useState<WithdrawCategory>('e-wallet');
  const [accounts, setAccounts] = useState<SavedWithdrawAccount[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalOrder[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [loadingData, setLoadingData] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [amountInput, setAmountInput] = useState('');
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);
  const [withdrawFeedback, setWithdrawFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Add account form state
  const [addChannel, setAddChannel] = useState<WithdrawChannel | ''>('');
  const [addFullName, setAddFullName] = useState('');
  const [addAccountNo, setAddAccountNo] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [showAddedToast, setShowAddedToast] = useState(false);
  const [showRefreshToast, setShowRefreshToast] = useState(false);

  const siteConfig = useSiteConfig();
  const minWithdraw = siteConfig.minWithdraw;
  const maxWithdraw = siteConfig.maxWithdraw;
  const dailyLimit = siteConfig.dailyWithdrawLimit;
  const withdrawEnabled = siteConfig.withdrawEnabled;

  const realBalance = typeof user.balance === 'number' ? user.balance : 0;
  const needToBet = typeof user.needToBet === 'number' ? user.needToBet : 0;
  const withdrawableBalance = needToBet > 0 ? 0 : realBalance;

  const todayStr = new Date().toISOString().slice(0, 10);
  const usedToday = withdrawals.filter((w) => w.createdAt.slice(0, 10) === todayStr).length;
  const remainingToday = Math.max(0, dailyLimit - usedToday);

  const categoryAccounts = accounts.filter((a) => a.category === category);
  const activeAccount =
    categoryAccounts.find((a) => a.id === selectedAccountId) || categoryAccounts[0] || null;
  const firstEWalletAccount = accounts.find((a) => a.category === 'e-wallet') || null;
  const totalSavedCount = accounts.length;
  const canAddMoreAccounts = totalSavedCount < MAX_ACCOUNTS;

  // Keep selectedAccountId valid when category or saved accounts change
  useEffect(() => {
    if (categoryAccounts.length > 0 && !categoryAccounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(categoryAccounts[0].id);
    }
  }, [category, accounts, selectedAccountId]);

  const loadExpressSummary = async () => {
    if (token === 'firebase') return;
    try {
      const res = await fetch('/api/withdrawals/summary', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        balance?: number;
        needToBet?: number;
        accounts?: SavedWithdrawAccount[];
        withdrawals?: WithdrawalOrder[];
      };
      if (Array.isArray(data.accounts)) {
        setAccounts(data.accounts);
      }
      if (Array.isArray(data.withdrawals)) {
        setWithdrawals(data.withdrawals);
      }
      if (typeof data.balance === 'number' || typeof data.needToBet === 'number') {
        onUserUpdated({
          ...user,
          balance: typeof data.balance === 'number' ? data.balance : user.balance,
          needToBet: typeof data.needToBet === 'number' ? data.needToBet : user.needToBet,
        });
      }
    } catch {
      // ignore transient network failure
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (token === 'firebase') {
      if (!auth.currentUser) {
        setLoadingData(false);
        return;
      }
      setLoadingData(true);
      const unsubAccounts = subscribeFirestorePayoutAccounts(auth.currentUser.uid, (list) => {
        setAccounts(list);
        setLoadingData(false);
      });
      const unsubWithdrawals = subscribeFirestoreWithdrawals(auth.currentUser.uid, (orders) => {
        setWithdrawals(orders);
      });
      return () => {
        unsubAccounts();
        unsubWithdrawals();
      };
    }

    void loadExpressSummary();
  }, [token, user.id]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    let ok = false;
    try {
      if (token === 'firebase' && auth.currentUser) {
        const profile = await fetchFirestoreUserProfile(auth.currentUser);
        onUserUpdated(profile);
        ok = true;
      } else {
        await loadExpressSummary();
        ok = true;
      }
    } catch {
      // ignore refresh failure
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

  const openAddForm = () => {
    if (!canAddMoreAccounts) return;
    setAddError(null);
    setAddAccountNo('');
    if (category === 'e-wallet') {
      setAddChannel('');
      setAddFullName(firstEWalletAccount ? firstEWalletAccount.fullName : '');
    } else {
      setAddChannel('USDT-TRC20');
      setAddFullName('USDT TRC20');
    }
    setSubView('add');
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAccount || !canAddMoreAccounts) return;
    setAddError(null);

    if (!addChannel) {
      setAddError('Please choose a payout type.');
      return;
    }

    setSavingAccount(true);
    try {
      const payload = {
        category,
        channel: addChannel,
        fullName: category === 'e-wallet' ? (firstEWalletAccount ? firstEWalletAccount.fullName : addFullName) : 'USDT TRC20',
        accountNumber: addAccountNo,
      };

      if (token === 'firebase' && auth.currentUser) {
        const saved = await saveFirestorePayoutAccount(auth.currentUser.uid, payload);
        setSelectedAccountId(saved.id);
      } else {
        const res = await fetch('/api/withdrawals/accounts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          account?: SavedWithdrawAccount;
          accounts?: SavedWithdrawAccount[];
          error?: string;
        };
        if (!res.ok || !data.account) {
          setAddError(data.error || 'Could not save payout account.');
          return;
        }
        if (Array.isArray(data.accounts)) {
          setAccounts(data.accounts);
        } else {
          setAccounts((prev) => [...prev, data.account!]);
        }
        setSelectedAccountId(data.account.id);
      }

      setSubView('methods');
      setShowAddedToast(true);
      setTimeout(() => setShowAddedToast(false), 1800);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to save payout account.');
    } finally {
      setSavingAccount(false);
    }
  };

  const parsedAmount = Number(amountInput);
  const isAmountInBounds =
    amountInput.trim().length > 0 &&
    Number.isFinite(parsedAmount) &&
    parsedAmount >= minWithdraw &&
    parsedAmount <= maxWithdraw;

  const canSubmitWithdraw =
    withdrawEnabled &&
    !submittingWithdraw &&
    activeAccount !== null &&
    needToBet === 0 &&
    remainingToday > 0 &&
    isAmountInBounds &&
    parsedAmount <= realBalance;

  const receivedAmount = isAmountInBounds ? parsedAmount : 0;

  const handleSelectAll = () => {
    setWithdrawFeedback(null);
    if (withdrawableBalance <= 0) {
      setAmountInput('0');
      return;
    }
    const capped = Math.min(withdrawableBalance, maxWithdraw);
    setAmountInput(String(Math.floor(capped * 100) / 100));
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingWithdraw) return;
    setWithdrawFeedback(null);

    if (!withdrawEnabled) {
      setWithdrawFeedback({ ok: false, msg: 'Withdrawals are temporarily paused by admin.' });
      return;
    }
    if (!activeAccount) {
      setWithdrawFeedback({ ok: false, msg: 'Please add and select a payout account first.' });
      return;
    }
    if (needToBet > 0) {
      setWithdrawFeedback({
        ok: false,
        msg: `Need to bet ৳${needToBet.toFixed(2)} more to be able to withdraw.`,
      });
      return;
    }
    if (remainingToday <= 0) {
      setWithdrawFeedback({
        ok: false,
        msg: `Daily withdrawal limit (${dailyLimit} times) reached.`,
      });
      return;
    }
    if (!isAmountInBounds) {
      setWithdrawFeedback({
        ok: false,
        msg: `Withdrawal amount range is ৳${minWithdraw.toFixed(2)}-৳${maxWithdraw.toLocaleString('en-US', {
          minimumFractionDigits: 2,
        })}.`,
      });
      return;
    }
    if (parsedAmount > realBalance) {
      setWithdrawFeedback({ ok: false, msg: 'Insufficient withdrawable balance.' });
      return;
    }

    setSubmittingWithdraw(true);
    try {
      if (token === 'firebase' && auth.currentUser) {
        const result = await createFirestoreWithdrawalOrder(
          auth.currentUser.uid,
          activeAccount,
          parsedAmount,
          withdrawals
        );
        const nextBal = result.balance;
        onUserUpdated((prev) => ({ ...prev, balance: nextBal }));
        setAmountInput('');
        setWithdrawFeedback({
          ok: true,
          msg: `Withdrawal request ৳${result.withdrawal.amount.toFixed(2)} submitted to ${activeAccount.channel} (${activeAccount.maskedAccount}).`,
        });
      } else {
        const res = await fetch('/api/withdrawals', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            accountId: activeAccount.id,
            amount: parsedAmount,
          }),
        });
        const data = (await res.json()) as {
          withdrawal?: WithdrawalOrder;
          balance?: number;
          error?: string;
        };
        if (!res.ok || !data.withdrawal) {
          setWithdrawFeedback({ ok: false, msg: data.error || 'Could not submit withdrawal.' });
        } else {
          setWithdrawals((prev) => [data.withdrawal!, ...prev]);
          if (typeof data.balance === 'number') {
            const nextBal = data.balance;
            onUserUpdated((prev) => ({ ...prev, balance: nextBal }));
          }
          setAmountInput('');
          setWithdrawFeedback({
            ok: true,
            msg: `Withdrawal request ৳${data.withdrawal.amount.toFixed(2)} submitted to ${activeAccount.channel} (${activeAccount.maskedAccount}).`,
          });
        }
      }
    } catch (err) {
      setWithdrawFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'Unable to submit withdrawal.',
      });
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  // Sub-view 3: Add E-Wallet / USDT Payment Method Form (Screenshot 3)
  if (subView === 'add') {
    const isAddReady =
      Boolean(addChannel) &&
      addAccountNo.trim().length >= 6 &&
      (category === 'usdt' || Boolean(firstEWalletAccount) || addFullName.trim().length >= 2);

    return (
      <div className="w-full min-h-[calc(100vh-132px)] bg-[#F8F9FB] flex flex-col pb-20">
        <header className="sticky top-[58px] z-30 bg-white border-b border-[#ECEEF4]">
          <div className="max-w-[640px] mx-auto px-3 h-[52px] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSubView(categoryAccounts.length > 0 ? 'methods' : 'main')}
              aria-label="Back"
              className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-full text-[#111318] hover:bg-slate-100 cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2]" />
            </button>
            <h1 className="font-display italic font-bold text-[17px] text-[#111318]">
              {category === 'e-wallet' ? 'E-Wallet Payment Method' : 'USDT Payment Method'}
            </h1>
            <span className="w-10" />
          </div>
        </header>

        <form onSubmit={handleSaveAccount} className="w-full max-w-[640px] mx-auto px-4 pt-4 space-y-4 flex-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {category === 'e-wallet' ? <EWalletSvg /> : <UsdtSvg />}
              <span className="font-display italic font-bold text-[16px] text-[#111318]">
                {category === 'e-wallet' ? 'E-Wallet' : 'USDT'}
              </span>
            </div>
            <span className="text-xs text-[#7D8496] tabular-nums">
              Saved {totalSavedCount}/{MAX_ACCOUNTS}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="block font-display italic font-bold text-[14px] text-[#111318]">
              Choose type
            </label>
            <div className="relative">
              <select
                value={addChannel}
                onChange={(e) => {
                  setAddChannel(e.target.value as WithdrawChannel);
                  setAddError(null);
                }}
                className="w-full h-11 px-3.5 pr-9 rounded-lg bg-white border border-[#ECEEF4] text-sm text-[#111318] appearance-none focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
              >
                {category === 'e-wallet' ? (
                  <>
                    <option value="">Please choose</option>
                    <option value="BKASH">BKASH</option>
                    <option value="NAGAD">NAGAD</option>
                  </>
                ) : (
                  <option value="USDT-TRC20">TRC20</option>
                )}
              </select>
              <ChevronDown className="w-4 h-4 text-[#7D8496] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {category === 'e-wallet' ? (
            <>
              <div className="space-y-1.5">
                <label className="block font-display italic font-bold text-[14px] text-[#111318]">
                  Full name
                </label>
                <input
                  type="text"
                  value={firstEWalletAccount ? firstEWalletAccount.fullName : addFullName}
                  onChange={(e) => {
                    setAddFullName(e.target.value);
                    setAddError(null);
                  }}
                  readOnly={Boolean(firstEWalletAccount)}
                  placeholder="Please enter Full name"
                  maxLength={80}
                  className={`w-full h-11 px-3.5 rounded-lg border border-[#ECEEF4] text-sm text-[#111318] placeholder:italic placeholder:text-[#A3AAB8] focus:outline-none focus:ring-2 focus:ring-[#EAB91F] ${
                    firstEWalletAccount ? 'bg-[#F1F2F6] text-[#4B5563]' : 'bg-white'
                  }`}
                />
                <p className="text-[12px] italic leading-snug text-[#D4A017] pt-0.5">
                  ✓{' '}
                  {firstEWalletAccount
                    ? `Full name is locked to "${firstEWalletAccount.fullName}" for all future payout methods.`
                    : 'This is your first payout account. The name will be locked once saved, and all future withdrawal methods must use the same name.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block font-display italic font-bold text-[14px] text-[#111318]">
                  Account
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={addAccountNo}
                  onChange={(e) => {
                    setAddAccountNo(e.target.value);
                    setAddError(null);
                  }}
                  placeholder="Please enter Account (e.g. 01XXXXXXXXX)"
                  maxLength={20}
                  className="w-full h-11 px-3.5 rounded-lg bg-white border border-[#ECEEF4] text-sm text-[#111318] tabular-nums placeholder:italic placeholder:text-[#A3AAB8] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                />
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <label className="block font-display italic font-bold text-[14px] text-[#111318]">
                Wallet Address (TRC20)
              </label>
              <input
                type="text"
                value={addAccountNo}
                onChange={(e) => {
                  setAddAccountNo(e.target.value);
                  setAddError(null);
                }}
                placeholder="Please enter TRC20 Address (starts with T)"
                maxLength={64}
                className="w-full h-11 px-3.5 rounded-lg bg-white border border-[#ECEEF4] text-sm text-[#111318] placeholder:italic placeholder:text-[#A3AAB8] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
              />
            </div>
          )}

          {addError && (
            <p role="alert" className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {addError}
            </p>
          )}

          <div className="pt-4">
            <button
              type="submit"
              disabled={savingAccount}
              className={`w-full h-12 rounded-xl font-display italic font-bold text-[15px] transition-all cursor-pointer ${
                isAddReady
                  ? 'bg-gradient-to-r from-[#F4CA31] to-[#EAB91F] text-white shadow-[0_4px_14px_rgba(234,185,31,0.3)] hover:brightness-95'
                  : 'bg-[#C4C9D6] text-[#111318]'
              } disabled:opacity-60`}
            >
              {savingAccount ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Sub-view 2: Saved Payment Methods Selection Screen (Screenshot 4)
  if (subView === 'methods') {
    return (
      <div className="w-full min-h-[calc(100vh-132px)] bg-[#F4F5FA] flex flex-col pb-20">
        <header className="sticky top-[58px] z-30 bg-white border-b border-[#ECEEF4]">
          <div className="max-w-[640px] mx-auto px-3 h-[52px] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSubView('main')}
              aria-label="Back to Withdraw"
              className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-full text-[#111318] hover:bg-slate-100 cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2]" />
            </button>
            <h1 className="font-display italic font-bold text-[17px] text-[#111318]">
              {category === 'e-wallet' ? 'E-Wallet Payment Method' : 'USDT Payment Method'}
            </h1>
            <span className="w-10" />
          </div>
        </header>

        <div className="w-full max-w-[640px] mx-auto px-3.5 pt-3.5 space-y-3">
          {categoryAccounts.map((acc) => {
            const selected = activeAccount?.id === acc.id;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  setSelectedAccountId(acc.id);
                  setSubView('main');
                }}
                className="w-full bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.04)] text-left cursor-pointer hover:bg-[#FAFBFD] transition-colors"
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-[#F1F2F6]">
                  <div className="flex items-center gap-2.5">
                    {acc.category === 'e-wallet' ? <EWalletSvg className="w-6 h-6" /> : <UsdtSvg className="w-6 h-6" />}
                    <span className="font-display italic font-extrabold text-[15px] text-[#111318]">
                      {acc.channel}
                    </span>
                  </div>
                  <span
                    className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                      selected
                        ? 'border-[#EAB91F] bg-[#EAB91F] text-white'
                        : 'border-[#D1D5DB] bg-white'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                </div>

                <div className="pt-2.5 space-y-1">
                  <p className="text-[13px] italic text-[#5A6070]">{acc.fullName}</p>
                  <p className="text-[14px] italic font-medium text-[#5A6070] tabular-nums">
                    {acc.maskedAccount}
                  </p>
                </div>
              </button>
            );
          })}

          {canAddMoreAccounts ? (
            <button
              type="button"
              onClick={openAddForm}
              className="w-full h-12 rounded-2xl border-2 border-dashed border-[#D7DBE6] bg-white hover:border-[#EAB91F] text-[#5A6070] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#EAB91F]" />
              <span>Add Payout Account ({totalSavedCount}/{MAX_ACCOUNTS})</span>
            </button>
          ) : (
            <div className="bg-[#FFFBEB] border border-[#F3D779] rounded-xl px-4 py-3 text-xs text-[#926B00] text-center">
              Maximum {MAX_ACCOUNTS} payout accounts saved ({totalSavedCount}/{MAX_ACCOUNTS}). You cannot add more numbers.
            </div>
          )}
        </div>

        {/* Added successfully toast matching Screenshot 4 */}
        <AnimatePresence>
          {showAddedToast && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center"
            >
              <div className="bg-[#4B4B4B]/95 text-white rounded-2xl px-6 py-5 flex flex-col items-center gap-2 shadow-2xl max-w-[150px] text-center">
                <Check className="w-8 h-8 stroke-[3]" />
                <span className="text-xs italic font-semibold leading-snug">
                  Added successfully
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Sub-view 4: Full Withdrawal History
  if (subView === 'history') {
    return (
      <div className="w-full min-h-[calc(100vh-132px)] bg-[#F4F5FA] flex flex-col pb-20">
        <header className="sticky top-[58px] z-30 bg-white border-b border-[#ECEEF4]">
          <div className="max-w-[640px] mx-auto px-3 h-[52px] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSubView('main')}
              aria-label="Back to Withdraw"
              className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-full text-[#111318] hover:bg-slate-100 cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2]" />
            </button>
            <h1 className="font-display italic font-bold text-[17px] text-[#111318]">
              Withdrawal history
            </h1>
            <span className="w-10" />
          </div>
        </header>

        <div className="w-full max-w-[640px] mx-auto px-3.5 pt-3.5 space-y-3">
          {withdrawals.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 flex flex-col items-center justify-center shadow-[0_2px_10px_rgba(16,24,40,0.03)]">
              <svg viewBox="0 0 180 120" fill="none" className="w-40 h-24" aria-hidden="true">
                <path d="M18 82C32 62 54 64 72 78C90 62 118 58 142 74C152 80 162 82 168 82H18Z" fill="#F2F3F7" />
                <rect x="64" y="30" width="46" height="58" rx="4" fill="#DCDFE8" />
                <path d="M104 30H114C117 30 119 32 119 35V40H104V30Z" fill="#C9CDD8" />
                <path d="M54 80H100C102 80 104 82 104 84V88H56C53 88 51 85 52 82L54 80Z" fill="#C9CDD8" />
              </svg>
              <p className="text-xs italic text-[#A3AAB8] mt-1">No data</p>
            </div>
          ) : (
            withdrawals.map((w) => (
              <article
                key={w.orderNumber}
                className="bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.04)] space-y-2"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#F1F3F8]">
                  <span className="font-display font-bold text-sm text-[#111318]">
                    {w.channel}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      w.status === 'Complete'
                        ? 'text-emerald-600'
                        : w.status === 'Failed'
                        ? 'text-red-600'
                        : 'text-[#D49B00]'
                    }`}
                  >
                    {w.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#7D8496]">Amount</span>
                  <span className="font-bold text-[#111318] tabular-nums">৳{w.amount.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#7D8496]">Account</span>
                  <span className="text-[#4B5563] tabular-nums">{w.maskedAccount}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#7D8496]">Order</span>
                  <span className="text-[#6B7280] tabular-nums">{w.orderNumber}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#7D8496]">Time</span>
                  <span className="text-[#6B7280] tabular-nums">{formatWithdrawTime(w.createdAt)}</span>
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    );
  }

  // Main Withdraw Screen (Screenshots 1, 2, 5)
  return (
    <div className="w-full min-h-[calc(100vh-132px)] bg-[#F4F5FA] pb-6">
      {/* Sticky Sub-Header below main ZYROBET header */}
      <header className="sticky top-[58px] z-30 bg-white border-b border-[#ECEEF4]">
        <div className="max-w-[640px] mx-auto px-3 h-[52px] flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Home"
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-full text-[#111318] hover:bg-slate-100 cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2]" />
          </button>

          <h1 className="font-display italic font-bold text-[17px] text-[#111318]">
            Withdraw
          </h1>

          <button
            type="button"
            onClick={() => setSubView('history')}
            className="min-h-[40px] px-1 text-[13px] italic font-semibold text-[#1E2330] hover:text-[#D49B00] transition-colors cursor-pointer whitespace-nowrap"
          >
            Withdrawal history
          </button>
        </div>
      </header>

      <div className="w-full max-w-[640px] mx-auto px-3.5 pt-3 space-y-3.5">
        {/* Yellow Available Balance Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#F4CA31] via-[#ECC024] to-[#E5B218] p-4 min-h-[126px] text-white shadow-[0_6px_18px_rgba(234,185,31,0.22)]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 w-52 h-52 rounded-full bg-white/10"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-14 -bottom-16 w-48 h-48 rounded-full bg-white/10"
          />

          <div className="relative z-10 flex items-center gap-2 text-[14px] italic font-semibold text-white/95">
            <svg viewBox="0 0 24 24" fill="none" className="w-4.5 h-4.5 shrink-0" aria-hidden="true">
              <rect x="2.5" y="5" width="19" height="14" rx="2.8" fill="#FDE68A" />
              <rect x="14.5" y="10" width="7" height="4" rx="2" fill="#F59E0B" />
            </svg>
            <span>Available balance</span>
          </div>

          <div className="relative z-10 mt-3 flex items-center gap-2.5">
            <span className="font-display text-[26px] font-extrabold tracking-tight tabular-nums leading-none">
              ৳{realBalance.toFixed(2)}
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              aria-label="Refresh balance"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-full hover:bg-white/15 transition-colors cursor-pointer"
            >
              <RotateCw className={`w-4.5 h-4.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </section>

        {/* E-Wallet & USDT Switcher */}
        <section className="grid grid-cols-2 gap-3 max-w-[260px]">
          <button
            type="button"
            onClick={() => setCategory('e-wallet')}
            className={`h-[92px] rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
              category === 'e-wallet'
                ? 'bg-gradient-to-b from-[#F5C72E] to-[#EBB91C] text-white shadow-[0_6px_16px_rgba(234,185,31,0.28)]'
                : 'bg-white text-[#5A6070] shadow-[0_2px_10px_rgba(16,24,40,0.04)]'
            }`}
          >
            <EWalletSvg className="w-8 h-8" />
            <span className="text-[13px] italic font-semibold">E-Wallet</span>
          </button>

          <button
            type="button"
            onClick={() => setCategory('usdt')}
            className={`h-[92px] rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
              category === 'usdt'
                ? 'bg-gradient-to-b from-[#F5C72E] to-[#EBB91C] text-white shadow-[0_6px_16px_rgba(234,185,31,0.28)]'
                : 'bg-white text-[#5A6070] shadow-[0_2px_10px_rgba(16,24,40,0.04)]'
            }`}
          >
            <UsdtSvg className="w-8 h-8" />
            <span className="text-[13px] italic font-semibold">USDT</span>
          </button>
        </section>

        {/* Saved Account Selector or + Add Card */}
        {loadingData ? (
          <div className="bg-white rounded-2xl p-5 text-center text-xs text-[#9CA3AF]">
            Loading payout accounts...
          </div>
        ) : activeAccount ? (
          <button
            type="button"
            onClick={() => setSubView('methods')}
            className="w-full bg-white rounded-2xl px-4 py-3.5 shadow-[0_2px_10px_rgba(16,24,40,0.04)] flex items-center justify-between text-left hover:bg-[#FAFBFD] transition-colors cursor-pointer"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {activeAccount.category === 'e-wallet' ? (
                  <EWalletSvg className="w-5 h-5" />
                ) : (
                  <UsdtSvg className="w-5 h-5" />
                )}
                <span className="font-display italic font-extrabold text-[15px] text-[#111318]">
                  {activeAccount.channel}
                </span>
              </div>
              <p className="text-[14px] italic text-[#5A6070] tabular-nums">
                {activeAccount.maskedAccount}
              </p>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-[#9CA3AF]">
              <span className="tabular-nums">
                {totalSavedCount}/{MAX_ACCOUNTS}
              </span>
              <ChevronRight className="w-5 h-5 text-[#9CA3AF]" />
            </div>
          </button>
        ) : canAddMoreAccounts ? (
          <button
            type="button"
            onClick={openAddForm}
            className="w-full bg-white rounded-2xl py-4 px-4 shadow-[0_2px_10px_rgba(16,24,40,0.04)] flex flex-col items-center justify-center gap-1.5 hover:bg-[#FAFBFD] transition-colors cursor-pointer"
          >
            <span className="w-9 h-9 rounded-lg border-2 border-dashed border-[#C7CCD8] flex items-center justify-center text-[#9CA3AF]">
              <Plus className="w-5 h-5" />
            </span>
            <span className="text-xs italic font-semibold text-[#9CA3AF]">Add</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              const otherCat: WithdrawCategory = category === 'e-wallet' ? 'usdt' : 'e-wallet';
              setCategory(otherCat);
            }}
            className="w-full bg-white rounded-2xl py-4 px-4 shadow-[0_2px_10px_rgba(16,24,40,0.04)] text-center space-y-1 cursor-pointer"
          >
            <p className="text-xs font-semibold text-[#D49B00]">
              Maximum {MAX_ACCOUNTS} payout accounts already saved ({totalSavedCount}/{MAX_ACCOUNTS})
            </p>
            <p className="text-[11px] text-[#7D8496]">
              Tap to switch to your saved payout method.
            </p>
          </button>
        )}

        {/* Withdraw Input + Rules Card */}
        <form
          onSubmit={handleWithdrawSubmit}
          className="bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.04)] space-y-3"
        >
          <div className="h-11 rounded-full bg-[#F2F3F7] px-4 flex items-center gap-2.5">
            <span className="font-display text-lg font-bold text-[#EAB91F] shrink-0">৳</span>
            <input
              type="number"
              inputMode="numeric"
              min={minWithdraw}
              max={maxWithdraw}
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                setWithdrawFeedback(null);
              }}
              placeholder="0"
              className="w-full bg-transparent text-[15px] italic font-bold text-[#EAB91F] placeholder:text-[#EAB91F] tabular-nums focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between text-[12.5px]">
            <span className="italic font-semibold text-[#EAB91F] tabular-nums">
              Withdrawable balance ৳{withdrawableBalance.toFixed(2)}
            </span>
            <button
              type="button"
              onClick={handleSelectAll}
              className="px-4 py-0.5 rounded border border-[#EAB91F] text-[#EAB91F] text-xs italic font-semibold hover:bg-[#FFFBEB] cursor-pointer"
            >
              All
            </button>
          </div>

          <div className="flex items-center justify-between text-[12.5px]">
            <span className="italic font-semibold text-[#5A6070]">
              Withdrawal amount received
            </span>
            <span className="italic font-bold text-[#EAB91F] tabular-nums">
              ৳{receivedAmount.toFixed(2)}
            </span>
          </div>

          {withdrawFeedback && (
            <div
              className={`rounded-xl px-3 py-2 text-xs flex items-start gap-2 ${
                withdrawFeedback.ok
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {withdrawFeedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              )}
              <span>{withdrawFeedback.msg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmitWithdraw}
            className={`w-full h-11 rounded-full font-display italic font-bold text-[15px] transition-all cursor-pointer ${
              canSubmitWithdraw
                ? 'bg-gradient-to-r from-[#F6CF3E] to-[#EAB91F] text-white shadow-[0_4px_12px_rgba(234,185,31,0.3)] hover:brightness-95'
                : 'bg-[#C4C9D6] text-white/95 cursor-not-allowed'
            }`}
          >
            {submittingWithdraw ? 'Submitting...' : 'Withdraw'}
          </button>

          {/* Rules List matching Screenshot 1 & 2 (min ৳500.00 + turnover needToBet) */}
          <div className="border border-[#ECEEF4] rounded-xl p-3.5 space-y-2 text-[12px] leading-relaxed text-[#6B7280] italic">
            <div className="flex items-start gap-2">
              <span className="text-[#F4CA31] text-[10px] leading-[18px] shrink-0">◆</span>
              <p>
                Need to bet{' '}
                <span className="text-[#ED252C] font-semibold tabular-nums">
                  ৳{needToBet.toFixed(2)}
                </span>{' '}
                to be able to withdraw
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[#F4CA31] text-[10px] leading-[18px] shrink-0">◆</span>
              <p>
                Withdraw time{' '}
                <span className="text-[#ED252C] font-semibold tabular-nums">00:00-23:55</span>
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[#F4CA31] text-[10px] leading-[18px] shrink-0">◆</span>
              <p>
                Inday Remaining Withdrawal Times{' '}
                <span className="text-[#ED252C] font-semibold tabular-nums">{remainingToday}</span>
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[#F4CA31] text-[10px] leading-[18px] shrink-0">◆</span>
              <p>
                Withdrawal amount range{' '}
                <span className="text-[#ED252C] font-semibold tabular-nums">
                  ৳{minWithdraw.toFixed(2)}-৳{maxWithdraw.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[#F4CA31] text-[10px] leading-[18px] shrink-0">◆</span>
              <p>
                Please check your registered bank information again before making a withdrawal. If
                your registered bank information is incorrect, our company will not be responsible
                for any losses you may incur.
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[#F4CA31] text-[10px] leading-[18px] shrink-0">◆</span>
              <p>
                If your registered bank information is incorrect, please contact customer service.
              </p>
            </div>
          </div>
        </form>

        {/* Withdrawal history card matching Screenshot 1 */}
        <section className="bg-white rounded-2xl p-4 shadow-[0_2px_10px_rgba(16,24,40,0.04)] space-y-3">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-md bg-[#F4CA31] flex items-center justify-center shrink-0">
              <FileText className="w-3.5 h-3.5 text-white stroke-[2.4]" />
            </span>
            <h2 className="font-display italic font-bold text-[15px] text-[#111318]">
              Withdrawal history
            </h2>
          </div>

          {withdrawals.length === 0 ? (
            <div className="py-4 flex flex-col items-center justify-center">
              <svg viewBox="0 0 180 120" fill="none" className="w-40 h-24" aria-hidden="true">
                <path
                  d="M18 82C32 62 54 64 72 78C90 62 118 58 142 74C152 80 162 82 168 82H18Z"
                  fill="#F2F3F7"
                />
                <rect x="64" y="30" width="46" height="58" rx="4" fill="#DCDFE8" />
                <path d="M104 30H114C117 30 119 32 119 35V40H104V30Z" fill="#C9CDD8" />
                <path
                  d="M54 80H100C102 80 104 82 104 84V88H56C53 88 51 85 52 82L54 80Z"
                  fill="#C9CDD8"
                />
                <rect x="115" y="72" width="22" height="16" rx="2" fill="#D5D8E2" />
                <path d="M40 72L45 84H35L40 72Z" fill="#D5D8E2" />
                <rect x="39" y="84" width="2" height="5" fill="#C9CDD8" />
              </svg>
              <p className="text-xs italic text-[#A3AAB8] mt-1">No data</p>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F2F6]">
              {withdrawals.slice(0, 3).map((w) => (
                <div key={w.orderNumber} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111318] truncate">
                      {w.channel} · {w.maskedAccount}
                    </p>
                    <p className="text-[11px] text-[#7D8496] tabular-nums">
                      {formatWithdrawTime(w.createdAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-extrabold text-[#111318] tabular-nums">
                      -৳{w.amount.toFixed(2)}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        w.status === 'Complete'
                          ? 'text-emerald-600'
                          : w.status === 'Failed'
                          ? 'text-red-600'
                          : 'text-[#D49B00]'
                      }`}
                    >
                      {w.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setSubView('history')}
            className="w-full h-10 rounded-full border border-[#EAB91F] text-[#EAB91F] font-display italic font-semibold text-sm hover:bg-[#FFFBEB] transition-colors cursor-pointer"
          >
            All history
          </button>
        </section>
      </div>

      {/* Centered Refresh success toast */}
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
