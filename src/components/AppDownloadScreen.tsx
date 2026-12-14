import React, { useState } from 'react';
import {
  Download,
  CheckCircle2,
  Copy,
  Check,
  Smartphone,
  ShieldCheck,
  Zap,
  ArrowRight,
  Share,
  MoreVertical,
} from 'lucide-react';
import type { AuthView } from '../types/auth';
import { ZyroLogo } from './ZyroLogo';
import { OFFICIAL_DOWNLOAD_URL, usePWAInstall } from '../hooks/usePWAInstall';

interface AppDownloadScreenProps {
  isAuthenticated: boolean;
  onNavigate: (next: AuthView) => void;
}

export const AppDownloadScreen: React.FC<AppDownloadScreenProps> = ({
  isAuthenticated,
  onNavigate,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [iconFailed, setIconFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  const shareUrl =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? `${window.location.origin}/#/download`
      : OFFICIAL_DOWNLOAD_URL;

  const handleInstallAction = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowInstructions(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F7F8FF] flex flex-col">
      <header className="w-full h-[58px] bg-white border-b border-[#ECEEF4] sticky top-0 z-30 flex items-center">
        <div className="w-full max-w-2xl mx-auto px-4 flex items-center justify-between gap-3">
          <ZyroLogo variant="brand" size="md" />
          <button
            type="button"
            onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'login')}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#1E2330] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isAuthenticated ? 'ড্যাশবোর্ডে যান' : 'লগইন করুন'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-md mx-auto px-4 py-6 space-y-5">
        {/* App Hero Card */}
        <section className="rounded-3xl bg-white p-6 shadow-[0_12px_34px_rgba(16,24,40,0.07)] border border-slate-100 text-center space-y-4">
          <div className="mx-auto w-24 h-24 rounded-3xl overflow-hidden shadow-lg bg-gradient-to-br from-[#FFE059] to-[#E59A00] flex items-center justify-center">
            {!iconFailed ? (
              <img
                src="/pwa-192x192.png"
                alt="ZYRO BET App"
                onError={() => setIconFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display font-black text-3xl text-[#EE2722]">Z</span>
            )}
          </div>

          <div className="space-y-1">
            <h1 className="font-display text-2xl font-extrabold text-[#1E2330]">ZYRO BET</h1>
            <p className="text-xs text-[#6B7280]">
              অফিসিয়াল ইউজার মোবাইল অ্যাপ • Android · iOS · Desktop
            </p>
          </div>

          {isInstalled ? (
            <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 flex items-center justify-center gap-2 text-xs font-bold text-[#047857]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>অ্যাপটি আপনার ডিভাইসে ইনস্টল করা আছে</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleInstallAction}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#F4C427] via-[#F2B819] to-[#E6A400] text-[#1E2330] font-display font-extrabold text-[15px] flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(234,184,24,0.35)] hover:brightness-95 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
            >
              <Download className="w-5 h-5 stroke-[2.4]" />
              <span>এপ ডাউনলোড ও ইনস্টল করুন</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="h-11 rounded-xl bg-[#1E2330] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              নতুন অ্যাকাউন্ট (৳৪৮ বোনাস)
            </button>
            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'login')}
              className="h-11 rounded-xl border border-[#DCE0EA] bg-white text-[#1E2330] text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {isAuthenticated ? 'হোম পেজে যান' : 'অ্যাকাউন্ট লগইন'}
            </button>
          </div>
        </section>

        {/* Shareable App Download Link Box */}
        <section className="rounded-2xl bg-white p-4 shadow-[0_4px_14px_rgba(16,24,40,0.04)] border border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-[#1E2330]">
              অ্যাপ ডাউনলোড লিংক (শেয়ার করুন)
            </h2>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F9FAFB] p-2.5">
            <span className="text-[11.5px] text-[#374151] truncate flex-1 select-all">
              {shareUrl}
            </span>
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[36px] px-3 rounded-lg bg-[#1E2330] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'কপি হয়েছে' : 'লিংক কপি'}</span>
            </button>
          </div>
        </section>

        {/* Quick Install Guide */}
        <section
          className={`rounded-2xl bg-white p-4 shadow-[0_4px_14px_rgba(16,24,40,0.04)] border space-y-3 ${
            showInstructions ? 'border-[#F4C427] ring-2 ring-[#F4C427]/30' : 'border-slate-100'
          }`}
        >
          <h2 className="font-display font-bold text-sm text-[#1E2330]">
            কিভাবে মোবাইল ফোনে অ্যাপ ইনস্টল করবেন?
          </h2>

          <div className="space-y-2.5 text-xs text-[#4B5563] leading-relaxed">
            {isIOS ? (
              <>
                <div className="flex items-start gap-2.5">
                  <Share className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <p>
                    <strong>iPhone / iPad (Safari):</strong> নিচের <strong>Share</strong> বাটনে চাপ দিন এবং <strong>Add to Home Screen</strong> সিলেক্ট করুন।
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-2.5">
                  <MoreVertical className="w-4 h-4 text-[#1E2330] shrink-0 mt-0.5" />
                  <p>
                    <strong>Android (Chrome):</strong> উপরের <strong>⋮ মেনু</strong> তে চাপ দিয়ে <strong>Install app</strong> বা <strong>Add to Home screen</strong> এ ক্লিক করুন। সরাসরি হোম স্ক্রিনে ZYRO BET অ্যাপ চলে আসবে।
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <Share className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <p>
                    <strong>iPhone (Safari):</strong> Share বাটনে চাপ দিয়ে <strong>Add to Home Screen</strong> নির্বাচন করুন।
                  </p>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Key Features */}
        <section className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-2xl bg-white p-3 border border-slate-100 space-y-1">
            <Zap className="w-5 h-5 text-[#F4C427] mx-auto" />
            <p className="text-[11px] font-bold text-[#1E2330]">সুপার ফাস্ট</p>
            <p className="text-[10px] text-[#6B7280]">লাইটওয়েট অ্যাপ</p>
          </div>
          <div className="rounded-2xl bg-white p-3 border border-slate-100 space-y-1">
            <Smartphone className="w-5 h-5 text-[#18B660] mx-auto" />
            <p className="text-[11px] font-bold text-[#1E2330]">ফুল স্ক্রিন</p>
            <p className="text-[10px] text-[#6B7280]">নেটিভ অ্যাপ লুক</p>
          </div>
          <div className="rounded-2xl bg-white p-3 border border-slate-100 space-y-1">
            <ShieldCheck className="w-5 h-5 text-[#2B78F6] mx-auto" />
            <p className="text-[11px] font-bold text-[#1E2330]">সুরক্ষিত</p>
            <p className="text-[10px] text-[#6B7280]">রিয়েলটাইম সিঙ্ক</p>
          </div>
        </section>
      </main>
    </div>
  );
};
