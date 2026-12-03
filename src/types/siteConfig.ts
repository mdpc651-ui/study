export interface SiteConfig {
  nagadNumber: string;
  bkashNumber: string;
  nagadEnabled: boolean;
  bkashEnabled: boolean;
  nagadMinDeposit: number;
  nagadMaxDeposit: number;
  bkashMinDeposit: number;
  bkashMaxDeposit: number;
  minWithdraw: number;
  maxWithdraw: number;
  dailyWithdrawLimit: number;
  withdrawEnabled: boolean;
  wingoEnabled: boolean;
  wingoWinRate: number;
  wingoMinBet: number;
  wingoMaxBet: number;
  signupBonus: number;
  announcementText: string;
  telegramUrl: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  nagadNumber: '01602400517',
  bkashNumber: '01784521903',
  nagadEnabled: true,
  bkashEnabled: true,
  nagadMinDeposit: 120,
  nagadMaxDeposit: 50000,
  bkashMinDeposit: 500,
  bkashMaxDeposit: 50000,
  minWithdraw: 500,
  maxWithdraw: 25000,
  dailyWithdrawLimit: 3,
  withdrawEnabled: true,
  wingoEnabled: true,
  wingoWinRate: 45,
  wingoMinBet: 4,
  wingoMaxBet: 100000,
  signupBonus: 48,
  announcementText:
    'Our customer service will never send any links to members. Please verify official channels.',
  telegramUrl: 'https://t.me/+Ij1ExyAxxQpiMGM9',
  maintenanceMode: false,
  maintenanceMessage: 'Site is under scheduled maintenance. Please check back shortly.',
};

function sanitizeNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Number(num.toFixed(2))));
}

function sanitizeString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback;
}

export function normalizeSiteConfig(raw?: Partial<Record<keyof SiteConfig, unknown>> | null): SiteConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SITE_CONFIG };
  }

  const nagadMinDeposit = sanitizeNumber(
    raw.nagadMinDeposit,
    DEFAULT_SITE_CONFIG.nagadMinDeposit,
    10,
    50000
  );
  const nagadMaxDeposit = sanitizeNumber(
    raw.nagadMaxDeposit,
    DEFAULT_SITE_CONFIG.nagadMaxDeposit,
    nagadMinDeposit,
    100000
  );
  const bkashMinDeposit = sanitizeNumber(
    raw.bkashMinDeposit,
    DEFAULT_SITE_CONFIG.bkashMinDeposit,
    10,
    50000
  );
  const bkashMaxDeposit = sanitizeNumber(
    raw.bkashMaxDeposit,
    DEFAULT_SITE_CONFIG.bkashMaxDeposit,
    bkashMinDeposit,
    100000
  );
  const minWithdraw = sanitizeNumber(raw.minWithdraw, DEFAULT_SITE_CONFIG.minWithdraw, 50, 25000);
  const maxWithdraw = sanitizeNumber(
    raw.maxWithdraw,
    DEFAULT_SITE_CONFIG.maxWithdraw,
    minWithdraw,
    100000
  );
  const wingoMinBet = sanitizeNumber(raw.wingoMinBet, DEFAULT_SITE_CONFIG.wingoMinBet, 1, 10000);
  const wingoMaxBet = sanitizeNumber(
    raw.wingoMaxBet,
    DEFAULT_SITE_CONFIG.wingoMaxBet,
    wingoMinBet,
    500000
  );

  return {
    nagadNumber: sanitizeString(raw.nagadNumber, DEFAULT_SITE_CONFIG.nagadNumber, 24),
    bkashNumber: sanitizeString(raw.bkashNumber, DEFAULT_SITE_CONFIG.bkashNumber, 24),
    nagadEnabled:
      typeof raw.nagadEnabled === 'boolean' ? raw.nagadEnabled : DEFAULT_SITE_CONFIG.nagadEnabled,
    bkashEnabled:
      typeof raw.bkashEnabled === 'boolean' ? raw.bkashEnabled : DEFAULT_SITE_CONFIG.bkashEnabled,
    nagadMinDeposit,
    nagadMaxDeposit,
    bkashMinDeposit,
    bkashMaxDeposit,
    minWithdraw,
    maxWithdraw,
    dailyWithdrawLimit: Math.floor(
      sanitizeNumber(raw.dailyWithdrawLimit, DEFAULT_SITE_CONFIG.dailyWithdrawLimit, 1, 50)
    ),
    withdrawEnabled:
      typeof raw.withdrawEnabled === 'boolean'
        ? raw.withdrawEnabled
        : DEFAULT_SITE_CONFIG.withdrawEnabled,
    wingoEnabled:
      typeof raw.wingoEnabled === 'boolean' ? raw.wingoEnabled : DEFAULT_SITE_CONFIG.wingoEnabled,
    wingoWinRate: sanitizeNumber(raw.wingoWinRate, DEFAULT_SITE_CONFIG.wingoWinRate, 0, 100),
    wingoMinBet,
    wingoMaxBet,
    signupBonus: sanitizeNumber(raw.signupBonus, DEFAULT_SITE_CONFIG.signupBonus, 0, 10000),
    announcementText: sanitizeString(
      raw.announcementText,
      DEFAULT_SITE_CONFIG.announcementText,
      500
    ),
    telegramUrl:
      typeof raw.telegramUrl === 'string'
        ? raw.telegramUrl.trim().slice(0, 300)
        : DEFAULT_SITE_CONFIG.telegramUrl,
    maintenanceMode:
      typeof raw.maintenanceMode === 'boolean'
        ? raw.maintenanceMode
        : DEFAULT_SITE_CONFIG.maintenanceMode,
    maintenanceMessage: sanitizeString(
      raw.maintenanceMessage,
      DEFAULT_SITE_CONFIG.maintenanceMessage,
      500
    ),
  };
}
