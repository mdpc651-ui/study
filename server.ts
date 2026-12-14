import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config();

import {
  DEFAULT_SITE_CONFIG,
  normalizeSiteConfig,
  type SiteConfig,
} from './src/types/siteConfig.ts';

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const DEPOSITS_FILE = path.join(DATA_DIR, 'deposits.json');
const GIFTS_FILE = path.join(DATA_DIR, 'gifts.json');
const WITHDRAWS_FILE = path.join(DATA_DIR, 'withdrawals.json');
const WINGO_BETS_FILE = path.join(DATA_DIR, 'wingo-bets.json');
const WINGO_OUTCOMES_FILE = path.join(DATA_DIR, 'wingo-outcomes.json');
const SITE_CONFIG_FILE = path.join(DATA_DIR, 'site-config.json');
const PRESENCE_FILE = path.join(DATA_DIR, 'presence.json');
const SECRET_FILE = path.join(DATA_DIR, '.session-secret');
const ADMIN_EMAIL = 'mdpc651@gmail.com';
const MAX_SAVED_WITHDRAW_ACCOUNTS = 2;

interface StoredUser {
  id: string;
  uid: string;
  countryCode: string;
  phone: string;
  fullPhone: string;
  email: string | null;
  passwordHash: string;
  passwordSalt: string;
  invitedBy: string | null;
  personalInviteCode: string;
  balance: number;
  needToBet?: number;
  agreedPrivacy: boolean;
  isBanned?: boolean;
  createdAt: string;
  lastLoginAt: string;
}

interface PublicUser {
  id: string;
  uid: string;
  countryCode: string;
  phone: string;
  fullPhone: string;
  email: string | null;
  invitedBy: string | null;
  personalInviteCode: string;
  balance: number;
  needToBet: number;
  isBanned?: boolean;
  createdAt: string;
  lastLoginAt: string;
}

interface SessionPayload {
  sub: string;
  uid: string;
  exp: number;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify({ users: [] }, null, 2), 'utf8');
  }
  if (!fs.existsSync(DEPOSITS_FILE)) {
    fs.writeFileSync(DEPOSITS_FILE, JSON.stringify({ deposits: [] }, null, 2), 'utf8');
  }
  if (!fs.existsSync(GIFTS_FILE)) {
    fs.writeFileSync(GIFTS_FILE, JSON.stringify({ codes: [], redemptions: [] }, null, 2), 'utf8');
  }
  if (!fs.existsSync(WITHDRAWS_FILE)) {
    fs.writeFileSync(WITHDRAWS_FILE, JSON.stringify({ accounts: [], withdrawals: [] }, null, 2), 'utf8');
  }
  if (!fs.existsSync(WINGO_BETS_FILE)) {
    fs.writeFileSync(WINGO_BETS_FILE, '[]', 'utf8');
  }
  if (!fs.existsSync(WINGO_OUTCOMES_FILE)) {
    fs.writeFileSync(
      WINGO_OUTCOMES_FILE,
      JSON.stringify({ lockedOutcomes: {}, periodBets: {} }, null, 2),
      'utf8'
    );
  }
  if (!fs.existsSync(PRESENCE_FILE)) {
    fs.writeFileSync(PRESENCE_FILE, JSON.stringify({ users: {} }, null, 2), 'utf8');
  }
}

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) {
    return process.env.SESSION_SECRET;
  }
  ensureDataDir();
  if (fs.existsSync(SECRET_FILE)) {
    const saved = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (saved.length >= 32) {
      return saved;
    }
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

const SESSION_SECRET = getSessionSecret();

function readUsers(): StoredUser[] {
  ensureDataDir();
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { users?: StoredUser[] };
    return Array.isArray(parsed.users) ? parsed.users : [];
  } catch {
    return [];
  }
}

function writeUsers(users: StoredUser[]): void {
  ensureDataDir();
  const tempPath = `${USERS_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify({ users }, null, 2), 'utf8');
  fs.renameSync(tempPath, USERS_FILE);
}

interface StoredDepositOrder {
  orderNumber: string;
  userId: string;
  method: 'Nagad' | 'bKash';
  channel: string;
  amount: number;
  status: 'Pending' | 'Submitted' | 'Complete' | 'Failed';
  trxId: string | null;
  adminNote?: string;
  createdAt: string;
}

function readDeposits(): StoredDepositOrder[] {
  ensureDataDir();
  try {
    const raw = fs.readFileSync(DEPOSITS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { deposits?: StoredDepositOrder[] };
    return Array.isArray(parsed.deposits) ? parsed.deposits : [];
  } catch {
    return [];
  }
}

function writeDeposits(deposits: StoredDepositOrder[]): void {
  ensureDataDir();
  const tempPath = `${DEPOSITS_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify({ deposits }, null, 2), 'utf8');
  fs.renameSync(tempPath, DEPOSITS_FILE);
}

interface StoredGiftCode {
  code: string;
  type: 'cash' | 'coupon';
  amount: number;
  minSpend: number;
  maxClaims: number;
  claimedCount: number;
  isActive: boolean;
  expiresAt: string;
  createdAt: string;
}

interface StoredGiftRedemption {
  id: string;
  userId: string;
  code: string;
  type: 'cash' | 'coupon';
  amount: number;
  minSpend: number;
  status: 'Received' | 'Coupon Saved';
  claimedAt: string;
}

interface StoredGiftStore {
  codes: StoredGiftCode[];
  redemptions: StoredGiftRedemption[];
}

function readGifts(): StoredGiftStore {
  ensureDataDir();
  try {
    const raw = fs.readFileSync(GIFTS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredGiftStore>;
    return {
      codes: Array.isArray(parsed.codes) ? parsed.codes : [],
      redemptions: Array.isArray(parsed.redemptions) ? parsed.redemptions : [],
    };
  } catch {
    return { codes: [], redemptions: [] };
  }
}

function writeGifts(store: StoredGiftStore): void {
  ensureDataDir();
  const tempPath = `${GIFTS_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, GIFTS_FILE);
}

interface StoredWithdrawAccount {
  id: string;
  userId: string;
  category: 'e-wallet' | 'usdt';
  channel: 'BKASH' | 'NAGAD' | 'USDT-TRC20';
  fullName: string;
  accountNumber: string;
  maskedAccount: string;
  createdAt: string;
}

interface StoredWithdrawalOrder {
  orderNumber: string;
  userId: string;
  accountId: string;
  category: 'e-wallet' | 'usdt';
  channel: 'BKASH' | 'NAGAD' | 'USDT-TRC20';
  fullName: string;
  accountNumber?: string;
  maskedAccount: string;
  amount: number;
  receivedAmount: number;
  status: 'Processing' | 'Complete' | 'Failed';
  adminNote?: string;
  createdAt: string;
}

interface StoredWithdrawStore {
  accounts: StoredWithdrawAccount[];
  withdrawals: StoredWithdrawalOrder[];
}

function readWithdrawStore(): StoredWithdrawStore {
  ensureDataDir();
  try {
    const raw = fs.readFileSync(WITHDRAWS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredWithdrawStore>;
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
    };
  } catch {
    return { accounts: [], withdrawals: [] };
  }
}

function writeWithdrawStore(store: StoredWithdrawStore): void {
  ensureDataDir();
  const tempPath = `${WITHDRAWS_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, WITHDRAWS_FILE);
}

function maskPayoutAccount(channel: 'BKASH' | 'NAGAD' | 'USDT-TRC20', accountNumber: string): string {
  if (channel === 'USDT-TRC20') {
    if (accountNumber.length <= 10) return accountNumber;
    return `${accountNumber.slice(0, 5)}****${accountNumber.slice(-4)}`;
  }
  if (accountNumber.length <= 6) return accountNumber;
  return `${accountNumber.slice(0, 3)}****${accountNumber.slice(-3)}`;
}

function formatWithdrawOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const rand = crypto.randomBytes(4).toString('hex').slice(0, 7);
  return `WD${y}${m}${d}${h}${min}${s}${rand}`;
}

function formatOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const rand = crypto.randomBytes(4).toString('hex').slice(0, 7);
  return `RC${y}${m}${d}${h}${min}${s}${rand}`;
}

function sanitizeUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    uid: user.uid,
    countryCode: user.countryCode,
    phone: user.phone,
    fullPhone: user.fullPhone,
    email: user.email,
    invitedBy: user.invitedBy,
    personalInviteCode: user.personalInviteCode,
    balance: typeof user.balance === 'number' ? user.balance : 0,
    needToBet: typeof user.needToBet === 'number' ? user.needToBet : 0,
    isBanned: Boolean(user.isBanned),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function normalizePhone(countryCode: string, rawPhone: string): { countryCode: string; phone: string; fullPhone: string } | null {
  const cleanCode = countryCode.trim();
  if (!/^\+\d{1,4}$/.test(cleanCode)) {
    return null;
  }
  let digits = rawPhone.replace(/\D/g, '');
  digits = digits.replace(/^0+/, '');
  if (digits.length < 6 || digits.length > 15) {
    return null;
  }
  return {
    countryCode: cleanCode,
    phone: digits,
    fullPhone: `${cleanCode}${digits}`,
  };
}

