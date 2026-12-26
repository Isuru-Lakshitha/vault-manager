import { Component, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { stackCounts } from '../../three/stackCounts';
import { deviceAllows3d, useDeferred3d } from '../../three/useDeferred3d';
import layout from '../../assets/vault/layout.json';
import body from '../../assets/vault/body.webp';
import doorClosed from '../../assets/vault/doorClosed.webp';
import doorOpen from '../../assets/vault/doorOpen.webp';
import coinGreen from '../../assets/vault/coinGreen.webp';
import coinRed from '../../assets/vault/coinRed.webp';

// Three.js version (own chunk): wide, capable screens only, once the page is idle.
const DashboardVaultScene = lazy(() => import('../../three/DashboardVaultScene'));

// How long the picture waits, shut, for the live version before opening itself.
const LIVE_WAIT_MS = 5000;
const FADE_MS = 400; // the picture's fade-out in dashboard.css, plus a little
const OPENING_MS = 2200; // the picture's whole opening animation
let openedThisVisit = false; // the opening plays once, not on every return to the Dashboard

const place = (name, dx = 0, dy = 0) => {
  const [left, top, width, height] = layout.boxes[name];
  return { left: `${left + dx}%`, top: `${top + dy}%`, width: `${width}%`, height: `${height}%` };
};

// The 3D is decoration: if its chunk fails to load, the picture simply stays.
class KeepPicture extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

/*
 * Net-worth card visual: a safe that opens to show assets (green) and debt
 * (red) as coins, split by share. Decorative; the card has the exact figures.
 */
export default function NetWorthVault({ assets = 0, debt = 0 }) {
  const counts = stackCounts(assets, debt);
  const empty = counts.a + counts.d === 0; // nothing to show yet: the safe stays shut
  const both = counts.a > 0 && counts.d > 0;
  const live = useDeferred3d() && !empty;
  const [painted, setPainted] = useState(false);
  const [status, setStatus] = useState('loading');
  const [settled, setSettled] = useState(openedThisVisit);
  const [open, setOpen] = useState(() => openedThisVisit || !deviceAllows3d());

  // Numbers first: the picture is added only after the card has been painted.
  // Its space is reserved in CSS, so nothing moves.
  useEffect(() => {
    let id = 0;
    const raf = requestAnimationFrame(() => { id = setTimeout(() => setPainted(true), 0); });
    return () => { cancelAnimationFrame(raf); clearTimeout(id); };
  }, []);
  useEffect(() => {
    if (open || empty || status === 'ready') return undefined;
    const id = setTimeout(() => setOpen(true), LIVE_WAIT_MS);
    return () => clearTimeout(id);
  }, [open, empty, status]);
  // Once the live version has fully covered the picture (not before, or an open
  // door would show through), or the picture has finished opening, keep the
  // picture open without animating: later balance changes just appear.
  useEffect(() => {
    if (settled || empty || (status !== 'ready' && !open)) return undefined;
    const id = setTimeout(() => { setOpen(true); setSettled(true); }, status === 'ready' ? FADE_MS : OPENING_MS);
    return () => clearTimeout(id);
  }, [status, open, settled, empty]);
  useEffect(() => { if (open && !empty) openedThisVisit = true; }, [open, empty]);

  const wasOpened = useCallback(() => openedThisVisit, []);
  const markOpened = useCallback(() => { openedThisVisit = true; }, []);
  const onStatus = useCallback((next) => {
    setStatus(next);
    if (next === 'unsupported') setOpen(true);
  }, []);
  const onFail = useCallback(() => onStatus('unsupported'), [onStatus]);

  const coin = (name, src, i) => (
    <img key={`${name}${i}`} className="dash-vault-coin" src={src} alt="" draggable="false"
      style={{ ...place(name, both ? 0 : layout.centreShift * (name === 'coinGreen' ? 1 : -1), -i * layout.coinStep), '--i': i }} />
  );
  const state = empty ? '' : `${open ? ' is-open' : ''}${settled ? ' is-settled' : ''}`;
  return (
    <div className={`dash-vault${state}`} data-status={live ? status : 'picture'} aria-hidden="true">
      {painted && (
        <div className="dash-vault-picture">
          <img src={body} alt="" draggable="false" style={place('body')} />
          {Array.from({ length: counts.a }, (_, i) => coin('coinGreen', coinGreen, i))}
          {Array.from({ length: counts.d }, (_, i) => coin('coinRed', coinRed, i))}
          <img className="dash-vault-door is-closed" src={doorClosed} alt="" draggable="false" style={place('doorClosed')} />
          <img className="dash-vault-door is-open" src={doorOpen} alt="" draggable="false" style={place('doorOpen')} />
        </div>
      )}
      {live && (
        <KeepPicture onFail={onFail}>
          <Suspense fallback={null}>
            <DashboardVaultScene counts={counts} opened={wasOpened} onOpened={markOpened} onStatus={onStatus} />
          </Suspense>
        </KeepPicture>
      )}
    </div>
  );
}
