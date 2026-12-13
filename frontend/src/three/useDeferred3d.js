import { useEffect, useState } from 'react';

/*
 * Whether to show a decorative 3D scene yet. Only on wide screens, once the
 * browser is idle (so the page's text and buttons always paint first), and
 * not on Data Saver or a slow connection, where the download isn't worth it.
 * useThreeScene also skips WebGL that runs in software.
 */
export function useDeferred3d(minWidth = 961) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!window.matchMedia(`(min-width: ${minWidth}px)`).matches) return undefined;
    const net = navigator.connection;
    if (net?.saveData || /2g|3g/.test(net?.effectiveType || '')) return undefined;
    const go = () => setShow(true);
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(go, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(go, 1200);
    return () => clearTimeout(id);
  }, [minWidth]);
  return show;
}
