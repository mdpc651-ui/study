export type Language = 'en' | 'bn';

export type AuthView = 'login' | 'register' | 'dashboard' | 'download' | 'admin' | 'admin-download';

export type LoginTab = 'phone' | 'email';

export interface UserProfile {
  id: string;
  uid: string;
  countryCode: string;
  phone: string;
  fullPhone: string;
  email: string | null;
  invitedBy: string | null;
  personalInviteCode: string;
  balance: number;
  needToBet?: number;
  isBanned?: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface CountryOption {
  code: string;
  name: string;
  short: string;
}

export const COUNTRY_CODES: CountryOption[] = [
  { code: '+880', name: 'Bangladesh', short: 'BD' },
  { code: '+91', name: 'India', short: 'IN' },
  { code: '+92', name: 'Pakistan', short: 'PK' },
  { code: '+971', name: 'UAE', short: 'AE' },
  { code: '+44', name: 'United Kingdom', short: 'GB' },
  { code: '+1', name: 'United States', short: 'US' },
];

export type DepositMethod = 'Nagad' | 'bKash';

export interface DepositOrder {
  orderNumber: string;
  userId: string;
  method: DepositMethod;
  channel: string;
  amount: number;
  status: 'Pending' | 'Submitted' | 'Complete' | 'Failed';
  trxId: string | null;
  adminNote?: string;
  createdAt: string;
}

export interface ReferralLevelStats {
  level: 1 | 2 | 3;
  numberOfRegister: number;
  depositedTraders: number;
  depositNumber: number;
  depositAmount: number;
  numberOfTraders: number;
  totalTrade: number;
  firstDepositCount: number;
  firstDepositAmount: number;
}

export interface ReferralMemberSummary {
  uid: string;
  level: 1 | 2 | 3;
  maskedPhone: string;
  createdAt: string;
  depositCount: number;
  depositAmount: number;
  firstDepositAmount: number;
}

export interface ReferralSummaryResponse {
  invitationCode: string;
  levels: ReferralLevelStats[];
  members: ReferralMemberSummary[];
  availableDates: string[];
}

export type GiftType = 'cash' | 'coupon';

export interface GiftCodeRecord {
  code: string;
  type: GiftType;
  amount: number;
  minSpend: number;
  maxClaims: number;
  claimedCount: number;
  isActive: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface GiftRedemptionRecord {
  id: string;
  code: string;
  type: GiftType;
  amount: number;
  minSpend: number;
  status: 'Received' | 'Coupon Saved';
  claimedAt: string;
}

export type WithdrawCategory = 'e-wallet' | 'usdt';
export type WithdrawChannel = 'BKASH' | 'NAGAD' | 'USDT-TRC20';

export interface SavedWithdrawAccount {
  id: string;
  userId: string;
  category: WithdrawCategory;
  channel: WithdrawChannel;
  fullName: string;
  accountNumber: string;
  maskedAccount: string;
  createdAt: string;
}

export interface WithdrawalOrder {
  orderNumber: string;
  userId: string;
  accountId: string;
  category: WithdrawCategory;
  channel: WithdrawChannel;
  fullName: string;
  accountNumber?: string;
  maskedAccount: string;
  amount: number;
  receivedAmount: number;
  status: 'Processing' | 'Complete' | 'Failed';
  createdAt: string;
}

export type WingoMode = '30s' | '1m' | '3m' | '5m';
export type WingoColor = 'Green' | 'Red' | 'Violet';
export type WingoBetType = 'color' | 'number' | 'size';

export interface WingoPeriodResult {
  periodNumber: string;
  mode: WingoMode;
  number: number;
  bigSmall: 'Big' | 'Small';
  colors: WingoColor[];
  endTimeMs: number;
}

export interface WingoStateResponse {
  mode: WingoMode;
  durationSec: number;
  serverNowMs: number;
  currentPeriod: {
    periodNumber: string;
    startTimeMs: number;
    endTimeMs: number;
    remainingMs: number;
    remainingSeconds: number;
    bettingClosed: boolean;
  };
  recent5: WingoPeriodResult[];
  history: WingoPeriodResult[];
  chartHistory: WingoPeriodResult[];
  page: number;
  totalPages: number;
}

export interface WingoBetRecord {
  betId: string;
  mode: WingoMode;
  periodNumber: string;
  betType: WingoBetType;
  betValue: string;
  amount: number;
  contractAmount: number;
  status: 'Pending' | 'Won' | 'Lost';
  resultNumber: number;
  payout: number;
  createdAt: string;
  settledAt?: string;
}
