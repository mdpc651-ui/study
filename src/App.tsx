import { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ShieldCheck, Smartphone, KeyRound, LogOut, Wrench, Send } from 'lucide-react';
import { motion } from 'motion/react';
import type { AuthView, Language, UserProfile } from './types/auth';
import { TRANSLATIONS } from './i18n/translations';
import { AuthScreen } from './components/AuthScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { AppDownloadScreen } from './components/AppDownloadScreen';
import { AdminAppDownloadScreen } from './components/AdminAppDownloadScreen';
import { AdminPanelScreen } from './components/AdminPanelScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SupportWidget } from './components/SupportWidget';
import { ZyroLogo } from './components/ZyroLogo';
import { auth } from './firebase';
import {
  ensureFirestoreUserProfile,
  subscribeFirestorePrivateInfo,
  subscribeFirestoreUserNode,
  upsertFirestoreUserPresence,
  type ActiveUserScreen,
} from './services/firestoreService';
import { useSiteConfig } from './services/siteConfigService';

const TOKEN_KEY = 'zyro_bet_session_token';

function parseHashView(): AuthView {
  const hash = window.location.hash.toLowerCase();
  if (hash.startsWith('#/admin-app')) return 'admin-download';
  if (hash.startsWith('#/admin')) return 'admin';
  if (hash.startsWith('#/download')) return 'download';
  if (hash.startsWith('#/register')) return 'register';
  if (hash.startsWith('#/dashboard')) return 'dashboard';
  const pathname = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (pathname === '/admin-app') {
    return 'admin-download';
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return 'admin';
  }
  if (pathname === '/download') {
    return 'download';
  }
  if (
    (window as { __ZYRO_ADMIN_APP__?: boolean }).__ZYRO_ADMIN_APP__ === true ||
    params.get('app') === 'admin'
  ) {
    return 'admin';
  }
  if (pathname === '/register' || params.get('invitationCode') || params.get('invite')) {
    return 'register';
  }
  return 'login';
}

function getSafeExternalUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // invalid url
  }
  return null;
}

