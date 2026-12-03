import { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ShieldCheck, Smartphone, KeyRound } from 'lucide-react';
import { motion } from 'motion/react';
import type { AuthView, Language, UserProfile } from './types/auth';
import { TRANSLATIONS } from './i18n/translations';
import { AuthScreen } from './components/AuthScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { SupportWidget } from './components/SupportWidget';
import { ZyroLogo } from './components/ZyroLogo';
import { auth } from './firebase';
import {
  ensureFirestoreUserProfile,
  subscribeFirestorePrivateInfo,
} from './services/firestoreService';

const TOKEN_KEY = 'zyro_bet_session_token';

function parseHashView(): AuthView {
  const hash = window.location.hash.toLowerCase();
  if (hash.startsWith('#/register')) return 'register';
  if (hash.startsWith('#/dashboard')) return 'dashboard';
  const pathname = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (pathname === '/register' || params.get('invitationCode') || params.get('invite')) {
    return 'register';
  }
  return 'login';
}

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [view, setView] = useState<AuthView>(parseHashView);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState<boolean>(true);

  const t = TRANSLATIONS[lang];

  const syncHash = (next: AuthView) => {
    const isStandaloneHtml =
      window.location.protocol === 'file:' || window.location.pathname.toLowerCase().endsWith('.html');
    if (!isStandaloneHtml && (window.location.pathname !== '/' || window.location.search)) {
      window.history.replaceState(null, '', `/#/${next}`);
    } else {
      window.location.hash = `#/${next}`;
    }
  };

  const navigate = (next: AuthView) => {
    setView(next);
    syncHash(next);
  };

  // Keep hash synchronized with browser Back/Forward
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashView();
      if (parsed === 'dashboard' && !token) {
        setView('login');
        window.location.hash = '#/login';
      } else {
        setView(parsed);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [token]);

  // Verify existing session token (either Express session or Firebase Auth) on boot
  useEffect(() => {
    let cancelled = false;

    if (token === 'firebase') {
      const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
        if (cancelled) return;
        if (!fbUser) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
          setView('login');
          syncHash('login');
          setBooting(false);
          return;
        }
        try {
          const inviteParam = new URLSearchParams(window.location.search).get('invitationCode') || undefined;
          const { profile } = await ensureFirestoreUserProfile(fbUser, inviteParam);
          if (!cancelled) {
            setUser((prev) => prev || profile);
            setView('dashboard');
            syncHash('dashboard');
          }
        } catch {
          // handled by ErrorBoundary or surfaced in UI
        } finally {
          if (!cancelled) setBooting(false);
        }
      });
      return () => {
        cancelled = true;
        unsubscribe();
      };
    }

    async function verifySession() {
      if (!token) {
        if (!cancelled) {
          if (parseHashView() === 'dashboard') {
            setView('login');
            window.location.hash = '#/login';
          }
          setBooting(false);
        }
        return;
      }
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          localStorage.removeItem(TOKEN_KEY);
          if (!cancelled) {
            setToken(null);
            setUser(null);
            setView('login');
            window.location.hash = '#/login';
          }
        } else {
          const data = (await res.json()) as { user: UserProfile };
          if (!cancelled) {
            setUser(data.user);
            setView('dashboard');
            window.location.hash = '#/dashboard';
          }
        }
      } catch {
        // leave current state if offline
      } finally {
        if (!cancelled) setBooting(false);
      }
    }
    void verifySession();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Attach live Firestore private info listener only when Firebase auth is ready and signed in
  useEffect(() => {
    if (token !== 'firebase' || !user?.id || auth.currentUser?.uid !== user.id) {
      return;
    }
    const unsub = subscribeFirestorePrivateInfo(user.id, (patch) => {
      setUser((prev) =>
        prev
          ? {
              ...prev,
              balance: patch.balance,
              needToBet: patch.needToBet,
              email: patch.email,
              phone: patch.phone,
            }
          : prev
      );
    });
    return () => unsub();
  }, [token, user?.id]);

  const handleAuthenticated = (newToken: string, profile: UserProfile, _signupBonus?: number) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(profile);
    navigate('dashboard');
  };

  const handleUserUpdated = useCallback(
    (updater: UserProfile | ((prev: UserProfile) => UserProfile)) => {
      setUser((prev) => {
        if (typeof updater === 'function') {
          return prev ? updater(prev) : prev;
        }
        return updater;
      });
    },
    []
  );

  const handleLogout = async () => {
    localStorage.removeItem(TOKEN_KEY);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // ignore signOut failure
      }
    }
    setToken(null);
    setUser(null);
    navigate('login');
  };

  const toggleLanguage = () => {
    setLang((prev) => (prev === 'en' ? 'bn' : 'en'));
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F7F8FF] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <ZyroLogo variant="brand" size="xl" />
          <p className="text-xs text-[#7D8496]">Loading account...</p>
        </div>
      </div>
    );
  }

  const isDashboard = view === 'dashboard' && Boolean(user && token);

  return (
    <>
      {isDashboard && user && token ? (
        <motion.div
          key="dashboard-view"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          <DashboardScreen
            user={user}
            token={token}
            lang={lang}
            t={t}
            onToggleLang={toggleLanguage}
            onUserUpdated={handleUserUpdated}
            onLogout={handleLogout}
          />
        </motion.div>
      ) : (
        <div className="min-h-screen bg-[#F7F8FF] lg:bg-[#EEF1F8] lg:flex lg:items-center lg:justify-center lg:p-8">
      <div className="w-full lg:max-w-5xl lg:grid lg:grid-cols-[1.05fr_430px] lg:gap-10 lg:items-center">
        {/* Desktop Brand & System Context Panel (hidden on mobile so mobile stays 1:1 with screenshots) */}
        <aside className="hidden lg:flex flex-col justify-between p-6 space-y-8">
          <div className="space-y-4">
            <ZyroLogo variant="brand" size="xl" />
            <h2 className="font-display text-3xl font-bold text-[#1E2330] leading-tight text-balance">
              Fast, verified access to your ZYRO BET member account.
            </h2>
            <p className="text-[15px] text-[#5A6070] leading-relaxed max-w-md">
              Register with your mobile number and invite code, or sign in seamlessly using either
              your Phone Number or linked Email address.
            </p>
          </div>

          <div className="space-y-4 border-t border-slate-200/80 pt-6">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFF6D6] flex items-center justify-center shrink-0">
                <Smartphone className="w-4.5 h-4.5 text-[#C99600]" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1E2330]">Phone &amp; Email Sign-In</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Multi-country dialing codes (+880 default) with optional email binding after signup.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFF6D6] flex items-center justify-center shrink-0">
                <KeyRound className="w-4.5 h-4.5 text-[#C99600]" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1E2330]">Cryptographic Security</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Passwords are protected with salted scrypt hashing and signed session tokens.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFF6D6] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4.5 h-4.5 text-[#C99600]" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1E2330]">Invite &amp; Recovery Flow</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Every member receives a unique UID and personal invite code upon registration.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#7D8496]">
            <button
              type="button"
              onClick={() => navigate('login')}
              className={`px-3.5 py-2 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                view === 'login' ? 'bg-[#EAB91F] text-white' : 'bg-white text-[#5A6070] hover:bg-slate-100'
              }`}
            >
              #/login
            </button>
            <button
              type="button"
              onClick={() => navigate('register')}
              className={`px-3.5 py-2 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap ${
                view === 'register' ? 'bg-[#EAB91F] text-white' : 'bg-white text-[#5A6070] hover:bg-slate-100'
              }`}
            >
              #/register
            </button>
          </div>
        </aside>

        {/* Mobile-first ZYRO BET Auth Viewport */}
        <motion.div
          key={view}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="w-full lg:w-[430px] lg:rounded-3xl lg:overflow-hidden lg:shadow-[0_18px_50px_rgba(16,24,40,0.10)] lg:border lg:border-slate-200/70 bg-[#F7F8FF]"
        >
          <AuthScreen
            view={view === 'register' ? 'register' : 'login'}
            lang={lang}
            t={t}
            onToggleLang={toggleLanguage}
            onNavigate={navigate}
            onAuthenticated={handleAuthenticated}
          />
        </motion.div>
      </div>
    </div>
      )}
      <SupportWidget user={user} hasBottomNav={isDashboard} />
    </>
  );
}
