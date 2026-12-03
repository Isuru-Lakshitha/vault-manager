import { useState } from 'react';
import toast from 'react-hot-toast';
import { Send } from 'lucide-react';
import { Button } from './ui';
import { useT } from '../i18n';
import { FEEDBACK_MAX, sendFeedback } from '../utils/feedbackService';

/*
 * Settings → Send feedback. For Play closed-testing testers: a short note
 * saved privately with their account (users/{uid}/feedback), read by the
 * developer in the Firebase console.
 */
export default function FeedbackPanel() {
  const t = useT();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const empty = !text.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (empty || sending) return;
    setSending(true);
    try {
      const result = await sendFeedback(text);
      setText('');
      toast.success(t(result === 'queued' ? 'fb.queued' : 'fb.sent'));
    } catch {
      toast.error(t('fb.failed'));
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="diag" onSubmit={submit}>
      <label htmlFor="feedback-text" style={{ fontSize: '0.85rem', fontWeight: 600 }}>{t('fb.label')}</label>
      <textarea
        id="feedback-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={FEEDBACK_MAX}
        rows={4}
        placeholder={t('fb.placeholder')}
        style={{ width: '100%', resize: 'vertical', minHeight: 96 }}
      />
      <div className="diag-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="diag-note" aria-live="polite">{text.length}/{FEEDBACK_MAX}</span>
        <Button type="submit" size="sm" variant="primary" icon={Send} loading={sending} disabled={empty}
          style={empty ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}>
          {sending ? t('fb.sending') : t('fb.send')}
        </Button>
      </div>
      <p className="diag-note">{t('fb.note')}</p>
    </form>
  );
}
