import { applyAccent, applyTheme, setThemePref } from './utils/theme';
import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { PageLoading, AppSplash } from './motion/RouteFeedback';
import PullToRefresh from './motion/PullToRefresh';
import ThemeToggle from './components/ThemeToggle';
import { Toaster, toast } from 'react-hot-toast';
import Sidebar from './components/Sidebar';
import { NAV_ITEMS } from './components/navItems';
import BillsHubTabs from './components/BillsHubTabs';
import { useT, setLang } from './i18n';
import Login from './pages/Login';
import Landing from './pages/Landing';
import NotFound from './components/NotFound';
import EmailVerification from './components/EmailVerification';
import { Menu, Landmark, Plus, Eye, EyeOff, Cloud, Sparkles, Download } from 'lucide-react';
import PrivacyShield from './components/PrivacyShield';
import ErrorBoundary from './components/ErrorBoundary';
import InstallPrompt from './components/InstallPrompt';
import { isStandalone, triggerInstallPrompt, isNativeApp } from './utils/pwaInstall';
import PWAUpdateBanner from './components/PWAUpdateBanner';
import ExitConfirm from './components/ExitConfirm';
import { useStealthMode } from './utils/format';
import { auth } from './utils/firebaseApp';
import { loadApi, apiIfLoaded, loadAdmin, adminIfStarted, loadNotifications } from './utils/lazyData';
import { getMaintenanceMode, isSuperAdminUser as isSuperAdmin, loadAdminClaim, adminClaimKnown } from './utils/adminLite';
import { getSessionTimeoutMinutes, idleTimeLeft, lastActivity, markActivity } from './utils/sessionTimeout';
import { signOutAndClear, clearAfterSessionEnded, cancelPendingOfflineWipe } from './utils/signOut';
import { mergeClosedMonths } from './utils/closedMonths';
import { optimisticUid, optimisticVerified, rememberSession, forgetSession } from './utils/lastSession';
import { shouldLock, lockGraceMs, readUnlock, markUnlocked, clearUnlock } from './utils/appLock';
import { isGuest, GUEST_SIGN_OUT_WARNING, deleteGuestAndSignOut } from './utils/guestAccount';
import { isLiteEffects } from './utils/perfMode';
import { useQuickAddLauncher } from './utils/useQuickAddLauncher';
import { refreshAfterChunkError } from './utils/chunkRecovery';

// Auto-retry lazy component imports on chunk mismatch after new deploy
const lazyWithRetry = (importFn) =>
  lazy(async () => {
    try {
      const comp = await importFn();
      // Vite hands back nothing when main.jsx has taken over a failed load.
      if (!comp?.default) throw new Error('Failed to fetch dynamically imported module');
      return comp;
    } catch (err) {
      if (!refreshAfterChunkError()) throw err;
      return { default: () => null };
    }
  });

// Fetched as soon as sign-in is confirmed (not on the sign-in screen, where
// its charts library would only slow the first paint).
let dashboardChunkPromise = null;
// Signed-in-only widgets that need the data layer: loaded after sign-in.
const OfflineBanner = lazy(() => import('./components/OfflineBanner'));
const BudgetWatcher = lazy(() => import('./components/BudgetWatcher'));
const NativeReminders = lazy(() => import('./components/NativeReminders'));
const QuickAdd = lazy(() => import('./components/QuickAdd'));
const GuestImportPrompt = lazy(() => import('./components/GuestImportPrompt'));
const UpdatePrompt = lazy(() => import('./components/UpdatePrompt'));
const importDashboard = () => (dashboardChunkPromise ??= import('./pages/Dashboard'));
const pageImporters = {
  Dashboard: importDashboard,
  Accounts: () => import('./pages/Accounts'),
  Transactions: () => import('./pages/Transactions'),
  Loans: () => import('./pages/Loans'),
  Analytics: () => import('./pages/Analytics'),
  Budgets: () => import('./pages/Budgets'),
  Goals: () => import('./pages/Goals'),
  Settings: () => import('./pages/Settings'),
  Bills: () => import('./pages/Bills'),
  Investments: () => import('./pages/Investments'),
  CreditCards: () => import('./pages/CreditCards'),
  Recurring: () => import('./pages/Recurring'),
};

const Dashboard = lazyWithRetry(pageImporters.Dashboard);
const Accounts = lazyWithRetry(pageImporters.Accounts);
const Transactions = lazyWithRetry(pageImporters.Transactions);
const Loans = lazyWithRetry(pageImporters.Loans);
const Analytics = lazyWithRetry(pageImporters.Analytics);
const Budgets = lazyWithRetry(pageImporters.Budgets);
const Goals = lazyWithRetry(pageImporters.Goals);
const Settings = lazyWithRetry(pageImporters.Settings);
const Bills = lazyWithRetry(pageImporters.Bills);
const Investments = lazyWithRetry(pageImporters.Investments);
const CreditCards = lazyWithRetry(pageImporters.CreditCards);
const Recurring = lazyWithRetry(pageImporters.Recurring);
const AdminPanel = lazyWithRetry(() => import('./pages/AdminPanel'));
const Privacy = lazyWithRetry(() => import('./pages/Privacy'));
const GlobalSearch = lazyWithRetry(() => import('./components/GlobalSearch'));

// Dialogs load their code the first time they open (a lazy component starts
// loading as soon as it renders, even closed: ~15 unopened dialogs were being
// fetched and parsed at every start). Kept mounted after that so closing animates.
function WhenOpened({ open, children }) {
  const seen = useRef(false);
  if (open) seen.current = true;
  return seen.current ? children : null;
}

