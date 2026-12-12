import { useT, useLang, setLang, LANGUAGES } from '../i18n';
import { hashPin } from '../utils/pinHash';
import { backupToDrive, isDriveBackupAvailable, lastDriveBackup } from '../utils/driveBackup';
import { PageHeader, Segmented } from '../components/ui';
import { backupFingerprint, planBackupImport } from '../utils/backupPlan';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getThemePref, setThemePref } from '../utils/theme';
import PageWrapper from '../components/PageWrapper';
import { Monitor, Sun, Moon, LogOut, Shield, Bell, Palette, Info, Lock, Unlock, Globe, Check, Key, Download, Upload, Fingerprint, List, Plus, Trash2, Zap, Wrench, ShieldCheck, Activity, Play, Crown, Smartphone, Sparkles, Languages } from 'lucide-react';
import toast from 'react-hot-toast';
import { m as motion, AnimatePresence } from 'framer-motion';
import { saveUserPrefs, fetchAccounts, fetchTransactions, fetchBudgets, fetchGoals, fetchLoans, fetchBills, fetchInvestments, getUserId, migrateDataAddUid, deleteTransaction, invalidateCache } from '../utils/api';
import { loadDemoPortfolio, removeDemoPortfolio } from '../utils/demoData';
import { db, auth } from '../utils/firebase';
import { signOutAndClear } from '../utils/signOut';
import { runTransaction, doc, collection, query, where, getDocs } from 'firebase/firestore';
import Modal from '../components/Modal';
import { isSuperAdmin } from '../utils/adminService';
import { requestNotificationPermission, sendNotification, getNotificationPermission } from '../utils/notificationService';
import { REMINDERS_CHANGED } from '../utils/nativeReminders';
import { isStandalone, isIOS, triggerInstallPrompt, isNativeApp } from '../utils/pwaInstall';
import { exportFullVaultBackup, decryptVaultBackup, getBackupHealthStatus } from '../utils/backupCrypto';
import { getBackupReminderDays, setBackupReminderDays } from '../utils/alertEngine';
import TotpMfaPanel from '../components/TotpMfaPanel';
import AccountDataRightsPanel from '../components/AccountDataRightsPanel';
import ClosedMonthsPanel from '../components/ClosedMonthsPanel';
import GuestAccountPanel from '../components/GuestAccountPanel';
import { isGuest, GUEST_SIGN_OUT_WARNING, deleteGuestAndSignOut } from '../utils/guestAccount';
import DiagnosticsPanel from '../components/DiagnosticsPanel';
import FeedbackPanel from '../components/FeedbackPanel';
import { getSessionTimeoutMinutes, setSessionTimeoutMinutes, SESSION_TIMEOUT_OPTIONS } from '../utils/sessionTimeout';
import { isInternalMove } from '../utils/ledgerReporting.js';
import { optimisticUid } from '../utils/lastSession';
import { biometricAvailable as hasBiometricHardware, biometricEnabled as isBiometricOn, enableBiometric, disableBiometric } from '../utils/biometricUnlock';
import { RELEASE } from '../releaseNotes.js';
import { clearUnlock } from '../utils/appLock';


const SUGGESTED_CATEGORIES = [
  { name: 'Food', emoji: '🍔', color: '#f87171' },
  { name: 'Transport', emoji: '🚗', color: '#60a5fa' },
  { name: 'Rent', emoji: '🏠', color: '#4ade80' },
  { name: 'Utilities', emoji: '⚡', color: '#facc15' },
  { name: 'Shopping', emoji: '🛍️', color: '#c084fc' },
  { name: 'Health', emoji: '💊', color: '#ec4899' },
  { name: 'Education', emoji: '📚', color: '#fb923c' },
  { name: 'Entertainment', emoji: '🎭', color: '#2dd4bf' },
  { name: 'Travel', emoji: '✈️', color: '#818cf8' },
  { name: 'Salary', emoji: '💰', color: '#4ade80' },
  { name: 'Business', emoji: '💼', color: '#a78bfa' },
  { name: 'Savings', emoji: '🐷', color: '#f472b6' },
  { name: 'Bills', emoji: '💳', color: '#facc15' },
  { name: 'Maintenance', emoji: '🔧', color: '#9ca3af' },
  { name: 'Phone', emoji: '📱', color: '#60a5fa' }
];

const COLORS = ['#f87171', '#fb923c', '#facc15', '#4ade80', '#2dd4bf', '#60a5fa', '#818cf8', '#c084fc', '#ec4899'];

const CURRENCIES = [
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs' },
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
];

const SectionHeader = ({ label }) => (
  <div className="set-section">
    {label}
  </div>
);

