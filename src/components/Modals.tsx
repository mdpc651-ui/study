import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { X, ShieldCheck, Headphones, Eye, EyeOff } from 'lucide-react';
import type { LoginTab } from '../types/auth';
import type { TranslationDict } from '../i18n/translations';
import { CountryCodeSelect } from './CountryCodeSelect';
import { auth } from '../firebase';

interface PrivacyModalProps {
  open: boolean;
  onClose: () => void;
  onAgree: () => void;
  t: TranslationDict;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({ open, onClose, onAgree, t }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
        <div className="bg-gradient-to-r from-[#ECC026] to-[#E6B318] px-5 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="font-display font-semibold text-base">{t.privacyModalTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-white/15 transition-colors cursor-pointer"
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 max-h-[65vh] overflow-y-auto text-sm text-[#4A5060] space-y-3 leading-relaxed">
          <p>
            Welcome to <strong>ZYRO BET</strong>. Protecting your account credentials and personal contact
            information is central to our platform.
          </p>
          <p>
            <strong>1. Data We Collect:</strong> We store your country code, phone number, optional bound email address,
            referral invite code, and salted cryptographic password hashes required to verify your sign-in.
          </p>
          <p>
            <strong>2. Account Security:</strong> Passwords are never stored in plain text. Session tokens are
            cryptographically signed and expire automatically.
          </p>
          <p>
            <strong>3. Responsible Use:</strong> You are responsible for keeping your password confidential and
            maintaining accurate recovery information.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-[#F7F8FF] border-t border-slate-100 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[44px] rounded-full text-sm font-medium text-[#5A6070] hover:bg-slate-200/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t.close}
          </button>
          <button
            type="button"
            onClick={() => {
              onAgree();
              onClose();
            }}
            className="px-5 py-2 min-h-[44px] rounded-full text-sm font-semibold bg-[#EAB91F] text-white hover:bg-[#DDA90E] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Agree &amp; Continue
          </button>
        </div>
      </div>
    </div>
  );
};

interface ForgotPasswordModalProps {
  open: boolean;
  onClose: () => void;
  defaultMethod?: LoginTab;
  defaultCountryCode: string;
  defaultPhone: string;
  defaultEmail?: string;
  t: TranslationDict;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  open,
  onClose,
  defaultMethod = 'phone',
  defaultCountryCode,
  defaultPhone,
  defaultEmail = '',
  t,
}) => {
  const [method, setMethod] = useState<LoginTab>(defaultMethod);
  const [countryCode, setCountryCode] = useState(defaultCountryCode);
  const [phone, setPhone] = useState(defaultPhone);
  const [email, setEmail] = useState(defaultEmail);
  const [inviteCode, setInviteCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMethod(defaultMethod);
      setCountryCode(defaultCountryCode);
      setPhone(defaultPhone);
      setEmail(defaultEmail);
      setError(null);
      setSuccess(null);
    }
  }, [open, defaultMethod, defaultCountryCode, defaultPhone, defaultEmail]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      if (method === 'email') {
        const cleanEmail = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
          setError('Please enter a valid email address.');
          return;
        }
        await sendPasswordResetEmail(auth, cleanEmail);
        setSuccess(`Password reset link sent to ${cleanEmail}. Check your inbox/spam folder.`);
        return;
      }

      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ countryCode, phone, inviteCode, newPassword }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to reset password.');
      } else {
        setSuccess(data.message || 'Password updated successfully.');
      }
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Network error. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md bg-[#F7F8FF] rounded-2xl shadow-xl overflow-hidden">
        <div className="bg-gradient-to-r from-[#ECC026] to-[#E6B318] px-5 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2">
            <Headphones className="w-5 h-5" />
            <h3 className="font-display font-semibold text-base">{t.forgotModalTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-white/15 transition-colors cursor-pointer"
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white">
            <button
              type="button"
              onClick={() => {
                setMethod('phone');
                setError(null);
                setSuccess(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                method === 'phone' ? 'bg-[#EAB91F] text-white' : 'text-[#5A6070] hover:bg-slate-100'
              }`}
            >
              {t.phoneTab}
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('email');
                setError(null);
                setSuccess(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                method === 'email' ? 'bg-[#EAB91F] text-white' : 'text-[#5A6070] hover:bg-slate-100'
              }`}
            >
              {t.emailTab}
            </button>
          </div>

          {method === 'email' ? (
            <div>
              <label className="block text-xs font-medium text-[#1E2330] mb-1.5">{t.emailLabel}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.emailPlaceholder}
                className="w-full h-12 px-4 bg-white rounded-xl text-sm text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
              />
            </div>
          ) : (
            <>
              <p className="text-xs text-[#6B7280] leading-relaxed">{t.forgotModalDesc}</p>

              <div>
                <label className="block text-xs font-medium text-[#1E2330] mb-1.5">{t.phoneLabel}</label>
                <div className="flex items-center gap-2.5">
                  <CountryCodeSelect value={countryCode} onChange={setCountryCode} />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    className="w-full h-12 px-4 bg-white rounded-xl text-sm text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E2330] mb-1.5">{t.inviteCodeLabel}</label>
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Your personal or referrer invite code"
                  className="w-full h-12 px-4 bg-white rounded-xl text-sm text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1E2330] mb-1.5">{t.newPassword}</label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t.newPassword}
                    className="w-full h-12 pl-4 pr-11 bg-white rounded-xl text-sm text-[#1E2330] placeholder:text-[#B4B9C6] shadow-[0_2px_10px_rgba(16,24,40,0.03)] focus:outline-none focus:ring-2 focus:ring-[#EAB91F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[#A6AAB4] hover:text-[#5A6070] cursor-pointer"
                  >
                    {showPass ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}
          {success && (
            <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
              {success}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-full bg-gradient-to-r from-[#F0C42B] to-[#E6B318] text-white font-semibold text-sm shadow-sm hover:brightness-95 transition-all disabled:opacity-60 cursor-pointer"
          >
            {loading ? '...' : t.resetPasswordBtn}
          </button>

          <p className="text-[11px] text-center text-[#7D8496] pt-1">{t.customerServiceNote}</p>
        </form>
      </div>
    </div>
  );
};
