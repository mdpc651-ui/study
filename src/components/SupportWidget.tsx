import {
  useState,
  useRef,
  useEffect,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Headset,
  X,
  SendHorizontal,
  Loader2,
  RotateCcw,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { UserProfile } from '../types/auth';
import { useSiteConfig } from '../services/siteConfigService';

/**
 * Official ZYROBET Telegram Channel URL fallback.
 */
export const TELEGRAM_CHANNEL_URL = 'https://t.me/+Ij1ExyAxxQpiMGM9';

const BTN_SIZE = 52;
const EDGE_MARGIN = 10;
const POS_STORAGE_KEY = 'zyro_support_btn_pos_v1';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface Point {
  x: number;
  y: number;
}

interface SupportWidgetProps {
  user: UserProfile | null;
  hasBottomNav?: boolean;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'model',
  text: 'আসসালামু আলাইকুম! ZYROBET 24/7 সাপোর্ট সেন্টারে স্বাগতম। ডিপোজিট, TrxID যাচাই, উইথড্র (Need to bet), বা একাউন্ট সংক্রান্ত যেকোনো সমস্যা নিচে লিখে জানতে পারেন।',
};

const QUICK_TOPICS = [
  'গেম কি এখন চালু নাকি বন্ধ?',
  'ডিপোজিট যাচাই হতে কত সময় লাগে?',
  'উইথড্র হচ্ছে না কেন / Need to bet কী?',
  'মিনিমাম উইথড্র ও একাউন্ট লিমিট কত?',
];

function buildLocalSupportReply(
  question: string,
  user: UserProfile | null,
  siteConfig: ReturnType<typeof useSiteConfig>
): string {
  const q = question.toLowerCase();
  const telegram = siteConfig.telegramUrl || TELEGRAM_CHANNEL_URL;
  const userInfo = user
    ? `\n\nআপনার একাউন্ট (UID: ${user.uid}): ব্যালেন্স ৳${Number(user.balance || 0).toFixed(2)}, বাকি Need to bet: ৳${Number(user.needToBet || 0).toFixed(2)}।`
    : '';

  if (q.includes('চালু') || q.includes('বন্ধ') || q.includes('গেম') || q.includes('game') || q.includes('wingo')) {
    if (siteConfig.maintenanceMode) {
      return `সাইট এখন সাময়িক রক্ষণাবেক্ষণের জন্য বন্ধ রয়েছে (${siteConfig.maintenanceMessage})। আপডেট পেতে অফিসিয়াল টেলিগ্রাম চ্যানেলে যুক্ত থাকুন: ${telegram}`;
    }
    return `Win Go গেম এখন ${siteConfig.wingoEnabled ? 'সম্পূর্ণ চালু আছে (30s, 1m, 3m, 5m)' : 'অ্যাডমিন কর্তৃক সাময়িকভাবে বিরতিতে রাখা হয়েছে'}। সর্বনিম্ন বেট ৳${siteConfig.wingoMinBet} এবং সর্বোচ্চ ৳${siteConfig.wingoMaxBet.toLocaleString()}।${userInfo}`;
  }

  if (q.includes('ডিপোজিট') || q.includes('deposit') || q.includes('bkash') || q.includes('nagad') || q.includes('trx')) {
    const autoText = siteConfig.autoDepositEnabled
      ? 'বর্তমানে Auto-Deposit চালু আছে—TrxID সাবমিট করার সাথে সাথেই টাকা ব্যালেন্সে যোগ হবে।'
      : 'TrxID সাবমিট করার পর সাধারণত ২–৫ মিনিটের মধ্যে অ্যাডমিন যাচাই করে ব্যালেন্স যোগ করেন।';
    return `${autoText}\n• bKash (${siteConfig.bkashEnabled ? 'চালু' : 'বন্ধ'}): ${siteConfig.bkashNumber} (সর্বনিম্ন ৳${siteConfig.bkashMinDeposit})\n• Nagad (${siteConfig.nagadEnabled ? 'চালু' : 'বন্ধ'}): ${siteConfig.nagadNumber} (সর্বনিম্ন ৳${siteConfig.nagadMinDeposit})\nসাহায্যের জন্য টেলিগ্রাম: ${telegram}`;
  }

  if (q.includes('উইথড্র') || q.includes('withdraw') || q.includes('need to bet') || q.includes('মিনিমাম')) {
    return `উইথড্র নিয়মাবলী:\n• উইথড্র অপশন: ${siteConfig.withdrawEnabled ? 'চালু' : 'সাময়িক বন্ধ'}\n• লিমিট: সর্বনিম্ন ৳${siteConfig.minWithdraw} – সর্বোচ্চ ৳${siteConfig.maxWithdraw.toLocaleString()} (দিনে সর্বোচ্চ ${siteConfig.dailyWithdrawLimit} বার)\n• টার্নওভার: উইথড্র করতে "Need to bet" ০ হতে হবে (যত টাকা ডিপোজিট/বোনাস নেবেন, তার ১ গুণ গেম খেলতে হবে)।${userInfo}\nআরও সহায়তায় টেলিগ্রাম: ${telegram}`;
  }

  return `ZYROBET 24/7 সহায়তা:\n• bKash: ${siteConfig.bkashNumber} (Min ৳${siteConfig.bkashMinDeposit}) | Nagad: ${siteConfig.nagadNumber} (Min ৳${siteConfig.nagadMinDeposit})\n• মিনিমাম উইথড্র: ৳${siteConfig.minWithdraw} | Win Go: ${siteConfig.wingoEnabled ? 'চালু' : 'বন্ধ'}${userInfo}\nসরাসরি লাইভ সাপোর্টের জন্য আমাদের অফিসিয়াল টেলিগ্রাম চ্যানেলে মেসেজ দিন: ${telegram}`;
}

function clampButtonPos(x: number, y: number): Point {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - BTN_SIZE - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - BTN_SIZE - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
    y: Math.min(Math.max(EDGE_MARGIN, y), maxY),
  };
}

