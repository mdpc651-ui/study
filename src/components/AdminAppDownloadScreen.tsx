import React, { useState } from 'react';
import {
  ShieldCheck,
  Download,
  CheckCircle2,
  Copy,
  Check,
  Smartphone,
  ArrowRight,
  ExternalLink,
  MoreVertical,
  Share,
  FileCode2,
} from 'lucide-react';
import type { AuthView } from '../types/auth';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AdminAppDownloadScreenProps {
  onNavigate: (next: AuthView) => void;
}

const GITHUB_RELEASES_URL = 'https://github.com/mdpc651-ui/study/releases';

export const AdminAppDownloadScreen: React.FC<AdminAppDownloadScreenProps> = ({
  onNavigate,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  const adminAppUrl =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? `${window.location.origin}/?app=admin#/admin`
      : 'https://zyrobet2.web.app/?app=admin#/admin';

  const adminHtmlDownloadUrl =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? `${window.location.origin}/download/admin.html`
      : '/download/admin.html';

  const handleInstallAction = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowInstructions(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(adminAppUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadAdminHtml = () => {
    const isStandaloneHtml =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'file:' ||
        window.location.pathname.toLowerCase().endsWith('.html'));

    if (!isStandaloneHtml) {
      const a = document.createElement('a');
      a.href = adminHtmlDownloadUrl;
      a.download = 'admin.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }

    const cloneDoc = document.documentElement.cloneNode(true) as HTMLElement;
    const htmlContent = '<!doctype html>\n' + cloneDoc.outerHTML.replace(
      '<body>',
      '<body>\n<script>window.__ZYRO_ADMIN_APP__ = true;</script>'
    );
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'admin.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen w-full bg-[#F4F6FB] flex flex-col">
      <header className="w-full h-[58px] bg-white border-b border-slate-200 sticky top-0 z-30 flex items-center">
        <div className="w-full max-w-2xl mx-auto px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <span className="font-display font-bold text-sm text-slate-900">
              ZYRO ADMIN APP
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="min-h-[38px] px-3.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Open Admin Panel</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-md mx-auto px-4 py-6 space-y-5">
        <section className="rounded-3xl bg-white p-6 shadow-[0_12px_34px_rgba(16,24,40,0.07)] border border-slate-200 text-center space-y-4">
          <div className="mx-auto w-20 h-20 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-lg">
            <ShieldCheck className="w-10 h-10" />
          </div>

          <div className="space-y-1">
            <h1 className="font-display text-2xl font-extrabold text-slate-900">
              ZYRO ADMIN APP
            </h1>
            <p className="text-xs text-slate-500">
              Dedicated Operator App • একবার Gmail সাইন-ইন করলেই স্থায়ী অ্যাক্সেস
            </p>
          </div>

          {isInstalled ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-center justify-center gap-2 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Admin App আপনার ফোনে ইনস্টল করা আছে</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleInstallAction}
              className="w-full h-12 rounded-2xl bg-slate-900 text-white font-display font-bold text-sm flex items-center justify-center gap-2 shadow-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Smartphone className="w-4.5 h-4.5 text-amber-400" />
              <span>ফোনে Admin App ইনস্টল করুন</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadAdminHtml}
              className="h-11 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-amber-400 cursor-pointer whitespace-nowrap px-3"
            >
              <FileCode2 className="w-4 h-4 shrink-0" />
              <span>Download admin.html</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="h-11 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap px-3"
            >
              অ্যাডমিন প্যানেল খুলুন
            </button>
          </div>
        </section>

        <section className="rounded-2xl bg-white p-4 border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-slate-900">
              Admin App সরাসরি লিংক
            </h2>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
            <span className="text-[11.5px] text-slate-700 truncate flex-1 select-all">
              {adminAppUrl}
            </span>
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[36px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
          </div>
        </section>

        <section className="rounded-2xl bg-white p-4 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-slate-900">
              GitHub Releases APK ডাউনলোড
            </h2>
            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-amber-700 hover:text-amber-800 flex items-center gap-1 shrink-0"
            >
              <span>Releases দেখুন</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            GitHub রিপোজিটরি <span className="font-mono text-slate-800">mdpc651-ui/study</span> তে কোড Push হলেই GitHub Actions থেকে User APK এবং Admin APK অটো বিল্ড হয়ে Releases-এ যুক্ত হবে।
          </p>
          <a
            href={GITHUB_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-slate-100"
          >
            <Download className="w-4 h-4" />
            <span>GitHub Releases (APK) ওপেন করুন</span>
          </a>
        </section>

        <section
          className={`rounded-2xl bg-white p-4 border space-y-3 ${
            showInstructions ? 'border-amber-400 ring-2 ring-amber-400/30' : 'border-slate-200'
          }`}
        >
          <h2 className="font-display font-bold text-sm text-slate-900">
            ফোনে Admin App ইনস্টল করার নিয়ম
          </h2>
          <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
            {isIOS ? (
              <div className="flex items-start gap-2.5">
                <Share className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <p>
                  <strong>iPhone (Safari):</strong> <strong>Open Admin Panel</strong> খুলে নিচের <strong>Share</strong> বাটনে চাপ দিন এবং <strong>Add to Home Screen</strong> নির্বাচন করুন।
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-2.5">
                <MoreVertical className="w-4 h-4 text-slate-900 shrink-0 mt-0.5" />
                <p>
                  <strong>Android (Chrome):</strong> এই পেজ বা Admin Panel খুলে উপরের <strong>⋮ মেনু → Add to Home screen / Install app</strong> চাপুন। ফোনে আলাদা Admin App আইকন তৈরি হবে।
                </p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
