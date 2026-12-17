import { useEffect, useState } from 'react';
import { Pause } from 'lucide-react';
import Modal from '../../components/Modal';
import { monthsAhead, formatResumeMonth, validResumeMonth, isRulePausedNow } from '../../utils/recurringDue';

// Recurring → Pause: pause a reminder until a chosen month (it resumes on its
// own) or until the user resumes it. Months before the resume month are
// skipped: no reminders, no alerts, nothing counted as due.
const QUICK = [1, 2, 3, 6];

export default function PauseReminderModal({ rule, onClose, onConfirm }) {
  const [custom, setCustom] = useState('');
  const [saving, setSaving] = useState(false);
  const minMonth = monthsAhead(1);

  useEffect(() => { if (rule) { setCustom(''); setSaving(false); } }, [rule]);

  const pick = async (resumeMonth) => {
    if (saving) return;
    setSaving(true);
    try {
      await onConfirm(rule, resumeMonth);
    } finally {
      setSaving(false);
    }
  };

  const customValid = validResumeMonth(custom) && custom >= minMonth;
  const name = rule?.name || rule?.category || 'reminder';

  return (
    <Modal isOpen={!!rule} onClose={onClose} title={`${isRulePausedNow(rule) ? 'Change pause' : 'Pause'}: ${name}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Skip this reminder for a while. Skipped months are not shown as due and send no alerts.
          It starts again on its own in the month you pick.
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem' }}>
          {QUICK.map(n => {
            const ym = monthsAhead(n);
            return (
              <button key={n} type="button" className="btn btn-secondary" disabled={saving} onClick={() => pick(ym)}>
                Resume {formatResumeMonth(ym)}
              </button>
            );
          })}
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          Or pick the month it should resume
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="month"
              min={minMonth}
              value={custom}
              onChange={e => setCustom(e.target.value)}
              aria-label="Resume month"
              style={{ flex: 1 }}
            />
            <button type="button" className="btn btn-primary" disabled={!customValid || saving} onClick={() => pick(custom)}>
              Pause
            </button>
          </div>
        </label>

        <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => pick(null)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
          <Pause size={14} /> Pause until I resume it
        </button>
      </div>
    </Modal>
  );
}