// One settings line: tinted icon, label + description, control on the right.
// Styles: styles/ui.css (.set-row). `color` only tints the icon.
const SettingsRow = ({ icon: Icon, label, description, children, color = 'var(--mm-accent)' }) => (
  <motion.div className="set-row" style={{ '--row-color': color }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="set-row-main">
      <span className="set-row-icon" aria-hidden="true"><Icon size={18} /></span>
      <div className="set-row-text">
        <div className="set-row-label">{label}</div>
        {description && <div className="set-row-desc">{description}</div>}
      </div>
    </div>
    <div className="set-row-control">{children}</div>
  </motion.div>
);

// On/off switch (role=switch). Uses the accent colour in every row.
const Toggle = ({ checked, onChange, label }) => (
  <button type="button" role="switch" aria-checked={!!checked} aria-label={label} onClick={onChange} className="set-switch">
    <span className="set-switch-knob" />
  </button>
);

// Simple SHA-256 hash for PIN storage

const Settings = () => {
  const t = useT();
  const lang = useLang();
  const driveAvailable = isDriveBackupAvailable();
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveLast, setDriveLast] = useState(lastDriveBackup);
  const navigate = useNavigate();
  const [theme, setTheme] = useState(getThemePref);
  useEffect(() => {
    const onTheme = (e) => setTheme(e.detail);
    window.addEventListener('vm:theme-changed', onTheme);
    return () => window.removeEventListener('vm:theme-changed', onTheme);
  }, []);
  const [minimalistMode, setMinimalistMode] = useState(() => {
    const val = localStorage.getItem('vm_minimalist_view');
    return val !== null ? val === 'true' : true;
  });
  const [currency, setCurrency] = useState(() => localStorage.getItem('vm_currency') || 'LKR');
  const [notifications, setNotifications] = useState(() => localStorage.getItem('vm_notifications') === 'true');
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [pinEnabled, setPinEnabled] = useState(() => !!localStorage.getItem('vm_pin_hash'));
  const [sessionTimeoutMins, setSessionTimeoutMins] = useState(() => getSessionTimeoutMinutes(auth.currentUser?.uid || optimisticUid()));
  const [privacyShield, setPrivacyShield] = useState(() => localStorage.getItem('vm_privacy_shield') !== 'false');
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [pinStep, setPinStep] = useState('enter'); // 'enter' | 'confirm'
  const [pinInput, setPinInput] = useState('');
  const [pinFirst, setPinFirst] = useState('');
  const [pinError, setPinError] = useState('');
  const [,,] = useState(false);
  const [uid, setUid] = useState(null);
  const [saving, setSaving] = useState(false);
  
  const [importData, setImportData] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupHealth, setBackupHealth] = useState(() => getBackupHealthStatus());
  const [backupReminderDays, setBackupReminderDaysState] = useState(() => getBackupReminderDays());
  const [customCategories, setCustomCategories] = useState(() => {
    try {
      const stored = localStorage.getItem('vm_custom_categories');
      if (stored) return JSON.parse(stored);
    } catch {}
    return SUGGESTED_CATEGORIES;
  });
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [catForm, setCatForm] = useState({ name: '', emoji: '', color: COLORS[0] });

  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(() => isBiometricOn(auth.currentUser?.uid || optimisticUid()));

  useEffect(() => {
    let live = true;
    hasBiometricHardware().then(avail => { if (live) setBiometricAvailable(avail); });
    return () => { live = false; };
  }, []);

  const saveCategories = (cats) => {
    setCustomCategories(cats);
    localStorage.setItem('vm_custom_categories', JSON.stringify(cats));
  };

  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [diagnosticResult, setDiagnosticResult] = useState(null);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);

  const runDiagnostic = async () => {
    setDiagnosticLoading(true);
    const toastId = toast.loading('Running deep database scan...');
    try {
      const [accounts, transactions, budgets, loans] = await Promise.all([
        fetchAccounts(), fetchTransactions(), fetchBudgets(), fetchLoans()
      ]);

      const accountIds = new Set(accounts.map(a => String(a.id)));

      // 1. Detect duplicates
      const seen = new Set();
      const duplicates = [];
      transactions.forEach(t => {
        const key = `${t.date}_${t.amount}_${t.type}_${t.category}_${t.from_account_id}`;
        if (seen.has(key)) {
          duplicates.push(t);
        } else {
          seen.add(key);
        }
      });

      // 2. Detect orphaned transactions
      const orphaned = transactions.filter(t => {
        if (t.from_account_id && !accountIds.has(String(t.from_account_id).replace('account_', ''))) return true;
        if (t.to_account_id && !accountIds.has(String(t.to_account_id).replace('account_', ''))) return true;
        return false;
      });

      // 3. Detect invalid budgets
      const invalidBudgets = budgets.filter(b => !b.amount || b.amount <= 0 || !b.category);

      const totalChecks = transactions.length + budgets.length + loans.length;
      const issuesCount = duplicates.length + orphaned.length + invalidBudgets.length;
      const integrityScore = totalChecks > 0 ? Math.max(0, Math.round(((totalChecks - issuesCount) / totalChecks) * 100)) : 100;

      const result = {
        duplicates,
        orphaned,
        invalidBudgets,
        integrityScore,
        scannedAt: new Date().toLocaleTimeString(),
        totalScanned: totalChecks
      };

      setDiagnosticResult(result);
      if (issuesCount === 0) {
        toast.success('Database verified! 100% integrity score ✓', { id: toastId });
      } else {
        toast(`Scan complete: ${issuesCount} anomaly found`, { icon: '⚠️', id: toastId });
      }
    } catch (e) {
      console.error(e);
      toast.error('Diagnostic scan failed', { id: toastId });
    } finally {
      setDiagnosticLoading(false);
    }
  };

  const autoRepairDatabase = async () => {
    if (!diagnosticResult) return;
    const toastId = toast.loading('Repairing database anomalies...');
    try {
      if (diagnosticResult.duplicates.length > 0) {
        for (const dup of diagnosticResult.duplicates) {
          if (dup.id) await deleteTransaction(dup.id);
        }
      }
      toast.success('Database successfully repaired & optimized!', { id: toastId });
      runDiagnostic();
    } catch (e) {
      console.error(e);
      toast.error('Auto-repair failed', { id: toastId });
    }
  };

  // Load uid on mount
  useEffect(() => {
    const user = auth.currentUser;
    if (user) setUid(user.uid);
  }, []);

  // Load data statistics
  const [dataStats, setDataStats] = useState(null);
  useEffect(() => {
    const load = async () => {
      try {
        const [accs, txs, bud, gls, lns, bls, inv] = await Promise.all([
          fetchAccounts(), fetchTransactions(), fetchBudgets(), fetchGoals(), fetchLoans(), fetchBills(), fetchInvestments(),
        ]);
        const totalBalance = accs.reduce((s, a) => s + (a.balance || 0), 0);
        const totalSpent = txs.filter(t => !isInternalMove(t) && t.type === 'Expense').reduce((s, t) => s + (t.amount || 0), 0);
        setDataStats({
          accounts: accs.length, transactions: txs.length, budgets: bud.length,
          goals: gls.length, loans: lns.length, bills: bls.length, investments: inv.length,
          totalBalance, totalSpent,
          oldestTx: txs.length > 0 ? txs.reduce((o, t) => (t.date < o) ? t.date : o, txs[0].date) : null,
        });
      } catch { /* silent */ }
    };
    load();
  }, []);

  const savePrefs = useCallback(async (patch) => {
    if (!uid) return;
    setSaving(true);
    await saveUserPrefs(uid, patch);
    setSaving(false);
  }, [uid]);

  
  const handleBiometricToggle = async () => {
    if (biometricEnabled) {
      disableBiometric();
      setBiometricEnabled(false);
      toast.success('Fingerprint / face unlock turned off');
      return;
    }
    // Biometrics speed up the PIN lock; the PIN stays as the backup.
    if (!localStorage.getItem('vm_pin_hash')) {
      toast.error('Set an app PIN first. Fingerprint / face unlocks it faster.');
      return;
    }
    try {
      await enableBiometric(auth.currentUser?.uid || optimisticUid());
      setBiometricEnabled(true);
      toast.success('Fingerprint / face unlock turned on');
    } catch {
      toast.error('Fingerprint / face unlock was not turned on');
    }
  };

  const handleThemeChange = async (next) => {
    if (next === theme) return;
    setTheme(setThemePref(next));
    toast.success(next === 'system' ? 'Theme follows your device' : `Switched to ${next} theme`);
    await savePrefs({ theme: next });
  };

  const handleCurrencyChange = async (code) => {
    setCurrency(code);
    invalidateCache();
    localStorage.setItem('vm_currency', code);
    toast.success(`Currency set to ${code}`);
    await savePrefs({ currency: code });
  };

  const handleNotifToggle = async () => {
    const next = !notifications;
    setNotifications(next);
    localStorage.setItem('vm_notifications', String(next));
    if (next) {
      const p = await requestNotificationPermission();
      setNotifPerm(p);
      if (p === 'granted') {
        toast.success('Smart notifications activated! 🔔');
      } else if (isNativeApp()) {
        toast('Allow notifications for Vault Manager in your phone\'s Settings › Apps', { icon: 'ℹ️' });
      } else {
        toast('Notification permission required in browser settings', { icon: 'ℹ️' });
      }
    } else {
      toast.success('Notifications disabled');
    }
    // Android app: schedule or clear the bill and recurring reminders.
    if (isNativeApp()) window.dispatchEvent(new Event(REMINDERS_CHANGED));
  };

  const handleSendTestNotification = async () => {
    const success = await sendNotification('💰 Vault Manager Test Alert', {
      body: 'Your smart notification engine is operating normally. Zero cost, 100% private.',
      icon: '/pwa-192x192.png'
    });
    if (success) {
      toast.success('Test notification dispatched!');
    } else {
      toast.error('Could not fire notification. Check browser permissions.');
    }
  };

  const handlePrivacyShieldToggle = () => {
    const next = !privacyShield;
    setPrivacyShield(next);
    localStorage.setItem('vm_privacy_shield', String(next));
    window.dispatchEvent(new Event('vm:privacy-shield-toggled'));
    toast.success(`Multitasking Privacy Shield ${next ? 'enabled' : 'disabled'}`);
  };

  // PIN Setup Flow
  const startPinSetup = () => {
    setPinStep('enter');
    setPinInput('');
    setPinFirst('');
    setPinError('');
    setShowPinSetup(true);
  };

  const handlePinDigit = (d) => {
    const next = (pinInput + d).slice(0, 4);
    setPinInput(next);
    setPinError('');
    if (next.length === 4) {
      if (pinStep === 'enter') {
        setTimeout(() => { setPinFirst(next); setPinInput(''); setPinStep('confirm'); }, 200);
      } else {
        // Confirm
        setTimeout(async () => {
          if (next === pinFirst) {
            const hash = await hashPin(next);
            localStorage.setItem('vm_pin_hash', hash);
            if (auth.currentUser?.uid) localStorage.setItem('vm_pin_owner', auth.currentUser.uid);
            localStorage.removeItem('vm_pin_fails');
            clearUnlock(); // a reload right after setting a PIN asks for it
            setPinEnabled(true);
            setShowPinSetup(false);
            toast.success('PIN set successfully 🔒');
          } else {
            setPinError('PINs do not match. Try again.');
            setPinInput('');
            setPinFirst('');
            setPinStep('enter');
          }
        }, 200);
      }
    }
  };

  const handlePinDelete = () => setPinInput(p => p.slice(0, -1));

  const handleRemovePin = () => {
    localStorage.removeItem('vm_pin_hash');
    localStorage.removeItem('vm_pin_owner');
    clearUnlock();
    // No PIN means no lock, so biometrics have nothing to unlock.
    disableBiometric();
    setBiometricEnabled(false);
    setPinEnabled(false);
    toast.success('PIN removed');
  };

  const handleLogout = async () => {
    if (isGuest()) {
      if (!window.confirm(GUEST_SIGN_OUT_WARNING)) return;
      clearUnlock();
      try { await deleteGuestAndSignOut(); } catch (err) { toast.error(err?.message || 'Could not delete the guest data. Check your connection.'); }
      return;
    }
    clearUnlock(); // signing out always forgets the unlock, even if it fails part-way
    try {
      if (!(await signOutAndClear())) toast.success('Signed out successfully');
    } catch { toast.error('Failed to sign out'); }
  };
  
  
  const handleSaveCategory = () => {
    if (!catForm.name || !catForm.emoji) return toast.error('Name and emoji required');
    let updated;
    if (editingCategory !== null) {
      updated = [...customCategories];
      updated[editingCategory] = catForm;
    } else {
      updated = [...customCategories, catForm];
    }
    saveCategories(updated);
    setShowCategoryModal(false);
  };
  const handleDeleteCategory = (idx) => {
    if (confirm('Delete category?')) {
      const updated = customCategories.filter((_, i) => i !== idx);
      saveCategories(updated);
    }
  };
  const moveCategory = (idx, dir) => {
    const updated = [...customCategories];
    if (dir === -1 && idx > 0) {
      const temp = updated[idx];
      updated[idx] = updated[idx - 1];
      updated[idx - 1] = temp;
    } else if (dir === 1 && idx < updated.length - 1) {
      const temp = updated[idx];
      updated[idx] = updated[idx + 1];
      updated[idx + 1] = temp;
    }
    saveCategories(updated);
  };

  const handleExportData = async (useEncryption = false) => {
    try {
      const pass = useEncryption ? backupPassphrase.trim() : '';
      if (useEncryption && pass.length < 4) {
        toast.error('Enter a passphrase (at least 4 characters) to encrypt your backup');
        return;
      }
      const toastId = toast.loading(pass ? 'Encrypting backup (AES-256-GCM)...' : 'Preparing backup...');
      const res = await exportFullVaultBackup(pass);
      setBackupHealth(getBackupHealthStatus());
      toast.success(
        res.encrypted
          ? `Encrypted backup saved (${res.filename})`
          : `Backup exported (${res.filename})`,
        { id: toastId }
      );
    } catch (e) {
      console.error(e);
      toast.error('Failed to export backup');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        let json = JSON.parse(ev.target.result);
        if (json && json.encrypted === true) {
          const pass = backupPassphrase.trim() || window.prompt('Enter your AES-256 backup passphrase to decrypt:');
          if (!pass) {
            toast.error('Passphrase required to unlock encrypted backup');
            return;
          }
          const tid = toast.loading('Decrypting AES-256-GCM backup...');
          try {
            json = await decryptVaultBackup(json, pass);
            toast.success('Backup decrypted!', { id: tid });
          } catch (decErr) {
            toast.error(decErr.message || 'Incorrect passphrase', { id: tid });
            return;
          }
        }
        if (!json.version || !json.accounts) throw new Error('Invalid format');
        const uid = await getUserId(), fingerprint = await backupFingerprint(json);
        let plan = planBackupImport(json, uid, fingerprint);
        const legacy = planBackupImport(json, uid, fingerprint, { legacyIds: true });
        const sections = [...new Set(plan.groups.flat().map(row => row.path.length === 4 ? row.path[2] : row.path[0]))];
        const nested = new Set(['bills','investments','rules','shared_tabs','invoices','ious']);
        // A backup made from this same login: its records are still here under
        // their original ids, so restoring would create a second copy of everything.
        const liveAccounts = await getDocs(query(collection(db, 'accounts'), where('uid', '==', uid)));
        const liveIds = new Set(liveAccounts.docs.map(d => d.id));
        const stillHere = (json.accounts || []).filter(a => liveIds.has(String(a.id))).length;
        if (stillHere > 0) throw new Error(`This backup came from the data you already have here (${stillHere} of its accounts still exist). Restoring it would duplicate your accounts and transactions. Restore it only into a new or different login.`);
        const snapshots = await Promise.all(sections.map(section => getDocs(query(
          collection(db, ...(nested.has(section) ? ['users',uid,section] : [section])),
          where('uid','==',uid), where('import_id','==',fingerprint)
        ))));
        const existing = new Set(snapshots.flatMap((snap,index) => snap.docs.map(row => [...(nested.has(sections[index]) ? ['users',uid,sections[index]] : [sections[index]]), row.id].join('/'))));
        const usesLegacy = legacy.groups.flat().some(row => existing.has(row.path.join('/')));
        if (usesLegacy) plan = legacy;
        const counts = sections.map(section => {
          const rows = plan.groups.flat().filter(row => (row.path.length === 4 ? row.path[2] : row.path[0]) === section);
          return { section, total: rows.length, completed: rows.filter(row => existing.has(row.path.join('/'))).length };
        });
        const conflicts = plan.groups.filter(group => { const count = group.filter(row => existing.has(row.path.join('/'))).length; return count > 0 && count < group.length; }).length;
        setImportPreview({ uid, plan, counts, conflicts, usesLegacy });
        setImportData(json);
        setShowImportConfirm(true);
      } catch (error) {
  setImportData(null);
  setImportPreview({ error: error.message || 'Invalid backup file' });
  setShowImportConfirm(true);
}
    };
    reader.readAsText(file);
    e.target.value = null; // reset
  };

  const executeImport = async () => {
    if (!importData) return;
    setShowImportConfirm(false);
    const toastId = toast.loading('Importing data...');
    try {
      const currentUid = await getUserId();
      if (!currentUid) throw new Error("No user id");

      if (currentUid !== importPreview?.uid) throw new Error('Account changed. Select the backup again.');
      const plan = importPreview.plan;
      if (importPreview.conflicts) throw new Error('Resolve incomplete linked groups before importing');
      let completed = 0;
      for (const group of plan.groups) {
        await runTransaction(db, async txn => {
          const refs = group.map(op => doc(db, ...op.path));
          const snapshots = await Promise.all(refs.map(ref => txn.get(ref)));
          if (snapshots.some(snap => snap.exists() && (snap.data().uid !== currentUid || snap.data().import_id !== plan.fingerprint))) throw new Error('Import ID conflict. No existing record will be overwritten');
          if (snapshots.every(snap => snap.exists())) return;
          if (snapshots.some(snap => snap.exists())) throw new Error('Incomplete linked import group; review this import before continuing');
          group.forEach((op, index) => txn.set(refs[index], op.data));
        });
        completed += group.length;
        toast.loading(`Importing ${completed} of ${plan.total} records…`, { id: toastId });
      }

      invalidateCache();
      toast.success('Data imported successfully!', { id: toastId });
      setImportData(null);
    } catch (e) {
      console.error(e);
      toast.error(`${e.message || 'Import interrupted'}. Retry the same backup to resume; completed records will be skipped.`, { id: toastId });
    }
  };

  const DIGITS = ['1','2','3','4','5','6','7','8','9','','0','⌫'];

  return (
    <PageWrapper>
      <div>
        <PageHeader title={t('nav.settings')} subtitle={<>Preferences, security &amp; data{saving ? ' · Saving…' : ''}</>} />
        <GuestAccountPanel />

        <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 680 }}>

          {/* SUPER ADMIN COMMAND CENTER (Exclusive to isuru@moneymanager.app) */}
          {isSuperAdmin(auth.currentUser) && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                padding: '1.25rem 1.5rem',
                borderRadius: 16,
                background: 'linear-gradient(135deg, rgba(234, 179, 8, 0.15), rgba(167, 139, 250, 0.1))',
                border: '1.5px solid rgba(234, 179, 8, 0.4)',
                marginBottom: '1.5rem',
                boxShadow: '0 8px 32px rgba(0,0,0,0.35)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                <div style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, #eab308, #ca8a04)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 0 20px rgba(234, 179, 8, 0.4)'
                }}>
                  <Crown size={22} color="#1a1a2e" strokeWidth={2.5} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>
                      Super Admin Command Center
                    </span>
                    <span style={{
                      padding: '2px 6px',
                      borderRadius: 12,
                      background: 'rgba(234, 179, 8, 0.2)',
                      border: '1px solid #eab308',
                      color: '#eab308',
                      fontSize: '0.65rem',
                      fontWeight: 800
                    }}>
                      ROOT ACCESS
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    Manage platform users, broadcast global announcements, & view system telemetry.
                  </div>
                </div>
              </div>
              <button
                onClick={() => navigate('/admin')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.65rem 1.25rem',
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #eab308, #ca8a04)',
                  border: 'none',
                  color: 'var(--bg-void)',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  boxShadow: '0 4px 16px rgba(234, 179, 8, 0.3)'
                }}
              >
                Launch Admin Console →
              </button>
            </motion.div>
          )}

          {/* APPEARANCE */}
          <details className="quiet-section settings-disclosure" open><summary>Appearance</summary><div className="quiet-section-content">
          <SettingsRow icon={Languages} label={t('settings.language')} description={t('settings.languageDesc')} color="#818cf8">
            <Segmented
              label={t('settings.language')}
              size="sm"
              value={lang}
              onChange={(code) => {
                setLang(code);
                getUserId().then((uid) => uid && saveUserPrefs(uid, { lang: code })).catch(() => {});
              }}
              options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
            />
          </SettingsRow>
          <SettingsRow icon={theme === 'light' ? Sun : theme === 'system' ? Monitor : Moon} label="Theme" description="Dark, light, or match your device — synced across devices" color="#818cf8">
            <div className="theme-seg" role="radiogroup" aria-label="Theme">
              {[['dark', Moon, 'Dark'], ['light', Sun, 'Light'], ['system', Monitor, 'System']].map(([value, Icon, label]) => (
                <button key={value} type="button" role="radio" aria-label={label} aria-checked={theme === value} onClick={() => handleThemeChange(value)}>
                  {theme === value && <motion.span layoutId="theme-seg-pill" className="theme-seg-pill" transition={{ type: 'spring', stiffness: 420, damping: 22, mass: 0.9 }} />}
                  <Icon size={14} /> <span>{label}</span>
                </button>
              ))}
            </div>
          </SettingsRow>
          <SettingsRow
            icon={Sparkles}
            label="Minimalist Focus Mode"
            description="Prioritizes core essentials (net worth, today's safe allowance, recent activity) and hides visual clutter"
            color="#00f5ff"
          >
            <Toggle
              label="Minimalist Focus Mode"
              checked={minimalistMode}
              onChange={() => {
                const next = !minimalistMode;
                setMinimalistMode(next);
                localStorage.setItem('vm_minimalist_view', String(next));
                window.dispatchEvent(new CustomEvent('vm:minimalist-view-changed', { detail: next }));
                toast.success(next ? 'Minimalist Focus Mode enabled' : 'Detailed Mode enabled');
              }}
              color="#00f5ff"
            />
          </SettingsRow>

          {/* Accent Color Picker */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.1rem 1.5rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(167,139,250,0.1)', border: '1px solid rgba(167,139,250,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Palette size={18} style={{ color: '#a78bfa' }} />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>Accent Color</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--mm-text-3)' }}>Choose your UI highlight color</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              {[
                { hex: '#00f5ff', label: 'Cyan' },
                { hex: '#4ade80', label: 'Green' },
                { hex: '#a78bfa', label: 'Purple' },
                { hex: '#f472b6', label: 'Pink' },
                { hex: '#fb923c', label: 'Orange' },
                { hex: '#fbbf24', label: 'Gold' },
                { hex: '#38bdf8', label: 'Sky' },
                { hex: '#f87171', label: 'Red' },
              ].map(({ hex, label }) => {
                const isActive = (localStorage.getItem('vm_accent') || '#00f5ff') === hex;
                return (
                  <button key={hex} title={label} onClick={() => {
                    localStorage.setItem('vm_accent', hex);
                    import('../utils/theme').then(m => m.applyAccent(hex));
                    savePrefs({ accent: hex });
                    toast.success(`Accent: ${label}`);
                  }} style={{
                    width: 36, height: 36, borderRadius: '50%', background: hex, border: isActive ? `3px solid #fff` : '3px solid transparent',
                    cursor: 'pointer', boxShadow: isActive ? `0 0 14px ${hex}` : 'none',
                    transition: 'all 0.2s', transform: isActive ? 'scale(1.15)' : 'scale(1)',
                  }} />
                );
              })}
            </div>
          </motion.div>

          {/* WEB APP / MOBILE PWA INSTALLATION */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>App & notifications</summary><div className="quiet-section-content">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.25rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', minWidth: 0, flex: 1 }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: isStandalone() ? 'rgba(74,222,128,0.15)' : 'linear-gradient(135deg, rgba(74,222,128,0.2), rgba(6,182,212,0.2))', border: `1px solid ${isStandalone() ? 'rgba(74,222,128,0.35)' : 'rgba(74,222,128,0.45)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Smartphone size={22} style={{ color: 'var(--mm-success)' }} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                      {isNativeApp() ? 'Android app' : isStandalone() ? 'Installed as Web App' : 'Install as Mobile Web App'}
                    </span>
                    <span style={{
                      fontSize: '0.62rem', fontWeight: 800, padding: '2px 7px', borderRadius: 6,
                      background: isStandalone() ? 'rgba(74,222,128,0.18)' : 'rgba(251,191,36,0.18)',
                      color: isStandalone() ? 'var(--mm-success)' : 'var(--mm-warning)',
                      letterSpacing: '0.5px'
                    }}>
                      {isNativeApp() ? 'INSTALLED' : isStandalone() ? 'STANDALONE MODE' : 'BROWSER MODE'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.4 }}>
                    {isStandalone()
                      ? (isNativeApp() ? 'Vault Manager is installed from the Android app, with offline data and updates through the Play Store.' : 'Vault Manager is running as a full standalone app with offline database caching & home screen icon.')
                      : isIOS()
                      ? 'Add to your iPhone/iPad home screen via Safari for a distraction-free, full-screen financial experience.'
                      : 'Add to your Android home screen or desktop for 1-tap instant launch and zero-latency access.'}
                  </div>
                </div>
              </div>

              {!isStandalone() ? (
                <button
                  type="button"
                  onClick={() => triggerInstallPrompt()}
                  className="btn btn-primary"
                  style={{
                    padding: '0.6rem 1.25rem',
                    borderRadius: 10,
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    flexShrink: 0,
                  }}
                >
                  <Download size={15} strokeWidth={2.4} />
                  <span>Install App</span>
                </button>
              ) : (
                <div style={{ padding: '0.4rem 0.8rem', borderRadius: 8, background: 'rgba(74,222,128,0.12)', border: '1px solid rgba(74,222,128,0.3)', color: 'var(--mm-success)', fontSize: '0.78rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                  <Check size={14} strokeWidth={2.5} /> Active on this device
                </div>
              )}
            </div>
          </motion.div>

          {/* Auto-lock timeout */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.1rem 1.5rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Lock size={18} style={{ color: 'var(--mm-success)' }} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>Auto-Lock Timer</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--mm-text-3)' }}>PIN screen shown after this long without use, also when you reopen or reload the app</div>
                </div>
              </div>
              <select aria-label="Auto-lock after" value={localStorage.getItem('vm_lock_timeout') || '5'}
                onChange={e => {
                  localStorage.setItem('vm_lock_timeout', e.target.value);
                  const lbl = e.target.value === '0' ? 'Immediate' : e.target.value === '-1' ? 'Never' : `${e.target.value} min`;
                  toast.success(`Auto-lock: ${lbl}`);
                }}
                style={{ background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.3)', borderRadius: 8, padding: '0.4rem 0.75rem', color: 'var(--mm-success)', fontSize: '0.85rem', cursor: 'pointer' }}
              >
                <option value="0">Immediate</option>
                <option value="1">1 min</option>
                <option value="5">5 min</option>
                <option value="15">15 min</option>
                <option value="30">30 min</option>
                <option value="60">1 hour</option>
                <option value="-1">Never</option>
              </select>
            </div>
          </motion.div>

          {/* Daily Spending Limit */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.1rem 1.5rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(251,146,60,0.1)', border: '1px solid rgba(251,146,60,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Zap size={18} style={{ color: '#fb923c' }} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>Daily Spending Limit</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--mm-text-3)' }}>Warn when daily expenses exceed this amount (0 = disabled)</div>
                </div>
              </div>
              <input type="number" min="0" placeholder="0"
                defaultValue={localStorage.getItem('vm_daily_limit') || ''}
                onBlur={e => {
                  const val = parseFloat(e.target.value) || 0;
                  if (val > 0) { localStorage.setItem('vm_daily_limit', String(val)); toast.success(`Daily limit: ${val}`); }
                  else { localStorage.removeItem('vm_daily_limit'); toast.success('Daily limit disabled'); }
                }}
                style={{ width: 100, background: 'rgba(251,146,60,0.1)', border: '1px solid rgba(251,146,60,0.3)', borderRadius: 8, padding: '0.4rem 0.75rem', color: '#fb923c', fontSize: '0.85rem', textAlign:'right' }}
              />
            </div>
          </motion.div>

          {/* Weekly Spending Limit */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.1rem 1.5rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Activity size={18} style={{ color: '#38bdf8' }} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>7-Day Weekly Velocity Limit</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--mm-text-3)' }}>Alert when rolling 7-day expenses cross 80% or 100% of this cap (0 = disabled)</div>
                </div>
              </div>
              <input type="number" min="0" placeholder="0"
                defaultValue={localStorage.getItem('vm_weekly_limit') || ''}
                onBlur={e => {
                  const val = parseFloat(e.target.value) || 0;
                  if (val > 0) { localStorage.setItem('vm_weekly_limit', String(val)); toast.success(`Weekly limit: ${val}`); }
                  else { localStorage.removeItem('vm_weekly_limit'); toast.success('Weekly limit disabled'); }
                }}
                style={{ width: 100, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.3)', borderRadius: 8, padding: '0.4rem 0.75rem', color: '#38bdf8', fontSize: '0.85rem', textAlign:'right' }}
              />
            </div>
          </motion.div>

          {/* CURRENCY */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Currency</summary><div className="quiet-section-content">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.1rem 1.5rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Globe size={18} style={{ color: 'var(--mm-success)' }} />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>Display Currency</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--mm-text-3)' }}>All amounts shown in selected currency</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '0.5rem' }}>
              {CURRENCIES.map(c => (
                <button key={c.code} onClick={() => handleCurrencyChange(c.code)}
                  style={{ padding: '0.5rem 0.75rem', borderRadius: 8, border: currency === c.code ? '1px solid #4ade80' : '1px solid rgba(255,255,255,0.07)', background: currency === c.code ? 'rgba(74,222,128,0.1)' : 'rgba(255,255,255,0.02)', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s' }}
                >
                  <div style={{ fontSize: '0.8rem', color: currency === c.code ? 'var(--mm-success)' : 'var(--mm-text-3)', fontWeight: 700 }}>{c.symbol} {c.code}</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--mm-text-3)', marginTop: 2 }}>{c.name}</div>
                </button>
              ))}
            </div>

            <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>Real-Time Global Converter</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--mm-text-3)' }}>Convert across 30+ currencies with live mid-market rates</div>
              </div>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('vm:open-currency-converter'))}
                style={{
                  padding: '0.45rem 0.9rem',
                  borderRadius: 8,
                  background: 'linear-gradient(135deg, rgba(56,189,248,0.2), rgba(129,140,248,0.2))',
                  border: '1px solid rgba(56,189,248,0.3)',
                  color: '#38bdf8',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                💱 Open Converter
              </button>
            </div>
          </motion.div>

          {/* FINTECH POWER SUITE */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Additional tools</summary><div className="quiet-section-content">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.25rem', marginBottom: '0.75rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(129,140,248,0.15)', border: '1px solid rgba(129,140,248,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Zap size={18} style={{ color: '#818cf8' }} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>More tools</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--mm-text-3)' }}>Auto-categorise rules, AI assistant and shared expenses</div>
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.65rem' }}>
              {[
                { title: 'Transaction Rules', desc: 'Auto-categorization & tagging', icon: '⚡', event: 'vm:open-rules-manager', color: '#fbbf24' },
                { title: 'Money Assistant', desc: 'Ledger audit & affordability simulator', icon: '🧠', event: 'vm:open-ai-copilot', color: '#818cf8' },
                { title: 'Cash Flow Calendar', desc: 'Monthly bill & liquidity timeline', icon: '📅', event: 'vm:open-cash-calendar', color: '#38bdf8' },
                { title: 'FIRE & Retirement', desc: 'Freedom age & compound forecast', icon: '🔥', event: 'vm:open-fire-planner', color: '#fb923c' },
                { title: 'Scan a bill', desc: 'Read a bill photo or PDF on this device', icon: '🧾', event: 'vm:open-receipt-scanner', color: '#a78bfa' },
                { title: 'Tax & Capital Gains', desc: 'Deductions, brackets & PDF schedule', icon: '📑', event: 'vm:open-tax-suite', color: '#4ade80' },
                { title: 'Split & Settle', desc: 'Household tabs & debt minimization', icon: '👥', event: 'vm:open-split-settle', color: '#ec4899' },
                { title: 'Invoices & Billing', desc: 'Client billing & 1-click ledger sync', icon: '💼', event: 'vm:open-invoices', color: '#38bdf8' },
                { title: 'Import bank statement', desc: 'OFX / QFX / QIF files, with a demo preview', icon: '🏦', event: 'vm:open-bank-sync', color: '#a78bfa' },
                { title: 'Security Audit Trail', desc: 'Access logs & cryptographic events', icon: '🛡️', event: 'vm:open-security-audit', color: '#4ade80' },
                { title: 'Setup Wizard', desc: 'Re-run first-time onboarding', icon: '✨', event: 'vm:open-onboarding', color: '#f472b6' },
              ].map((tool, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(tool.event))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.8rem 1rem',
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderRadius: 10,
                    textAlign: 'left',
                    cursor: 'pointer',
                    transition: 'all 0.18s'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.18)'; e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)'; e.currentTarget.style.background = 'rgba(255,255,255,0.03)'; }}
                >
                  <span style={{ fontSize: '1.3rem' }}>{tool.icon}</span>
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>{tool.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--mm-text-3)' }}>{tool.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </motion.div>

          {/* CATEGORIES */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Categories</summary><div className="quiet-section-content">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.1rem 1.5rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(167,139,250,0.1)', border: '1px solid rgba(167,139,250,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <List size={18} style={{ color: '#a78bfa' }} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>Custom Categories</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--mm-text-3)' }}>Manage transaction categories</div>
                </div>
              </div>
              <button onClick={() => { setEditingCategory(null); setCatForm({name:'', emoji:'', color:COLORS[0]}); setShowCategoryModal(true); }}
                style={{ padding: '0.4rem 0.8rem', borderRadius: 8, background: 'rgba(167,139,250,0.15)', color: '#a78bfa', border: 'none', cursor: 'pointer', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Plus size={14} /> Add
              </button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {customCategories.map((c, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: 8 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    <button type="button" aria-label={`Move ${c.name} up`} onClick={() => moveCategory(i, -1)} style={{ background:'none', border:'none', color:'var(--mm-text-3)', cursor:'pointer', padding:0, lineHeight:0 }} disabled={i===0}>▲</button>
                    <button type="button" aria-label={`Move ${c.name} down`} onClick={() => moveCategory(i, 1)} style={{ background:'none', border:'none', color:'var(--mm-text-3)', cursor:'pointer', padding:0, lineHeight:0 }} disabled={i===customCategories.length-1}>▼</button>
                  </div>
                  <div style={{ fontSize: '1.2rem' }}>{c.emoji}</div>
                  <div style={{ flex: 1, fontSize: '0.85rem' }}>{c.name}</div>
                  <div style={{ width: 12, height: 12, borderRadius: '50%', background: c.color }} />
                  <button onClick={() => { setEditingCategory(i); setCatForm(c); setShowCategoryModal(true); }} style={{ background:'none', border:'none', color:'#a78bfa', cursor:'pointer', padding: '0.3rem' }}>Edit</button>
                  <button type="button" aria-label={`Delete category ${c.name}`} onClick={() => handleDeleteCategory(i)} style={{ background:'none', border:'none', color:'var(--mm-danger)', cursor:'pointer', padding: '0.3rem' }}><Trash2 size={14}/></button>
                </div>
              ))}
            </div>
          </motion.div>

          {/* NOTIFICATIONS */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Financial alerts</summary><div className="quiet-section-content">
          <SettingsRow icon={Bell} label="Smart Financial Alerts" description="Native browser & PWA notifications for due bills and budgets" color="#fbbf24">
            <Toggle label="Smart Financial Alerts" checked={notifications} onChange={handleNotifToggle} color="#fbbf24" />
          </SettingsRow>
          {notifications && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              style={{
                background: 'rgba(251, 191, 36, 0.05)',
                border: '1px solid rgba(251, 191, 36, 0.2)',
                borderRadius: 12,
                padding: '0.9rem 1.25rem',
                marginBottom: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem'
              }}
            >
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Web Push Notification Engine
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  Status: <strong style={{ color: notifPerm === 'granted' ? 'var(--mm-success)' : 'var(--mm-warning)' }}>{notifPerm === 'granted' ? 'Active & Ready' : notifPerm}</strong> · 100% Free (No server cost)
                </div>
              </div>
              <button
                type="button"
                onClick={handleSendTestNotification}
                style={{
                  padding: '0.45rem 0.9rem',
                  borderRadius: 8,
                  background: 'rgba(251, 191, 36, 0.15)',
                  border: '1px solid rgba(251, 191, 36, 0.3)',
                  color: 'var(--mm-warning)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer' }}
              >
                🔔 Send Test Alert
              </button>
            </motion.div>
          )}

          {/* SECURITY */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Security</summary><div className="quiet-section-content">
          <SettingsRow icon={Shield} label="Inactivity Session Timeout" description="Automatically lock or sign out after a period of inactivity" color="#4ade80">
            <select
              aria-label="Inactivity Session Timeout"
              value={sessionTimeoutMins}
              onChange={(e) => {
                const next = setSessionTimeoutMinutes(auth.currentUser?.uid, Number(e.target.value));
                setSessionTimeoutMins(next);
                toast.success(next === 0 ? 'Auto-logout disabled' : `Session timeout set to ${next} min`);
              }}
              style={{
                padding: '0.35rem 0.65rem',
                borderRadius: 8,
                background: 'rgba(0,0,0,0.35)',
                border: '1px solid rgba(74,222,128,0.3)',
                color: 'var(--mm-success)',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {SESSION_TIMEOUT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </SettingsRow>

          {!isGuest() && <TotpMfaPanel />}

          <SettingsRow icon={ShieldCheck} label="Multitasking Privacy Shield" description="Blur screen when switching apps on mobile or backgrounding tabs" color="#4ade80">
            <Toggle label="Multitasking Privacy Shield" checked={privacyShield} onChange={handlePrivacyShieldToggle} color="#4ade80" />
          </SettingsRow>

          <SettingsRow icon={pinEnabled ? Lock : Unlock} label="PIN Lock" description={pinEnabled ? 'PIN is active — protects on inactivity' : 'Set a 4-digit PIN for quick unlock'} color="#a78bfa">
            {pinEnabled ? (
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button onClick={startPinSetup} style={{ padding: '0.35rem 0.75rem', borderRadius: 7, border: '1px solid rgba(167,139,250,0.3)', background: 'rgba(167,139,250,0.1)', color: '#a78bfa', cursor: 'pointer', fontSize: '0.8rem' }}>Change</button>
                <button onClick={handleRemovePin} style={{ padding: '0.35rem 0.75rem', borderRadius: 7, border: '1px solid rgba(244,63,94,0.3)', background: 'rgba(244,63,94,0.08)', color: 'var(--mm-danger)', cursor: 'pointer', fontSize: '0.8rem' }}>Remove</button>
              </div>
            ) : (
              <button onClick={startPinSetup} style={{ padding: '0.4rem 1rem', borderRadius: 8, border: '1px solid rgba(167,139,250,0.4)', background: 'rgba(167,139,250,0.12)', color: '#a78bfa', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>Set PIN</button>
            )}
          </SettingsRow>

          <SettingsRow icon={Shield} label="Data Security Migration" description="Update all your old records to include your user ID for new security rules." color="#f87171">
            <button onClick={async () => {
              try {
                const toastId = toast.loading('Migrating data...');
                const count = await migrateDataAddUid();
                toast.success(`Migration complete! Updated ${count} records.`, { id: toastId });
              } catch {
  toast.error('Migration failed');
}
            }} style={{ padding: '0.4rem 1rem', borderRadius: 8, border: '1px solid rgba(244,63,94,0.4)', background: 'rgba(244,63,94,0.12)', color: 'var(--mm-danger)', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>Run Migration</button>
          </SettingsRow>
          
          
          <SettingsRow icon={ShieldCheck} label="Security Audit Trail" description="Inspect chronological access logs, device sessions & security events" color="#38bdf8">
            <button
              onClick={() => window.dispatchEvent(new Event('vm:open-security-audit'))}
              style={{ padding: '0.4rem 1rem', borderRadius: 8, border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(56,189,248,0.12)', color: '#38bdf8', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}
            >
              View Trail
            </button>
          </SettingsRow>

          {biometricAvailable && (
            <>
              <SectionHeader label="BIOMETRIC UNLOCK" />
              <SettingsRow icon={Fingerprint} label="Fingerprint / face unlock" description={pinEnabled ? 'Open the app with your fingerprint or face; your PIN still works' : 'Set an app PIN first, then unlock it with your fingerprint or face'} color="#4ade80">
                <Toggle label="Fingerprint / face unlock" checked={biometricEnabled} onChange={handleBiometricToggle} color="#4ade80" />
              </SettingsRow>
            </>
          )}

          {/* DATA MANAGEMENT */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Backup & data management</summary><div className="quiet-section-content">
          <SettingsRow icon={Play} label="Demo Sandbox Portfolio" description="Adds sample accounts, bills and transactions next to yours (your balances aren't touched). Remove them in one tap." color="#818cf8">
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={async () => {
                const toastId = toast.loading('Removing demo data...');
                try {
                  const { removed, kept } = await removeDemoPortfolio();
                  if (kept.length) toast.error(`Removed ${removed}. Kept ${kept.length}: ${kept[0]}`, { id: toastId, duration: 8000 });
                  else toast.success(removed ? `Demo data removed (${removed} records)` : 'No demo data found', { id: toastId });
                } catch (err) {
                  toast.error(err?.message || 'Could not remove demo data', { id: toastId });
                }
              }}
              style={{ padding: '0.4rem 1rem', borderRadius: 8, border: '1px solid var(--mm-border)', background: 'transparent', color: 'var(--mm-text-2)', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}
            >
              Remove demo data
            </button>
            <button
              onClick={async () => {
                const toastId = toast.loading('Loading demo portfolio...');
                try {
                  await loadDemoPortfolio();
                  toast.success('Demo portfolio loaded! Explore the app.', { id: toastId });
                  window.dispatchEvent(new Event('vm:data-changed'));
                } catch {
                  toast.error('Failed to load demo', { id: toastId });
                }
              }}
              style={{ padding: '0.4rem 1rem', borderRadius: 8, border: '1px solid rgba(129,140,248,0.4)', background: 'rgba(129,140,248,0.12)', color: '#818cf8', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}
            >
              Load Demo
            </button>
            </div>
          </SettingsRow>
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.1rem 1.5rem', marginBottom: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Download size={18} style={{ color: 'var(--mm-success)' }} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>Local Vault Backup (JSON & AES-256-GCM)</span>
                    <span style={{
                      fontSize: '0.66rem',
                      padding: '0.12rem 0.45rem',
                      borderRadius: 20,
                      background: backupHealth.isDue ? 'rgba(251,191,36,0.14)' : 'rgba(74,222,128,0.14)',
                      color: backupHealth.isDue ? 'var(--mm-warning)' : 'var(--mm-success)',
                      fontWeight: 700,
                    }}>
                      {backupHealth.daysSinceBackup === null ? 'Never Backed Up' : backupHealth.daysSinceBackup === 0 ? 'Backed Up Today' : `${backupHealth.daysSinceBackup}d Since Last Backup`}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--mm-text-3)', marginTop: 2 }}>
                    Weekly auto-reminder enabled · Export a plain backup, or an encrypted one protected by your passphrase
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="password"
                value={backupPassphrase}
                onChange={e => setBackupPassphrase(e.target.value)}
                placeholder="Optional passphrase (12+ characters) to encrypt the backup"
                aria-label="Backup passphrase, at least 12 characters"
                minLength={12}
                style={{
                  flex: '1 1 220px',
                  background: 'rgba(0,0,0,0.25)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  padding: '0.45rem 0.75rem',
                  color: 'var(--text-primary)',
                  fontSize: '0.8rem',
                }}
              />
              <button
                type="button"
                onClick={() => handleExportData(false)}
                style={{ padding: '0.45rem 0.9rem', borderRadius: 8, border: '1px solid rgba(74,222,128,0.4)', background: 'rgba(74,222,128,0.12)', color: 'var(--mm-success)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700 }}
              >
                📥 1-Tap JSON Export
              </button>
              <button
                type="button"
                onClick={() => handleExportData(true)}
                style={{ padding: '0.45rem 0.9rem', borderRadius: 8, border: '1px solid rgba(56,189,248,0.45)', background: 'rgba(56,189,248,0.14)', color: '#38bdf8', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700 }}
              >
                🔒 AES-256 Encrypted Export
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!driveAvailable || driveBusy}
                title={driveAvailable ? 'Upload a backup to a "Vault Manager backups" folder in your Google Drive (uses the passphrase above if set)' : 'Google Drive backup is not set up for this app (see README)'}
                onClick={async () => {
                  setDriveBusy(true);
                  const id = toast.loading('Backing up to Google Drive…');
                  try {
                    const r = await backupToDrive(backupPassphrase.trim());
                    setDriveLast(r.at);
                    setBackupHealth(getBackupHealthStatus());
                    toast.success(`Saved to Google Drive${r.encrypted ? ' (encrypted)' : ''}: ${r.name}`, { id });
                  } catch (err) {
                    toast.error(err?.message || 'Google Drive backup failed', { id });
                  } finally { setDriveBusy(false); }
                }}
                style={{ fontSize: '0.8rem', fontWeight: 700 }}
              >
                ☁️ {driveBusy ? 'Uploading…' : 'Back up to Google Drive'}
              </button>
              {driveLast && <span className="ui-header-note">Last Drive backup {new Date(driveLast).toLocaleDateString()}</span>}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                Remind every
                <input
                  type="number"
                  min={1}
                  max={365}
                  aria-label="Backup reminder interval in days"
                  value={backupReminderDays}
                  onChange={e => {
                    const n = setBackupReminderDays(e.target.value);
                    setBackupReminderDaysState(n);
                    window.dispatchEvent(new CustomEvent('vm:backup-reminder-changed'));
                  }}
                  style={{ width: 60, padding: '0.35rem 0.45rem', borderRadius: 6, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(0,0,0,0.25)', color: 'var(--text-primary)', fontSize: '0.78rem' }}
                />
                days
              </label>
            </div>
          </motion.div>

          <SettingsRow icon={Upload} label="Import Backup" description="Restore data from a plain JSON or AES-256 encrypted .vault.json backup file" color="#60a5fa">
            <button onClick={() => document.getElementById('import-backup-input').click()} style={{ padding: '0.4rem 1rem', borderRadius: 8, border: '1px solid rgba(96,165,250,0.4)', background: 'rgba(96,165,250,0.12)', color: '#60a5fa', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>Import</button>
            <input type="file" id="import-backup-input" accept=".json" style={{ display: 'none' }} onChange={handleFileChange} />
          </SettingsRow>

          {/* DATABASE INTEGRITY DIAGNOSTIC */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', padding: '1.25rem', marginBottom: '0.5rem', marginTop: '0.5rem' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: diagnosticResult ? '1rem' : 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShieldCheck size={18} style={{ color: '#38bdf8' }} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>Database Integrity Scanner</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--mm-text-3)' }}>
                    Detect duplicate records, broken accounts & orphaned transactions
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={runDiagnostic}
                disabled={diagnosticLoading}
                style={{
                  padding: '0.45rem 1rem',
                  borderRadius: 8,
                  border: '1px solid rgba(56,189,248,0.3)',
                  background: 'rgba(56,189,248,0.12)',
                  color: '#38bdf8',
                  cursor: diagnosticLoading ? 'wait' : 'pointer',
                  fontSize: '0.82rem',
                  fontWeight: 600 }}
              >
                {diagnosticLoading ? 'Scanning...' : '🩺 Run Scan'}
              </button>
            </div>

            {/* Diagnostic Scan Report Card */}
            {diagnosticResult && (
              <div style={{ background: 'rgba(0,0,0,0.3)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', padding: '1rem', marginTop: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '1rem' }}>{diagnosticResult.integrityScore === 100 ? '✅' : '⚠️'}</span>
                    <span style={{ fontWeight: 700, fontSize: '0.95rem', color: diagnosticResult.integrityScore === 100 ? 'var(--mm-success)' : 'var(--mm-warning)' }}>
                      {diagnosticResult.integrityScore}% Health Score
                    </span>
                  </div>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    Scanned {diagnosticResult.totalScanned} items at {diagnosticResult.scannedAt}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem', marginBottom: '0.75rem' }}>
                  <div style={{ padding: '0.5rem 0.75rem', background: 'rgba(255,255,255,0.02)', borderRadius: 6, fontSize: '0.75rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Duplicates: </span>
                    <strong style={{ color: diagnosticResult.duplicates.length > 0 ? 'var(--mm-danger)' : 'var(--mm-success)' }}>
                      {diagnosticResult.duplicates.length}
                    </strong>
                  </div>
                  <div style={{ padding: '0.5rem 0.75rem', background: 'rgba(255,255,255,0.02)', borderRadius: 6, fontSize: '0.75rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Orphaned: </span>
                    <strong style={{ color: diagnosticResult.orphaned.length > 0 ? 'var(--mm-warning)' : 'var(--mm-success)' }}>
                      {diagnosticResult.orphaned.length}
                    </strong>
                  </div>
                  <div style={{ padding: '0.5rem 0.75rem', background: 'rgba(255,255,255,0.02)', borderRadius: 6, fontSize: '0.75rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Budget Errors: </span>
                    <strong style={{ color: diagnosticResult.invalidBudgets.length > 0 ? 'var(--mm-danger)' : 'var(--mm-success)' }}>
                      {diagnosticResult.invalidBudgets.length}
                    </strong>
                  </div>
                </div>

                {diagnosticResult.duplicates.length > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={autoRepairDatabase}
                      style={{
                        padding: '0.4rem 0.85rem',
                        borderRadius: 8,
                        background: 'linear-gradient(135deg, #4ade80, #22c55e)',
                        border: 'none',
                        color: 'var(--bg-void)',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem'
                      }}
                    >
                      <Wrench size={13} /> Auto-Repair Anomalies
                    </button>
                  </div>
                )}
              </div>
            )}
          </motion.div>

          <AccountDataRightsPanel />

          {/* DATA STATISTICS */}
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Closed months</summary><div className="quiet-section-content">
            <ClosedMonthsPanel />
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>{t('diag.title')}</summary><div className="quiet-section-content">
            <DiagnosticsPanel />
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>{t('fb.title')}</summary><div className="quiet-section-content">
            <FeedbackPanel />
          </div></details>
          <details className="quiet-section settings-disclosure"><summary>Data statistics</summary><div className="quiet-section-content">
          {dataStats && (
            <motion.div initial={{ opacity:0, y:8 }} animate={{ opacity:1, y:0 }}
              style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(130px, 1fr))', gap:'0.625rem', marginBottom:'1.5rem' }}>
              {[
                { label:'Transactions', val:dataStats.transactions, color:'#4ade80' },
                { label:'Accounts', val:dataStats.accounts, color:'#00f5ff' },
                { label:'Goals', val:dataStats.goals, color:'#a855f7' },
                { label:'Budgets', val:dataStats.budgets, color:'#fbbf24' },
                { label:'Loans', val:dataStats.loans, color:'#f87171' },
                { label:'Bills', val:dataStats.bills, color:'#818cf8' },
                { label:'Investments', val:dataStats.investments, color:'#2dd4bf' },
                { label:'Data Since', val: dataStats.oldestTx ? dataStats.oldestTx.substring(0,7) : '—', color:'#888', isText:true },
              ].map(s => (
                <div key={s.label} style={{ padding:'0.75rem', background:'rgba(255,255,255,0.02)', border:'1px solid rgba(255,255,255,0.06)', borderRadius:10, textAlign:'center' }}>
                  <div style={{ fontWeight:700, fontSize: s.isText ? '0.95rem' : '1.4rem', color:s.color, marginBottom:'0.2rem' }}>{s.val}</div>
                  <div style={{ fontSize:'0.65rem', color:'var(--text-muted)', letterSpacing:'1px' }}>{s.label.toUpperCase()}</div>
                </div>
              ))}
            </motion.div>
          )}

          {/* ABOUT */}
          </div></details>
          <SectionHeader label="ABOUT" />
          <SettingsRow icon={Info} label="Vault Manager" description={`Private personal finance · version ${RELEASE.version}`} color="#06b6d4">
            <span style={{ fontSize: '0.7rem', color: 'var(--mm-text-3)' }}>v{RELEASE.version}</span>
          </SettingsRow>

          {/* LOGOUT */}
          <button
            onClick={handleLogout}
            className="btn btn-danger"
            style={{ marginTop: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', width: 'fit-content' }}
          >
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </div>

      <Modal isOpen={showImportConfirm} onClose={() => setShowImportConfirm(false)} title="Backup restore preview">
        {importPreview?.error ? <p role="alert">{importPreview.error}. No records were written.</p> : <>
          <p>Existing records stay in place. Completed records from this exact backup are skipped. A different export creates a separate copy.</p>
          {importPreview?.usesLegacy && <p>Resuming an import created by an earlier app version.</p>}
          <table style={{width:'100%'}}><thead><tr><th>Collection</th><th>Total</th><th>Already imported</th><th>To import</th></tr></thead><tbody>
            {importPreview?.counts.map(row => <tr key={row.section}><td>{row.section}</td><td>{row.total}</td><td>{row.completed}</td><td>{row.total-row.completed}</td></tr>)}
          </tbody></table>
          <p role="status">{importPreview?.conflicts || 0} incomplete linked groups. References validated before writing.</p>
          {!!importPreview?.conflicts && <p role="alert">Restore is blocked because part of a linked group is missing. Review the existing import.</p>}
        </>}
        <div style={{display:'flex',gap:12,marginTop:20}}><button className="btn btn-secondary" onClick={() => setShowImportConfirm(false)}>Cancel</button><button className="btn btn-primary" disabled={!importData || !!importPreview?.error || !!importPreview?.conflicts} onClick={executeImport}>Import backup</button></div>
      </Modal>

      
      {/* Category Setup Modal */}
      <AnimatePresence>
        {showCategoryModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}
            onClick={e => e.target === e.currentTarget && setShowCategoryModal(false)}
          >
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }}
              style={{ background: 'var(--bg-surface)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 20, padding: '1.75rem', width: '100%', maxWidth: 380, boxShadow: '0 24px 60px rgba(0,0,0,0.6)' }}
            >
              <h3 style={{ color: 'var(--text-primary)', marginBottom: '1.5rem', textAlign: 'center' }}>
                {editingCategory !== null ? 'Edit Category' : 'New Category'}
              </h3>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <label style={{ display:'block', fontSize:'0.8rem', color:'var(--mm-text-2)', marginBottom:'0.3rem' }}>Emoji</label>
                  <input type="text" value={catForm.emoji} onChange={e=>setCatForm({...catForm, emoji: e.target.value})} style={{ width:'100%', padding:'0.6rem', borderRadius:8, background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.1)', color:'#fff' }} maxLength={2} />
                </div>
                <div>
                  <label style={{ display:'block', fontSize:'0.8rem', color:'var(--mm-text-2)', marginBottom:'0.3rem' }}>Name</label>
                  <input type="text" value={catForm.name} onChange={e=>setCatForm({...catForm, name: e.target.value})} style={{ width:'100%', padding:'0.6rem', borderRadius:8, background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.1)', color:'#fff' }} />
                </div>
                <div>
                  <label style={{ display:'block', fontSize:'0.8rem', color:'var(--mm-text-2)', marginBottom:'0.3rem' }}>Color</label>
                  <div style={{ display:'flex', gap:'0.4rem', flexWrap:'wrap' }}>
                    {COLORS.map(c => (
                      <button key={c} onClick={() => setCatForm({...catForm, color: c})}
                        style={{ width: 32, height: 32, borderRadius: '50%', background: c, border: catForm.color === c ? '3px solid #fff' : 'none', cursor: 'pointer' }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ display:'flex', gap:'0.75rem', justifyContent:'flex-end' }}>
                <button onClick={() => setShowCategoryModal(false)} style={{ flex: 1, minHeight: 42, padding:'0.65rem 1rem', background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.1)', color:'var(--text-primary)', borderRadius:10, cursor:'pointer', fontWeight: 600 }}>Cancel</button>
                <button onClick={handleSaveCategory} style={{ flex: 1, minHeight: 42, padding:'0.65rem 1rem', background:'linear-gradient(135deg, #4ade80, #22c55e)', border:'none', color:'var(--bg-void)', borderRadius:10, cursor:'pointer', fontWeight:700 }}>Save</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PIN Setup Modal */}
      <AnimatePresence>
        {showPinSetup && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}
            onClick={e => e.target === e.currentTarget && setShowPinSetup(false)}
          >
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }}
              style={{ background: 'var(--bg-surface)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 20, padding: '2rem 1.5rem', width: '100%', maxWidth: 360, textAlign: 'center', boxShadow: '0 24px 60px rgba(0,0,0,0.6)' }}
            >
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'linear-gradient(135deg,rgba(167,139,250,0.2),rgba(129,140,248,0.2))', border: '1px solid rgba(167,139,250,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.5rem' }}>
                <Key size={24} style={{ color: '#a78bfa' }} />
              </div>
              <h3 style={{ color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
                {pinStep === 'enter' ? 'Create PIN' : 'Confirm PIN'}
              </h3>
              <p style={{ color: 'var(--mm-text-3)', fontSize: '0.82rem', marginBottom: '2rem' }}>
                {pinStep === 'enter' ? 'Enter a 4-digit PIN' : 'Re-enter to confirm'}
              </p>

              {/* PIN dots */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', marginBottom: '2rem' }}>
                {[0,1,2,3].map(i => (
                  <motion.div key={i}
                    animate={{ scale: i < pinInput.length ? 1.15 : 1 }}
                    style={{ width: 16, height: 16, borderRadius: '50%', background: i < pinInput.length ? '#a78bfa' : 'rgba(255,255,255,0.1)', border: '2px solid', borderColor: i < pinInput.length ? '#a78bfa' : 'rgba(255,255,255,0.15)', boxShadow: i < pinInput.length ? '0 0 10px rgba(167,139,250,0.6)' : 'none', transition: 'all 0.15s' }}
                  />
                ))}
              </div>

              {pinError && <p style={{ color: 'var(--mm-danger)', fontSize: '0.8rem', marginBottom: '1rem' }}>{pinError}</p>}

              {/* Keypad */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                {DIGITS.map((d, i) => (
                  <button key={i} onClick={() => d === '⌫' ? handlePinDelete() : d ? handlePinDigit(d) : null}
                    style={{ height: 60, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', background: d ? 'rgba(255,255,255,0.04)' : 'transparent', color: d === '⌫' ? 'var(--mm-danger)' : '#f0f0f5', fontSize: '1.2rem', cursor: d ? 'pointer' : 'default', transition: 'all 0.1s' }}
                    onMouseDown={e => e.currentTarget.style.background = 'rgba(167,139,250,0.15)'}
                    onMouseUp={e => e.currentTarget.style.background = d ? 'rgba(255,255,255,0.04)' : 'transparent'}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <button onClick={() => setShowPinSetup(false)} style={{ marginTop: '1.5rem', background: 'none', border: 'none', color: 'var(--mm-text-3)', cursor: 'pointer', fontSize: '0.85rem' }}>Cancel</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </PageWrapper>
  );
};

export default Settings;