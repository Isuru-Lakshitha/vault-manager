import { useEffect, useState } from 'react';
import { Sparkles, Download } from 'lucide-react';
import Modal from './Modal';
import { checkForUpdate, snoozeUpdate, openStore, whatsNewToShow, markWhatsNewSeen } from '../utils/appUpdate';

// One card at a time:
//  - Android app with a newer Play release: "Update available" + what improved.
//  - Right after an update (web or Android): "What's new" once.
export default function UpdatePrompt() {
  const [update, setUpdate] = useState(null);
  const [news, setNews] = useState(null);

  useEffect(() => {
    let live = true;
    const fresh = whatsNewToShow();
    if (fresh) setNews(fresh);
    const check = () => checkForUpdate().then(u => { if (live && u) setUpdate(u); });
    check();
    // Coming back to the app later: check again (Play releases roll out over hours).
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { live = false; document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  if (update) {
    const later = () => { snoozeUpdate(update.versionCode); setUpdate(null); };
    return (
      <Modal isOpen onClose={later} title="Update available">
        <div className="update-card">
          <p className="update-lead">
            <Download size={16} aria-hidden="true" /> Vault Manager {update.versionName || 'update'} is ready on Google Play.
          </p>
          {update.notes.length > 0 && (
            <>
              <p className="update-sub">What's improved:</p>
              <ul className="update-list">{update.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            </>
          )}
          <div className="update-actions">
            <button type="button" className="btn btn-secondary" onClick={later}>Later</button>
            <button type="button" className="btn btn-primary" onClick={() => { openStore(); later(); }}>Update now</button>
          </div>
        </div>
      </Modal>
    );
  }

  if (news) {
    const close = () => { markWhatsNewSeen(); setNews(null); };
    return (
      <Modal isOpen onClose={close} title={`What's new in ${news.version}`}>
        <div className="update-card">
          <p className="update-lead"><Sparkles size={16} aria-hidden="true" /> Thanks for updating. Here's what got better:</p>
          <ul className="update-list">{news.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          <div className="update-actions">
            <button type="button" className="btn btn-primary" onClick={close}>Got it</button>
          </div>
        </div>
      </Modal>
    );
  }
  return null;
}
