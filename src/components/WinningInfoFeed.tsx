import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface WinEntry {
  id: string;
  memberName: string;
  initials: string;
  avatarSrc: string;
  avatarFallbackBg: string;
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  timeLabel: string;
}

const WINGO_THUMB_SRC = '/src/assets/images/wingo_game_thumb_1796022309128.jpg';

const MEMBER_AVATARS = [
  '/src/assets/images/member_avatar_one_1796022309311.jpg',
  '/src/assets/images/member_avatar_two_1796022311208.jpg',
  '/src/assets/images/member_avatar_three_1796022308978.jpg',
  '/src/assets/images/member_avatar_four_1796022310686.jpg',
];

const GROSS_PAYOUT_POOL = [
  200, 400, 500, 900, 1000, 1800, 2000, 2700, 3600, 4500, 5400, 9000, 10000,
];

const AVATAR_FALLBACK_BG = [
  'bg-[#ED252C] text-white',
  'bg-[#EAB91F] text-[#1E2330]',
  'bg-[#16A34A] text-white',
  'bg-[#F97316] text-white',
];

function formatMoney(amount: number): string {
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function createWinEntry(indexSeed: number, timeLabel: string): WinEntry {
  const digits = String(100 + ((indexSeed * 173 + Math.floor(Math.random() * 899)) % 899));
  const gross =
    GROSS_PAYOUT_POOL[
      (indexSeed + Math.floor(Math.random() * GROSS_PAYOUT_POOL.length)) % GROSS_PAYOUT_POOL.length
    ];
  const tax = Number((gross * 0.04).toFixed(2));
  const net = Number((gross - tax).toFixed(2));
  const avatarIndex = indexSeed % MEMBER_AVATARS.length;

  return {
    id: `${Date.now()}-${indexSeed}-${Math.random().toString(36).slice(2, 7)}`,
    memberName: `Mem***${digits}`,
    initials: digits.slice(0, 2),
    avatarSrc: MEMBER_AVATARS[avatarIndex],
    avatarFallbackBg: AVATAR_FALLBACK_BG[avatarIndex],
    grossAmount: gross,
    taxAmount: tax,
    netAmount: net,
    timeLabel,
  };
}

const WinRowAvatar: React.FC<{ src: string; initials: string; fallbackBg: string }> = ({
  src,
  initials,
  fallbackBg,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-xs shrink-0 ${fallbackBg}`}
        aria-hidden="true"
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="Member avatar"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-full object-cover shrink-0 ring-1 ring-slate-200/80 bg-slate-100"
    />
  );
};

const WinGoThumb: React.FC = () => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#5B3B1E] to-[#2B1B0E] flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <span className="w-6 h-6 rounded-full bg-[#EF4444] text-white font-display font-extrabold text-[11px] flex items-center justify-center">
          8
        </span>
      </div>
    );
  }

  return (
    <img
      src={WINGO_THUMB_SRC}
      alt="Win Go"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-xl object-cover shrink-0 shadow-[0_2px_6px_rgba(16,24,40,0.12)]"
    />
  );
};

export const WinningInfoFeed: React.FC = () => {
  const [entries, setEntries] = useState<WinEntry[]>(() => [
    createWinEntry(1, 'Just now'),
    createWinEntry(2, '3s ago'),
    createWinEntry(3, '6s ago'),
    createWinEntry(4, '9s ago'),
    createWinEntry(5, '12s ago'),
  ]);

  useEffect(() => {
    let counter = 6;
    const interval = setInterval(() => {
      counter += 1;
      const fresh = createWinEntry(counter, 'Just now');
      setEntries((prev) => {
        const aged = prev.slice(0, 4).map((item, idx) => ({
          ...item,
          timeLabel: `${(idx + 1) * 3}s ago`,
        }));
        return [fresh, ...aged];
      });
    }, 2600);

    return () => clearInterval(interval);
  }, []);

  return (
    <section className="w-full max-w-5xl mx-auto px-2 sm:px-6 pt-1 pb-10">
      <div className="w-full max-w-[640px]">
        {/* Section Heading */}
        <div className="flex items-center justify-between px-1 mb-2.5">
          <div className="flex items-center gap-2">
            <Trophy className="w-4.5 h-4.5 text-[#EAB91F]" />
            <h2 className="font-display text-[15px] font-bold text-[#1E2330]">
              Winning information
            </h2>
          </div>
          <span className="text-[11px] font-medium text-[#7D8496]">
            Win Go · 4% tax deducted
          </span>
        </div>

        {/* Smooth Live Win Go Feed */}
        <div className="bg-[#F8F9FD] border border-[#ECEEF5] rounded-2xl p-2 space-y-2 overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            {entries.map((item) => (
              <motion.div
                key={item.id}
                layout="position"
                initial={{ opacity: 0, y: -16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 16 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="bg-white rounded-xl px-3 py-2.5 shadow-[0_1px_4px_rgba(16,24,40,0.04)] flex items-center justify-between gap-2.5 will-change-transform"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <WinRowAvatar
                    src={item.avatarSrc}
                    initials={item.initials}
                    fallbackBg={item.avatarFallbackBg}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-[#1E2330] tabular-nums truncate">
                        {item.memberName}
                      </span>
                      <span className="text-[11px] text-[#8A909E]">·</span>
                      <span className="text-[11px] text-[#8A909E] whitespace-nowrap">
                        {item.timeLabel}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#5A6070] truncate">
                      Won in <span className="font-semibold text-[#C99600]">Win Go</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <p className="font-display text-[14px] font-extrabold text-[#16A34A] tabular-nums leading-tight">
                      +৳ {formatMoney(item.netAmount)}
                    </p>
                    <p className="text-[10.5px] text-[#7D8496] tabular-nums mt-0.5 whitespace-nowrap">
                      ৳{formatMoney(item.grossAmount)} · 4% tax -৳{formatMoney(item.taxAmount)}
                    </p>
                  </div>
                  <WinGoThumb />
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
};
