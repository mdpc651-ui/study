import React, { useState } from 'react';
import { Download, X, Copy, Check, Smartphone, Share, MoreVertical } from 'lucide-react';
import { OFFICIAL_DOWNLOAD_URL, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card' | 'link';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const downloadUrl =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? `${window.location.origin}/#/download`
      : OFFICIAL_DOWNLOAD_URL;

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuide(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      {variant === 'header' && (
        <button
          type="button"
          onClick={handleClick}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg border border-[#EAB91F] bg-[#FFFBEB] text-[#946800] font-semibold text-[13px] flex items-center gap-1.5 hover:bg-[#FEF3C7] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 stroke-[2.4] shrink-0" />
          <span>App</span>
        </button>
      )}

      {variant === 'card' && (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#1E2330] to-[#2F374B] text-white font-semibold text-[13.5px] flex items-center justify-center gap-2 shadow-sm hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap ${className}`}
        >
          <Download className="w-4 h-4 shrink-0 text-[#F4C427]" />
          <span>ZYRO BET এপ ইনস্টল / ডাউনলোড করুন</span>
        </button>
      )}

      {variant === 'link' && (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full min-h-[44px] rounded-full border border-[#DCE0EA] bg-[#FFFDF2] text-[#1E2330] font-display font-semibold text-[13.5px] flex items-center justify-center gap-2 hover:bg-[#FEF6D3] transition-colors active:scale-[0.99] cursor-pointer whitespace-nowrap ${className}`}
        >
          <Download className="w-4 h-4 text-[#D99B00] shrink-0" />
          <span>Download ZYRO BET App</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-100 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="ZYRO BET App Icon"
                  className="w-10 h-10 rounded-xl shadow-sm shrink-0"
                />
                <div>
                  <h3 className="font-display font-bold text-[15px] text-[#1E2330]">
                    ZYRO BET অ্যাপ ইনস্টল গাইড
                  </h3>
                  <p className="text-[11.5px] text-[#6B7280]">
                    {isIOS ? 'iPhone / iPad (Safari)' : 'Android / Chrome / Desktop'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-xl bg-[#F7F8FF] p-3.5 space-y-2 text-[12.5px] text-[#374151] leading-relaxed">
                <p className="flex items-start gap-2">
                  <Share className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <span>
                    ১. Safari ব্রাউজারের নিচে <strong>Share</strong> বাটনে চাপ দিন।
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <Smartphone className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                  <span>
                    ২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করে Add করুন।
                  </span>
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F7F8FF] p-3.5 space-y-2 text-[12.5px] text-[#374151] leading-relaxed">
                <p className="flex items-start gap-2">
                  <MoreVertical className="w-4 h-4 text-[#1E2330] shrink-0 mt-0.5" />
                  <span>
                    ১. Chrome ব্রাউজারের উপরে ডানে <strong>⋮ মেনু</strong> আইকনে ট্যাপ করুন।
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <Download className="w-4 h-4 text-[#D99B00] shrink-0 mt-0.5" />
                  <span>
                    ২. <strong>Install app</strong> অথবা <strong>Add to Home screen</strong> চাপলেই অ্যাপ ফোনে ইনস্টল হয়ে যাবে।
                  </span>
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[#6B7280]">
                অফিসিয়াল ইউজার অ্যাপ ডাউনলোড লিংক:
              </p>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#FAFAFC] p-2">
                <span className="text-[11px] text-[#1E2330] truncate flex-1 select-all">
                  {downloadUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#1E2330] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'কপি হয়েছে' : 'কপি'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-10 rounded-xl bg-[#F4C427] text-[#1E2330] font-bold text-xs cursor-pointer"
            >
              বুঝেছি
            </button>
          </div>
        </div>
      )}
    </>
  );
};
