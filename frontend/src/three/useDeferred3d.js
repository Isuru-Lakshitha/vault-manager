import { useEffect, useState } from 'react';
import { allow3d } from './allow3d';
import { isLiteEffects } from '../utils/perfMode';

/** Can this browser have live 3D at all? (See allow3d for the rules.) */
export function deviceAllows3d(minWidth = 961) {
  if (typeof window === 'undefined') return false;
  return allow3d({
    wide: window.matchMedia(`(min-width: ${minWidth}px)`).matches,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    connection: navigator.connection,
    deviceMemory: navigator.deviceMemory,
    cores: navigator.hardwareConcurrency,
    native: isLiteEffects(),
  });
}

/*
 * Whether to show a decorative 3D scene yet: only where deviceAllows3d, and
 * once the browser is idle, so the page's text and buttons always paint first.
 * useThreeScene also skips WebGL that runs in software.
 */
export function useDeferred3d(minWidth = 961) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!deviceAllows3d(minWidth)) return undefined;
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