// Warm all main route chunks after initial paint so switching pages never waits on network I/O
let _chunksPreloaded = false;
const preloadAllRouteChunks = () => {
  if (_chunksPreloaded) return;
  _chunksPreloaded = true;
  const run = () => {
    Object.values(pageImporters).forEach(fn => {
      try { fn().catch(() => {}); } catch {}
    });
  };
  // Android app: page files are already on the phone (no network to hide), so
  // parse them one at a time only when it's really idle instead of all at once.
  if (isLiteEffects() && typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    const queue = Object.values(pageImporters);
    const next = (deadline) => {
      while (queue.length && deadline.timeRemaining() > 8) {
        const fn = queue.shift();
        try { fn().catch(() => {}); } catch {}
        break; // one page per idle slot
      }
      if (queue.length) window.requestIdleCallback(next);
    };
    window.setTimeout(() => window.requestIdleCallback(next), 3000);
    return;
  }
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 1200 });
  } else {
    setTimeout(run, 150);
  }
};

const PinLock = lazyWithRetry(() => import('./components/PinLock'));
const AlertCenter = lazyWithRetry(() => import('./components/AlertCenter'));
const CurrencyConverterModal = lazyWithRetry(() => import('./components/CurrencyConverterModal'));
const RulesManagerModal = lazyWithRetry(() => import('./components/RulesManagerModal'));
const AICoPilotModal = lazyWithRetry(() => import('./components/AICoPilotModal'));
const TaxCapitalGainsModal = lazyWithRetry(() => import('./components/TaxCapitalGainsModal'));
const SplitSettleModal = lazyWithRetry(() => import('./components/SplitSettleModal'));
const InvoiceModal = lazyWithRetry(() => import('./components/InvoiceModal'));
const BankSyncModal = lazyWithRetry(() => import('./components/BankSyncModal'));
const CashFlowCalendarModal = lazyWithRetry(() => import('./components/CashFlowCalendarModal'));
const FIREPlannerModal = lazyWithRetry(() => import('./components/FIREPlannerModal'));
const BillScannerModal = lazyWithRetry(() => import('./components/BillScannerModal'));
const OnboardingWizardModal = lazyWithRetry(() => import('./components/OnboardingWizardModal'));
const SecurityAuditModal = lazyWithRetry(() => import('./components/SecurityAuditModal'));

// Read timeouts from user settings (in minutes → ms). Default: 5 min pin lock (idle sign-out: see utils/sessionTimeout.js).
const getPinLockTimeout = () => {
  const val = parseInt(localStorage.getItem('vm_lock_timeout') || '5', 10);
  if (val === -1) return 2147483647; // Never (max 32-bit int timer)
  if (val === 0) return 1000; // Immediate (1 second after last input)
  return val * 60 * 1000;
};

const LoadingSpinner = PageLoading;
// Android app: framer-motion springs/slides off (fades stay); browsers follow the OS setting.
const MOTION_MODE = isLiteEffects() ? 'always' : 'user';


