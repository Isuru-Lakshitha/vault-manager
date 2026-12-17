// Pausing a recurring reminder.
// `paused: true` pauses it. An optional `resume_month` ('YYYY-MM') makes the
// pause temporary: the rule skips every month before that one and is active
// again from it, without any write when the time comes. Monthly reminders are
// tracked per month, so a month-based pause means "this month was skipped"
// reads the same in every screen, alert and phone reminder.
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const validResumeMonth = (v) => (typeof v === 'string' && MONTH_RE.test(v) ? v : null);

/** Is the rule paused for the month `monthKey` ('YYYY-MM')? */
export const isRulePausedInMonth = (rule, monthKey) => {
  if (!rule || !rule.paused) return false;
  const resume = validResumeMonth(rule.resume_month);
  return !resume || String(monthKey) < resume;
};

const localMonth = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

/** Is the rule paused right now (this local month)? */
export const isRulePausedNow = (rule, now = new Date()) => isRulePausedInMonth(rule, localMonth(now));

/** Resume month that is still ahead of `now`, or null (indefinite or already over). */
export const activeResumeMonth = (rule, now = new Date()) => {
  const resume = rule?.paused ? validResumeMonth(rule.resume_month) : null;
  return resume && resume > localMonth(now) ? resume : null;
};

/** Rules whose timed pause ends in `monthKey` (they are back that month). */
export const rulesBackInMonth = (rules, monthKey) =>
  (rules || []).filter(r => r && r.paused && validResumeMonth(r.resume_month) === monthKey);

/** 'YYYY-MM' that is `n` months after `now`'s month. */
export const monthsAhead = (n, now = new Date()) => localMonth(new Date(now.getFullYear(), now.getMonth() + n, 1));

/** "Jan 2027" for 'YYYY-MM'. */
export const formatResumeMonth = (ym) => {
  const v = validResumeMonth(ym);
  if (!v) return '';
  const [y, m] = v.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
};

// Rules that are due to be posted on `today` (YYYY-MM-DD). Only monthly rules are
// tracked per month, so weekly and yearly rules are left for the user to pay.
// A fixed-day rule is due only once its day (clamped to the month's last day)
// has arrived, so money is never posted before it actually moves.
export const pendingRecurringRules = (rules, today) => {
  const currentMonth = today.substring(0, 7);
  const [y, m, d] = today.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  return (rules || []).filter(r => {
    if (isRulePausedInMonth(r, currentMonth) || r.last_applied_month === currentMonth) return false;
    if ((r.payment_history || []).some(h => h.month === currentMonth && !h.marked_only)) return false;
    if (r.frequency && r.frequency !== 'Monthly') return false;
    const dom = parseInt(r.day_of_month, 10);
    return !dom || Math.min(dom, daysInMonth) <= d;
  });
};