function normalizeEmail(rawEmail: string): string | null {
  const trimmed = rawEmail.trim().toLowerCase();
  if (!trimmed || trimmed.length > 160) {
    return null;
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return emailRegex.test(trimmed) ? trimmed : null;
}

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function signToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function generateMemberUid(existingUsers: StoredUser[]): string {
  const used = new Set(existingUsers.map((u) => u.uid));
  for (let i = 0; i < 20; i += 1) {
    const candidate = String(100000000 + crypto.randomInt(0, 899999999));
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return String(Date.now()).slice(-9);
}

function generateInviteCode(existingUsers: StoredUser[]): string {
  const used = new Set(existingUsers.map((u) => u.personalInviteCode));
  for (let i = 0; i < 50; i += 1) {
    const candidate = String(100000 + crypto.randomInt(0, 900000));
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return String(Date.now()).slice(-6);
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }
  const users = readUsers();
  const user = users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account no longer exists' });
    return;
  }
  req.authUser = user;
  next();
}

async function startServer(): Promise<void> {
  ensureDataDir();
  const app = express();
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin === 'null' ? '*' : origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  interface FirebaseAppletConfigFile {
    projectId?: string;
    firestoreDatabaseId?: string;
  }

  let firebaseProjectMeta: FirebaseAppletConfigFile = {};
  try {
    const rawCfg = fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    firebaseProjectMeta = JSON.parse(rawCfg) as FirebaseAppletConfigFile;
  } catch {
    firebaseProjectMeta = {};
  }

  let firebaseCertCache: { certs: Record<string, string>; expiresAt: number } | null = null;

  async function getFirebasePublicCerts(): Promise<Record<string, string>> {
    const now = Date.now();
    if (firebaseCertCache && now < firebaseCertCache.expiresAt) {
      return firebaseCertCache.certs;
    }
    const resp = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      { signal: AbortSignal.timeout(4000) }
    );
    if (!resp.ok) {
      throw new Error('Failed to fetch Firebase public certificates.');
    }
    const certs = (await resp.json()) as Record<string, string>;
    const ccHeader = resp.headers.get('cache-control') || '';
    const maxAgeMatch = ccHeader.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
    firebaseCertCache = { certs, expiresAt: now + maxAgeSec * 1000 };
    return certs;
  }

  async function verifyFirebaseAdminIdToken(idToken: string): Promise<{ email: string; uid: string } | null> {
    const projectId = firebaseProjectMeta.projectId;
    if (!projectId) return null;
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        aud?: string;
        iss?: string;
        sub?: string;
        exp?: number;
        iat?: number;
        email?: string;
        email_verified?: boolean;
      };
      if (header.alg !== 'RS256' || !header.kid) return null;
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        payload.aud !== projectId ||
        payload.iss !== `https://securetoken.google.com/${projectId}` ||
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        typeof payload.exp !== 'number' ||
        payload.exp <= nowSec ||
        typeof payload.iat !== 'number' ||
        payload.iat > nowSec + 300
      ) {
        return null;
      }
      if (
        typeof payload.email !== 'string' ||
        payload.email.toLowerCase() !== ADMIN_EMAIL ||
        payload.email_verified !== true
      ) {
        return null;
      }
      let certs = await getFirebasePublicCerts();
      let cert = certs[header.kid];
      if (!cert) {
        firebaseCertCache = null;
        certs = await getFirebasePublicCerts();
        cert = certs[header.kid];
      }
      if (!cert) return null;
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const signature = Buffer.from(parts[2], 'base64url');
      if (!verifier.verify(cert, signature)) return null;
      return { email: payload.email.toLowerCase(), uid: payload.sub };
    } catch {
      return null;
    }
  }

  async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }

    // 1. Check Express session token first
    const expressPayload = verifyToken(token);
    if (expressPayload) {
      const users = readUsers();
      const user = users.find((u) => u.id === expressPayload.sub);
      if (user && user.email?.toLowerCase() === ADMIN_EMAIL) {
        req.authUser = user;
        next();
        return;
      }
      res.status(403).json({ error: 'Admin access restricted to authorized administrator.' });
      return;
    }

    // 2. Verify Firebase RS256 ID Token for mdpc651@gmail.com
    const fbAdmin = await verifyFirebaseAdminIdToken(token);
    if (fbAdmin) {
      next();
      return;
    }

    res.status(403).json({ error: 'Admin verification failed. Sign in with mdpc651@gmail.com.' });
  }

  function parseFirestoreRestFields(
    fields: Record<string, Record<string, unknown>> | undefined
  ): Record<string, unknown> {
    if (!fields || typeof fields !== 'object') return {};
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(fields)) {
      if (!val || typeof val !== 'object') continue;
      if ('stringValue' in val && typeof val.stringValue === 'string') {
        out[key] = val.stringValue;
      } else if ('integerValue' in val) {
        out[key] = Number(val.integerValue);
      } else if ('doubleValue' in val) {
        out[key] = Number(val.doubleValue);
      } else if ('booleanValue' in val && typeof val.booleanValue === 'boolean') {
        out[key] = val.booleanValue;
      } else if ('timestampValue' in val && typeof val.timestampValue === 'string') {
        out[key] = val.timestampValue;
      }
    }
    return out;
  }

  async function readFirestorePublicDoc(docPath: string): Promise<Record<string, unknown> | null> {
    const projectId = firebaseProjectMeta.projectId;
    const databaseId = firebaseProjectMeta.firestoreDatabaseId || '(default)';
    if (!projectId) return null;
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${docPath}`;
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (!resp.ok) return null;
      const json = (await resp.json()) as {
        fields?: Record<string, Record<string, unknown>>;
      };
      return parseFirestoreRestFields(json.fields);
    } catch {
      return null;
    }
  }

  function readLocalSiteConfig(): Partial<SiteConfig> {
    if (!fs.existsSync(SITE_CONFIG_FILE)) return {};
    try {
      const raw = fs.readFileSync(SITE_CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SiteConfig>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  let cachedSiteConfig: SiteConfig = { ...DEFAULT_SITE_CONFIG };
  let siteConfigFetchedAt = 0;

  async function getServerSiteConfig(forceRefresh = false): Promise<SiteConfig> {
    const now = Date.now();
    if (!forceRefresh && now - siteConfigFetchedAt < 3000) {
      return cachedSiteConfig;
    }
    const localCfg = readLocalSiteConfig();
    const remoteFields = await readFirestorePublicDoc('appConfig/site');
    cachedSiteConfig = normalizeSiteConfig({
      ...localCfg,
      ...(remoteFields || {}),
    });
    siteConfigFetchedAt = now;
    return cachedSiteConfig;
  }

  type PresenceScreen = 'home' | 'wingo' | 'deposit' | 'withdraw' | 'refer' | 'gift';

  interface StoredPresenceEntry {
    userId: string;
    uid: string;
    displayName: string;
    currentScreen: PresenceScreen;
    isOnline: boolean;
    lastActiveAt: string;
  }

  function parsePresenceScreen(raw: unknown): PresenceScreen {
    if (
      raw === 'home' ||
      raw === 'wingo' ||
      raw === 'deposit' ||
      raw === 'withdraw' ||
      raw === 'refer' ||
      raw === 'gift'
    ) {
      return raw;
    }
    return 'home';
  }

  function readPresenceMap(): Record<string, StoredPresenceEntry> {
    ensureDataDir();
    try {
      const raw = fs.readFileSync(PRESENCE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as { users?: Record<string, StoredPresenceEntry> };
      return parsed.users && typeof parsed.users === 'object' ? parsed.users : {};
    } catch {
      return {};
    }
  }

  function writePresenceMap(usersMap: Record<string, StoredPresenceEntry>): void {
    ensureDataDir();
    const tmp = `${PRESENCE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ users: usersMap }, null, 2), 'utf8');
    fs.renameSync(tmp, PRESENCE_FILE);
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'zyro-bet-auth' });
  });

  app.get('/api/site-config', async (_req: Request, res: Response) => {
    const config = await getServerSiteConfig(false);
    res.json({ config });
  });

  app.post('/api/presence/ping', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const body = req.body as { currentScreen?: unknown };
    const currentScreen = parsePresenceScreen(body?.currentScreen);
    const map = readPresenceMap();
    map[req.authUser.id] = {
      userId: req.authUser.id,
      uid: req.authUser.uid,
      displayName: req.authUser.fullPhone || `Member ${req.authUser.uid.slice(-4)}`,
      currentScreen,
      isOnline: true,
      lastActiveAt: new Date().toISOString(),
    };
    writePresenceMap(map);
    res.json({ ok: true });
  });

  app.post('/api/presence/offline', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const map = readPresenceMap();
    const prev = map[req.authUser.id];
    map[req.authUser.id] = {
      userId: req.authUser.id,
      uid: req.authUser.uid,
      displayName: req.authUser.fullPhone || `Member ${req.authUser.uid.slice(-4)}`,
      currentScreen: prev?.currentScreen || 'home',
      isOnline: false,
      lastActiveAt: new Date().toISOString(),
    };
    writePresenceMap(map);
    res.json({ ok: true });
  });

  app.post('/api/auth/register', async (req, res) => {
    const body = req.body as {
      countryCode?: unknown;
      phone?: unknown;
      password?: unknown;
      confirmPassword?: unknown;
      inviteCode?: unknown;
      agreedPrivacy?: unknown;
    };

    const countryCode = typeof body.countryCode === 'string' ? body.countryCode : '+880';
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
    const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().slice(0, 32) : '';
    const agreedPrivacy = body.agreedPrivacy === true;

    const normalized = normalizePhone(countryCode, rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'Please enter a valid phone number (6-15 digits).' });
      return;
    }
    if (password.length < 6 || password.length > 64) {
      res.status(400).json({ error: 'Password must be between 6 and 64 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }
    if (!agreedPrivacy) {
      res.status(400).json({ error: 'Please read and agree to the Privacy Agreement.' });
      return;
    }

    const siteCfg = await getServerSiteConfig();
    if (siteCfg.maintenanceMode) {
      res.status(503).json({ error: siteCfg.maintenanceMessage });
      return;
    }
    const users = readUsers();
    const exists = users.some((u) => u.fullPhone === normalized.fullPhone);
    if (exists) {
      res.status(409).json({ error: 'This phone number is already registered. Please log in.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      uid: generateMemberUid(users),
      countryCode: normalized.countryCode,
      phone: normalized.phone,
      fullPhone: normalized.fullPhone,
      email: null,
      passwordHash: hash,
      passwordSalt: salt,
      invitedBy: inviteCode || null,
      personalInviteCode: generateInviteCode(users),
      balance: siteCfg.signupBonus,
      needToBet: 0,
      agreedPrivacy: true,
      isBanned: false,
      createdAt: now,
      lastLoginAt: now,
    };

    users.push(newUser);
    writeUsers(users);

    const token = signToken({
      sub: newUser.id,
      uid: newUser.uid,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      token,
      user: sanitizeUser(newUser),
      signupBonus: siteCfg.signupBonus,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = req.body as {
      method?: unknown;
      countryCode?: unknown;
      phone?: unknown;
      email?: unknown;
      password?: unknown;
      remember?: unknown;
    };

    const method = body.method === 'email' ? 'email' : 'phone';
    const password = typeof body.password === 'string' ? body.password : '';
    const remember = body.remember === true;

    if (!password) {
      res.status(400).json({ error: 'Please enter your password.' });
      return;
    }

    const users = readUsers();
    let foundUser: StoredUser | undefined;

    if (method === 'phone') {
      const countryCode = typeof body.countryCode === 'string' ? body.countryCode : '+880';
      const rawPhone = typeof body.phone === 'string' ? body.phone : '';
      const normalized = normalizePhone(countryCode, rawPhone);
      if (!normalized) {
        res.status(400).json({ error: 'Please enter a valid phone number.' });
        return;
      }
      foundUser = users.find((u) => u.fullPhone === normalized.fullPhone);
    } else {
      const rawEmail = typeof body.email === 'string' ? body.email : '';
      const email = normalizeEmail(rawEmail);
      if (!email) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      foundUser = users.find((u) => u.email === email);
    }

    if (!foundUser || !verifyPassword(password, foundUser.passwordHash, foundUser.passwordSalt)) {
      res.status(401).json({ error: 'Incorrect credentials. Please check and try again.' });
      return;
    }

    foundUser.lastLoginAt = new Date().toISOString();
    writeUsers(users);

    const ttlMs = remember ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const token = signToken({
      sub: foundUser.id,
      uid: foundUser.uid,
      exp: Date.now() + ttlMs,
    });

    res.json({
      token,
      user: sanitizeUser(foundUser),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.json({ user: sanitizeUser(req.authUser) });
  });

  app.post('/api/auth/bind-email', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const body = req.body as { email?: unknown };
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : null;
    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const users = readUsers();
    const conflict = users.some((u) => u.email === email && u.id !== req.authUser?.id);
    if (conflict) {
      res.status(409).json({ error: 'This email is already linked to another account.' });
      return;
    }

    const target = users.find((u) => u.id === req.authUser?.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    target.email = email;
    writeUsers(users);
    res.json({ user: sanitizeUser(target) });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const body = req.body as { currentPassword?: unknown; newPassword?: unknown };
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < 6 || newPassword.length > 64) {
      res.status(400).json({ error: 'New password must be 6-64 characters.' });
      return;
    }

    const users = readUsers();
    const target = users.find((u) => u.id === req.authUser?.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (!verifyPassword(currentPassword, target.passwordHash, target.passwordSalt)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    target.passwordHash = hash;
    target.passwordSalt = salt;
    writeUsers(users);
    res.json({ ok: true });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const body = req.body as {
      countryCode?: unknown;
      phone?: unknown;
      inviteCode?: unknown;
      newPassword?: unknown;
    };
    const countryCode = typeof body.countryCode === 'string' ? body.countryCode : '+880';
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    const normalized = normalizePhone(countryCode, rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 64) {
      res.status(400).json({ error: 'New password must be 6-64 characters.' });
      return;
    }

    const users = readUsers();
    const target = users.find((u) => u.fullPhone === normalized.fullPhone);
    if (!target) {
      res.status(404).json({ error: 'No account found with this phone number.' });
      return;
    }

    const matchesInvite =
      inviteCode.length > 0 &&
      (inviteCode === target.personalInviteCode || (target.invitedBy && inviteCode === target.invitedBy));

    if (!matchesInvite) {
      res.status(403).json({
        error: 'Invite code verification failed. Please contact customer service to reset your password.',
      });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    target.passwordHash = hash;
    target.passwordSalt = salt;
    writeUsers(users);

    res.json({ ok: true, message: 'Password updated successfully. You can now log in.' });
  });

  app.get('/api/deposits', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const all = readDeposits();
    const userOrders = all
      .filter((d) => d.userId === req.authUser?.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ deposits: userOrders });
  });

  app.post('/api/deposits', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.authUser.isBanned) {
      res.status(403).json({ error: 'Your account has been suspended by admin.' });
      return;
    }
    const body = req.body as {
      method?: unknown;
      channel?: unknown;
      amount?: unknown;
    };

    const method = body.method === 'bKash' ? 'bKash' : body.method === 'Nagad' ? 'Nagad' : null;
    if (!method) {
      res.status(400).json({ error: 'Only Nagad and bKash are supported.' });
      return;
    }
    const siteCfg = await getServerSiteConfig();
    if (siteCfg.maintenanceMode) {
      res.status(503).json({ error: siteCfg.maintenanceMessage });
      return;
    }
    const methodEnabled = method === 'bKash' ? siteCfg.bkashEnabled : siteCfg.nagadEnabled;
    if (!methodEnabled) {
      res.status(403).json({ error: `${method} deposit is temporarily unavailable.` });
      return;
    }

    const channel = typeof body.channel === 'string' ? body.channel.trim().slice(0, 64) : '';
    if (!channel) {
      res.status(400).json({ error: 'Please select a payment channel.' });
      return;
    }
    const amount = Number(body.amount);
    const minAmount = method === 'bKash' ? siteCfg.bkashMinDeposit : siteCfg.nagadMinDeposit;
    const maxAmount = method === 'bKash' ? siteCfg.bkashMaxDeposit : siteCfg.nagadMaxDeposit;
    if (!Number.isFinite(amount) || amount < minAmount || amount > maxAmount) {
      res.status(400).json({
        error: `${method} deposit amount must be between ৳${minAmount.toLocaleString()} and ৳${maxAmount.toLocaleString()}.`,
      });
      return;
    }

    const order: StoredDepositOrder = {
      orderNumber: formatOrderNumber(),
      userId: req.authUser.id,
      method,
      channel,
      amount: Number(amount.toFixed(2)),
      status: 'Pending',
      trxId: null,
      createdAt: new Date().toISOString(),
    };

    const deposits = readDeposits();
    deposits.unshift(order);
    writeDeposits(deposits);

    res.status(201).json({ deposit: order });
  });

  app.post('/api/deposits/:orderNumber/receipt', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.authUser.isBanned) {
      res.status(403).json({ error: 'Your account has been suspended by admin.' });
      return;
    }
    const siteCfg = await getServerSiteConfig();
    if (siteCfg.maintenanceMode) {
      res.status(503).json({ error: siteCfg.maintenanceMessage });
      return;
    }
    const orderNumber = String(req.params.orderNumber || '').trim();
    const body = req.body as { trxId?: unknown };
    const trxId = typeof body.trxId === 'string' ? body.trxId.trim().slice(0, 64) : '';
    if (trxId.length < 4) {
      res.status(400).json({ error: 'Please enter a valid Transaction ID (TrxID).' });
      return;
    }

    const deposits = readDeposits();
    const target = deposits.find(
      (d) => d.orderNumber === orderNumber && d.userId === req.authUser?.id
    );
    if (!target) {
      res.status(404).json({ error: 'Deposit order not found.' });
      return;
    }
    if (target.status !== 'Pending') {
      res.status(400).json({ error: 'Receipt has already been submitted for this order.' });
      return;
    }

    const autoApproved = Boolean(siteCfg.autoDepositEnabled);
    target.trxId = trxId;
    target.status = autoApproved ? 'Complete' : 'Submitted';
    writeDeposits(deposits);

    // Every deposit adds 1x turnover to needToBet; if auto-deposit is ON, credit wallet immediately
    const users = readUsers();
    const targetUser = users.find((u) => u.id === req.authUser?.id);
    let nextNeedToBet = typeof req.authUser.needToBet === 'number' ? req.authUser.needToBet : 0;
    let nextBalance = typeof req.authUser.balance === 'number' ? req.authUser.balance : 0;
    if (targetUser) {
      nextNeedToBet = Number(((Number(targetUser.needToBet) || 0) + target.amount).toFixed(2));
      targetUser.needToBet = nextNeedToBet;
      if (autoApproved) {
        nextBalance = Math.min(
          100000000,
          Number(((Number(targetUser.balance) || 0) + target.amount).toFixed(2))
        );
        targetUser.balance = nextBalance;
      }
      writeUsers(users);
    }

    res.json({
      deposit: target,
      needToBet: nextNeedToBet,
      ...(autoApproved ? { balance: nextBalance } : {}),
      autoApproved,
    });
  });

  app.get('/api/referrals', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const levelFilterRaw = typeof req.query.level === 'string' ? req.query.level.trim() : 'all';
    const dateFilterRaw = typeof req.query.date === 'string' ? req.query.date.trim() : 'all';
    const uidSearchRaw = typeof req.query.uid === 'string' ? req.query.uid.trim() : '';

    const levelFilter =
      levelFilterRaw === '1' || levelFilterRaw === '2' || levelFilterRaw === '3'
        ? Number(levelFilterRaw)
        : null;
    const dateFilter = /^\d{4}-\d{2}-\d{2}$/.test(dateFilterRaw) ? dateFilterRaw : null;

    const allUsers = readUsers();
    const allDeposits = readDeposits();

    // Index completed deposits per userId sorted chronologically for accurate first-deposit math
    const completedDepositsByUser = new Map<string, StoredDepositOrder[]>();
    for (const dep of allDeposits) {
      if (dep.status !== 'Complete') continue;
      const list = completedDepositsByUser.get(dep.userId) || [];
      list.push(dep);
      completedDepositsByUser.set(dep.userId, list);
    }
    for (const [uidKey, list] of completedDepositsByUser.entries()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      completedDepositsByUser.set(uidKey, list);
    }

    // Build 3-level referral tree starting from authenticated user's personalInviteCode
    const seenUserIds = new Set<string>([req.authUser.id]);
    const level1Users: StoredUser[] = [];
    const level2Users: StoredUser[] = [];
    const level3Users: StoredUser[] = [];

    for (const u of allUsers) {
      if (!seenUserIds.has(u.id) && u.invitedBy === req.authUser.personalInviteCode) {
        seenUserIds.add(u.id);
        level1Users.push(u);
      }
    }

    const level1Codes = new Set(level1Users.map((u) => u.personalInviteCode));
    for (const u of allUsers) {
      if (!seenUserIds.has(u.id) && u.invitedBy && level1Codes.has(u.invitedBy)) {
        seenUserIds.add(u.id);
        level2Users.push(u);
      }
    }

    const level2Codes = new Set(level2Users.map((u) => u.personalInviteCode));
    for (const u of allUsers) {
      if (!seenUserIds.has(u.id) && u.invitedBy && level2Codes.has(u.invitedBy)) {
        seenUserIds.add(u.id);
        level3Users.push(u);
      }
    }

    const availableDatesSet = new Set<string>();
    for (const u of [...level1Users, ...level2Users, ...level3Users]) {
      const regDate = u.createdAt.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(regDate)) {
        availableDatesSet.add(regDate);
      }
      const userDeps = completedDepositsByUser.get(u.id) || [];
      for (const dep of userDeps) {
        const depDate = dep.createdAt.slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(depDate)) {
          availableDatesSet.add(depDate);
        }
      }
    }

    const maskPhone = (countryCode: string, phone: string): string => {
      if (phone.length <= 5) return `${countryCode}***`;
      return `${countryCode}${phone.slice(0, 2)}***${phone.slice(-3)}`;
    };

    const computeLevelData = (levelNum: 1 | 2 | 3, group: StoredUser[]) => {
      const uidMatched = uidSearchRaw
        ? group.filter((u) => u.uid.includes(uidSearchRaw))
        : group;

      let numberOfRegister = 0;
      let depositedTraders = 0;
      let depositNumber = 0;
      let depositAmount = 0;
      const numberOfTraders = 0;
      const totalTrade = 0;
      let firstDepositCount = 0;
      let firstDepositAmount = 0;

      const memberRows: Array<{
        uid: string;
        level: 1 | 2 | 3;
        maskedPhone: string;
        createdAt: string;
        depositCount: number;
        depositAmount: number;
        firstDepositAmount: number;
      }> = [];

      for (const member of uidMatched) {
        const regDate = member.createdAt.slice(0, 10);
        const matchesRegDate = !dateFilter || regDate === dateFilter;
        if (matchesRegDate) {
          numberOfRegister += 1;
        }

        const allUserDeps = completedDepositsByUser.get(member.id) || [];
        const firstDep = allUserDeps.length > 0 ? allUserDeps[0] : null;
        const filteredDeps = dateFilter
          ? allUserDeps.filter((d) => d.createdAt.slice(0, 10) === dateFilter)
          : allUserDeps;

        if (filteredDeps.length > 0) {
          depositedTraders += 1;
          depositNumber += filteredDeps.length;
          for (const dep of filteredDeps) {
            depositAmount += dep.amount;
          }
        }

        const firstDepMatchesDate =
          firstDep !== null && (!dateFilter || firstDep.createdAt.slice(0, 10) === dateFilter);
        if (firstDep && firstDepMatchesDate) {
          firstDepositCount += 1;
          firstDepositAmount += firstDep.amount;
        }

        if (matchesRegDate || filteredDeps.length > 0) {
          const memberDepSum = filteredDeps.reduce((acc, d) => acc + d.amount, 0);
          memberRows.push({
            uid: member.uid,
            level: levelNum,
            maskedPhone: maskPhone(member.countryCode, member.phone),
            createdAt: member.createdAt,
            depositCount: filteredDeps.length,
            depositAmount: Number(memberDepSum.toFixed(2)),
            firstDepositAmount: firstDep && firstDepMatchesDate ? Number(firstDep.amount.toFixed(2)) : 0,
          });
        }
      }

      return {
        stats: {
          level: levelNum,
          numberOfRegister,
          depositedTraders,
          depositNumber,
          depositAmount: Number(depositAmount.toFixed(2)),
          numberOfTraders,
          totalTrade: Number(totalTrade.toFixed(2)),
          firstDepositCount,
          firstDepositAmount: Number(firstDepositAmount.toFixed(2)),
        },
        memberRows,
      };
    };

    const l1 = computeLevelData(1, level1Users);
    const l2 = computeLevelData(2, level2Users);
    const l3 = computeLevelData(3, level3Users);

    const allLevelResults = [l1, l2, l3].filter(
      (item) => levelFilter === null || item.stats.level === levelFilter
    );

    const members = allLevelResults
      .flatMap((item) => item.memberRows)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({
      invitationCode: req.authUser.personalInviteCode,
      levels: allLevelResults.map((item) => item.stats),
      members,
      availableDates: Array.from(availableDatesSet).sort((a, b) => b.localeCompare(a)),
    });
  });

  app.get('/api/gifts/history', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const store = readGifts();
    const history = store.redemptions
      .filter((r) => r.userId === req.authUser?.id)
      .sort((a, b) => b.claimedAt.localeCompare(a.claimedAt))
      .map(({ id, code, type, amount, minSpend, status, claimedAt }) => ({
        id,
        code,
        type,
        amount,
        minSpend,
        status,
        claimedAt,
      }));

    const isAdminUser = req.authUser.email?.toLowerCase() === ADMIN_EMAIL;
    if (isAdminUser) {
      const codes = [...store.codes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      res.json({ history, codes });
      return;
    }

    res.json({ history });
  });

  app.post('/api/gifts/redeem', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.authUser.isBanned) {
      res.status(403).json({ error: 'Your account has been suspended by admin.' });
      return;
    }
    const siteCfg = await getServerSiteConfig();
    if (siteCfg.maintenanceMode) {
      res.status(503).json({ error: siteCfg.maintenanceMessage });
      return;
    }

    const body = req.body as { code?: unknown };
    const normalizedCode = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9_\-]{4,32}$/.test(normalizedCode)) {
      res.status(400).json({ error: 'Please enter a valid gift code (4-32 characters).' });
      return;
    }

    const store = readGifts();
    const giftCode = store.codes.find((c) => c.code.toUpperCase() === normalizedCode);
    if (!giftCode) {
      res.status(404).json({ error: 'Gift code not found. Please check and try again.' });
      return;
    }
    if (!giftCode.isActive) {
      res.status(400).json({ error: 'This gift code is no longer active.' });
      return;
    }
    if (Date.now() > Date.parse(giftCode.expiresAt)) {
      res.status(400).json({ error: 'This gift code has expired.' });
      return;
    }
    if (giftCode.claimedCount >= giftCode.maxClaims) {
      res.status(400).json({ error: 'This gift code has reached its redemption limit.' });
      return;
    }

    const alreadyClaimed = store.redemptions.some(
      (r) => r.userId === req.authUser?.id && r.code.toUpperCase() === normalizedCode
    );
    if (alreadyClaimed) {
      res.status(409).json({ error: 'You have already redeemed this gift code.' });
      return;
    }

    let nextBalance = req.authUser.balance;
    if (giftCode.type === 'cash') {
      const users = readUsers();
      const targetUser = users.find((u) => u.id === req.authUser?.id);
      if (!targetUser) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      nextBalance = Number(((Number(targetUser.balance) || 0) + giftCode.amount).toFixed(2));
      targetUser.balance = nextBalance;
      writeUsers(users);
    }

    giftCode.claimedCount += 1;
    const redemption: StoredGiftRedemption = {
      id: `${req.authUser.id}_${normalizedCode}`,
      userId: req.authUser.id,
      code: giftCode.code,
      type: giftCode.type,
      amount: giftCode.amount,
      minSpend: giftCode.minSpend,
      status: giftCode.type === 'cash' ? 'Received' : 'Coupon Saved',
      claimedAt: new Date().toISOString(),
    };
    store.redemptions.unshift(redemption);
    writeGifts(store);

    res.status(201).json({
      redemption: {
        id: redemption.id,
        code: redemption.code,
        type: redemption.type,
        amount: redemption.amount,
        minSpend: redemption.minSpend,
        status: redemption.status,
        claimedAt: redemption.claimedAt,
      },
      balance: nextBalance,
    });
  });

  app.post('/api/gifts/codes', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.authUser.email?.toLowerCase() !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'Only admin can create gift codes.' });
      return;
    }

    const body = req.body as {
      code?: unknown;
      type?: unknown;
      amount?: unknown;
      minSpend?: unknown;
      maxClaims?: unknown;
      validDays?: unknown;
    };

    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9_\-]{4,32}$/.test(code)) {
      res.status(400).json({ error: 'Gift code must be 4-32 letters, numbers, hyphens, or underscores.' });
      return;
    }
    const type = body.type === 'coupon' ? 'coupon' : body.type === 'cash' ? 'cash' : null;
    if (!type) {
      res.status(400).json({ error: 'Gift type must be cash or coupon.' });
      return;
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
      res.status(400).json({ error: 'Amount must be between 1 and 100,000.' });
      return;
    }
    const minSpend = type === 'coupon' ? Math.max(0, Number(body.minSpend) || 0) : 0;
    if (!Number.isFinite(minSpend) || minSpend > 1000000) {
      res.status(400).json({ error: 'Invalid minimum spending threshold.' });
      return;
    }
    const maxClaims = Math.floor(Number(body.maxClaims) || 100);
    if (!Number.isFinite(maxClaims) || maxClaims < 1 || maxClaims > 1000000) {
      res.status(400).json({ error: 'Max claims must be between 1 and 1,000,000.' });
      return;
    }
    const validDays = Math.min(365, Math.max(1, Math.floor(Number(body.validDays) || 30)));

    const store = readGifts();
    if (store.codes.some((c) => c.code.toUpperCase() === code)) {
      res.status(409).json({ error: 'A gift code with this code already exists.' });
      return;
    }

    const now = Date.now();
    const record: StoredGiftCode = {
      code,
      type,
      amount: Number(amount.toFixed(2)),
      minSpend: Number(minSpend.toFixed(2)),
      maxClaims,
      claimedCount: 0,
      isActive: true,
      expiresAt: new Date(now + validDays * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(now).toISOString(),
    };
    store.codes.unshift(record);
    writeGifts(store);

    res.status(201).json({ giftCode: record });
  });

  app.get('/api/withdrawals/summary', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const siteCfg = await getServerSiteConfig();
    const store = readWithdrawStore();
    const accounts = store.accounts
      .filter((a) => a.userId === req.authUser?.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const withdrawals = store.withdrawals
      .filter((w) => w.userId === req.authUser?.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const todayStr = new Date().toISOString().slice(0, 10);
    const usedToday = withdrawals.filter((w) => w.createdAt.slice(0, 10) === todayStr).length;
    const remainingToday = Math.max(0, siteCfg.dailyWithdrawLimit - usedToday);

    const balance = typeof req.authUser.balance === 'number' ? req.authUser.balance : 0;
    const needToBet = typeof req.authUser.needToBet === 'number' ? req.authUser.needToBet : 0;
    const withdrawableBalance = needToBet > 0 ? 0 : balance;

    res.json({
      balance,
      needToBet,
      withdrawableBalance,
      remainingToday,
      minAmount: siteCfg.minWithdraw,
      maxAmount: siteCfg.maxWithdraw,
      dailyLimit: siteCfg.dailyWithdrawLimit,
      withdrawEnabled: siteCfg.withdrawEnabled,
      accounts,
      withdrawals,
    });
  });

  app.post('/api/withdrawals/accounts', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const body = req.body as {
      category?: unknown;
      channel?: unknown;
      fullName?: unknown;
      accountNumber?: unknown;
    };

    const category = body.category === 'usdt' ? 'usdt' : body.category === 'e-wallet' ? 'e-wallet' : null;
    if (!category) {
      res.status(400).json({ error: 'Please select E-Wallet or USDT.' });
      return;
    }

    let channel: 'BKASH' | 'NAGAD' | 'USDT-TRC20' | null = null;
    if (category === 'e-wallet') {
      if (body.channel === 'BKASH' || body.channel === 'NAGAD') {
        channel = body.channel;
      }
    } else if (body.channel === 'USDT-TRC20') {
      channel = 'USDT-TRC20';
    }
    if (!channel) {
      res.status(400).json({ error: 'Please select a valid payout channel.' });
      return;
    }

    const store = readWithdrawStore();
    const userAccounts = store.accounts
      .filter((a) => a.userId === req.authUser?.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    if (userAccounts.length >= MAX_SAVED_WITHDRAW_ACCOUNTS) {
      res.status(400).json({ error: 'Maximum 2 payout accounts can be saved.' });
      return;
    }

    const rawAccount = typeof body.accountNumber === 'string' ? body.accountNumber.trim() : '';
    let normalizedAccount = '';
    let cleanFullName = '';

    if (category === 'e-wallet') {
      const digits = rawAccount.replace(/\D/g, '');
      const bdPhone = digits.length === 10 && digits.startsWith('1') ? `0${digits}` : digits;
      if (!/^01[3-9]\d{8}$/.test(bdPhone)) {
        res.status(400).json({ error: 'Please enter a valid 11-digit BD mobile number (01XXXXXXXXX).' });
        return;
      }
      normalizedAccount = bdPhone;

      const rawName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 80) : '';
      if (rawName.length < 2) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }
      const firstEWallet = userAccounts.find((a) => a.category === 'e-wallet');
      if (firstEWallet && firstEWallet.fullName.toLowerCase() !== rawName.toLowerCase()) {
        res.status(400).json({
          error: `Full name is locked to "${firstEWallet.fullName}" from your first payout account.`,
        });
        return;
      }
      cleanFullName = firstEWallet ? firstEWallet.fullName : rawName;
    } else {
      if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(rawAccount)) {
        res.status(400).json({ error: 'Please enter a valid USDT TRC20 address (starts with T, 34 chars).' });
        return;
      }
      normalizedAccount = rawAccount;
      cleanFullName = 'USDT TRC20';
    }

    const duplicate = userAccounts.some(
      (a) => a.channel === channel && a.accountNumber === normalizedAccount
    );
    if (duplicate) {
      res.status(409).json({ error: 'This payout account is already saved.' });
      return;
    }

    const slotId = String(userAccounts.length + 1);
    const created: StoredWithdrawAccount = {
      id: slotId,
      userId: req.authUser.id,
      category,
      channel,
      fullName: cleanFullName,
      accountNumber: normalizedAccount,
      maskedAccount: maskPayoutAccount(channel, normalizedAccount),
      createdAt: new Date().toISOString(),
    };

    store.accounts.push(created);
    writeWithdrawStore(store);

    const updatedAccounts = [...userAccounts, created];
    res.status(201).json({ account: created, accounts: updatedAccounts });
  });

  app.post('/api/withdrawals', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.authUser.isBanned) {
      res.status(403).json({ error: 'Your account has been suspended by admin.' });
      return;
    }

    const siteCfg = await getServerSiteConfig();
    if (siteCfg.maintenanceMode) {
      res.status(503).json({ error: siteCfg.maintenanceMessage });
      return;
    }
    if (!siteCfg.withdrawEnabled) {
      res.status(403).json({ error: 'Withdrawals are temporarily paused by admin.' });
      return;
    }

    const body = req.body as { accountId?: unknown; amount?: unknown };
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    const amount = Number(body.amount);

    if (!Number.isFinite(amount) || amount < siteCfg.minWithdraw || amount > siteCfg.maxWithdraw) {
      res.status(400).json({
        error: `Withdrawal amount must be between ৳${siteCfg.minWithdraw.toLocaleString()} and ৳${siteCfg.maxWithdraw.toLocaleString()}.`,
      });
      return;
    }

    const users = readUsers();
    const targetUser = users.find((u) => u.id === req.authUser?.id);
    if (!targetUser) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const needToBet = typeof targetUser.needToBet === 'number' ? targetUser.needToBet : 0;
    if (needToBet > 0) {
      res.status(400).json({
        error: `Need to bet ৳${needToBet.toFixed(2)} more to be able to withdraw.`,
      });
      return;
    }

    const currentBalance = typeof targetUser.balance === 'number' ? targetUser.balance : 0;
    if (currentBalance < amount) {
      res.status(400).json({ error: 'Insufficient wallet balance.' });
      return;
    }

    const store = readWithdrawStore();
    const account = store.accounts.find(
      (a) => a.id === accountId && a.userId === req.authUser?.id
    );
    if (!account) {
      res.status(404).json({ error: 'Please select a saved payout account.' });
      return;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const usedToday = store.withdrawals.filter(
      (w) => w.userId === req.authUser?.id && w.createdAt.slice(0, 10) === todayStr
    ).length;
    if (usedToday >= siteCfg.dailyWithdrawLimit) {
      res.status(400).json({
        error: `Daily remaining withdrawal limit (${siteCfg.dailyWithdrawLimit} times) reached.`,
      });
      return;
    }

    const cleanAmount = Number(amount.toFixed(2));
    const nextBalance = Number((currentBalance - cleanAmount).toFixed(2));
    targetUser.balance = nextBalance;
    writeUsers(users);

    const order: StoredWithdrawalOrder = {
      orderNumber: formatWithdrawOrderNumber(),
      userId: req.authUser.id,
      accountId: account.id,
      category: account.category,
      channel: account.channel,
      fullName: account.fullName,
      accountNumber: account.accountNumber,
      maskedAccount: account.maskedAccount,
      amount: cleanAmount,
      receivedAmount: cleanAmount,
      status: 'Processing',
      createdAt: new Date().toISOString(),
    };
    store.withdrawals.unshift(order);
    writeWithdrawStore(store);

    res.status(201).json({
      withdrawal: order,
      balance: nextBalance,
      remainingToday: Math.max(0, siteCfg.dailyWithdrawLimit - (usedToday + 1)),
    });
  });

  // =========================================================================
  // Synchronized Real-Time Win Go Engine (Shared Across All Users)
  // =========================================================================
  type ServerWingoMode = '30s' | '1m' | '3m' | '5m';
  type ServerWingoColor = 'Green' | 'Red' | 'Violet';
  type ServerWingoBetType = 'color' | 'number' | 'size';

  interface StoredWingoBet {
    betId: string;
    userId: string;
    memberUid?: string;
    mode: ServerWingoMode;
    periodNumber: string;
    slotGlobalIndex: number;
    betType: ServerWingoBetType;
    betValue: string;
    amount: number;
    contractAmount: number;
    status: 'Pending' | 'Won' | 'Lost';
    resultNumber: number;
    payout: number;
    createdAt: string;
    settledAt?: string;
  }

  const WINGO_MODES: Record<
    ServerWingoMode,
    { durationSec: number; typeCode: string; baseOffset: number }
  > = {
    '30s': { durationSec: 30, typeCode: '1000', baseOffset: 50000 },
    '1m': { durationSec: 60, typeCode: '1001', baseOffset: 10000 },
    '3m': { durationSec: 180, typeCode: '1002', baseOffset: 10000 },
    '5m': { durationSec: 300, typeCode: '1003', baseOffset: 10000 },
  };

  const DHAKA_OFFSET_MS = 6 * 3600 * 1000;

  function parseWingoMode(raw: unknown): ServerWingoMode {
    if (raw === '30s' || raw === '1m' || raw === '3m' || raw === '5m') return raw;
    return '30s';
  }

  function getWingoPeriodNumber(mode: ServerWingoMode, slotGlobalIndex: number): string {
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

  function getWingoColors(num: number): ServerWingoColor[] {
    if (num === 0) return ['Red', 'Violet'];
    if (num === 5) return ['Green', 'Violet'];
    return num % 2 === 1 ? ['Green'] : ['Red'];
  }

  interface StoredPeriodBetEntry {
    betId: string;
    userId: string;
    betType: ServerWingoBetType;
    betValue: string;
    amount: number;
  }

  interface WingoOutcomesStore {
    lockedOutcomes: Record<string, number>;
    periodBets: Record<string, StoredPeriodBetEntry[]>;
    pendingOverrides?: Record<string, number>;
  }

  function readWingoOutcomesStore(): WingoOutcomesStore {
    ensureDataDir();
    try {
      const raw = fs.readFileSync(WINGO_OUTCOMES_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<WingoOutcomesStore>;
      return {
        lockedOutcomes:
          parsed.lockedOutcomes && typeof parsed.lockedOutcomes === 'object'
            ? parsed.lockedOutcomes
            : {},
        periodBets:
          parsed.periodBets && typeof parsed.periodBets === 'object' ? parsed.periodBets : {},
        pendingOverrides:
          parsed.pendingOverrides && typeof parsed.pendingOverrides === 'object'
            ? parsed.pendingOverrides
            : {},
      };
    } catch {
      return { lockedOutcomes: {}, periodBets: {}, pendingOverrides: {} };
    }
  }

  function writeWingoOutcomesStore(store: WingoOutcomesStore): void {
    ensureDataDir();
    const lockedEntries = Object.entries(store.lockedOutcomes);
    if (lockedEntries.length > 2500) {
      store.lockedOutcomes = Object.fromEntries(lockedEntries.slice(-2000));
    }
    const betEntries = Object.entries(store.periodBets);
    if (betEntries.length > 1000) {
      store.periodBets = Object.fromEntries(betEntries.slice(-750));
    }
    const overrideEntries = Object.entries(store.pendingOverrides || {});
    if (overrideEntries.length > 200) {
      store.pendingOverrides = Object.fromEntries(overrideEntries.slice(-150));
    }
    const tmp = `${WINGO_OUTCOMES_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, WINGO_OUTCOMES_FILE);
  }

  function appendPeriodBetToStore(
    mode: ServerWingoMode,
    periodNumber: string,
    entry: StoredPeriodBetEntry
  ): void {
    const store = readWingoOutcomesStore();
    const key = `${mode}:${periodNumber}`;
    if (typeof store.lockedOutcomes[key] === 'number') return;
    const list = Array.isArray(store.periodBets[key]) ? store.periodBets[key] : [];
    if (entry.betId && list.some((b) => b.betId === entry.betId)) return;
    list.push(entry);
    store.periodBets[key] = list.slice(-500);
    writeWingoOutcomesStore(store);
  }

  const wingoOverrideCache = new Map<string, { fetchedAt: number; number: number | null }>();

  async function fetchWingoAdminOverride(
    mode: ServerWingoMode,
    periodNumber: string,
    nowMs: number
  ): Promise<number | null> {
    const cacheKey = `${mode}_${periodNumber}`;
    const cached = wingoOverrideCache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAt < 3000) {
      return cached.number;
    }
    const fields = await readFirestorePublicDoc(`wingoOverrides/${cacheKey}`);
    let num: number | null = null;
    if (fields && typeof fields.number === 'number' && Number.isInteger(fields.number)) {
      if (fields.number >= 0 && fields.number <= 9) {
        const revealRaw = typeof fields.revealAfter === 'string' ? Date.parse(fields.revealAfter) : 0;
        if (!Number.isFinite(revealRaw) || nowMs >= revealRaw) {
          num = fields.number;
        }
      }
    }
    wingoOverrideCache.set(cacheKey, { fetchedAt: nowMs, number: num });
    if (wingoOverrideCache.size > 400) {
      const firstKey = wingoOverrideCache.keys().next().value;
      if (firstKey) wingoOverrideCache.delete(firstKey);
    }
    return num;
  }

  function computeSeededPeriodDigit(mode: ServerWingoMode, slotGlobalIndex: number): number {
    const secret = getSessionSecret();
    const digest = crypto
      .createHmac('sha256', secret)
      .update(`wingo:v1:${mode}:${slotGlobalIndex}`)
      .digest();
    return digest.readUInt32BE(0) % 10;
  }

  function selectOutcomeWithWinRate(
    mode: ServerWingoMode,
    slotGlobalIndex: number,
    periodNumber: string,
    bets: StoredPeriodBetEntry[],
    winRatePercent: number
  ): number {
    const totalStake = bets.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
    const payouts = Array.from({ length: 10 }, (_, digit) =>
      bets.reduce((sum, b) => sum + calculateWingoPayout(b.betType, b.betValue, b.amount, digit), 0)
    );

    const netWinDigits: number[] = [];
    const anyPayoutDigits: number[] = [];
    const loseDigits: number[] = [];

    for (let d = 0; d < 10; d += 1) {
      if (payouts[d] > totalStake) {
        netWinDigits.push(d);
      } else {
        loseDigits.push(d);
      }
      if (payouts[d] > 0) {
        anyPayoutDigits.push(d);
      }
    }

    const winningDigits = netWinDigits.length > 0 ? netWinDigits : anyPayoutDigits;
    const losingDigits =
      loseDigits.length > 0
        ? loseDigits
        : Array.from({ length: 10 }, (_, i) => i).filter((d) => payouts[d] === Math.min(...payouts));

    const clampedWinRate = Math.min(100, Math.max(0, Number.isFinite(winRatePercent) ? winRatePercent : 45));
    const secret = getSessionSecret();
    const digest = crypto
      .createHmac('sha256', secret)
      .update(`wingo:winrate:v2:${mode}:${slotGlobalIndex}:${periodNumber}`)
      .digest();
    const roll = (digest.readUInt32BE(0) % 10000) / 100;
    const pickIdx = digest.readUInt32BE(4);

    if (clampedWinRate <= 0) {
      const pool = losingDigits.length > 0 ? losingDigits : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      return pool[pickIdx % pool.length];
    }
    if (clampedWinRate >= 100) {
      const pool = winningDigits.length > 0 ? winningDigits : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      return pool[pickIdx % pool.length];
    }

    if (roll < clampedWinRate && winningDigits.length > 0) {
      return winningDigits[pickIdx % winningDigits.length];
    }
    const pool = losingDigits.length > 0 ? losingDigits : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    return pool[pickIdx % pool.length];
  }

  function formatWingoOutcomeObject(
    mode: ServerWingoMode,
    slotGlobalIndex: number,
    periodNumber: string,
    num: number
  ) {
    const durationMs = WINGO_MODES[mode].durationSec * 1000;
    return {
      periodNumber,
      mode,
      number: num,
      bigSmall: (num >= 5 ? 'Big' : 'Small') as 'Big' | 'Small',
      colors: getWingoColors(num),
      endTimeMs: (slotGlobalIndex + 1) * durationMs,
    };
  }

  function getCachedOrSeededWingoOutcome(
    mode: ServerWingoMode,
    slotGlobalIndex: number,
    outcomesStore: WingoOutcomesStore,
    allExpressBets: StoredWingoBet[],
    winRatePercent: number,
    persistNewlyLocked: boolean
  ) {
    const periodNumber = getWingoPeriodNumber(mode, slotGlobalIndex);
    const key = `${mode}:${periodNumber}`;
    if (typeof outcomesStore.lockedOutcomes[key] === 'number') {
      return formatWingoOutcomeObject(mode, slotGlobalIndex, periodNumber, outcomesStore.lockedOutcomes[key]);
    }

    const storedPeriodBets = Array.isArray(outcomesStore.periodBets[key])
      ? outcomesStore.periodBets[key]
      : [];
    const expressPeriodBets: StoredPeriodBetEntry[] = allExpressBets
      .filter((b) => b.mode === mode && b.periodNumber === periodNumber)
      .map((b) => ({
        betId: b.betId,
        userId: b.userId,
        betType: b.betType,
        betValue: b.betValue,
        amount: b.amount,
      }));

    const mergedMap = new Map<string, StoredPeriodBetEntry>();
    for (const item of [...storedPeriodBets, ...expressPeriodBets]) {
      const dedupeKey = item.betId || `${item.userId}:${item.betType}:${item.betValue}:${item.amount}`;
      if (!mergedMap.has(dedupeKey)) {
        mergedMap.set(dedupeKey, item);
      }
    }
    const periodBets = Array.from(mergedMap.values());

    if (periodBets.length === 0) {
      const num = computeSeededPeriodDigit(mode, slotGlobalIndex);
      return formatWingoOutcomeObject(mode, slotGlobalIndex, periodNumber, num);
    }

    const chosen = selectOutcomeWithWinRate(
      mode,
      slotGlobalIndex,
      periodNumber,
      periodBets,
      winRatePercent
    );
    outcomesStore.lockedOutcomes[key] = chosen;
    if (persistNewlyLocked) {
      writeWingoOutcomesStore(outcomesStore);
    }
    return formatWingoOutcomeObject(mode, slotGlobalIndex, periodNumber, chosen);
  }

  async function resolveAndLockWingoPeriodOutcome(
    mode: ServerWingoMode,
    slotGlobalIndex: number,
    winRatePercent: number,
    extraBets: StoredPeriodBetEntry[] = []
  ) {
    const nowMs = Date.now();
    const durationMs = WINGO_MODES[mode].durationSec * 1000;
    const endTimeMs = (slotGlobalIndex + 1) * durationMs;
    const periodNumber = getWingoPeriodNumber(mode, slotGlobalIndex);
    const key = `${mode}:${periodNumber}`;

    const outcomesStore = readWingoOutcomesStore();
    if (typeof outcomesStore.lockedOutcomes[key] === 'number') {
      return formatWingoOutcomeObject(mode, slotGlobalIndex, periodNumber, outcomesStore.lockedOutcomes[key]);
    }

    // Check admin override once period ends (local pendingOverrides first, then Firestore)
    if (nowMs >= endTimeMs) {
      const localOverride = outcomesStore.pendingOverrides?.[key];
      if (typeof localOverride === 'number' && Number.isInteger(localOverride) && localOverride >= 0 && localOverride <= 9) {
        outcomesStore.lockedOutcomes[key] = localOverride;
        if (outcomesStore.pendingOverrides) {
          delete outcomesStore.pendingOverrides[key];
        }
        writeWingoOutcomesStore(outcomesStore);
        return formatWingoOutcomeObject(mode, slotGlobalIndex, periodNumber, localOverride);
      }
      const overrideNum = await fetchWingoAdminOverride(mode, periodNumber, nowMs);
      if (overrideNum !== null) {
        outcomesStore.lockedOutcomes[key] = overrideNum;
        writeWingoOutcomesStore(outcomesStore);
        return formatWingoOutcomeObject(mode, slotGlobalIndex, periodNumber, overrideNum);
      }
    }

    if (extraBets.length > 0 && nowMs >= endTimeMs) {
      const list = Array.isArray(outcomesStore.periodBets[key]) ? outcomesStore.periodBets[key] : [];
      let added = false;
      for (const eb of extraBets) {
        if (!eb || !eb.betId) continue;
        if (!list.some((existingBet) => existingBet.betId === eb.betId)) {
          list.push(eb);
          added = true;
        }
      }
      if (added) {
        outcomesStore.periodBets[key] = list.slice(-500);
      }
    }

    const allExpressBets = readWingoBets();
    const prevLockedCount = Object.keys(outcomesStore.lockedOutcomes).length;
    const result = getCachedOrSeededWingoOutcome(
      mode,
      slotGlobalIndex,
      outcomesStore,
      allExpressBets,
      winRatePercent,
      false
    );
    if (Object.keys(outcomesStore.lockedOutcomes).length !== prevLockedCount || extraBets.length > 0) {
      writeWingoOutcomesStore(outcomesStore);
    }
    return result;
  }

  function calculateWingoPayout(
    betType: ServerWingoBetType,
    betValue: string,
    amount: number,
    resultNumber: number
  ): number {
    const contract = Number((amount * 0.98).toFixed(2));
    if (betType === 'number') {
      return Number(betValue) === resultNumber ? Number((contract * 9).toFixed(2)) : 0;
    }
    if (betType === 'size') {
      const resultSize = resultNumber >= 5 ? 'Big' : 'Small';
      return betValue === resultSize ? Number((contract * 2).toFixed(2)) : 0;
    }
    if (betType === 'color') {
      if (betValue === 'Violet') {
        return resultNumber === 0 || resultNumber === 5 ? Number((contract * 4.5).toFixed(2)) : 0;
      }
      if (betValue === 'Green') {
        if (resultNumber === 5) return Number((contract * 1.5).toFixed(2));
        if ([1, 3, 7, 9].includes(resultNumber)) return Number((contract * 2).toFixed(2));
        return 0;
      }
      if (betValue === 'Red') {
        if (resultNumber === 0) return Number((contract * 1.5).toFixed(2));
        if ([2, 4, 6, 8].includes(resultNumber)) return Number((contract * 2).toFixed(2));
        return 0;
      }
    }
    return 0;
  }

  function readWingoBets(): StoredWingoBet[] {
    ensureDataDir();
    if (!fs.existsSync(WINGO_BETS_FILE)) {
      fs.writeFileSync(WINGO_BETS_FILE, '[]', 'utf8');
      return [];
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(WINGO_BETS_FILE, 'utf8'));
      return Array.isArray(parsed) ? (parsed as StoredWingoBet[]) : [];
    } catch {
      return [];
    }
  }

  function writeWingoBets(bets: StoredWingoBet[]): void {
    ensureDataDir();
    const tmp = `${WINGO_BETS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(bets.slice(0, 5000), null, 2), 'utf8');
    fs.renameSync(tmp, WINGO_BETS_FILE);
  }

  function findSlotForPeriod(mode: ServerWingoMode, periodNumber: string, nowMs: number): number | null {
    const durationMs = WINGO_MODES[mode].durationSec * 1000;
    const currentSlot = Math.floor(nowMs / durationMs);
    for (let offset = 0; offset <= 3000; offset += 1) {
      const candidate = currentSlot - offset;
      if (candidate < 0) break;
      if (getWingoPeriodNumber(mode, candidate) === periodNumber) {
        return candidate;
      }
    }
    return null;
  }

  async function settlePendingWingoBetsForUser(userId: string): Promise<{
    userBets: StoredWingoBet[];
    newlySettled: StoredWingoBet[];
    balanceDelta: number;
  }> {
    const nowMs = Date.now();
    const siteCfg = await getServerSiteConfig();
    const bets = readWingoBets();
    const newlySettled: StoredWingoBet[] = [];
    let balanceDelta = 0;
    let changed = false;

    for (const bet of bets) {
      if (bet.userId !== userId || bet.status !== 'Pending') continue;
      const durationMs = WINGO_MODES[bet.mode].durationSec * 1000;
      const endTimeMs = (bet.slotGlobalIndex + 1) * durationMs;
      if (nowMs < endTimeMs) continue;

      const outcome = await resolveAndLockWingoPeriodOutcome(
        bet.mode,
        bet.slotGlobalIndex,
        siteCfg.wingoWinRate
      );
      const payout = calculateWingoPayout(bet.betType, bet.betValue, bet.amount, outcome.number);
      bet.resultNumber = outcome.number;
      bet.payout = payout;
      bet.status = payout > 0 ? 'Won' : 'Lost';
      bet.settledAt = new Date().toISOString();
      balanceDelta = Number((balanceDelta + payout).toFixed(2));
      newlySettled.push({ ...bet });
      changed = true;
    }

    if (changed) {
      writeWingoBets(bets);
      if (balanceDelta > 0) {
        const users = readUsers();
        const target = users.find((u) => u.id === userId);
        if (target) {
          const cur = typeof target.balance === 'number' ? target.balance : 0;
          target.balance = Number((cur + balanceDelta).toFixed(2));
          writeUsers(users);
        }
      }
    }

    const userBets = bets
      .filter((b) => b.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return { userBets, newlySettled, balanceDelta };
  }

  // Public synchronized Win Go state (identical across all users, never stops)
  app.get('/api/wingo/state', async (req: Request, res: Response) => {
    const mode = parseWingoMode(req.query.mode);
    const totalPages = 50;
    const rawPage = Number(req.query.page || 1);
    const page = Number.isFinite(rawPage) ? Math.min(Math.max(1, Math.floor(rawPage)), totalPages) : 1;

    const siteCfg = await getServerSiteConfig();
    const cfg = WINGO_MODES[mode];
    const durationMs = cfg.durationSec * 1000;
    const nowMs = Date.now();
    const currentSlot = Math.floor(nowMs / durationMs);
    const startTimeMs = currentSlot * durationMs;
    const endTimeMs = (currentSlot + 1) * durationMs;
    const remainingMs = Math.max(0, endTimeMs - nowMs);
    const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const bettingClosed = remainingSeconds <= 5;

    // Ensure the most recently ended slot checks any Admin override first
    if (currentSlot > 0) {
      await resolveAndLockWingoPeriodOutcome(mode, currentSlot - 1, siteCfg.wingoWinRate);
    }

    const outcomesStore = readWingoOutcomesStore();
    const allExpressBets = readWingoBets();
    const initialLockedLen = Object.keys(outcomesStore.lockedOutcomes).length;

    const recent5 = [];
    for (let i = 1; i <= 5; i += 1) {
      recent5.push(
        getCachedOrSeededWingoOutcome(
          mode,
          currentSlot - i,
          outcomesStore,
          allExpressBets,
          siteCfg.wingoWinRate,
          false
        )
      );
    }

    const history = [];
    const startOffset = (page - 1) * 10 + 1;
    for (let i = 0; i < 10; i += 1) {
      history.push(
        getCachedOrSeededWingoOutcome(
          mode,
          currentSlot - (startOffset + i),
          outcomesStore,
          allExpressBets,
          siteCfg.wingoWinRate,
          false
        )
      );
    }

    const chartHistory = [];
    if (page === 1) {
      for (let i = 1; i <= 100; i += 1) {
        chartHistory.push(
          getCachedOrSeededWingoOutcome(
            mode,
            currentSlot - i,
            outcomesStore,
            allExpressBets,
            siteCfg.wingoWinRate,
            false
          )
        );
      }
    }

    if (Object.keys(outcomesStore.lockedOutcomes).length !== initialLockedLen) {
      writeWingoOutcomesStore(outcomesStore);
    }

    res.json({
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
      page,
      totalPages,
    });
  });

  // Register active Firebase bet for 45% win rate synchronization before round closes
  app.post('/api/wingo/register-period-bet', async (req: Request, res: Response) => {
    const siteCfg = await getServerSiteConfig();
    if (siteCfg.maintenanceMode) {
      res.status(503).json({ error: siteCfg.maintenanceMessage });
      return;
    }
    const body = req.body as {
      betId?: unknown;
      userId?: unknown;
      mode?: unknown;
      periodNumber?: unknown;
      betType?: unknown;
      betValue?: unknown;
      amount?: unknown;
    };

    const mode = parseWingoMode(body?.mode);
    const betId = typeof body?.betId === 'string' ? body.betId.trim().slice(0, 64) : '';
    const userId = typeof body?.userId === 'string' ? body.userId.trim().slice(0, 128) : '';
    const periodNumber = typeof body?.periodNumber === 'string' ? body.periodNumber.trim() : '';
    const betType = body?.betType;
    const betValue = typeof body?.betValue === 'string' ? body.betValue.trim().slice(0, 16) : '';
    const amount = Number(Number(body?.amount).toFixed(2));

    if (
      !/^[a-zA-Z0-9_\-]{6,64}$/.test(betId) ||
      !/^[0-9]{10,32}$/.test(periodNumber) ||
      (betType !== 'color' && betType !== 'number' && betType !== 'size') ||
      !betValue ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      res.status(400).json({ error: 'Invalid bet registration payload.' });
      return;
    }

    const durationMs = WINGO_MODES[mode].durationSec * 1000;
    const nowMs = Date.now();
    const currentSlot = Math.floor(nowMs / durationMs);
    const activePeriod = getWingoPeriodNumber(mode, currentSlot);
    const prevPeriod = currentSlot > 0 ? getWingoPeriodNumber(mode, currentSlot - 1) : '';
    if (periodNumber !== activePeriod && periodNumber !== prevPeriod) {
      res.status(409).json({ error: 'Period already closed.' });
      return;
    }

    appendPeriodBetToStore(mode, periodNumber, {
      betId,
      userId: userId || 'member',
      betType,
      betValue,
      amount,
    });

    res.json({ ok: true });
  });

  // Resolve finished periods by periodNumber (for Firebase clients settling bets safely)
  app.post('/api/wingo/resolve-periods', async (req: Request, res: Response) => {
    const body = req.body as {
      queries?: Array<{ mode?: unknown; periodNumber?: unknown }>;
      bets?: Array<{
        betId?: unknown;
        userId?: unknown;
        mode?: unknown;
        periodNumber?: unknown;
        betType?: unknown;
        betValue?: unknown;
        amount?: unknown;
      }>;
    };
    const queries = Array.isArray(body?.queries) ? body.queries.slice(0, 30) : [];
    const rawBets = Array.isArray(body?.bets) ? body.bets.slice(0, 60) : [];
    const nowMs = Date.now();
    const siteCfg = await getServerSiteConfig();

    const extraBetsByPeriod = new Map<string, StoredPeriodBetEntry[]>();
    for (const rb of rawBets) {
      if (!rb || typeof rb.periodNumber !== 'string') continue;
      const bMode = parseWingoMode(rb.mode);
      const bPeriod = rb.periodNumber.trim();
      const bId = typeof rb.betId === 'string' ? rb.betId.trim().slice(0, 64) : '';
      const bUser = typeof rb.userId === 'string' ? rb.userId.trim().slice(0, 128) : 'member';
      const bType = rb.betType;
      const bValue = typeof rb.betValue === 'string' ? rb.betValue.trim().slice(0, 16) : '';
      const bAmount = Number(Number(rb.amount).toFixed(2));
      if (
        !/^[a-zA-Z0-9_\-]{6,64}$/.test(bId) ||
        !/^[0-9]{10,32}$/.test(bPeriod) ||
        (bType !== 'color' && bType !== 'number' && bType !== 'size') ||
        !bValue ||
        !Number.isFinite(bAmount) ||
        bAmount <= 0
      ) {
        continue;
      }
      const key = `${bMode}:${bPeriod}`;
      const list = extraBetsByPeriod.get(key) || [];
      list.push({ betId: bId, userId: bUser, betType: bType, betValue: bValue, amount: bAmount });
      extraBetsByPeriod.set(key, list);
    }

    const results: Record<
      string,
      { periodNumber: string; mode: ServerWingoMode; number: number; bigSmall: 'Big' | 'Small'; colors: ServerWingoColor[] }
    > = {};

    for (const q of queries) {
      if (!q || typeof q.periodNumber !== 'string') continue;
      const mode = parseWingoMode(q.mode);
      const periodNumber = q.periodNumber.trim();
      if (!/^[0-9]{10,32}$/.test(periodNumber)) continue;

      const slot = findSlotForPeriod(mode, periodNumber, nowMs);
      if (slot === null) continue;

      const durationMs = WINGO_MODES[mode].durationSec * 1000;
      const endTimeMs = (slot + 1) * durationMs;
      if (nowMs < endTimeMs) continue; // Never disclose an active round's result early!

      const key = `${mode}:${periodNumber}`;
      const outcome = await resolveAndLockWingoPeriodOutcome(
        mode,
        slot,
        siteCfg.wingoWinRate,
        extraBetsByPeriod.get(key) || []
      );
      results[key] = {
        periodNumber: outcome.periodNumber,
        mode: outcome.mode,
        number: outcome.number,
        bigSmall: outcome.bigSmall,
        colors: outcome.colors,
      };
    }

    res.json({ results });
  });

  // Express authenticated bet placement (enforces 5-second market lock server-side)
  app.post('/api/wingo/bet', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.authUser.isBanned) {
      res.status(403).json({ error: 'Your account has been suspended by admin.' });
      return;
    }

    const siteCfg = await getServerSiteConfig();
    if (siteCfg.maintenanceMode) {
      res.status(503).json({ error: siteCfg.maintenanceMessage });
      return;
    }
    if (!siteCfg.wingoEnabled) {
      res.status(403).json({ error: 'Win Go trading is temporarily paused by admin.' });
      return;
    }

    const body = req.body as {
      mode?: unknown;
      periodNumber?: unknown;
      betType?: unknown;
      betValue?: unknown;
      amount?: unknown;
    };

    const mode = parseWingoMode(body.mode);
    const periodNumber = typeof body.periodNumber === 'string' ? body.periodNumber.trim() : '';
    const betType = body.betType;
    const betValue = typeof body.betValue === 'string' ? body.betValue.trim() : '';
    const amount = Number(Number(body.amount).toFixed(2));

    if (betType !== 'color' && betType !== 'number' && betType !== 'size') {
      res.status(400).json({ error: 'Invalid bet type.' });
      return;
    }

    if (betType === 'color' && betValue !== 'Green' && betValue !== 'Violet' && betValue !== 'Red') {
      res.status(400).json({ error: 'Invalid color choice.' });
      return;
    }
    if (betType === 'size' && betValue !== 'Big' && betValue !== 'Small') {
      res.status(400).json({ error: 'Invalid Big/Small choice.' });
      return;
    }
    if (betType === 'number' && !/^[0-9]$/.test(betValue)) {
      res.status(400).json({ error: 'Invalid number choice (0-9).' });
      return;
    }
    if (!Number.isFinite(amount) || amount < siteCfg.wingoMinBet || amount > siteCfg.wingoMaxBet) {
      res.status(400).json({
        error: `Trade amount must be between ৳${siteCfg.wingoMinBet} and ৳${siteCfg.wingoMaxBet.toLocaleString()}.`,
      });
      return;
    }

    const durationMs = WINGO_MODES[mode].durationSec * 1000;
    const nowMs = Date.now();
    const currentSlot = Math.floor(nowMs / durationMs);
    const activePeriodNumber = getWingoPeriodNumber(mode, currentSlot);
    const endTimeMs = (currentSlot + 1) * durationMs;
    const remainingSeconds = Math.max(0, Math.ceil((endTimeMs - nowMs) / 1000));

    if (periodNumber !== activePeriodNumber) {
      res.status(409).json({ error: 'This period has already closed. Please bet on the new period.' });
      return;
    }
    if (remainingSeconds <= 5) {
      res.status(400).json({ error: 'Market closed in the last 5 seconds. Wait for the next round.' });
      return;
    }

    const users = readUsers();
    const targetUser = users.find((u) => u.id === req.authUser?.id);
    if (!targetUser) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const bets = readWingoBets();
    const alreadyBetInPeriod = bets.some(
      (b) => b.userId === targetUser.id && b.mode === mode && b.periodNumber === activePeriodNumber
    );
    if (alreadyBetInPeriod) {
      res.status(409).json({
        error: 'প্রতি রাউন্ডে ১ বারের বেশি বেট করা যাবে না। নতুন রাউন্ডের জন্য অপেক্ষা করুন।',
      });
      return;
    }

    const currentBalance = typeof targetUser.balance === 'number' ? targetUser.balance : 0;
    if (currentBalance < amount) {
      res.status(400).json({ error: 'Insufficient wallet balance. Please deposit first.' });
      return;
    }

    const currentNeed = typeof targetUser.needToBet === 'number' ? targetUser.needToBet : 0;
    const nextBalance = Number((currentBalance - amount).toFixed(2));
    const nextNeedToBet = Number(Math.max(0, currentNeed - amount).toFixed(2));
    targetUser.balance = nextBalance;
    targetUser.needToBet = nextNeedToBet;
    writeUsers(users);

    const betId = `WG${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const newBet: StoredWingoBet = {
      betId,
      userId: targetUser.id,
      memberUid: targetUser.uid,
      mode,
      periodNumber: activePeriodNumber,
      slotGlobalIndex: currentSlot,
      betType,
      betValue,
      amount,
      contractAmount: Number((amount * 0.98).toFixed(2)),
      status: 'Pending',
      resultNumber: -1,
      payout: 0,
      createdAt: new Date().toISOString(),
    };

    bets.unshift(newBet);
    writeWingoBets(bets);

    appendPeriodBetToStore(mode, activePeriodNumber, {
      betId,
      userId: targetUser.id,
      betType,
      betValue,
      amount,
    });

    res.status(201).json({
      bet: newBet,
      balance: nextBalance,
      needToBet: nextNeedToBet,
    });
  });

  // Express authenticated bet history & auto-settlement
  app.get('/api/wingo/my-history', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const modeFilter = req.query.mode ? parseWingoMode(req.query.mode) : null;
    const { userBets, newlySettled } = await settlePendingWingoBetsForUser(req.authUser.id);
    const users = readUsers();
    const targetUser = users.find((u) => u.id === req.authUser?.id);

    const filtered = modeFilter ? userBets.filter((b) => b.mode === modeFilter) : userBets;

    res.json({
      bets: filtered.slice(0, 60),
      newlySettled,
      balance: targetUser && typeof targetUser.balance === 'number' ? targetUser.balance : 0,
      needToBet: targetUser && typeof targetUser.needToBet === 'number' ? targetUser.needToBet : 0,
    });
  });

  app.post('/api/support/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      messages?: Array<{ role?: unknown; text?: unknown }>;
      context?: { uid?: unknown; balance?: unknown; needToBet?: unknown };
    };

    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const sanitizedMessages: Array<{ role: 'user' | 'model'; text: string }> = [];

    for (const item of rawMessages.slice(-12)) {
      if (!item || (item.role !== 'user' && item.role !== 'model')) continue;
      if (typeof item.text !== 'string') continue;
      const trimmed = item.text.trim().slice(0, 800);
      if (!trimmed) continue;
      sanitizedMessages.push({ role: item.role, text: trimmed });
    }

    const lastMessage = sanitizedMessages[sanitizedMessages.length - 1];
    if (!lastMessage || lastMessage.role !== 'user') {
      res.status(400).json({ error: 'Please type a support question first.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'Support AI service is not configured yet. Please add GEMINI_API_KEY in Secrets.',
      });
      return;
    }

    // Ensure conversation begins with a user turn for Gemini generateContent
    const firstUserIdx = sanitizedMessages.findIndex((m) => m.role === 'user');
    const validTurns = firstUserIdx >= 0 ? sanitizedMessages.slice(firstUserIdx) : sanitizedMessages;

    const siteCfg = await getServerSiteConfig();
    const uidNote =
      typeof body?.context?.uid === 'string' && body.context.uid.trim()
        ? `Current user UID: ${body.context.uid.trim()}.`
        : 'User is currently not logged in.';
    const balanceNote =
      typeof body?.context?.balance === 'number' && Number.isFinite(body.context.balance)
        ? `Available balance: ৳${body.context.balance.toFixed(2)}.`
        : '';
    const turnoverNote =
      typeof body?.context?.needToBet === 'number' && Number.isFinite(body.context.needToBet)
        ? `Remaining turnover (Need to bet): ৳${body.context.needToBet.toFixed(2)}.`
        : '';

    const systemInstruction = `You are ZYROBET Customer Support AI (24/7 সহায়তা কেন্দ্র).
Be polite, clear, concise, and practical. Answer in natural Bengali by default (or match English if the user writes purely in English). Keep answers focused and easy to read on mobile (short paragraphs or crisp bullet points).

Use ONLY verified ZYROBET platform rules below:
1. Account & Signup Bonus:
   - New accounts automatically receive ৳${siteCfg.signupBonus.toFixed(2)} welcome balance (no popup required).
   - Users can sign in using Phone Number (+880 default) or linked Email.
2. Deposit Rules (PAY SERVICE):
   - Supported deposit channels: Nagad (Send Money to Wallet ${siteCfg.nagadNumber}${siteCfg.nagadEnabled ? '' : ' — বর্তমানে সাময়িকভাবে বন্ধ'}) and bKash (Send Money to Wallet ${siteCfg.bkashNumber}${siteCfg.bkashEnabled ? '' : ' — বর্তমানে সাময়িকভাবে বন্ধ'}).
   - Minimum deposit: Nagad ৳${siteCfg.nagadMinDeposit} (up to ৳${siteCfg.nagadMaxDeposit.toLocaleString()}), bKash ৳${siteCfg.bkashMinDeposit} (up to ৳${siteCfg.bkashMaxDeposit.toLocaleString()}).
   - Minimum Win Go trade: ৳${siteCfg.wingoMinBet.toFixed(2)} (প্রতি রাউন্ড/পিরিয়ডে সর্বোচ্চ ১ বার বেট করা যাবে).
   - CRITICAL: Must use "Send Money" (সেন্ড মানি) only — NEVER Cash Out or Mobile Recharge, and send the exact order amount.
   - After sending money, enter the exact TrxID on the PAY SERVICE page and click "নিশ্চিত". Verification ("যাচাই করা হচ্ছে") normally finishes within 1–5 minutes. Never submit duplicate TrxIDs or repeat payments for the same order.
3. Turnover ("Need to bet"):
   - Every submitted deposit adds 1x turnover to "Need to bet".
   - Withdrawals are locked until "Need to bet" reaches ৳0.00.
4. Withdraw Rules:
   - Supported payout channels: E-Wallet (BKASH, NAGAD) and USDT (TRC20). Withdraw service: ${siteCfg.withdrawEnabled ? 'চালু (OPEN)' : 'সাময়িকভাবে বন্ধ (PAUSED)'}.
   - Minimum withdrawal: ৳${siteCfg.minWithdraw.toFixed(2)} | Maximum withdrawal: ৳${siteCfg.maxWithdraw.toFixed(2)}.
   - Withdraw hours: 00:00–23:55 daily | Max ${siteCfg.dailyWithdrawLimit} withdrawals per day.
   - Maximum 2 payout accounts can be saved per user. The full name registered on the first E-Wallet account is permanently locked for future payout accounts.
5. Games Status (গেম চালু নাকি বন্ধ — VERY IMPORTANT):
   - Whenever the user asks about ANY game or asks whether games are open/running or closed, ALWAYS clearly state whether it is চালু (open/live) or বন্ধ (closed/upcoming):
   - 'Win Go' ('WinGo 30sec', 'WinGo 1Min', 'WinGo 3Min', 'WinGo 5Min'): বর্তমানে **${siteCfg.wingoEnabled ? 'সম্পূর্ণ চালু (LIVE)' : 'সাময়িকভাবে বন্ধ (PAUSED)'}** আছে! সব ইউজারের জন্য রিয়েল-টাইম পিরিয়ড ও ফলাফল একসাথে জেনারেট হয়, প্রতি রাউন্ডে সর্বোচ্চ ১ বার বেট করা যায়, এবং শেষ ৫ সেকেন্ডে বেটিং বন্ধ থাকে। জিতলে সাথে সাথে ব্যালেন্সে বোনাস যোগ হয় এবং ডিপোজিট টার্নওভার (Need to bet) কমে।
   - Other Lottery Games ('K3', '5D', 'Trx Wingo') & 'Wheel of fortune' & 'VIP privileges': বর্তমানে **বন্ধ (পরবর্তী আপডেটে চালু হবে)**।
   - Other casino/slot/crash games (e.g., Aviator, Slots, Live Casino, Fishing, Sports): বর্তমানে সাইটে **চালু নেই (বন্ধ)**।
   - Currently ACTIVE/OPEN features (চালু আছে): ${siteCfg.wingoEnabled ? 'Win Go (30sec/1Min/3Min/5Min), ' : ''}Account Registration + auto ৳${siteCfg.signupBonus} signup bonus, Nagad/bKash Deposit ('PAY SERVICE'), Withdraw ('E-Wallet' & 'USDT'), Refer & Earn, and Gift Code Redemption.
6. Referrals & Gift Codes:
   - Share your personal invite link (https://zyrobet.com/register?invitationCode=YOUR_CODE) on the Refer tab for 3-level commissions.
   - Official gift codes can be redeemed on the Gift page.
7. Official Telegram Channel:
   - Official Telegram Channel link: ${siteCfg.telegramUrl} (users can also tap the "Join" button on the Telegram card inside this Support window).

User Context: ${[uidNote, balanceNote, turnoverNote].filter(Boolean).join(' ')}

Never invent fake transaction confirmations, manual balance edits, fake live games, or fake URLs. If a user reports an unresolved TrxID/payment issue after 5+ minutes, advise them to double-check their submitted TrxID, order ID, and contact support via our Official Telegram Channel (${siteCfg.telegramUrl}).`;

    let clientClosed = false;
    let activeAbort: AbortController | null = null;
    req.on('close', () => {
      clientClosed = true;
      activeAbort?.abort();
    });

    try {
      const contents = validTurns.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      }));

      const globalObj = globalThis as typeof globalThis & {
        __zyroSupportAi?: { key: string; client: GoogleGenAI };
      };
      if (!globalObj.__zyroSupportAi || globalObj.__zyroSupportAi.key !== apiKey) {
        globalObj.__zyroSupportAi = {
          key: apiKey,
          client: new GoogleGenAI({
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          }),
        };
      }
      const ai = globalObj.__zyroSupportAi.client;

      const modelCandidates: Array<{ model: string; thinkingLevel?: ThinkingLevel; timeoutMs: number }> = [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 7500 },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 7500 },
        { model: 'gemini-3.1-flash-lite-preview', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 7500 },
        { model: 'gemini-3.5-flash-lite', timeoutMs: 8500 },
        { model: 'gemini-flash-lite-latest', timeoutMs: 8500 },
      ];

      let workingIterator: AsyncGenerator<{ text?: string }> | null = null;
      let firstDelta = '';
      let lastUpstreamErr: unknown = null;

      for (const candidate of modelCandidates) {
        if (clientClosed) return;
        const ac = new AbortController();
        activeAbort = ac;
        const timer = setTimeout(() => ac.abort(new Error('Upstream AI timeout')), candidate.timeoutMs);

        try {
          const stream = await ai.models.generateContentStream({
            model: candidate.model,
            contents,
            config: {
              systemInstruction,
              ...(candidate.thinkingLevel ? { thinkingConfig: { thinkingLevel: candidate.thinkingLevel } } : {}),
              abortSignal: ac.signal,
            },
          });

          const iterator = stream[Symbol.asyncIterator]();
          let initialText = '';
          while (!clientClosed) {
            const step = await Promise.race([
              iterator.next(),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('First chunk timeout')), candidate.timeoutMs)
              ),
            ]);
            if (step.done) break;
            const txt = step.value?.text ?? '';
            if (txt) {
              initialText = txt;
              break;
            }
          }

          clearTimeout(timer);
          if (initialText) {
            workingIterator = iterator;
            firstDelta = initialText;
            break;
          }
          lastUpstreamErr = new Error('Empty response from model');
        } catch (err) {
          clearTimeout(timer);
          lastUpstreamErr = err;
          if (clientClosed) return;
          const msg = err instanceof Error ? err.message : String(err || '');
          if (/400|401|403|api key|invalid/i.test(msg) && !/429|503|404/i.test(msg)) {
            throw err;
          }
        }
      }

      if (!workingIterator || !firstDelta) {
        throw lastUpstreamErr || new Error('503 Service Unavailable');
      }

      const wantsSse = req.headers.accept?.includes('text/event-stream');
      if (wantsSse) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();

        try {
          res.write(`data: ${JSON.stringify({ delta: firstDelta })}\n\n`);
          while (!clientClosed) {
            const step = await Promise.race([
              workingIterator.next(),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Stream chunk timeout')), 15000)
              ),
            ]);
            if (step.done) break;
            const delta = step.value?.text ?? '';
            if (!delta) continue;
            res.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
          if (!clientClosed) {
            res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          }
        } catch (streamErr) {
          if (!clientClosed) {
            const rawMsg = streamErr instanceof Error ? streamErr.message : '';
            const isBusy = /429|503|quota|rate limit|unavailable|high demand|overloaded/i.test(rawMsg);
            res.write(
              `data: ${JSON.stringify({
                error: isBusy
                  ? 'সাপোর্ট AI সার্ভারে এখন বেশি চাপ রয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার Retry করুন।'
                  : 'উত্তর পাঠানোর সময় সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন।',
              })}\n\n`
            );
          }
        } finally {
          if (!res.writableEnded) {
            res.end();
          }
        }
        return;
      }

      let fullReply = firstDelta;
      while (!clientClosed) {
        const step = await Promise.race([
          workingIterator.next(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Stream chunk timeout')), 15000)
          ),
        ]);
        if (step.done) break;
        if (step.value?.text) fullReply += step.value.text;
      }

      const replyText = fullReply.trim();
      if (!replyText) {
        res.status(502).json({ error: 'Support AI returned an empty response. Please try again.' });
        return;
      }

      res.json({ reply: replyText });
    } catch (error) {
      if (clientClosed) return;
      const rawMessage = error instanceof Error ? error.message : 'Upstream AI service error';
      const isBusy = /429|503|quota|rate limit|unavailable|high demand|overloaded/i.test(rawMessage);
      res.status(isBusy ? 503 : 502).json({
        error: isBusy
          ? 'সাপোর্ট AI সার্ভারে এখন বেশি চাপ রয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার Retry করুন।'
          : 'সাপোর্ট AI সার্ভারে সংযোগ করা যায়নি। অনুগ্রহ করে একটু পর আবার চেষ্টা করুন।',
      });
    }
  });

  // =========================================================================
  // Admin Panel Control Endpoints (Protected by requireAdmin)
  // =========================================================================
  app.get('/api/admin/overview', requireAdmin, async (_req: Request, res: Response) => {
    const siteCfg = await getServerSiteConfig(true);
    const users = readUsers().map(sanitizeUser);
    const deposits = [...readDeposits()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const withdrawStore = readWithdrawStore();
    const accountLookup = new Map<string, string>();
    for (const acc of withdrawStore.accounts) {
      accountLookup.set(`${acc.userId}:${acc.id}`, acc.accountNumber);
    }
    const withdrawals = withdrawStore.withdrawals
      .map((w) => ({
        ...w,
        accountNumber: w.accountNumber || accountLookup.get(`${w.userId}:${w.accountId}`),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const giftStore = readGifts();
    const giftCodes = [...giftStore.codes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const presenceMap = readPresenceMap();
    const presence = Object.values(presenceMap).sort((a, b) =>
      b.lastActiveAt.localeCompare(a.lastActiveAt)
    );
    const wingoBets = [...readWingoBets()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const outcomesStore = readWingoOutcomesStore();

    res.json({
      siteConfig: siteCfg,
      users,
      deposits,
      withdrawals,
      giftCodes,
      presence,
      wingoBets: wingoBets.slice(0, 300),
      periodBets: outcomesStore.periodBets,
      pendingOverrides: outcomesStore.pendingOverrides || {},
    });
  });

  app.put('/api/admin/site-config', requireAdmin, (req: Request, res: Response) => {
    const body = (req.body || {}) as Partial<Record<keyof SiteConfig, unknown>>;
    const normalized = normalizeSiteConfig(body);
    ensureDataDir();
    const tmp = `${SITE_CONFIG_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2), 'utf8');
    fs.renameSync(tmp, SITE_CONFIG_FILE);
    cachedSiteConfig = normalized;
    siteConfigFetchedAt = Date.now();
    res.json({ config: normalized });
  });

  app.post('/api/admin/deposits/:orderNumber/decision', requireAdmin, (req: Request, res: Response) => {
    const orderNumber = String(req.params.orderNumber || '').trim();
    const body = req.body as { status?: unknown; adminNote?: unknown };
    const status = body.status === 'Complete' ? 'Complete' : body.status === 'Failed' ? 'Failed' : null;
    if (!status) {
      res.status(400).json({ error: 'Decision status must be Complete or Failed.' });
      return;
    }
    const adminNote =
      typeof body.adminNote === 'string' && body.adminNote.trim()
        ? body.adminNote.trim().slice(0, 300)
        : undefined;

    const deposits = readDeposits();
    const target = deposits.find((d) => d.orderNumber === orderNumber);
    if (!target) {
      res.status(404).json({ error: 'Deposit order not found.' });
      return;
    }
    if (target.status === 'Complete' || target.status === 'Failed') {
      res.status(409).json({ error: `Deposit order is already marked as ${target.status}.` });
      return;
    }

    target.status = status;
    if (adminNote) target.adminNote = adminNote;
    writeDeposits(deposits);

    let updatedUser: PublicUser | null = null;
    if (status === 'Complete') {
      const users = readUsers();
      const user = users.find((u) => u.id === target.userId);
      if (user) {
        user.balance = Number(((Number(user.balance) || 0) + target.amount).toFixed(2));
        writeUsers(users);
        updatedUser = sanitizeUser(user);
      }
    }

    res.json({ deposit: target, user: updatedUser });
  });

  app.post('/api/admin/withdrawals/:orderNumber/decision', requireAdmin, (req: Request, res: Response) => {
    const orderNumber = String(req.params.orderNumber || '').trim();
    const body = req.body as { status?: unknown; adminNote?: unknown };
    const status = body.status === 'Complete' ? 'Complete' : body.status === 'Failed' ? 'Failed' : null;
    if (!status) {
      res.status(400).json({ error: 'Decision status must be Complete or Failed.' });
      return;
    }
    const adminNote =
      typeof body.adminNote === 'string' && body.adminNote.trim()
        ? body.adminNote.trim().slice(0, 300)
        : undefined;

    const store = readWithdrawStore();
    const target = store.withdrawals.find((w) => w.orderNumber === orderNumber);
    if (!target) {
      res.status(404).json({ error: 'Withdrawal order not found.' });
      return;
    }
    if (target.status !== 'Processing') {
      res.status(409).json({ error: `Withdrawal order is already ${target.status}.` });
      return;
    }

    target.status = status;
    if (adminNote) target.adminNote = adminNote;
    writeWithdrawStore(store);

    let updatedUser: PublicUser | null = null;
    if (status === 'Failed') {
      const users = readUsers();
      const user = users.find((u) => u.id === target.userId);
      if (user) {
        user.balance = Number(((Number(user.balance) || 0) + target.amount).toFixed(2));
        writeUsers(users);
        updatedUser = sanitizeUser(user);
      }
    }

    res.json({ withdrawal: target, user: updatedUser });
  });

  app.post('/api/admin/users/:id/balance', requireAdmin, (req: Request, res: Response) => {
    const userId = String(req.params.id || '').trim();
    const body = req.body as { delta?: unknown; setBalance?: unknown; needToBet?: unknown };
    const users = readUsers();
    const target = users.find((u) => u.id === userId || u.uid === userId);
    if (!target) {
      res.status(404).json({ error: 'Member account not found.' });
      return;
    }

    if (typeof body.setBalance === 'number' && Number.isFinite(body.setBalance)) {
      if (body.setBalance < 0 || body.setBalance > 100000000) {
        res.status(400).json({ error: 'Balance must be between 0 and 100,000,000.' });
        return;
      }
      target.balance = Number(body.setBalance.toFixed(2));
    } else if (typeof body.delta === 'number' && Number.isFinite(body.delta)) {
      const next = Number(((Number(target.balance) || 0) + body.delta).toFixed(2));
      if (next < 0 || next > 100000000) {
        res.status(400).json({ error: 'Resulting balance must be between 0 and 100,000,000.' });
        return;
      }
      target.balance = next;
    }

    if (typeof body.needToBet === 'number' && Number.isFinite(body.needToBet)) {
      target.needToBet = Math.max(0, Math.min(100000000, Number(body.needToBet.toFixed(2))));
    }

    writeUsers(users);
    res.json({ user: sanitizeUser(target) });
  });

  app.post('/api/admin/users/:id/ban', requireAdmin, (req: Request, res: Response) => {
    const userId = String(req.params.id || '').trim();
    const body = req.body as { isBanned?: unknown };
    if (typeof body.isBanned !== 'boolean') {
      res.status(400).json({ error: 'isBanned boolean is required.' });
      return;
    }
    const users = readUsers();
    const target = users.find((u) => u.id === userId || u.uid === userId);
    if (!target) {
      res.status(404).json({ error: 'Member account not found.' });
      return;
    }
    target.isBanned = body.isBanned;
    writeUsers(users);
    res.json({ user: sanitizeUser(target) });
  });

  app.post('/api/admin/gift-codes', requireAdmin, (req: Request, res: Response) => {
    const body = req.body as {
      code?: unknown;
      type?: unknown;
      amount?: unknown;
      minSpend?: unknown;
      maxClaims?: unknown;
      validDays?: unknown;
    };
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9_\-]{4,32}$/.test(code)) {
      res.status(400).json({ error: 'Gift code must be 4-32 letters, numbers, hyphens, or underscores.' });
      return;
    }
    const type = body.type === 'coupon' ? 'coupon' : body.type === 'cash' ? 'cash' : null;
    if (!type) {
      res.status(400).json({ error: 'Gift type must be cash or coupon.' });
      return;
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
      res.status(400).json({ error: 'Amount must be between 1 and 100,000.' });
      return;
    }
    const minSpend = type === 'coupon' ? Math.max(0, Number(body.minSpend) || 0) : 0;
    const maxClaims = Math.floor(Number(body.maxClaims) || 100);
    if (!Number.isFinite(maxClaims) || maxClaims < 1 || maxClaims > 1000000) {
      res.status(400).json({ error: 'Max claims must be between 1 and 1,000,000.' });
      return;
    }
    const validDays = Math.min(365, Math.max(1, Math.floor(Number(body.validDays) || 30)));

    const store = readGifts();
    if (store.codes.some((c) => c.code.toUpperCase() === code)) {
      res.status(409).json({ error: 'A gift code with this code already exists.' });
      return;
    }
    const now = Date.now();
    const record: StoredGiftCode = {
      code,
      type,
      amount: Number(amount.toFixed(2)),
      minSpend: Number(minSpend.toFixed(2)),
      maxClaims,
      claimedCount: 0,
      isActive: true,
      expiresAt: new Date(now + validDays * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(now).toISOString(),
    };
    store.codes.unshift(record);
    writeGifts(store);
    res.status(201).json({ giftCode: record });
  });

  app.patch('/api/admin/gift-codes/:code', requireAdmin, (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const body = req.body as { isActive?: unknown };
    if (typeof body.isActive !== 'boolean') {
      res.status(400).json({ error: 'isActive boolean is required.' });
      return;
    }
    const store = readGifts();
    const target = store.codes.find((c) => c.code.toUpperCase() === code);
    if (!target) {
      res.status(404).json({ error: 'Gift code not found.' });
      return;
    }
    target.isActive = body.isActive;
    writeGifts(store);
    res.json({ giftCode: target });
  });

  app.post('/api/admin/wingo/override', requireAdmin, (req: Request, res: Response) => {
    const body = req.body as { mode?: unknown; periodNumber?: unknown; number?: unknown };
    const mode = parseWingoMode(body.mode);
    const periodNumber = typeof body.periodNumber === 'string' ? body.periodNumber.trim() : '';
    const num = Number(body.number);
    if (!/^[0-9]{10,32}$/.test(periodNumber) || !Number.isInteger(num) || num < 0 || num > 9) {
      res.status(400).json({ error: 'Invalid mode, periodNumber, or result digit (0-9).' });
      return;
    }
    const store = readWingoOutcomesStore();
    const key = `${mode}:${periodNumber}`;
    if (!store.pendingOverrides) store.pendingOverrides = {};
    store.pendingOverrides[key] = num;
    writeWingoOutcomesStore(store);
    wingoOverrideCache.delete(`${mode}_${periodNumber}`);
    res.json({ override: { mode, periodNumber, number: num } });
  });

  app.delete('/api/admin/wingo/override/:mode/:periodNumber', requireAdmin, (req: Request, res: Response) => {
    const mode = parseWingoMode(req.params.mode);
    const periodNumber = String(req.params.periodNumber || '').trim();
    const store = readWingoOutcomesStore();
    const key = `${mode}:${periodNumber}`;
    if (store.pendingOverrides && key in store.pendingOverrides) {
      delete store.pendingOverrides[key];
      writeWingoOutcomesStore(store);
    }
    wingoOverrideCache.delete(`${mode}_${periodNumber}`);
    res.json({ ok: true });
  });

  app.get('/download/app-debug.apk', (_req, res) => {
    const apkPath = path.join(ROOT_DIR, 'APK_DOWNLOAD', 'app-debug.apk');
    if (!fs.existsSync(apkPath)) {
      res.status(404).json({ error: 'APK file not available.' });
      return;
    }
    res.download(apkPath, 'zyrobet-debug.apk');
  });

  app.get('/download/index.html', (_req, res) => {
    const singleHtmlPath = path.join(ROOT_DIR, 'zyrobet-single.html');
    if (!fs.existsSync(singleHtmlPath)) {
      res.status(404).json({ error: 'Single HTML build not available.' });
      return;
    }
    res.download(singleHtmlPath, 'index.html');
  });

  app.get('/download/admin.html', (_req, res) => {
    const adminHtmlPath = path.join(ROOT_DIR, 'zyrobet-admin.html');
    if (!fs.existsSync(adminHtmlPath)) {
      res.status(404).json({ error: 'Admin HTML build not available.' });
      return;
    }
    res.download(adminHtmlPath, 'admin.html');
  });

  app.get('/api/single-html', (_req, res) => {
    const singleHtmlPath = path.join(ROOT_DIR, 'zyrobet-single.html');
    if (!fs.existsSync(singleHtmlPath)) {
      res.status(404).json({ error: 'Single HTML build not available.' });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(singleHtmlPath);
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ZYRO BET server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