function getDefaultButtonPos(hasBottomNav: boolean): Point {
  if (typeof window === 'undefined') return { x: 300, y: 500 };
  return clampButtonPos(
    window.innerWidth - BTN_SIZE - 14,
    window.innerHeight - BTN_SIZE - (hasBottomNav ? 86 : 20)
  );
}

function loadInitialButtonPos(hasBottomNav: boolean): Point {
  if (typeof window === 'undefined') return { x: 300, y: 500 };
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Point>;
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return clampButtonPos(parsed.x, parsed.y);
      }
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultButtonPos(hasBottomNav);
}

export function SupportWidget({ user, hasBottomNav = false }: SupportWidgetProps) {
  const siteConfig = useSiteConfig();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingStarted, setStreamingStarted] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [telegramNoticeVisible, setTelegramNoticeVisible] = useState(false);

  // Draggable floating button position
  const [btnPos, setBtnPos] = useState<Point>(() => loadInitialButtonPos(hasBottomNav));
  const [isDraggingBtn, setIsDraggingBtn] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  // Draggable chat panel offset (for dragging the support window by its header)
  const [panelOffset, setPanelOffset] = useState<Point>({ x: 0, y: 0 });
  const panelDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const handleResize = () => {
      setBtnPos((prev) => clampButtonPos(prev.x, prev.y));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    // Re-clamp when bottom nav appears/disappears if user hasn't explicitly dragged elsewhere
    if (!localStorage.getItem(POS_STORAGE_KEY)) {
      setBtnPos(getDefaultButtonPos(hasBottomNav));
    } else {
      setBtnPos((prev) => clampButtonPos(prev.x, prev.y));
    }
  }, [hasBottomNav]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages, loading]);

  useEffect(() => {
    if (open) {
      setPanelOffset({ x: 0, y: 0 });
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  // Cleanup active fetch stream on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleBtnPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: btnPos.x,
      origY: btnPos.y,
      moved: false,
    };
    setIsDraggingBtn(false);
  };

  const handleBtnPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;
    if (!state.moved && Math.hypot(dx, dy) > 6) {
      state.moved = true;
      setIsDraggingBtn(true);
    }
    if (state.moved) {
      const next = clampButtonPos(state.origX + dx, state.origY + dy);
      setBtnPos(next);
    }
  };

  const handleBtnPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasMoved = state.moved;
    dragRef.current = null;
    setIsDraggingBtn(false);

    if (wasMoved) {
      const dx = e.clientX - state.startClientX;
      const dy = e.clientY - state.startClientY;
      const finalPos = clampButtonPos(state.origX + dx, state.origY + dy);
      setBtnPos(finalPos);
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(finalPos));
      } catch {
        // ignore storage errors
      }
    } else {
      setOpen(true);
    }
  };

  const handleBtnPointerCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setIsDraggingBtn(false);
  };

  // Drag handler on Support dialog header so the support window itself can also be moved
  const handlePanelPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panelDragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: panelOffset.x,
      origY: panelOffset.y,
    };
  };

  const handlePanelPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const state = panelDragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;
    const maxShiftX = Math.max(80, window.innerWidth * 0.42);
    const maxShiftY = Math.max(80, window.innerHeight * 0.35);
    setPanelOffset({
      x: Math.min(Math.max(-maxShiftX, state.origX + dx), maxShiftX),
      y: Math.min(Math.max(-maxShiftY, state.origY + dy), maxShiftY),
    });
  };

  const handlePanelPointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const state = panelDragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    panelDragRef.current = null;
  };

  const streamSupportReply = async (conversation: ChatMessage[]) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 28000);

    setErrorText(null);
    setLoading(true);
    setStreamingStarted(false);

    const aiMsgId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let createdBubble = false;

    const processEventChunk = (evt: string): boolean => {
      const line = evt
        .split('\n')
        .find((l) => l.startsWith('data:'));
      if (!line) return true;

      const jsonText = line.slice(5).trim();
      if (!jsonText) return true;

      let parsed: { delta?: string; done?: boolean; error?: string };
      try {
        parsed = JSON.parse(jsonText) as { delta?: string; done?: boolean; error?: string };
      } catch {
        return true;
      }

      if (parsed.error) {
        setErrorText(parsed.error);
        if (createdBubble) {
          setMessages((prev) => prev.filter((m) => m.id !== aiMsgId || m.text.trim().length > 0));
        }
        return false;
      }

      if (parsed.delta) {
        if (!createdBubble) {
          createdBubble = true;
          setStreamingStarted(true);
          setMessages((prev) => [...prev, { id: aiMsgId, role: 'model', text: parsed.delta as string }]);
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === aiMsgId ? { ...m, text: m.text + (parsed.delta as string) } : m
            )
          );
        }
      }
      return true;
    };

    try {
      const payloadMessages = conversation
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, text: m.text }));

      const lastUserText = payloadMessages[payloadMessages.length - 1]?.text || '';
      const replyWithLocalFallback = () => {
        const fallbackText = buildLocalSupportReply(lastUserText, user, siteConfig);
        setMessages((prev) => [...prev, { id: aiMsgId, role: 'model', text: fallbackText }]);
      };

      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
        body: JSON.stringify({
          messages: payloadMessages,
          context: user
            ? {
                uid: user.uid,
                balance: typeof user.balance === 'number' ? user.balance : 0,
                needToBet: typeof user.needToBet === 'number' ? user.needToBet : 0,
              }
            : undefined,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
        if (res.ok && data.reply) {
          setMessages((prev) => [...prev, { id: aiMsgId, role: 'model', text: data.reply as string }]);
          return;
        }
        replyWithLocalFallback();
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          if (!processEventChunk(evt)) return;
        }
      }

      if (buffer.trim()) {
        if (!processEventChunk(buffer)) return;
      }

      if (!createdBubble) {
        replyWithLocalFallback();
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError' && !timedOut) {
        return;
      }
      const lastUserText =
        conversation.filter((m) => m.role === 'user').slice(-1)[0]?.text || '';
      const fallbackText = buildLocalSupportReply(lastUserText, user, siteConfig);
      setMessages((prev) => [...prev, { id: aiMsgId, role: 'model', text: fallbackText }]);
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
      setStreamingStarted(false);
    }
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: trimmed,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    await streamSupportReply(nextMessages);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleResetChat = () => {
    if (loading) return;
    setMessages([WELCOME_MESSAGE]);
    setErrorText(null);
    setInput('');
  };

  const handleRetryLast = () => {
    if (loading) return;
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    void streamSupportReply(messages);
  };

  const telegramHref = (siteConfig.telegramUrl || TELEGRAM_CHANNEL_URL).trim();
  const hasTelegramUrl = telegramHref.length > 0;

  return (
    <>
      {/* Draggable Floating Circular Customer Support Button */}
      {!open && (
        <button
          type="button"
          onPointerDown={handleBtnPointerDown}
          onPointerMove={handleBtnPointerMove}
          onPointerUp={handleBtnPointerUp}
          onPointerCancel={handleBtnPointerCancel}
          style={{
            left: `${btnPos.x}px`,
            top: `${btnPos.y}px`,
          }}
          aria-label="Customer Support (Drag to move)"
          title="ট্যাপ করুন বা ড্র্যাগ করে সরান"
          className={`fixed z-40 w-[52px] h-[52px] rounded-full bg-gradient-to-br from-[#F7D147] via-[#EAB91F] to-[#D69E06] text-white shadow-[0_8px_22px_rgba(218,162,12,0.42)] ring-2 ring-white flex items-center justify-center touch-none select-none ${
            isDraggingBtn
              ? 'scale-105 shadow-[0_14px_28px_rgba(218,162,12,0.52)] cursor-grabbing'
              : 'active:scale-95 transition-transform cursor-grab'
          }`}
        >
          <Headset className="w-6 h-6 stroke-[2.2] pointer-events-none" />
        </button>
      )}

      {/* Support Center Drawer */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="support-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.section
              key="support-sheet"
              role="dialog"
              aria-label="ZYROBET Support Center"
              initial={{ x: 0, y: 24, opacity: 0 }}
              animate={{ x: panelOffset.x, y: panelOffset.y, opacity: 1 }}
              exit={{ x: panelOffset.x, y: panelOffset.y + 24, opacity: 0 }}
              transition={{ duration: panelDragRef.current ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[430px] h-[85vh] max-h-[650px] bg-[#F7F8FC] rounded-t-[24px] sm:rounded-[24px] shadow-[0_20px_50px_rgba(15,23,42,0.28)] overflow-hidden flex flex-col border border-white/60"
            >
              {/* Draggable Header */}
              <header
                onPointerDown={handlePanelPointerDown}
                onPointerMove={handlePanelPointerMove}
                onPointerUp={handlePanelPointerUp}
                onPointerCancel={handlePanelPointerUp}
                className="bg-gradient-to-r from-[#EAB91F] to-[#F5CD42] px-4 py-3.5 flex items-center justify-between text-white shrink-0 shadow-sm touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-white/22 flex items-center justify-center shrink-0">
                    <Headset className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-bold leading-tight tracking-tight truncate">
                      ZYROBET Support
                    </h2>
                    <p className="text-[11px] text-white/90 font-medium leading-tight mt-0.5">
                      24/7 কাস্টমার সহায়তা ও AI চ্যাট
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {messages.length > 1 && (
                    <button
                      type="button"
                      onClick={handleResetChat}
                      title="নতুন চ্যাট শুরু করুন"
                      aria-label="New chat"
                      className="w-8 h-8 rounded-full bg-white/18 hover:bg-white/28 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4 text-white" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close support"
                    className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-4.5 h-4.5 text-white" />
                  </button>
                </div>
              </header>

              {/* Official Telegram Channel Card */}
              <div className="px-3.5 pt-3 pb-2 bg-white border-b border-slate-200/80 shrink-0">
                <div className="rounded-xl bg-[#F2F8FD] border border-[#CBE4F8] px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#229ED9] flex items-center justify-center shrink-0 shadow-sm">
                      <svg
                        viewBox="0 0 24 24"
                        className="w-4.5 h-4.5 fill-white -translate-x-[1px]"
                        aria-hidden="true"
                      >
                        <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-[#153B5B] leading-tight truncate">
                        Official Telegram Channel
                      </p>
                      <p className="text-[11px] text-[#4C7394] leading-tight mt-0.5 truncate">
                        অফিসিয়াল আপডেট ও লাইভ সাপোর্ট চ্যানেল
                      </p>
                    </div>
                  </div>

                  {hasTelegramUrl ? (
                    <a
                      href={telegramHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#229ED9] hover:bg-[#1A8BC2] text-white text-[12px] font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>Join</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setTelegramNoticeVisible((v) => !v)}
                      className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#229ED9] hover:bg-[#1A8BC2] text-white text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Join</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {!hasTelegramUrl && telegramNoticeVisible && (
                  <p className="mt-2 px-2.5 py-1.5 rounded-lg bg-[#FFF8E1] border border-[#F5DE96] text-[11px] text-[#8A6100] font-medium">
                    টেলিগ্রাম চ্যানেল লিংক শীঘ্রই যুক্ত করা হবে। আপাতত নিচে AI সাপোর্টে আপনার যেকোনো প্রশ্ন করুন।
                  </p>
                )}
              </div>

              {/* Chat Messages */}
              <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                        msg.role === 'user'
                          ? 'bg-[#EAB91F] text-white rounded-br-sm shadow-sm font-medium'
                          : 'bg-white text-[#1E2330] border border-slate-200/80 rounded-bl-sm shadow-[0_2px_8px_rgba(15,23,42,0.04)]'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                ))}

                {/* Quick Topics before user sends first query */}
                {messages.length === 1 && !loading && (
                  <div className="pt-1 space-y-1.5">
                    <p className="text-[11px] font-semibold text-[#6E768A] px-0.5">
                      সাধারণ প্রশ্ন (ট্যাপ করুন):
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {QUICK_TOPICS.map((topic) => (
                        <button
                          key={topic}
                          type="button"
                          onClick={() => void sendMessage(topic)}
                          className="text-left px-3 py-2 rounded-xl bg-white hover:bg-[#FFFBEB] border border-slate-200 hover:border-[#EAB91F] text-[12px] font-medium text-[#2A3142] transition-colors cursor-pointer"
                        >
                          {topic}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {loading && !streamingStarted && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm bg-white border border-slate-200/80 px-3.5 py-2.5 text-[12.5px] text-[#5B6478] shadow-sm">
                      <Loader2 className="w-4 h-4 animate-spin text-[#EAB91F]" />
                      <span>উত্তর লিখছে...</span>
                    </div>
                  </div>
                )}

                {errorText && (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                      <p className="text-[12px] text-[#991B1B] leading-snug">{errorText}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRetryLast}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-[#FCA5A5] text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div ref={scrollEndRef} />
              </div>

              {/* Input Bar */}
              <form
                onSubmit={handleSubmit}
                className="px-3 py-2.5 bg-white border-t border-slate-200/85 flex items-center gap-2 shrink-0"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="ডিপোজিট, উইথড্র বা যেকোনো সমস্যা লিখুন..."
                  maxLength={800}
                  disabled={loading}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#F4F6FA] border border-slate-200/80 px-3.5 text-[13px] text-[#1E2330] placeholder:text-[#8E96A8] focus:outline-none focus:border-[#EAB91F] focus:bg-white transition-colors"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="w-[44px] h-[44px] rounded-xl bg-[#EAB91F] hover:bg-[#DBA914] disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <SendHorizontal className="w-4.5 h-4.5" />
                </button>
              </form>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
