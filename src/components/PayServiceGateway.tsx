import React, { useState } from 'react';
import { Copy, Check, ZoomIn, X, Info, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { DepositMethod, DepositOrder } from '../types/auth';
import { useSiteConfig } from '../services/siteConfigService';

interface PayServiceGatewayProps {
  order: DepositOrder;
  trxIdInput: string;
  onChangeTrxId: (value: string) => void;
  submitting: boolean;
  errorMsg: string | null;
  verifying: boolean;
  onSubmitTrxId: (e: React.FormEvent) => void;
  onReturnToMerchant: () => void;
}

const SEND_MONEY_GUIDE_URL = 'https://i.postimg.cc/HkNXb1FL/ng-send-money-522c21ed.png';
const NAGAD_ICON_URL = 'https://i.postimg.cc/hzGx5kG0/pay-Name-Icon2-20250425144805vkly.png';
const BKASH_ICON_URL = 'https://i.postimg.cc/WF4rHB4n/pay-Name-Icon-20250425144747c11y.png';

const WALLET_CONFIG: Record<
  DepositMethod,
  {
    walletNo: string;
    bannerBg: string;
    labelText: string;
    channelBadgeClass: string;
    channelCode: string;
    shortLabel: string;
  }
> = {
  Nagad: {
    walletNo: '01602400517',
    bannerBg: 'bg-[#EC4C3B]',
    labelText: 'NAGAD Deposit',
    channelBadgeClass: 'bg-[#FFF3E6] text-[#D97706]',
    channelCode: 'NAGAD',
    shortLabel: 'NAGAD',
  },
  bKash: {
    walletNo: '01784521903',
    bannerBg: 'bg-[#E2136E]',
    labelText: 'bKash Deposit',
    channelBadgeClass: 'bg-[#FCE7F3] text-[#DB2777]',
    channelCode: 'BKASH',
    shortLabel: 'bKash',
  },
};

export const PayServiceGateway: React.FC<PayServiceGatewayProps> = ({
  order,
  trxIdInput,
  onChangeTrxId,
  submitting,
  errorMsg,
  verifying,
  onSubmitTrxId,
  onReturnToMerchant,
}) => {
  const siteConfig = useSiteConfig();
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [guideImgFailed, setGuideImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  const baseCfg = WALLET_CONFIG[order.method] || WALLET_CONFIG.Nagad;
  const cfg = {
    ...baseCfg,
    walletNo: order.method === 'bKash' ? siteConfig.bkashNumber : siteConfig.nagadNumber,
  };
  const formattedAmountHeader = Number.isInteger(order.amount)
    ? String(order.amount)
    : order.amount.toFixed(2);
  const isTrxValid = trxIdInput.trim().length >= 4;

  const handleCopyWallet = async () => {
    try {
      await navigator.clipboard.writeText(cfg.walletNo);
      setCopiedWallet(true);
      setTimeout(() => setCopiedWallet(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen w-full bg-white flex flex-col">
      {/* Top Emerald PAY SERVICE Header matching Screenshots 1 & 3 */}
      <header className="w-full bg-[#0B6E43] text-white sticky top-0 z-30 shadow-sm">
        <div className="max-w-[540px] mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display italic font-extrabold text-[20px] leading-tight tabular-nums">
              BDT {formattedAmountHeader}
            </p>
            <p className="text-[12.5px] font-semibold text-white/95 leading-snug mt-0.5">
              কম বা বেশি টাকা পাঠান করবেন না
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2 py-0.5 rounded bg-white text-[#0B6E43] font-display font-extrabold text-[13px] tracking-wide leading-tight">
              PAY
            </span>
            <span className="font-display font-semibold text-[14px] tracking-[0.16em] text-white">
              SERVICE
            </span>
          </div>
        </div>
      </header>

      {verifying ? (
        /* Verifying ("Pending • যাচাই করা হচ্ছে") OR Instant Auto-Deposit Complete View */
        (() => {
          const isAutoCompleted = order.status === 'Complete';
          return (
            <main className="w-full max-w-[540px] mx-auto px-4 pt-7 pb-12 flex-1 flex flex-col">
              <div className="text-center space-y-1.5 mb-6">
                <h1 className="text-[22px] font-extrabold text-[#111827]">
                  {isAutoCompleted ? 'ডিপোজিট সফল হয়েছে!' : 'Pending • যাচাই করা হচ্ছে'}
                </h1>
                <p className="text-[13px] text-[#6B7280] leading-relaxed">
                  {isAutoCompleted
                    ? `অটো-ডিপোজিট চালু থাকায় আপনার ব্যালেন্সে BDT ${order.amount.toFixed(2)} সাথে সাথেই যোগ হয়েছে।`
                    : 'ট্রানজ্যাকশন আইডি জমা হয়েছে। অর্ডারটি এখন Pending অবস্থায় অ্যাডমিন অনুমোদনের অপেক্ষায় আছে।'}
                </p>
              </div>

              <section className="bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2 shadow-[0_2px_10px_rgba(16,24,40,0.03)]">
                <div className="py-3.5 border-b border-dashed border-[#E5E7EB] flex items-center justify-between gap-3">
                  <span className="text-[13px] text-[#6B7280]">অর্ডার আইডি</span>
                  <span className="text-[13px] font-mono font-medium text-[#111827] tabular-nums text-right break-all">
                    {order.orderNumber}
                  </span>
                </div>

                <div className="py-3.5 border-b border-dashed border-[#E5E7EB] flex items-center justify-between gap-3">
                  <span className="text-[13px] text-[#6B7280]">পরিমাণ</span>
                  <span className="font-display italic font-extrabold text-[17px] text-[#0B6E43] tabular-nums">
                    BDT {order.amount.toFixed(2)}
                  </span>
                </div>

                <div className="py-3.5 border-b border-dashed border-[#E5E7EB] flex items-center justify-between gap-3">
                  <span className="text-[13px] text-[#6B7280]">পেমেন্ট চ্যানেল</span>
                  <span
                    className={`px-2.5 py-0.5 rounded font-display italic font-extrabold text-[12.5px] ${cfg.channelBadgeClass}`}
                  >
                    {cfg.channelCode}
                  </span>
                </div>

                <div className="py-3.5 border-b border-dashed border-[#E5E7EB] flex items-center justify-between gap-3">
                  <span className="text-[13px] text-[#6B7280]">জমা দেওয়া TrxID</span>
                  <span className="px-2.5 py-1 rounded-md bg-[#F1F5F9] text-[#1E293B] font-mono text-[12.5px] tabular-nums">
                    {order.trxId || trxIdInput.trim()}
                  </span>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[13px] text-[#6B7280]">স্থিতি</span>
                  {isAutoCompleted ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECFDF5] border border-[#BBF7D0] text-[#15803D] text-[12.5px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
                      <span>Complete • সফল</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-[12.5px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-[#D97706]" aria-hidden="true" />
                      <span>Pending • যাচাই করা হচ্ছে</span>
                    </span>
                  )}
                </div>
              </section>

              {isAutoCompleted ? (
                <div className="mt-4 bg-[#ECFDF5] border border-[#BBF7D0] rounded-xl px-3.5 py-3 flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                  <p className="text-[12.5px] text-[#166534] leading-relaxed">
                    আপনার ওয়ালেট ব্যালেন্সে টাকা যোগ হয়ে গেছে। এখনই ফিরে গিয়ে Win Go বা অন্যান্য ফিচার ব্যবহার করতে পারবেন।
                  </p>
                </div>
              ) : (
                <div className="mt-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-3.5 py-3 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                  <p className="text-[12.5px] text-[#92400E] leading-relaxed">
                    অ্যাডমিন যাচাই করে অনুমোদন দিলে আপনার ব্যালেন্সে টাকা যোগ হবে। অনুগ্রহ করে বারবার জমা দেবেন না।
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={onReturnToMerchant}
                className="mt-5 w-full h-12 rounded-xl bg-[#0B6E43] hover:bg-[#095C38] active:scale-[0.99] text-white font-bold text-[15px] shadow-[0_4px_12px_rgba(11,110,67,0.24)] transition-all cursor-pointer"
              >
                বণিকের কাছে ফিরে যান
              </button>

              {!isAutoCompleted && (
                <p className="mt-6 text-[13px] text-[#1F2937] leading-relaxed">
                  আবার পেমেন্ট করবেন না। ভুল ট্রানজ্যাকশন আইডি দিলে একই অর্ডারে সংশোধন করুন।
                </p>
              )}
            </main>
          );
        })()
      ) : (
        /* Screenshots 1 & 2: Payment Wallet + Guide Image + TrxID Input View */
        <main className="w-full max-w-[540px] mx-auto px-4 pt-3.5 pb-12 flex-1 flex flex-col">
          {/* Red Warning Line */}
          <p className="text-[14.5px] font-bold text-[#DC2626] leading-snug">
            আপনি যদি টাকার পরিমাণ পরিবর্তন করেন (BDT {formattedAmountHeader}), আপনি ক্রেডিট পেতে সক্ষম হবেন না।
          </p>

          {/* Method Banner Card (Nagad / bKash) */}
          <div
            className={`mt-3 rounded-xl px-4 py-3 ${cfg.bannerBg} text-white flex items-center gap-3.5 shadow-[0_4px_12px_rgba(16,24,40,0.12)]`}
          >
            <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center shrink-0 p-1.5 shadow-sm">
              {!logoImgFailed ? (
                <img
                  src={order.method === 'Nagad' ? NAGAD_ICON_URL : BKASH_ICON_URL}
                  alt={order.method}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <span
                  className={`font-display font-extrabold text-sm ${
                    order.method === 'Nagad' ? 'text-[#EC4C3B]' : 'text-[#E2136E]'
                  }`}
                >
                  {order.method === 'Nagad' ? 'নগদ' : 'bKash'}
                </span>
              )}
            </div>
            <span className="font-display italic font-extrabold text-[19px] tracking-tight">
              {cfg.labelText}
            </span>
          </div>

          {/* Wallet No & Copy Box */}
          <section className="mt-3.5 space-y-1.5">
            <div className="flex items-center gap-1 font-display italic font-bold text-[15px] text-[#111827]">
              <span>Wallet No</span>
              <span className="text-[#7C3AED]">*</span>
            </div>
            <p className="text-[14px] text-[#111827] leading-snug">
              এই <span className="font-display italic font-extrabold">{cfg.shortLabel}</span> নাম্বারে শুধুমাত্র{' '}
              <span className="font-bold text-[#DC2626]">সেন্ড মানি</span> গ্রহণ করা হয়
            </p>

            <div className="mt-2 bg-[#F4F5F7] rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <span className="font-display italic font-extrabold text-[19px] text-[#111827] tabular-nums tracking-wide">
                {cfg.walletNo}
              </span>
              <button
                type="button"
                onClick={handleCopyWallet}
                aria-label="Copy wallet number"
                className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg text-[#0B6E43] hover:bg-emerald-50 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                {copiedWallet ? (
                  <>
                    <Check className="w-5 h-5 stroke-[2.5]" />
                    <span className="text-xs font-semibold">কপি হয়েছে</span>
                  </>
                ) : (
                  <Copy className="w-5 h-5 stroke-[2]" />
                )}
              </button>
            </div>
          </section>

          {/* Send Money Guide Image (User's URL) */}
          <section className="mt-4">
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label="ছবিতে ট্যাপ করে বড় করুন"
              className="relative w-full rounded-2xl border border-[#ECEEF4] bg-white overflow-hidden shadow-[0_2px_10px_rgba(16,24,40,0.04)] block cursor-pointer group"
            >
              {!guideImgFailed ? (
                <img
                  src={SEND_MONEY_GUIDE_URL}
                  alt="Send Money Guide"
                  referrerPolicy="no-referrer"
                  onError={() => setGuideImgFailed(true)}
                  className="w-full h-auto block select-none"
                />
              ) : (
                <div className="p-6 text-center bg-[#FFF8F6] text-xs text-[#6B7280]">
                  {cfg.shortLabel} অ্যাপ থেকে উপরের নাম্বারে <strong className="text-[#DC2626]">সেন্ড মানি</strong> করুন।
                </div>
              )}

              <span
                aria-hidden="true"
                className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-[#374151]/85 text-white flex items-center justify-center shadow group-hover:scale-105 transition-transform"
              >
                <ZoomIn className="w-4 h-4" />
              </span>
            </button>

            <p className="mt-1.5 text-right text-[11.5px] text-[#9CA3AF]">
              ছবিতে ট্যাপ করে বড় করুন
            </p>
          </section>

          {/* TrxID Input Form matching Screenshot 2 */}
          <form onSubmit={onSubmitTrxId} className="mt-4 space-y-3.5">
            <label
              htmlFor="gateway-trxid"
              className="block text-[14.5px] font-bold text-[#111827]"
            >
              সেন্ড মানির <span className="font-display italic font-extrabold">TrxID</span> নাম্বারটি লিখুন
              <span className="text-[#DC2626]">(প্রয়োজন)</span>
            </label>

            <input
              id="gateway-trxid"
              type="text"
              value={trxIdInput}
              onChange={(e) => onChangeTrxId(e.target.value)}
              placeholder="TrxID অবশ্যই পূরণ করতে হবে!"
              maxLength={64}
              className="w-full h-12 px-4 rounded-xl border-2 border-[#C83B3B] bg-white text-center text-[15px] font-semibold text-[#111827] placeholder:italic placeholder:font-semibold placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#0B6E43]/30"
            />

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[#DC2626] text-center">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-center pt-1">
              <button
                type="submit"
                disabled={submitting}
                className={`min-w-[168px] h-11 px-8 rounded-xl font-bold text-[15px] flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isTrxValid
                    ? 'bg-[#0B6E43] text-white shadow-[0_4px_12px_rgba(11,110,67,0.28)] hover:bg-[#095C38] active:scale-[0.98]'
                    : 'bg-white border border-[#D1D5DB] text-[#9CA3AF]'
                } disabled:opacity-70`}
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submitting ? 'যাচাই হচ্ছে...' : 'নিশ্চিত'}</span>
              </button>
            </div>
          </form>

          {/* Bottom Warning & Notes */}
          <div className="mt-5 space-y-2.5">
            <div>
              <p className="text-[13.5px] font-extrabold text-[#111827]">সতর্কতাঃ</p>
              <p className="mt-1 pl-4 text-[13px] font-bold italic text-[#B91C1C] leading-snug">
                লেনদেন আইডি সঠিকভাবে পূরণ করতে হবে, অন্যথায় স্কোর ব্যর্থ হবে!!
              </p>
            </div>

            <p className="pt-1 text-[12.5px] text-[#9CA3AF] leading-relaxed">
              অনুগ্রহ করে নিশ্চিত হয়ে নিন যে আপনি{' '}
              <span className="font-display italic font-semibold text-[#6B7280]">
                {cfg.shortLabel} deposit
              </span>{' '}
              ওয়ালেট নাম্বারে সেন্ড মানি করছেন। এই নাম্বারের অন্য কোন ওয়ালেট থেকে সেন্ড মানি করলে সেই টাকা পাওয়ার কোন সম্ভাবনা নাই
            </p>
          </div>
        </main>
      )}

      {/* Lightbox Modal when user taps the guide image */}
      <AnimatePresence>
        {zoomOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoomOpen(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md bg-white rounded-2xl p-3 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Close zoom"
                className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-white text-[#111827] shadow-lg flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <img
                src={SEND_MONEY_GUIDE_URL}
                alt="Send Money Guide Enlarged"
                referrerPolicy="no-referrer"
                className="w-full h-auto rounded-xl"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
