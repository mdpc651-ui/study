import React, { useState, useEffect } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { ChevronLeft, Eye, EyeOff, Check } from 'lucide-react';
import type { AuthView, Language, LoginTab, UserProfile } from '../types/auth';
import type { TranslationDict } from '../i18n/translations';
import { ZyroLogo } from './ZyroLogo';
import { CountryCodeSelect } from './CountryCodeSelect';
import {
  PhoneBadgeIcon,
  EmailBadgeIcon,
  LockBadgeIcon,
  InviteBadgeIcon,
  FlagIcon,
} from './BrandIcons';
import { PrivacyModal, ForgotPasswordModal } from './Modals';
import { PWAInstallButton } from './PWAInstallButton';
import { auth, googleProvider } from '../firebase';
import { ensureFirestoreUserProfile } from '../services/firestoreService';

interface AuthScreenProps {
  view: Extract<AuthView, 'login' | 'register'>;
  lang: Language;
  t: TranslationDict;
  onToggleLang: () => void;
  onNavigate: (next: AuthView) => void;
  onAuthenticated: (token: string, user: UserProfile, signupBonus?: number) => void;
}

const REMEMBER_KEY = 'zyro_bet_remember';

function normalizePhoneForAuth(countryCode: string, rawPhone: string): { fullPhone: string; authEmail: string } | null {
  const cleanCode = countryCode.replace(/\D/g, '');
  let digits = rawPhone.replace(/\D/g, '').replace(/^0+/, '');
  if (!cleanCode || digits.length < 6 || digits.length > 15) {
    return null;
  }
  return {
    fullPhone: `+${cleanCode}${digits}`,
    authEmail: `${cleanCode}${digits}@phone.zyrobet.app`,
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This account is already registered. Please log in.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect credentials. Please check and try again.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection.';
  }
  if (err instanceof Error && !err.message.startsWith('{')) {
    return err.message;
  }
  return 'Authentication failed. Please try again.';
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  view,
  lang,
  t,
  onToggleLang,
  onNavigate,
  onAuthenticated,
}) => {
  // Login state
  const [loginTab, setLoginTab] = useState<LoginTab>('phone');
  const [loginCountryCode, setLoginCountryCode] = useState('+880');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [rememberPass, setRememberPass] = useState(false);

  // Register state
  const [regTab, setRegTab] = useState<LoginTab>('phone');
  const [regCountryCode, setRegCountryCode] = useState('+880');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);
  const [showRegConfirmPass, setShowRegConfirmPass] = useState(false);
  const [inviteCode, setInviteCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const paramInvite = params.get('invitationCode') || params.get('invite');
    return paramInvite ? paramInvite.trim().slice(0, 32) : '81228100009';
  });
  const [agreedPrivacy, setAgreedPrivacy] = useState(true);

  // Shared UI state
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  // Restore remembered login identifier
  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          method?: LoginTab;
          countryCode?: string;
          phone?: string;
          email?: string;
        };
        if (parsed.method) setLoginTab(parsed.method);
        if (parsed.countryCode) setLoginCountryCode(parsed.countryCode);
        if (parsed.phone) setLoginPhone(parsed.phone);
        if (parsed.email) setLoginEmail(parsed.email);
        setRememberPass(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Clear error when switching views or tabs
  useEffect(() => {
    setErrorMsg(null);
  }, [view, loginTab, regTab]);

  const isLoginReady =
    loginTab === 'phone'
      ? loginPhone.trim().length >= 6 && loginPassword.length > 0
      : loginEmail.trim().length > 3 && loginPassword.length > 0;

  const isRegisterReady =
    (regTab === 'phone' ? regPhone.trim().length >= 6 : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(regEmail.trim())) &&
    regPassword.length >= 6 &&
    regConfirmPassword.length >= 6 &&
    agreedPrivacy;

  const saveRememberedIdentifier = () => {
    if (rememberPass) {
      localStorage.setItem(
        REMEMBER_KEY,
        JSON.stringify({
          method: loginTab,
          countryCode: loginCountryCode,
          phone: loginPhone,
          email: loginEmail,
        })
      );
    } else {
      localStorage.removeItem(REMEMBER_KEY);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let firebaseEmail = '';
    if (loginTab === 'phone') {
      const normalized = normalizePhoneForAuth(loginCountryCode, loginPhone);
      if (!normalized) {
        setErrorMsg('Please enter a valid phone number.');
        return;
      }
      firebaseEmail = normalized.authEmail;
    } else {
      const cleanEmail = loginEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      firebaseEmail = cleanEmail;
    }
    if (!loginPassword) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      try {
        const cred = await signInWithEmailAndPassword(auth, firebaseEmail, loginPassword);
        const { profile } = await ensureFirestoreUserProfile(cred.user);
        saveRememberedIdentifier();
        onAuthenticated('firebase', profile);
        return;
      } catch (fbErr) {
        const code =
          typeof fbErr === 'object' && fbErr !== null && 'code' in fbErr
            ? String((fbErr as { code?: unknown }).code)
            : '';
        // Only fall back to legacy Express server accounts when credentials aren't in Firebase Auth
        if (
          code !== 'auth/user-not-found' &&
          code !== 'auth/invalid-credential' &&
          code !== 'auth/operation-not-allowed'
        ) {
          setErrorMsg(mapFirebaseAuthError(fbErr));
          return;
        }

        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              method: loginTab,
              countryCode: loginCountryCode,
              phone: loginPhone,
              email: loginEmail,
              password: loginPassword,
              remember: rememberPass,
            }),
          });
          const data = (await res.json()) as {
            token?: string;
            user?: UserProfile;
            error?: string;
          };
          if (res.ok && data.token && data.user) {
            saveRememberedIdentifier();
            onAuthenticated(data.token, data.user);
            return;
          }
          setErrorMsg(
            code === 'auth/operation-not-allowed'
              ? mapFirebaseAuthError(fbErr)
              : data.error || 'Incorrect credentials. Please check and try again.'
          );
        } catch {
          setErrorMsg('Incorrect credentials. Please check your phone/email and password.');
        }
      }
    } catch {
      setErrorMsg('Unable to sign in right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let firebaseEmail = '';
    let phoneMeta: { phone?: string } | undefined;

    if (regTab === 'phone') {
      const normalized = normalizePhoneForAuth(regCountryCode, regPhone);
      if (!normalized) {
        setErrorMsg('Please enter a valid phone number (at least 6 digits).');
        return;
      }
      firebaseEmail = normalized.authEmail;
      phoneMeta = { phone: normalized.fullPhone };
    } else {
      const cleanEmail = regEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      firebaseEmail = cleanEmail;
    }

    if (regPassword.length < 6 || regPassword.length > 64) {
      setErrorMsg('Password must be between 6 and 64 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg('Password and Confirm password do not match.');
      return;
    }
    if (!agreedPrivacy) {
      setErrorMsg('Please read and agree to the Privacy Agreement.');
      return;
    }

    setSubmitting(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, firebaseEmail, regPassword);
      const { profile, signupBonus } = await ensureFirestoreUserProfile(
        cred.user,
        inviteCode.trim(),
        phoneMeta
      );
      onAuthenticated('firebase', profile, signupBonus);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (googleBusy || submitting) return;
    setErrorMsg(null);
    setGoogleBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const { profile, signupBonus } = await ensureFirestoreUserProfile(cred.user, inviteCode);
      onAuthenticated('firebase', profile, signupBonus);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg('Google sign-in could not complete. Please try again.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="min-h-screen lg:min-h-[760px] w-full bg-[#F7F8FF] flex flex-col">
      {/* Top Golden Header matching screenshot */}
      <header className="bg-gradient-to-b from-[#ECC026] to-[#E6B318] text-white px-4 pt-3 pb-4">
        <div className="flex items-center justify-between min-h-[44px]">
          <button
            type="button"
            onClick={() => onNavigate(view === 'register' ? 'login' : 'register')}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-full hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            aria-label={view === 'register' ? 'Back to login' : 'Switch mode'}
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.2]" />
          </button>

          <ZyroLogo variant="white" size="md" />

          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[44px] px-1.5 flex items-center gap-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Switch Language"
          >
            <FlagIcon lang={lang} className="w-6 h-6 ring-1 ring-white/40" />
            <span className="text-[15px] font-medium tracking-wide uppercase">
              {lang === 'en' ? 'EN' : 'BN'}
            </span>
          </button>
        </div>

        {view === 'login' && (
          <div className="mt-3 px-1 pb-1">
            <h1 className="font-display text-[20px] font-bold tracking-tight text-white">
              {t.loginTitle}
            </h1>
            <p className="mt-1.5 text-[12px] leading-[1.45] text-white/90">
              {t.loginSubtitle1}
              <br />
              {t.loginSubtitle2}
            </p>
          </div>
        )}
      </header>

      {/* Sub-header Tabs */}
      {view === 'login' ? (
        <div className="grid grid-cols-2 bg-white border-b border-[#EBEEF7]">
          <button
            type="button"
            onClick={() => setLoginTab('phone')}
            className={`relative py-3 min-h-[64px] flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              loginTab === 'phone' ? 'text-[#EAB91F]' : 'text-[#6B7280] hover:text-[#374151]'
            }`}
          >
            <PhoneBadgeIcon active={loginTab === 'phone'} className="w-5 h-5" />
            <span className="text-[14px] font-semibold whitespace-nowrap shrink-0">
              {t.phoneTab}
            </span>
            {loginTab === 'phone' && (
              <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-[#EAB91F]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setLoginTab('email')}
            className={`relative py-3 min-h-[64px] flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              loginTab === 'email' ? 'text-[#EAB91F]' : 'text-[#6B7280] hover:text-[#374151]'
            }`}
          >
            <EmailBadgeIcon active={loginTab === 'email'} className="w-6 h-5" />
            <span className="text-[14px] font-semibold whitespace-nowrap shrink-0">
              {t.emailTab}
            </span>
            {loginTab === 'email' && (
              <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-[#EAB91F]" />
            )}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 bg-white border-b border-[#EBEEF7]">
          <button
            type="button"
            onClick={() => setRegTab('phone')}
            className={`relative py-3 min-h-[64px] flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              regTab === 'phone' ? 'text-[#EAB91F]' : 'text-[#6B7280] hover:text-[#374151]'
            }`}
          >
            <PhoneBadgeIcon active={regTab === 'phone'} className="w-5 h-5" />
            <span className="text-[14px] font-semibold whitespace-nowrap shrink-0">
              {t.phoneTab}
            </span>
            {regTab === 'phone' && (
              <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-[#EAB91F]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setRegTab('email')}
            className={`relative py-3 min-h-[64px] flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              regTab === 'email' ? 'text-[#EAB91F]' : 'text-[#6B7280] hover:text-[#374151]'
            }`}
          >
            <EmailBadgeIcon active={regTab === 'email'} className="w-6 h-5" />
            <span className="text-[14px] font-semibold whitespace-nowrap shrink-0">
              {t.emailTab}
            </span>
            {regTab === 'email' && (
              <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-[#EAB91F]" />
            )}
          </button>
        </div>
      )}

      {/* Main Form Body */}
      <main className="flex-1 px-5 pt-6 pb-8">
        {view === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-5">
            {loginTab === 'phone' ? (
              <div>
                <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2.5">
                  <PhoneBadgeIcon active className="w-5 h-5" />
                  <span>{t.phoneLabel}</span>
                </label>
                <div className="flex items-center gap-2.5">
                  <CountryCodeSelect value={loginCountryCode} onChange={setLoginCountryCode} />
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={loginPhone}
                    onChange={(e) => setLoginPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    className="w-full h-12 px-4 bg-white rounded-xl text-[14px] text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2.5">
                  <EmailBadgeIcon active className="w-5 h-4" />
                  <span>{t.emailLabel}</span>
                </label>
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  className="w-full h-12 px-4 bg-white rounded-xl text-[14px] text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                />
              </div>
            )}

            <div>
              <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2.5">
                <LockBadgeIcon className="w-5 h-5" />
                <span>{t.passwordLabel}</span>
              </label>
              <div className="relative">
                <input
                  type={showLoginPass ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="w-full h-12 pl-4 pr-12 bg-white rounded-xl text-[14px] text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPass((v) => !v)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#B4B9C6] hover:text-[#6B7280] transition-colors cursor-pointer"
                  aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                >
                  {showLoginPass ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <button
                type="button"
                onClick={() => setRememberPass((prev) => !prev)}
                className="min-h-[44px] flex items-center gap-2.5 text-[13px] text-[#7D8496] cursor-pointer"
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors ${
                    rememberPass
                      ? 'bg-[#EAB91F] border-[#EAB91F] text-white'
                      : 'bg-white border-[#D4D8E2]'
                  }`}
                >
                  {rememberPass && <Check className="w-3.5 h-3.5 stroke-[2.6]" />}
                </span>
                <span>{t.rememberPassword}</span>
              </button>

              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="min-h-[44px] px-1 text-[13px] font-medium text-[#EAB91F] hover:text-[#D39F0A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.forgotPassword}
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3"
              >
                {errorMsg}
              </div>
            )}

            <div className="pt-2 space-y-4 px-2">
              <button
                type="submit"
                disabled={submitting}
                className={`w-full h-12 rounded-full font-display font-semibold text-[16px] transition-all cursor-pointer active:scale-[0.99] whitespace-nowrap ${
                  isLoginReady
                    ? 'bg-gradient-to-r from-[#F0C42B] to-[#E6B318] text-white shadow-[0_6px_16px_rgba(234,185,31,0.28)] hover:brightness-95'
                    : 'bg-[#CFD3DF] text-[#787E8E] hover:bg-[#C6CBD8]'
                } disabled:opacity-70`}
              >
                {submitting ? t.loggingIn : t.loginBtn}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="w-full h-12 rounded-full border border-[#EAB91F] bg-transparent text-[#EAB91F] font-display font-semibold text-[16px] hover:bg-[#EAB91F]/8 transition-colors active:scale-[0.99] cursor-pointer whitespace-nowrap"
              >
                {t.registerBtn}
              </button>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleBusy}
                className="w-full h-11 rounded-full border border-[#DCE0EA] bg-white text-[#1E2330] font-display font-semibold text-[14px] flex items-center justify-center gap-2.5 shadow-[0_2px_8px_rgba(16,24,40,0.04)] hover:bg-slate-50 transition-colors active:scale-[0.99] cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.29 6.61l3.66 2.84C5.82 6.86 8.66 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.16-2 3.71-4.94 3.71-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M4.95 14.55A7.19 7.19 0 0 1 4.57 12c0-.88.15-1.74.38-2.55L1.29 6.61A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l3.66-2.84z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.34 0-6.18-1.86-7.05-4.45l-3.66 2.84C3.26 21.31 7.31 24 12 24z"
                  />
                </svg>
                <span>{googleBusy ? 'Connecting...' : 'Continue with Google'}</span>
              </button>

              <PWAInstallButton variant="link" />
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            {regTab === 'phone' ? (
              <div>
                <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2">
                  <PhoneBadgeIcon active className="w-5 h-5" />
                  <span>{t.phoneLabel}</span>
                </label>
                <div className="flex items-center gap-2.5">
                  <CountryCodeSelect value={regCountryCode} onChange={setRegCountryCode} />
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    className="w-full h-12 px-4 bg-white rounded-xl text-[14px] text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2">
                  <EmailBadgeIcon active className="w-5 h-4" />
                  <span>{t.emailLabel}</span>
                </label>
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  className="w-full h-12 px-4 bg-white rounded-xl text-[14px] text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                />
              </div>
            )}

            <div>
              <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2">
                <LockBadgeIcon className="w-5 h-5" />
                <span>{t.setPasswordLabel}</span>
              </label>
              <div className="relative">
                <input
                  type={showRegPass ? 'text' : 'password'}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder={t.setPasswordPlaceholder}
                  className="w-full h-12 pl-4 pr-12 bg-white rounded-xl text-[14px] text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPass((v) => !v)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#B4B9C6] hover:text-[#6B7280] transition-colors cursor-pointer"
                  aria-label={showRegPass ? 'Hide password' : 'Show password'}
                >
                  {showRegPass ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2">
                <LockBadgeIcon className="w-5 h-5" />
                <span>{t.confirmPasswordLabel}</span>
              </label>
              <div className="relative">
                <input
                  type={showRegConfirmPass ? 'text' : 'password'}
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder={t.confirmPasswordPlaceholder}
                  className="w-full h-12 pl-4 pr-12 bg-white rounded-xl text-[14px] text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                />
                <button
                  type="button"
                  onClick={() => setShowRegConfirmPass((v) => !v)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#B4B9C6] hover:text-[#6B7280] transition-colors cursor-pointer"
                  aria-label={showRegConfirmPass ? 'Hide password' : 'Show password'}
                >
                  {showRegConfirmPass ? (
                    <Eye className="w-5 h-5" />
                  ) : (
                    <EyeOff className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2.5 text-[15px] font-medium text-[#1E2330] mb-2">
                <InviteBadgeIcon className="w-5 h-5" />
                <span>{t.inviteCodeLabel}</span>
              </label>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder={t.inviteCodePlaceholder}
                className="w-full h-12 px-4 bg-white rounded-xl text-[14px] text-[#1E2330] tabular-nums placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
              />
            </div>

            <div className="flex items-center flex-wrap gap-1 pt-1">
              <button
                type="button"
                onClick={() => setAgreedPrivacy((prev) => !prev)}
                className="min-h-[44px] flex items-center gap-2 text-[12.5px] text-[#7D8496] cursor-pointer"
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                    agreedPrivacy
                      ? 'bg-[#EAB91F] border-[#EAB91F] text-white'
                      : 'bg-white border-[#D4D8E2]'
                  }`}
                >
                  {agreedPrivacy && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
                </span>
                <span>{t.privacyPrefix}</span>
              </button>
              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                className="min-h-[44px] text-[12.5px] font-medium text-[#E05353] hover:underline cursor-pointer whitespace-nowrap"
              >
                {t.privacyLink}
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3"
              >
                {errorMsg}
              </div>
            )}

            <div className="pt-2 space-y-4 px-2">
              <button
                type="submit"
                disabled={submitting}
                className={`w-full h-12 rounded-full font-display font-semibold text-[16px] transition-all cursor-pointer active:scale-[0.99] whitespace-nowrap ${
                  isRegisterReady
                    ? 'bg-gradient-to-r from-[#F0C42B] to-[#E6B318] text-white shadow-[0_6px_16px_rgba(234,185,31,0.28)] hover:brightness-95'
                    : 'bg-[#CFD3DF] text-[#787E8E]'
                } disabled:opacity-70`}
              >
                {submitting ? t.registering : t.registerBtn}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="w-full h-12 rounded-full border border-[#EAB91F] bg-transparent font-display text-[14px] flex items-center justify-center gap-2.5 hover:bg-[#EAB91F]/8 transition-colors active:scale-[0.99] cursor-pointer whitespace-nowrap"
              >
                <span className="text-[#7D8496] font-normal">{t.haveAccount}</span>
                <span className="text-[#EAB91F] font-semibold text-[15px]">{t.loginLink}</span>
              </button>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleBusy}
                className="w-full h-11 rounded-full border border-[#DCE0EA] bg-white text-[#1E2330] font-display font-semibold text-[14px] flex items-center justify-center gap-2.5 shadow-[0_2px_8px_rgba(16,24,40,0.04)] hover:bg-slate-50 transition-colors active:scale-[0.99] cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.29 6.61l3.66 2.84C5.82 6.86 8.66 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.16-2 3.71-4.94 3.71-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M4.95 14.55A7.19 7.19 0 0 1 4.57 12c0-.88.15-1.74.38-2.55L1.29 6.61A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l3.66-2.84z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.34 0-6.18-1.86-7.05-4.45l-3.66 2.84C3.26 21.31 7.31 24 12 24z"
                  />
                </svg>
                <span>{googleBusy ? 'Connecting...' : 'Continue with Google'}</span>
              </button>

              <PWAInstallButton variant="link" />
            </div>
          </form>
        )}
      </main>

      <PrivacyModal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        onAgree={() => setAgreedPrivacy(true)}
        t={t}
      />
      <ForgotPasswordModal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        defaultMethod={loginTab}
        defaultCountryCode={loginCountryCode}
        defaultPhone={loginPhone}
        defaultEmail={loginEmail}
        t={t}
      />
    </div>
  );
};