const AnimatedRoutes = () => (
  <MotionConfig reducedMotion={MOTION_MODE} transition={{ duration: 0.2, ease: 'easeOut' }}>
    <Suspense fallback={<LoadingSpinner />}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard"    element={<Dashboard />} />
        <Route path="/accounts"     element={<Accounts />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/loans"        element={<Loans />} />
        <Route path="/analytics"    element={<Analytics />} />
        <Route path="/budgets"      element={<Budgets />} />
        <Route path="/goals"        element={<Goals />} />
        <Route path="/settings"     element={<Settings />} />
        <Route path="/bills"        element={<BillsHubTabs><Bills /></BillsHubTabs>} />
        <Route path="/investments"  element={<Investments />} />
        <Route path="/credit-cards" element={<CreditCards />} />
        <Route path="/recurring"    element={<BillsHubTabs><Recurring /></BillsHubTabs>} />
        <Route path="/admin"        element={<AdminPanel />} />
        <Route path="/privacy"      element={<Privacy />} />
        <Route path="*"             element={<NotFound />} />
      </Routes>
    </Suspense>
  </MotionConfig>
);

// Applies an accent color palette to CSS custom properties on :root


function App() {
  // Returning user: open straight into the app (cached data) while Firebase
  // re-checks the session with Google, instead of a splash screen meanwhile.
  const [optimisticUser, setOptimisticUser] = useState(() => (auth.currentUser ? null : optimisticUid()));
  const [isAuthenticated, setIsAuthenticated] = useState(() => !!auth.currentUser || !!optimisticUser);
  const [, setAdminTick] = useState(0);
  const [isInitializing, setIsInitializing] = useState(() => !auth.currentUser && !optimisticUser);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [currencyConverterOpen, setCurrencyConverterOpen] = useState(false);
  const [rulesManagerOpen, setRulesManagerOpen] = useState(false);
  const [aiCoPilotOpen, setAiCoPilotOpen] = useState(false);
  const [taxSuiteOpen, setTaxSuiteOpen] = useState(false);
  const [splitSettleOpen, setSplitSettleOpen] = useState(false);
  const [invoicesOpen, setInvoicesOpen] = useState(false);
  const [bankSyncOpen, setBankSyncOpen] = useState(false);
  const [cashCalendarOpen, setCashCalendarOpen] = useState(false);
  const [firePlannerOpen, setFirePlannerOpen] = useState(false);
  const [receiptScannerOpen, setReceiptScannerOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [securityAuditOpen, setSecurityAuditOpen] = useState(false);
  // With a PIN set, opening the app asks for it before showing any money.
  // A reload or app restart soon after the last activity stays unlocked
  // (utils/appLock.js); otherwise it locks, as before.
  const [pinLocked, setPinLocked] = useState(() => {
    try {
      const uid = auth.currentUser?.uid || optimisticUid();
      const stamp = readUnlock();
      const lock = shouldLock({
        pinSet: !!localStorage.getItem('vm_pin_hash'),
        pinOwner: localStorage.getItem('vm_pin_owner'),
        uid, unlockedUid: stamp.uid, lastActiveAt: stamp.at, now: Date.now(),
        graceMs: lockGraceMs(localStorage.getItem('vm_lock_timeout')),
      });
      // A used-up stamp is removed, so moving the clock back can't retry it.
      if (lock) clearUnlock();
      return lock;
    } catch {
      // Fail closed: if anything goes wrong and a PIN exists, lock.
      try { return !!localStorage.getItem('vm_pin_hash'); } catch { return false; }
    }
  });
  const pinLockedRef = useRef(pinLocked);
  pinLockedRef.current = pinLocked;
  const [isAppInstalled, setIsAppInstalled] = useState(() => isStandalone());
  const [syncStatus, setSyncStatus] = useState(() => ({ online: navigator.onLine, pendingCount: 0, syncing: false }));
  const [maintenanceState, setMaintenanceState] = useState(() => getMaintenanceMode());

  useEffect(() => {
    const onMaint = (e) => setMaintenanceState(e?.detail || getMaintenanceMode());
    window.addEventListener('vm:maintenance-mode-changed', onMaint);
    return () => window.removeEventListener('vm:maintenance-mode-changed', onMaint);
  }, []);
  const mainContentRef = useRef(null);
  const [isStealth, toggleStealth] = useStealthMode();
  const location = useLocation();
  const t = useT();
  const logoutTimerRef = useRef(null);
  const pinTimerRef = useRef(null);

  useEffect(() => {
    const onInstalled = () => setIsAppInstalled(true);
    const onOnline = () => setSyncStatus(s => ({ ...s, online: true }));
    const onOffline = () => setSyncStatus(s => ({ ...s, online: false }));
    const onSyncState = (e) => {
      setSyncStatus(s => ({
        ...s,
        pendingCount: e.detail?.pendingCount || 0,
        syncing: !!e.detail?.syncing,
      }));
    };
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('vm:sync-state', onSyncState);
    return () => {
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('vm:sync-state', onSyncState);
    };
  }, []);

  const handlePullRefresh = useCallback(async () => {
    try {
      await (await loadApi()).prefetchAll();
      window.dispatchEvent(new Event('vm:data-changed'));
      toast.success('Up to date', { duration: 1500 });
    } catch {
      toast.error('Could not refresh — check your connection');
    }
  }, []);

  // Only show Welcome to Vault Manager popup ONCE for a brand-new registered user's very 1st time
  useEffect(() => {
    const user = auth.currentUser;
    if (!isAuthenticated || !user || pinLocked) return;
    const verified = user.emailVerified || isSuperAdmin(user);
    if (!verified) return;

    try {
      const uid = user.uid;
      const isFirstTimeNewUser = localStorage.getItem('vm_first_time_user_' + uid) === 'true';
      const alreadyOnboarded =
        localStorage.getItem('vm_onboarded_' + uid) === 'true' ||
        localStorage.getItem('vm_never_show_onboarding') === 'true';

      if (isFirstTimeNewUser && !alreadyOnboarded && !isSuperAdmin(user)) {
        // Consume the one-time flag immediately so it never shows a 2nd time
        localStorage.removeItem('vm_first_time_user_' + uid);
        localStorage.setItem('vm_onboarded_' + uid, 'true');
        localStorage.setItem('vm_onboarded', 'true');
        localStorage.setItem('vm_never_show_onboarding', 'true');
        // New users are guided by the Dashboard's Get started checklist (which
        // includes choosing a currency); the setup wizard stays in Settings.
      } else {
        // Ensure existing users are marked as onboarded so the popup never appears
        localStorage.setItem('vm_onboarded_' + uid, 'true');
        localStorage.setItem('vm_onboarded', 'true');
        localStorage.setItem('vm_never_show_onboarding', 'true');
      }
    } catch {}
  }, [isAuthenticated, pinLocked]);

  // Quick Add (also opened by home-screen shortcuts once signed in and unlocked).
  const { quickAddOpen, quickAddType, openQuickAdd, closeQuickAdd } = useQuickAddLauncher(isAuthenticated && !pinLocked);

  // Phone-sized viewport (matches the CSS 900px breakpoint)
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const onChange = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Mobile header shows the current page name
  const navItem = NAV_ITEMS.find(i => [i.path, ...(i.also || [])].some(p => location.pathname.startsWith(p)));
  const pageTitle = navItem ? t(navItem.labelKey) : 'Vault Manager';

  // Bottom-nav FAB → Quick Add; More sheet → Search; Currency Hub; FinTech Tools
  useEffect(() => {
    const openAdd = () => openQuickAdd();
    const openSearch = () => setSearchOpen(true);
    const openConverter = () => setCurrencyConverterOpen(true);
    const openRules = () => setRulesManagerOpen(true);
    const openAI = () => setAiCoPilotOpen(true);
    const openTax = () => setTaxSuiteOpen(true);
    const openSplit = () => setSplitSettleOpen(true);
    const openInvoices = () => setInvoicesOpen(true);
    const openBank = () => setBankSyncOpen(true);
    const openCalendar = () => setCashCalendarOpen(true);
    const openFIRE = () => setFirePlannerOpen(true);
    const openReceipt = () => setReceiptScannerOpen(true);
    const openOnboarding = () => setOnboardingOpen(true);
    const openAudit = () => setSecurityAuditOpen(true);

    window.addEventListener('vm:quick-add', openAdd);
    window.addEventListener('vm:open-search', openSearch);
    window.addEventListener('vm:open-currency-converter', openConverter);
    window.addEventListener('vm:open-rules-manager', openRules);
    window.addEventListener('vm:open-ai-copilot', openAI);
    window.addEventListener('vm:open-tax-suite', openTax);
    window.addEventListener('vm:open-split-settle', openSplit);
    window.addEventListener('vm:open-invoices', openInvoices);
    window.addEventListener('vm:open-bank-sync', openBank);
    window.addEventListener('vm:open-cash-calendar', openCalendar);
    window.addEventListener('vm:open-fire-planner', openFIRE);
    window.addEventListener('vm:open-receipt-scanner', openReceipt);
    window.addEventListener('vm:open-onboarding', openOnboarding);
    window.addEventListener('vm:open-security-audit', openAudit);

    return () => {
      window.removeEventListener('vm:quick-add', openAdd);
      window.removeEventListener('vm:open-search', openSearch);
      window.removeEventListener('vm:open-currency-converter', openConverter);
      window.removeEventListener('vm:open-rules-manager', openRules);
      window.removeEventListener('vm:open-ai-copilot', openAI);
      window.removeEventListener('vm:open-tax-suite', openTax);
      window.removeEventListener('vm:open-split-settle', openSplit);
      window.removeEventListener('vm:open-invoices', openInvoices);
      window.removeEventListener('vm:open-bank-sync', openBank);
      window.removeEventListener('vm:open-cash-calendar', openCalendar);
      window.removeEventListener('vm:open-fire-planner', openFIRE);
      window.removeEventListener('vm:open-receipt-scanner', openReceipt);
      window.removeEventListener('vm:open-onboarding', openOnboarding);
      window.removeEventListener('vm:open-security-audit', openAudit);
    };
  }, [openQuickAdd]);

  // Scroll to top on page change (mobile users otherwise land mid-page)
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector('.main-content')?.scrollTo?.(0, 0);
    // A new page starts with the full-size tab bar and a clear top bar.
    document.documentElement.classList.remove('lg-scroll-down', 'lg-scrolled', 'lg-title');
  }, [location.pathname]);

  // Apply saved theme + accent color on mount
  useEffect(() => {
    applyTheme();
    // Apply accent color
    const accent = localStorage.getItem('vm_accent');
    if (accent) applyAccent(accent);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const handler = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
      // Cmd/Ctrl+K → search
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(s => !s); return; }
      // Escape → close global overlays
      if (e.key === 'Escape') { setSearchOpen(false); closeQuickAdd(); return; }
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const onTransactionsPage = window.location.pathname.startsWith('/transactions');
      // N → new transaction (Transactions page handles its own N shortcut)
      if ((e.key === 'n' || e.key === 'N') && !onTransactionsPage) { e.preventDefault(); openQuickAdd(); return; }
      // P → toggle stealth / privacy mode
      if (e.key === 'p' || e.key === 'P') { toggleStealth(); return; }
      // ? → help shortcuts
      if (e.key === '?') {
        toast('⌨️ Shortcuts: [N] Quick Add · [P] Stealth Mode · [⌘K] Command Palette · [/] Search · [Esc] Close', { icon: '💡', duration: 4000 });
        return;
      }
      // / → search (Transactions page focuses its own search bar)
      if (e.key === '/' && !onTransactionsPage) { e.preventDefault(); setSearchOpen(true); return; }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [toggleStealth, openQuickAdd, closeQuickAdd]);

  const handleLogout = useCallback(async () => {
    if (isGuest()) {
      // Reached from the PIN screen ("Forgot PIN? Sign out"): a guest can't sign back in.
      if (!window.confirm(GUEST_SIGN_OUT_WARNING)) return;
      try { await deleteGuestAndSignOut(); } catch (err) { toast.error(err?.message || 'Could not delete the guest data. Check your connection.'); }
      return;
    }
    // Keep the lock screen up until sign-out has really finished (the
    // signed-out auth branch clears it); never show data in between.
    clearUnlock();
    try { await signOutAndClear(); } catch { toast.error('Could not sign out. Check your connection and try again.'); }
  }, []);

  // Idle sign-out. Another tab may have been used since this timer started:
  // then wait out the time that is left instead.
  const armLogout = useCallback((delayMs) => {
    const expire = () => {
      const mins = getSessionTimeoutMinutes(auth.currentUser?.uid);
      if (!(mins > 0)) return;
      const left = idleTimeLeft(mins);
      if (left > 0) logoutTimerRef.current = setTimeout(expire, left);
      else handleLogout();
    };
    logoutTimerRef.current = setTimeout(expire, delayMs);
  }, [handleLogout]);

  // Show PIN lock screen on inactivity (instead of immediate logout)
  const triggerPinLock = useCallback(() => {
    const hasPinSet = !!localStorage.getItem('vm_pin_hash');
    const timeoutMins = getSessionTimeoutMinutes(auth.currentUser?.uid);
    if (hasPinSet) {
      setPinLocked(true);
      clearUnlock();
      if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
      if (timeoutMins > 0 && !isGuest()) {
        // Locking is not activity: the sign-out still counts from the last use.
        if (!lastActivity()) markActivity();
        armLogout(idleTimeLeft(timeoutMins));
      }
    } else if (timeoutMins > 0 && !isGuest()) {
      // A guest can't sign back in, so idling never signs them out (PIN lock still works).
      // armLogout checks the other tabs first.
      if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
      armLogout(0);
    }
  }, [armLogout]);

  // firstLockDelayMs: after a reload inside the grace window, lock when the
  // time left runs out, not a full Auto-Lock period from the reload.
  const resetTimer = useCallback((firstLockDelayMs) => {
    if (pinTimerRef.current) clearTimeout(pinTimerRef.current);
    if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
    const hasPinSet = !!localStorage.getItem('vm_pin_hash');
    const timeoutMins = getSessionTimeoutMinutes(auth.currentUser?.uid);
    markActivity();
    if (hasPinSet) {
      const delay = Number.isFinite(firstLockDelayMs) ? firstLockDelayMs : getPinLockTimeout();
      pinTimerRef.current = setTimeout(triggerPinLock, delay);
    }
    // Runs with or without a PIN, so a long Auto-Lock can't delay the sign-out.
    if (timeoutMins > 0 && !isGuest()) {
      armLogout(timeoutMins * 60 * 1000);
    }
  }, [triggerPinLock, armLogout]);

  useEffect(() => {
    // Safety fallback so the loading screen can never hang on slow mobile IndexedDB locks
    const fallbackTimer = setTimeout(() => {
      setIsInitializing(false);
    }, 1500);

    let signedInUid = auth.currentUser?.uid || optimisticUid();
    let firstAuthEvent = true;
    const unsubscribe = auth.onAuthStateChanged((user) => {
      clearTimeout(fallbackTimer);
      const restored = firstAuthEvent; // session restored at start-up, not a fresh sign-in
      firstAuthEvent = false;
      if (user) {
        signedInUid = user.uid;
        setOptimisticUser(null);
        // Re-render once the admin claim is known (it decides the verify-email screen).
        loadAdminClaim(user).then(isAdmin => {
          if (isAdmin) rememberSession(user.uid, true);
          setAdminTick(n => n + 1);
        }).catch(() => setAdminTick(n => n + 1));
        cancelPendingOfflineWipe();
        setIsAuthenticated(true);
        setIsInitializing(false);
        if (restored) {
          // Decide the lock again with the real account: the start-up guess
          // may not have known who was signed in (e.g. after a cache flush).
          const stamp = readUnlock();
          const lock = shouldLock({
            pinSet: !!localStorage.getItem('vm_pin_hash'),
            pinOwner: localStorage.getItem('vm_pin_owner'),
            uid: user.uid, unlockedUid: stamp.uid, lastActiveAt: stamp.at, now: Date.now(),
            graceMs: lockGraceMs(localStorage.getItem('vm_lock_timeout')),
          });
          if (lock || pinLockedRef.current) {
            triggerPinLock(); // shows the lock and arms the session sign-out timer
          } else {
            const left = getPinLockTimeout() - (Date.now() - Number(stamp.at || Date.now()));
            resetTimer(Math.max(1000, left));
          }
        } else {
          // Just signed in with a password or Google: that counts as unlocking.
          markUnlocked(user.uid);
          resetTimer();
        }
        try {
          importDashboard().catch(() => {});
          preloadAllRouteChunks();
          rememberSession(user.uid, user.emailVerified || user.isAnonymous);
          loadAdmin().then(({ startSystemConfigSync, registerUserPresence }) => {
            startSystemConfigSync();
            registerUserPresence(user).catch(() => {});
          }).catch(() => {});
          loadApi().then(({ startLiveSync, fetchUserPrefs, prefetchAll, fetchBills }) => {
            // Signed out while the module was loading: don't start syncing.
            if (auth.currentUser?.uid !== user.uid) return;
            startLiveSync(user.uid);
            fetchUserPrefs(user.uid).then(prefs => {
              // Keep this user's closed-month locks current on this device.
              mergeClosedMonths(user.uid, prefs?.closed_months);
              if (prefs?.theme) setThemePref(prefs.theme);
              if (prefs?.currency) localStorage.setItem('vm_currency', prefs.currency);
              if (prefs?.lang) setLang(prefs.lang);
            }).catch(() => {});
            Promise.resolve(prefetchAll()).then(async () => {
              try {
                const bills = await fetchBills().catch(() => []);
                const { checkFinancialTriggers } = await loadNotifications();
                checkFinancialTriggers({ bills });
              } catch {}
            }).catch(() => {});
          }).catch(() => {});
        } catch {}
      } else {
        setIsAuthenticated(false);
        setPinLocked(false);
        clearUnlock();
        setIsInitializing(false);
        if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
        if (pinTimerRef.current) clearTimeout(pinTimerRef.current);
        setOptimisticUser(null);
        forgetSession();
        // Android: the next person signing in must not get this user's reminders.
        if (isNativeApp()) import('./utils/nativeReminders').then(m => m.clearNativeReminders()).catch(() => {});
        const api = apiIfLoaded();
        if (api) { api.stopLiveSync(); api.invalidateCache(); }
        // Signed out elsewhere (other tab, expired login, deleted account):
        // remove the offline data too. A no-op after this tab's own Sign out.
        clearAfterSessionEnded(signedInUid).catch(() => {});
        signedInUid = null;
        // Only if it was started: signed-out visitors must not download it.
        adminIfStarted()?.then(({ stopSystemConfigSync }) => stopSystemConfigSync()).catch(() => {});
      }
    });
    return () => {
      clearTimeout(fallbackTimer);
      if (unsubscribe) unsubscribe();
      if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
      if (pinTimerRef.current) clearTimeout(pinTimerRef.current);
    };
  }, [resetTimer, triggerPinLock]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const events = ['mousedown', 'keypress', 'scroll', 'touchstart'];
    let throttled = false;
    const handleActivity = () => {
      if (throttled) return;
      // While the lock screen shows, taps must not cancel the session
      // sign-out timer or refresh the unlock.
      if (pinLockedRef.current) return;
      throttled = true;
      resetTimer();
      // Keep the unlock fresh while the user is active. Only refresh an
      // existing stamp (written on unlock), and never while the lock screen is
      // showing, so tapping the PIN pad and reloading can't skip the lock.
      if (readUnlock().uid) markUnlocked(auth.currentUser?.uid || optimisticUid());
      setTimeout(() => { throttled = false; }, 1000);
    };
    // Back from the background (timers may have been paused): lock now if
    // the Auto-Lock time has already passed since the last activity.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || pinLockedRef.current) return;
      if (!localStorage.getItem('vm_pin_hash')) return;
      const stamp = readUnlock();
      if (!stamp.uid) return;
      const idle = Date.now() - Number(stamp.at);
      if (!(idle >= 0) || idle > getPinLockTimeout()) triggerPinLock();
    };
    events.forEach(event => document.addEventListener(event, handleActivity, { passive: true }));
    document.addEventListener('mousemove', handleActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      events.forEach(event => document.removeEventListener(event, handleActivity));
      document.removeEventListener('mousemove', handleActivity);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, resetTimer, triggerPinLock]);

  // Shake-to-hide gesture on mobile
  useEffect(() => {
    if (!isAuthenticated) return;
    let lastX = null, lastY = null, lastZ = null;
    let lastTime = 0;
    const SHAKE_THRESHOLD = 28;

    const handleMotion = (e) => {
      const acc = e.accelerationIncludingGravity;
      if (!acc) return;
      const now = Date.now();
      if (now - lastTime > 120) {
        const diffTime = now - lastTime;
        lastTime = now;
        if (lastX !== null && diffTime > 0) {
          const deltaX = Math.abs(acc.x - lastX);
          const deltaY = Math.abs(acc.y - lastY);
          const deltaZ = Math.abs(acc.z - lastZ);
          const speed = ((deltaX + deltaY + deltaZ) / diffTime) * 10000;
          if (speed > SHAKE_THRESHOLD * 100) {
            toggleStealth();
            toast(isStealth ? '👁️ Balances revealed' : '🛡️ Privacy Mode activated', {
              icon: isStealth ? '👁️' : '🛡️',
              duration: 2000,
            });
          }
        }
        lastX = acc.x;
        lastY = acc.y;
        lastZ = acc.z;
      }
    };

    if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
      window.addEventListener('devicemotion', handleMotion, { passive: true });
    }
    return () => {
      if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
        window.removeEventListener('devicemotion', handleMotion);
      }
    };
  }, [isAuthenticated, toggleStealth, isStealth]);

  useEffect(() => { setIsSidebarOpen(false); }, [location.pathname]);

  // Name the tab after the page, so tabs and history can be told apart.
  const pageLabel = NAV_ITEMS.find(item => item.path === location.pathname || item.also?.includes(location.pathname))?.label;
  const isHome = location.pathname === '/';
  const isPrivacy = location.pathname === '/privacy';
  useEffect(() => {
    document.title = isHome && !isAuthenticated && !isStandalone() ? 'Vault Manager · Personal finance, budgets and bills'
      : isPrivacy ? 'Privacy policy · Vault Manager'
      : !isAuthenticated ? 'Sign in · Vault Manager'
      : pageLabel ? `${pageLabel} · Vault Manager` : 'Vault Manager';
  }, [pageLabel, isHome, isPrivacy, isAuthenticated]);

  // New visitors to the website's home page get the landing page straight
  // away, without waiting for the sign-in check. The installed app and the
  // Android app skip it (sign-out reloads at "/"); anyone signed in goes to the app.
  if (isHome && !isStandalone() && !optimisticUser && !auth.currentUser && (isInitializing || !isAuthenticated)) {
    return <Landing />;
  }

  if (isInitializing) {
    return (
      <AppSplash icon={<Landmark size={28} />} />
    );
  }

  if (!isAuthenticated) {
    if (location.pathname === '/privacy') {
      return (
        <Suspense fallback={<LoadingSpinner />}>
          <Privacy />
        </Suspense>
      );
    }
    return <Login onLogin={() => { setPinLocked(false); resetTimer(); }} />;
  }

  // Email Verification Guard (the Super Admin is exempt)
  const isEmailVerified = auth.currentUser
    ? (auth.currentUser.emailVerified || auth.currentUser.isAnonymous || isSuperAdmin(auth.currentUser))
    : (!!optimisticUser && optimisticVerified());
  // Unverified but maybe the admin (exempt): wait for the claim instead of
  // flashing the verify screen for a moment on every start.
  if (!isEmailVerified && auth.currentUser && !auth.currentUser.isAnonymous && !adminClaimKnown(auth.currentUser)) {
    return <AppSplash icon={<Landmark size={28} />} />;
  }
  if (!isEmailVerified) {
    return (
      <EmailVerification
        user={auth.currentUser}
        onVerified={() => {
          if (auth.currentUser) rememberSession(auth.currentUser.uid, true);
          setAdminTick(n => n + 1); // re-render the verification guard
          setIsAuthenticated(true);
          resetTimer();
        }}
        onSignOut={handleLogout}
      />
    );
  }

  // Global Maintenance Lock (the Super Admin always bypasses)
  const maintMode = maintenanceState;
  if (maintMode?.active && !isSuperAdmin(auth.currentUser)) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-void)',
        padding: '2rem',
        textAlign: 'center' }}>
        <div style={{
          width: 68,
          height: 68,
          borderRadius: 20,
          background: 'rgba(234, 179, 8, 0.15)',
          border: '1px solid rgba(234, 179, 8, 0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '1.25rem',
          boxShadow: '0 0 24px rgba(234, 179, 8, 0.2)'
        }}>
          <Landmark size={32} color="#eab308" />
        </div>
        <h1 style={{ color: 'var(--text-primary)', margin: '0 0 0.5rem', fontSize: '1.75rem', fontWeight: 800 }}>
          System Maintenance in Progress
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 440, fontSize: '0.9rem', margin: '0 0 1.5rem', lineHeight: 1.5 }}>
          {maintMode.reason || 'We are currently performing scheduled maintenance to upgrade system infrastructure. Please check back shortly.'}
        </p>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '0.65rem 1.4rem',
            borderRadius: 10,
            background: 'linear-gradient(135deg, #4ade80, #22c55e)',
            border: 'none',
            color: 'var(--bg-void)',
            fontWeight: 700,
            cursor: 'pointer' }}
        >
          Check Status / Reload
        </button>
      </div>
    );
  }

  if (pinLocked) {
    return (
      <Suspense fallback={null}>
        <PinLock
          onUnlock={() => { setPinLocked(false); markUnlocked(auth.currentUser?.uid || optimisticUid()); resetTimer(); }}
          onSignOut={handleLogout}
        />
      </Suspense>
    );
  }

  return (
    <div className="app-container">
      {/* The Android app updates through the Play Store, not a service worker. */}
      {!isNativeApp() && <PWAUpdateBanner />}
      <Suspense fallback={null}>
        <OfflineBanner />
        <BudgetWatcher />
        {isNativeApp() && <NativeReminders />}
        {auth.currentUser && !auth.currentUser.isAnonymous && <GuestImportPrompt key={auth.currentUser.uid} />}
        {/* Android: "Update available" with what's improved; everyone: "What's new" once after updating */}
        {!pinLocked && <UpdatePrompt />}
      </Suspense>
      <PrivacyShield />
      <a href="#main-content" className="skip-link">{t('shell.skip')}</a>
      <div className={`sidebar-overlay ${isSidebarOpen ? 'open' : ''}`} onClick={() => setIsSidebarOpen(false)} />
      <Sidebar isOpen={isSidebarOpen} onSearchOpen={() => setSearchOpen(true)} />
      <div className="main-content-wrapper">
        {isGuest() && (
          <div className="guest-banner" role="status">
            <span>Guest profile: data stays on this device only.</span>
            <Link to="/settings#guest-account">Save to an account</Link>
          </div>
        )}
        <header className="shell-topbar">
          <div className="shell-crumb">
            <h2><span key={pageTitle} className="shell-crumb-title">{pageTitle}</span></h2>
            <small>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</small>
          </div>
          <div className="shell-actions">
            <button className="shell-search" onClick={() => setSearchOpen(true)} aria-label="Search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              <span>{t('shell.search')}…</span><kbd>⌘ K</kbd>
            </button>
            <button className="menu-toggle" onClick={toggleStealth} aria-label="Privacy Mode" title={isStealth ? 'Reveal balances' : 'Hide balances'} style={{ color: isStealth ? 'var(--mm-warning)' : 'var(--text-secondary)' }}>
              {isStealth ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
            <ThemeToggle />
            <button className="menu-toggle" onClick={() => setCurrencyConverterOpen(true)} aria-label="Currency Converter" title="Currency Converter">💱</button>
            <button className="menu-toggle" onClick={() => setAiCoPilotOpen(true)} aria-label="Money Assistant" title="Money Assistant · quick answers from your data"><Sparkles size={17} /></button>
            <Suspense fallback={null}><AlertCenter /></Suspense>
            <button className="shell-primary" onClick={() => window.dispatchEvent(new Event('vm:quick-add'))}>
              <Plus size={15} strokeWidth={2.6} /> {t('shell.quickAdd')}
            </button>
          </div>
        </header>
        <header className="mobile-header">
          <div style={{ display:'flex', alignItems:'center', gap:'10px', minWidth:0 }}>
            <div style={{ width:32, height:32, borderRadius:10, background:'linear-gradient(135deg, #818cf8, #a78bfa)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <Landmark size={17} color="#fff" />
            </div>
            {/* iOS large-title pattern: the page's own heading carries the name;
                the bar shows it only once that heading scrolls away. */}
            <h2 className="mobile-title" style={{ whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>
              <span className="mobile-title-brand">Vault Manager</span>
              <span key={pageTitle} className="mobile-title-page" aria-hidden="true">{pageTitle}</span>
            </h2>
          </div>
          <div className="mobile-header-actions" style={{ display:'flex', gap:'0.35rem', alignItems:'center', flexShrink:0 }}>
            {/* Install as Web App Pill (Visible on tablet/desktop if not in standalone mode) */}
            {!isAppInstalled && (
              <button
                className="install-app-pill header-secondary-tool"
                onClick={triggerInstallPrompt}
                title="Install Vault Manager on Mobile"
                aria-label="Install App"
              >
                <Download size={13} strokeWidth={2.4} />
                <span>Install App</span>
              </button>
            )}

            {/* Live Cloud Sync & Offline Queue Indicator */}
            <button
              className="menu-toggle header-secondary-tool"
              onClick={async () => {
                toast.promise(
                  loadApi().then((api) => api.prefetchAll()).then(() => window.dispatchEvent(new Event('vm:data-changed'))),
                  {
                    loading: 'Syncing with cloud...',
                    success: syncStatus.online
                      ? 'Cloud data in sync ✓'
                      : `Offline Mode (${syncStatus.pendingCount} queued locally)`,
                    error: 'Sync error',
                  }
                );
              }}
              title={
                !syncStatus.online
                  ? `Offline Mode (${syncStatus.pendingCount} queued)`
                  : syncStatus.syncing
                  ? `Syncing ${syncStatus.pendingCount} pending change(s)...`
                  : 'Cloud Sync Active (Tap to refresh)'
              }
              aria-label="Cloud Sync"
              style={{ position: 'relative' }}
            >
              <Cloud
                size={17}
                style={{
                  color: !syncStatus.online ? 'var(--mm-warning)' : syncStatus.syncing ? '#38bdf8' : 'var(--mm-success)',
                  transition: 'color 0.2s',
                }}
              />
              <span style={{
                position: 'absolute', top: 4, right: 4,
                minWidth: syncStatus.pendingCount > 0 ? 13 : 6,
                height: syncStatus.pendingCount > 0 ? 13 : 6,
                borderRadius: '50%',
                background: !syncStatus.online ? '#fbbf24' : syncStatus.syncing ? '#38bdf8' : '#4ade80',
                boxShadow: `0 0 6px ${!syncStatus.online ? '#fbbf24' : syncStatus.syncing ? '#38bdf8' : '#4ade80'}`,
                color: '#0d1b2a',
                fontSize: '0.55rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                {syncStatus.pendingCount > 0 ? syncStatus.pendingCount : ''}
              </span>
            </button>

            {/* Privacy / Stealth Mode Button */}
            <button
              className="menu-toggle"
              onClick={toggleStealth}
              title={isStealth ? "Privacy Mode Active (Tap to reveal)" : "Hide Balances (Privacy Mode)"}
              aria-label="Privacy Mode"
              style={{ color: isStealth ? 'var(--mm-warning)' : 'var(--text-secondary)' }}
            >
              {isStealth ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>

            {/* Money Assistant (Desktop / More sheet on mobile) */}
            <button
              className="menu-toggle header-secondary-tool"
              onClick={() => setAiCoPilotOpen(true)}
              title="Money Assistant · quick answers from your data"
              aria-label="Money Assistant"
              style={{
                background: 'linear-gradient(135deg, rgba(129,140,248,0.2), rgba(167,139,250,0.2))',
                border: '1px solid rgba(129,140,248,0.4)',
                borderRadius: 10,
                color: '#c4b5fd',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Sparkles size={17} color="#c4b5fd" />
            </button>

            {/* Global Currency Hub (Desktop / More sheet on mobile) */}
            <button
              className="menu-toggle header-secondary-tool"
              onClick={() => setCurrencyConverterOpen(true)}
              title="Global Currency Converter Hub"
              aria-label="Currency Converter"
              style={{ fontSize: '1.05rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              💱
            </button>
            <Suspense fallback={null}><AlertCenter /></Suspense>
            <button className="menu-toggle" onClick={() => setSearchOpen(true)} aria-label="Search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            </button>
            <button className="menu-toggle" onClick={() => window.dispatchEvent(new Event('vm:open-more'))} aria-label="All sections">
              <Menu size={20} />
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}
          ref={mainContentRef}
          className="main-content"
        >
          <PullToRefresh scrollRef={mainContentRef} onRefresh={handlePullRefresh} />
          <ErrorBoundary>
            <AnimatedRoutes />
          </ErrorBoundary>
        </main>
      </div>
      <Suspense fallback={null}>
        <WhenOpened open={searchOpen}><GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={currencyConverterOpen}><CurrencyConverterModal isOpen={currencyConverterOpen} onClose={() => setCurrencyConverterOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={rulesManagerOpen}><RulesManagerModal isOpen={rulesManagerOpen} onClose={() => setRulesManagerOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={aiCoPilotOpen}><AICoPilotModal isOpen={aiCoPilotOpen} onClose={() => setAiCoPilotOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={taxSuiteOpen}><TaxCapitalGainsModal isOpen={taxSuiteOpen} onClose={() => setTaxSuiteOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={splitSettleOpen}><SplitSettleModal isOpen={splitSettleOpen} onClose={() => setSplitSettleOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={invoicesOpen}><InvoiceModal isOpen={invoicesOpen} onClose={() => setInvoicesOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={bankSyncOpen}><BankSyncModal isOpen={bankSyncOpen} onClose={() => setBankSyncOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={cashCalendarOpen}><CashFlowCalendarModal isOpen={cashCalendarOpen} onClose={() => setCashCalendarOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={firePlannerOpen}><FIREPlannerModal isOpen={firePlannerOpen} onClose={() => setFirePlannerOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={receiptScannerOpen}><BillScannerModal isOpen={receiptScannerOpen} onClose={() => setReceiptScannerOpen(false)} /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={onboardingOpen}><OnboardingWizardModal
          isOpen={onboardingOpen}
          onClose={() => {
            setOnboardingOpen(false);
            try {
              localStorage.setItem('vm_onboarded', 'true');
            } catch {}
          }}
        /></WhenOpened>
      </Suspense>
      <Suspense fallback={null}>
        <WhenOpened open={securityAuditOpen}><SecurityAuditModal isOpen={securityAuditOpen} onClose={() => setSecurityAuditOpen(false)} /></WhenOpened>
      </Suspense>
      <Toaster
        position={isMobile ? 'top-center' : 'bottom-right'}
        containerStyle={isMobile ? { top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' } : { bottom: '1rem', right: '1rem' }}
        toastOptions={{
          className: 'lg-toast',
          style: { fontFamily:'Inter, sans-serif', fontSize:'0.875rem', maxWidth: 'min(420px, calc(100vw - 2rem))' },
          success: { iconTheme:{ primary:'var(--mm-success)', secondary:'var(--mm-surface)' } },
          error:   { iconTheme:{ primary:'var(--mm-danger)', secondary:'var(--mm-surface)' } },
        }}
      />
      {/* Floating Quick-Add Button (desktop only — mobile uses the bottom-nav FAB) */}
      <button
        className="desktop-fab"
        onClick={() => openQuickAdd()}
        title="Quick Add Transaction"
        style={{
          position: 'fixed',
          bottom: '1.25rem',
          right: '1.25rem',
          width: 52, height: 52, borderRadius: '50%',
          background: 'linear-gradient(135deg, #4ade80, #06b6d4)',
          border: 'none', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 4px 24px rgba(74,222,128,0.35)',
          zIndex: 197, transition: 'transform 0.15s, box-shadow 0.15s',
        }}
        onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.1)'; e.currentTarget.style.boxShadow = '0 6px 32px rgba(74,222,128,0.55)'; }}
        onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 4px 24px rgba(74,222,128,0.35)'; }}
      >
        <Plus size={26} color="#0a1628" strokeWidth={2.5} />
      </button>
      <Suspense fallback={null}>
        <QuickAdd open={quickAddOpen} initialType={quickAddType} onClose={closeQuickAdd} />
      </Suspense>
      {!isNativeApp() && <InstallPrompt />}
    </div>
  );
}

function Root() {
  return <Router><App />{isNativeApp() && <ExitConfirm />}</Router>;
}

export default Root;