export default function App() {
  const siteConfig = useSiteConfig();
  const [lang, setLang] = useState<Language>('en');
  const [view, setView] = useState<AuthView>(parseHashView);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState<boolean>(true);
  const [activeScreen, setActiveScreen] = useState<ActiveUserScreen>('home');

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
        const currentView = parseHashView();
        if (!fbUser) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
          if (currentView !== 'admin' && currentView !== 'download' && currentView !== 'admin-download') {
            setView('login');
            syncHash('login');
          }
          setBooting(false);
          return;
        }
        try {
          const inviteParam = new URLSearchParams(window.location.search).get('invitationCode') || undefined;
          const { profile } = await ensureFirestoreUserProfile(fbUser, inviteParam);
          if (!cancelled) {
            setUser((prev) => prev || profile);
            if (currentView !== 'download' && currentView !== 'admin' && currentView !== 'admin-download') {
              setView('dashboard');
              syncHash('dashboard');
            }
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
      const currentView = parseHashView();
      if (!token) {
        if (!cancelled) {
          if (currentView === 'dashboard') {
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
            if (currentView !== 'download' && currentView !== 'admin' && currentView !== 'admin-download') {
              setView('login');
              window.location.hash = '#/login';
            }
          }
        } else {
          const data = (await res.json()) as { user: UserProfile };
          if (!cancelled) {
            setUser(data.user);
            if (currentView !== 'download' && currentView !== 'admin' && currentView !== 'admin-download') {
              setView('dashboard');
              window.location.hash = '#/dashboard';
            }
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

  // Attach live Firestore private info + userNode listeners only when Firebase auth is ready and signed in
  useEffect(() => {
    if (token !== 'firebase' || !user?.id || auth.currentUser?.uid !== user.id) {
      return;
    }
    const unsubPriv = subscribeFirestorePrivateInfo(user.id, (patch) => {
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
    const unsubNode = subscribeFirestoreUserNode(user.id, (patch) => {
      setUser((prev) => (prev ? { ...prev, isBanned: patch.isBanned } : prev));
    });
    return () => {
      unsubPriv();
      unsubNode();
    };
  }, [token, user?.id]);

  // Periodic Express session sync every 20s so Admin balance/ban edits reflect live without page reload
  useEffect(() => {
    if (!token || token === 'firebase' || !user?.id) return;
    const syncExpressProfile = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { user?: UserProfile };
          if (data.user) setUser(data.user);
        }
      } catch {
        // ignore transient offline errors
      }
    };
    const timer = window.setInterval(() => void syncExpressProfile(), 20000);
    return () => window.clearInterval(timer);
  }, [token, user?.id]);

  // Live Active User Presence heartbeat (every 25s & on screen switches) for Admin Panel monitoring
  useEffect(() => {
    if (!user?.id || !token || siteConfig.maintenanceMode) return;

    const sendHeartbeat = () => {
      if (document.visibilityState === 'hidden') return;
      if (token === 'firebase' && auth.currentUser?.uid === user.id) {
        void upsertFirestoreUserPresence(user.id, {
          uid: user.uid,
          displayName: user.fullPhone || `Member ${user.uid.slice(-4)}`,
          currentScreen: activeScreen,
          isOnline: true,
        });
      } else if (token !== 'firebase') {
        void fetch('/api/presence/ping', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ currentScreen: activeScreen }),
        }).catch(() => undefined);
      }
    };

    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 25000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sendHeartbeat();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeScreen, siteConfig.maintenanceMode, token, user?.fullPhone, user?.id, user?.uid]);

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
    if (user?.id) {
      if (token === 'firebase' && auth.currentUser?.uid === user.id) {
        await upsertFirestoreUserPresence(user.id, {
          uid: user.uid,
          displayName: user.fullPhone || `Member ${user.uid.slice(-4)}`,
          currentScreen: activeScreen,
          isOnline: false,
        });
      } else if (token && token !== 'firebase') {
        await fetch('/api/presence/offline', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => undefined);
      }
    }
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

  if (siteConfig.maintenanceMode && view !== 'admin') {
    const safeTelegramUrl = getSafeExternalUrl(siteConfig.telegramUrl);
    return (
      <div className="min-h-screen w-full bg-[#F7F8FF] flex items-center justify-center p-5">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl text-center space-y-4 border border-amber-100">
          <ZyroLogo variant="brand" size="lg" className="mx-auto" />
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center">
            <Wrench className="w-6 h-6 text-[#D97706]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-bold text-[#1E2330]">
              সাইট সাময়িকভাবে বন্ধ আছে
            </h2>
            <p className="text-xs text-[#5A6070] leading-relaxed">
              {siteConfig.maintenanceMessage}
            </p>
          </div>

          {safeTelegramUrl && (
            <a
              href={safeTelegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-10 rounded-xl bg-[#0088CC] text-white font-semibold text-xs flex items-center justify-center gap-1.5 hover:brightness-95 transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>অফিসিয়াল টেলিগ্রাম সাপোর্ট</span>
            </a>
          )}

          {user && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-10 rounded-xl bg-[#1E2330] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log out</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const isAdminView = view === 'admin';
  const isAdminDownload = view === 'admin-download';
  const isDownload = view === 'download';
  const isDashboard = view === 'dashboard' && Boolean(user && token);

  return (
    <>
      {isAdminView ? (
        <AdminPanelScreen
          onBackToSite={() => navigate(user && token ? 'dashboard' : 'login')}
          onOpenAdminAppDownload={() => navigate('admin-download')}
        />
      ) : isAdminDownload ? (
        <AdminAppDownloadScreen onNavigate={navigate} />
      ) : isDownload ? (
        <AppDownloadScreen
          isAuthenticated={Boolean(user && token)}
          onNavigate={navigate}
        />
      ) : isDashboard && user && token ? (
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
            onScreenChange={setActiveScreen}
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
      {!isAdminView && !isAdminDownload && <SupportWidget user={user} hasBottomNav={isDashboard} />}
      <OfflineIndicator />
    </>
  );
}
