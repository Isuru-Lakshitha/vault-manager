import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchBills, fetchRecurringTransactions } from '../utils/api';
import { auth } from '../utils/firebaseApp';
import {
  syncNativeReminders, refreshNativePermission, takePendingRoute, remindersEnabled,
  REMINDERS_CHANGED, OPEN_ROUTE,
} from '../utils/nativeReminders';

/*
 * Android app only (mounted by App.jsx when native). Keeps the phone's
 * scheduled bill and recurring-payment reminders in step with the data:
 * on start, when bills or recurring rules change, when the Settings toggle
 * changes and when the app comes back to the front. Also opens the page a
 * tapped notification points to.
 */
export default function NativeReminders() {
  const navigate = useNavigate();
  // navigate changes on every page change; keep the effect from re-running.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => {
    let timer = null;
    let alive = true;

    const sync = async () => {
      try {
        await refreshNativePermission();
        // Reminders off: an empty plan clears them; no need to fetch.
        if (!remindersEnabled()) { if (alive) await syncNativeReminders({ bills: [], rules: [] }); return; }
        const uid = auth.currentUser?.uid;
        if (!uid) return;
        const [bills, rules] = await Promise.all([fetchBills(), fetchRecurringTransactions()]);
        if (alive) await syncNativeReminders({ bills, rules, isCurrent: () => auth.currentUser?.uid === uid });
      } catch { /* offline or signed out: try again on the next change */ }
    };
    // Several changes arrive together (live snapshots): sync once after them.
    const soon = () => { clearTimeout(timer); timer = setTimeout(sync, 1500); };
    const onData = (e) => {
      const key = e?.detail?.key;
      // No key = everything changed (pull-to-refresh, import, demo data).
      if (!key || key === 'bills' || key === 'recurring') soon();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') soon(); };

    const openPending = () => {
      const route = takePendingRoute();
      if (route) navigateRef.current(route);
    };

    sync();
    openPending();
    window.addEventListener('vm:data-changed', onData);
    window.addEventListener(REMINDERS_CHANGED, soon);
    window.addEventListener(OPEN_ROUTE, openPending);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('vm:data-changed', onData);
      window.removeEventListener(REMINDERS_CHANGED, soon);
      window.removeEventListener(OPEN_ROUTE, openPending);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return null;
}
