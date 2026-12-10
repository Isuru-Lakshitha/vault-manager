import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ADSENSE_CLIENT, ADSENSE_SLOT, adsAllowedHere, loadAdSense } from '../utils/ads';
import './adBanner.css';

/*
 * One small AdSense banner at the bottom of a page (website only).
 * Fixed size, so nothing on the page jumps when the ad arrives. If Google has
 * no ad to show, the script is blocked or the user is offline, the box hides.
 * No ad while the address carries the user's own text (?q=..., see utils/ads.js).
 */
const AdBanner = () => {
  const insRef = useRef(null);
  const { search, hash } = useLocation();
  const [failed, setFailed] = useState(false);
  const allowed = adsAllowedHere({ search, hash });

  useEffect(() => {
    if (!allowed) return undefined;
    let cancelled = false;
    loadAdSense().then(() => {
      const ins = insRef.current;
      // Each <ins> may be filled only once (React StrictMode runs effects twice).
      if (cancelled || !ins || ins.dataset.adsbygoogleStatus) return;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* ad errors never break the page */ }
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [allowed]);

  if (!allowed || failed) return null;
  return (
    <aside className="ad-banner" aria-label="Advertisement">
      <div className="ad-banner-label">Advertisement</div>
      <ins
        ref={insRef}
        className="adsbygoogle ad-banner-slot"
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={ADSENSE_SLOT}
      />
    </aside>
  );
};

export default AdBanner;
