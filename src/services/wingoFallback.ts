import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { getLiveSiteConfig } from './siteConfigService';
import type {
  WingoBetType,
  WingoColor,
  WingoMode,
  WingoPeriodResult,
  WingoStateResponse,
} from '../types/auth';

const WINGO_MODES: Record<
  WingoMode,
  { durationSec: number; typeCode: string; baseOffset: number }
> = {
  '30s': { durationSec: 30, typeCode: '1000', baseOffset: 50000 },
  '1m': { durationSec: 60, typeCode: '1001', baseOffset: 10000 },
  '3m': { durationSec: 180, typeCode: '1002', baseOffset: 10000 },
  '5m': { durationSec: 300, typeCode: '1003', baseOffset: 10000 },
};

const DHAKA_OFFSET_MS = 6 * 3600 * 1000;
const LOCAL_OUTCOMES_KEY = 'zyro_wingo_local_outcomes_v1';

function readLocalOutcomes(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LOCAL_OUTCOMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeLocalOutcome(key: string, digit: number): void {
  try {
    const current = readLocalOutcomes();
    current[key] = digit;
    const entries = Object.entries(current);
    const trimmed = entries.length > 400 ? Object.fromEntries(entries.slice(-300)) : current;
    localStorage.setItem(LOCAL_OUTCOMES_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function getWingoPeriodNumber(mode: WingoMode, slotGlobalIndex: number): string {
  const cfg = WINGO_MODES[mode];
  const durationMs = cfg.durationSec * 1000;
  const slotStartMs = slotGlobalIndex * durationMs;
  const dhakaDate = new Date(slotStartMs + DHAKA_OFFSET_MS);
  const yyyy = dhakaDate.getUTCFullYear();
  const mm = String(dhakaDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dhakaDate.getUTCDate()).padStart(2, '0');
  const msSinceMidnight =
    ((dhakaDate.getUTCHours() * 60 + dhakaDate.getUTCMinutes()) * 60 + dhakaDate.getUTCSeconds()) *
      1000 +
    dhakaDate.getUTCMilliseconds();
  const slotInDay = Math.floor(msSinceMidnight / durationMs);
  const seq = String(cfg.baseOffset + slotInDay).padStart(5, '0');
  return `${yyyy}${mm}${dd}${cfg.typeCode}${seq}`;
}

export function getWingoColors(num: number): WingoColor[] {
  if (num === 0) return ['Red', 'Violet'];
  if (num === 5) return ['Green', 'Violet'];
  return num % 2 === 1 ? ['Green'] : ['Red'];
}

export function evaluateWingoPayoutLocal(
  betType: WingoBetType,
  betValue: string,
  amount: number,
  resultNumber: number
): number {
  const contractAmount = Number((amount * 0.98).toFixed(2));
  const val = betValue.trim().toLowerCase();

  if (betType === 'number') {
    const picked = Number(val);
    return Number.isInteger(picked) && picked === resultNumber
      ? Number((contractAmount * 9).toFixed(2))
      : 0;
  }

  if (betType === 'size') {
    const isBig = resultNumber >= 5;
    if ((val === 'big' && isBig) || (val === 'small' && !isBig)) {
      return Number((contractAmount * 2).toFixed(2));
    }
    return 0;
  }

  const colors = getWingoColors(resultNumber).map((c) => c.toLowerCase());
  if (val === 'violet') {
    return colors.includes('violet') ? Number((contractAmount * 4.5).toFixed(2)) : 0;
  }
  if (val === 'green' || val === 'red') {
    if (!colors.includes(val)) return 0;
    const multiplier = colors.includes('violet') ? 1.5 : 2;
    return Number((contractAmount * multiplier).toFixed(2));
  }
  return 0;
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function computeSeededDigit(mode: WingoMode, periodNumber: string): number {
  return deterministicHash(`wingo:static:v1:${mode}:${periodNumber}`) % 10;
}

async function fetchFirestoreOverrideDigit(
  mode: WingoMode,
  periodNumber: string,
  nowMs: number
): Promise<number | null> {
  try {
    const snap = await getDoc(doc(db, 'wingoOverrides', `${mode}_${periodNumber}`));
    if (!snap.exists()) return null;
    const data = snap.data() as { number?: unknown; revealAfter?: { toMillis?: () => number } };
    if (
      typeof data.number === 'number' &&
      Number.isInteger(data.number) &&
      data.number >= 0 &&
      data.number <= 9
    ) {
      const revealMs =
        data.revealAfter && typeof data.revealAfter.toMillis === 'function'
          ? data.revealAfter.toMillis()
          : 0;
      if (!revealMs || nowMs >= revealMs) {
        return data.number;
      }
    }
  } catch {
    // ignore if unrevealed or offline
  }
  return null;
}

function formatOutcome(
  mode: WingoMode,
  slotGlobalIndex: number,
  periodNumber: string,
  num: number
): WingoPeriodResult {
  const durationMs = WINGO_MODES[mode].durationSec * 1000;
  return {
    periodNumber,
    mode,
    number: num,
    bigSmall: num >= 5 ? 'Big' : 'Small',
    colors: getWingoColors(num),
    endTimeMs: (slotGlobalIndex + 1) * durationMs,
  };
}

export async function buildClientWingoState(
  mode: WingoMode,
  page = 1
): Promise<WingoStateResponse> {
  const totalPages = 50;
  const safePage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const cfg = WINGO_MODES[mode];
  const durationMs = cfg.durationSec * 1000;
  const nowMs = Date.now();
  const currentSlot = Math.floor(nowMs / durationMs);
  const startTimeMs = currentSlot * durationMs;
  const endTimeMs = (currentSlot + 1) * durationMs;
  const remainingMs = Math.max(0, endTimeMs - nowMs);
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const bettingClosed = remainingSeconds <= 5;

  const localOutcomes = readLocalOutcomes();

  // Check Firestore admin override for the most recently ended round
  if (currentSlot > 0) {
    const prevPeriod = getWingoPeriodNumber(mode, currentSlot - 1);
    const prevKey = `${mode}:${prevPeriod}`;
    if (typeof localOutcomes[prevKey] !== 'number') {
      const overrideDigit = await fetchFirestoreOverrideDigit(mode, prevPeriod, nowMs);
      if (overrideDigit !== null) {
        localOutcomes[prevKey] = overrideDigit;
        writeLocalOutcome(prevKey, overrideDigit);
      }
    }
  }

  const getSlotOutcome = (slot: number): WingoPeriodResult => {
    const periodNumber = getWingoPeriodNumber(mode, slot);
    const key = `${mode}:${periodNumber}`;
    const digit =
      typeof localOutcomes[key] === 'number'
        ? localOutcomes[key]
        : computeSeededDigit(mode, periodNumber);
    return formatOutcome(mode, slot, periodNumber, digit);
  };

  const recent5: WingoPeriodResult[] = [];
  for (let i = 1; i <= 5; i += 1) {
    recent5.push(getSlotOutcome(currentSlot - i));
  }

  const history: WingoPeriodResult[] = [];
  const startOffset = (safePage - 1) * 10 + 1;
  for (let i = 0; i < 10; i += 1) {
    history.push(getSlotOutcome(currentSlot - (startOffset + i)));
  }

  const chartHistory: WingoPeriodResult[] = [];
  if (safePage === 1) {
    for (let i = 1; i <= 100; i += 1) {
      chartHistory.push(getSlotOutcome(currentSlot - i));
    }
  }

  return {
    mode,
    durationSec: cfg.durationSec,
    serverNowMs: nowMs,
    currentPeriod: {
      periodNumber: getWingoPeriodNumber(mode, currentSlot),
      startTimeMs,
      endTimeMs,
      remainingMs,
      remainingSeconds,
      bettingClosed,
    },
    recent5,
    history,
    chartHistory,
    page: safePage,
    totalPages,
  };
}

export async function resolveWingoPeriodsLocally(
  bets: Array<{
    mode: WingoMode;
    periodNumber: string;
    betType: WingoBetType;
    betValue: string;
    amount: number;
  }>
): Promise<Record<string, { periodNumber: string; mode: WingoMode; number: number }>> {
  const siteCfg = await getLiveSiteConfig().catch(() => null);
  const winRate =
    siteCfg && typeof siteCfg.wingoWinRate === 'number'
      ? Math.min(100, Math.max(0, siteCfg.wingoWinRate))
      : 45;
  const nowMs = Date.now();
  const localOutcomes = readLocalOutcomes();
  const results: Record<string, { periodNumber: string; mode: WingoMode; number: number }> = {};

  for (const bet of bets) {
    const key = `${bet.mode}:${bet.periodNumber}`;
    if (results[key]) continue;

    // 1. Check already cached local outcome
    if (typeof localOutcomes[key] === 'number') {
      results[key] = {
        periodNumber: bet.periodNumber,
        mode: bet.mode,
        number: localOutcomes[key],
      };
      continue;
    }

    // 2. Check Firestore Admin Override
    const overrideDigit = await fetchFirestoreOverrideDigit(bet.mode, bet.periodNumber, nowMs);
    if (overrideDigit !== null) {
      localOutcomes[key] = overrideDigit;
      writeLocalOutcome(key, overrideDigit);
      results[key] = {
        periodNumber: bet.periodNumber,
        mode: bet.mode,
        number: overrideDigit,
      };
      continue;
    }

    // 3. Verify this period has actually ended according to UTC/Dhaka schedule
    const cfg = WINGO_MODES[bet.mode];
    const durationMs = cfg.durationSec * 1000;
    const currentSlot = Math.floor(nowMs / durationMs);
    let hasEnded = false;
    for (let offset = 1; offset <= 200; offset += 1) {
      if (getWingoPeriodNumber(bet.mode, currentSlot - offset) === bet.periodNumber) {
        hasEnded = true;
        break;
      }
    }
    if (!hasEnded) {
      // Check if period string date is strictly earlier than current period
      if (bet.periodNumber < getWingoPeriodNumber(bet.mode, currentSlot)) {
        hasEnded = true;
      }
    }
    if (!hasEnded) continue;

    // 4. Resolve using Admin-configured winRate
    const winningDigits: number[] = [];
    const losingDigits: number[] = [];
    for (let d = 0; d < 10; d += 1) {
      const payout = evaluateWingoPayoutLocal(bet.betType, bet.betValue, bet.amount, d);
      if (payout > bet.amount) {
        winningDigits.push(d);
      } else {
        losingDigits.push(d);
      }
    }
    const roll = (deterministicHash(`winrate:${bet.mode}:${bet.periodNumber}`) % 10000) / 100;
    const pickIdx = deterministicHash(`pick:${bet.mode}:${bet.periodNumber}`);
    const winPool = winningDigits.length > 0 ? winningDigits : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const losePool = losingDigits.length > 0 ? losingDigits : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

    let chosen: number;
    if (winRate <= 0) {
      chosen = losePool[pickIdx % losePool.length];
    } else if (winRate >= 100) {
      chosen = winPool[pickIdx % winPool.length];
    } else if (roll < winRate) {
      chosen = winPool[pickIdx % winPool.length];
    } else {
      chosen = losePool[pickIdx % losePool.length];
    }

    localOutcomes[key] = chosen;
    writeLocalOutcome(key, chosen);
    results[key] = {
      periodNumber: bet.periodNumber,
      mode: bet.mode,
      number: chosen,
    };
  }

  return results;
}
