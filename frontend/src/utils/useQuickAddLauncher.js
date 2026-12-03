import { useCallback, useEffect, useState } from 'react';
import { parseQuickAddLink } from './quickAddLink';
import { isNativeApp } from './pwaInstall';

// The Android launch link stays readable for the life of the app process, so a
// page reload (sign-out, update) would see it again. Remember the one we used.
const HANDLED_KEY = 'vm_launch_link_handled';

/**
 * Opens and closes Quick Add, including from home-screen shortcuts:
 * web (?action=quick-add&type=income) and the Android app's long-press
 * shortcuts (vaultmanager://quick-add?type=income). A shortcut link waits
 * until `ready` (signed in and PIN-unlocked) before it opens Quick Add.
 *
 * @param {boolean} ready
 */
export function useQuickAddLauncher(ready) {
  // One state object, so "open" and "type" always change together.
  const [state, setState] = useState({ open: false, type: 'Expense' });
  const [pending, setPending] = useState(() => {
    const link = parseQuickAddLink(window.location.href);
    return link.open ? link : null;
  });

  useEffect(() => {
    if (!isNativeApp()) return;
    let handle;
    let cancelled = false;
    const take = (url) => {
      const link = parseQuickAddLink(url);
      if (!cancelled && link.open) setPending(link);
    };
    import('@capacitor/app').then(async ({ App: NativeApp }) => {
      if (cancelled) return;
      handle = await NativeApp.addListener('appUrlOpen', ({ url }) => take(url));
      const launch = await NativeApp.getLaunchUrl().catch(() => null);
      let handled = null;
      try { handled = sessionStorage.getItem(HANDLED_KEY); } catch { /* storage unavailable */ }
      if (launch?.url && launch.url !== handled) {
        try { sessionStorage.setItem(HANDLED_KEY, launch.url); } catch { /* storage unavailable */ }
        take(launch.url);
      }
    }).catch(() => {});
    return () => { cancelled = true; handle?.remove(); };
  }, []);

  useEffect(() => {
    if (!pending || !ready) return;
    setState({ open: true, type: pending.type });
    setPending(null);
    if (parseQuickAddLink(window.location.href).open) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [pending, ready]);

  // Every other way of opening Quick Add starts on Expense.
  const openQuickAdd = useCallback((type = 'Expense') => setState({ open: true, type }), []);
  const closeQuickAdd = useCallback(() => setState((s) => ({ ...s, open: false })), []);

  return { quickAddOpen: state.open, quickAddType: state.type, openQuickAdd, closeQuickAdd };
}
