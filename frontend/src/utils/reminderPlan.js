// Works out which bill and recurring-payment reminders the Android app should
// have scheduled on the phone. Pure logic (no Capacitor, no window) so it can
// be unit-tested; utils/nativeReminders.js hands the result to the plugin.
//
// Rules:
//  - Times are local phone time at REMINDER_HOUR (9:00).
//  - Each unpaid bill gets "due tomorrow" and "due today" reminders for its
//    next due date. Monthly fixed-day recurring rules get the same for their
//    next date, unless already posted or paid this month.
//  - Times already in the past are dropped (the plugin would fire them now).
//  - Only the next WINDOW_DAYS days, at most MAX_REMINDERS, soonest first:
//    the app re-plans every time it opens or the data changes.
//  - Amounts are left out on purpose: notifications show on the lock screen.

import { validResumeMonth } from './recurringDue.js';

export const REMINDER_HOUR = 9;
export const WINDOW_DAYS = 45;
export const MAX_REMINDERS = 50;

const DAY_MS = 24 * 60 * 60 * 1000;

// "YYYY-MM-DD" -> [y, m, d], or null when it isn't a real calendar date.
const parseYMD = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const check = new Date(y, m - 1, d);
  if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) return null;
  return [y, m, d];
};

const localAt = (y, m, d, dayOffset = 0) => new Date(y, m - 1, d + dayOffset, REMINDER_HOUR, 0, 0, 0);

const pad = (n) => String(n).padStart(2, '0');

// Stable positive 31-bit id from a string key (FNV-1a). Android needs an int.
export const reminderId = (key) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 2147483646 + 1; // 1 .. 2^31-1
};

const cleanName = (s, fallback) => {
  const name = typeof s === 'string' ? s.trim() : '';
  return (name || fallback).slice(0, 60);
};

// Two reminders for one due date: the day before and the day itself.
const remindersFor = ({ key, name, dueYMD, route, verb }) => {
  const [y, m, d] = dueYMD;
  const due = `${y}-${pad(m)}-${pad(d)}`;
  return [
    { at: localAt(y, m, d, -1), when: 'tomorrow', key: `${key}:${due}:-1` },
    { at: localAt(y, m, d, 0), when: 'today', key: `${key}:${due}:0` },
  ].map((r) => ({
    key: r.key,
    at: r.at,
    title: `${name} ${verb} ${r.when}`,
    body: r.when === 'today' ? 'Tap to review and mark it paid.' : 'Tap to review it in Vault Manager.',
    route,
  }));
};

// Next date a monthly fixed-day rule is due, as [y, m, d], or null.
// A rule paused until a later month (resume_month) is due in that month.
export const nextRuleDate = (rule, now) => {
  if (!rule) return null;
  const resume = rule.paused ? validResumeMonth(rule.resume_month) : null;
  if (rule.paused && !resume) return null;
  if (rule.frequency && rule.frequency !== 'Monthly') return null;
  if (rule.schedule_mode === 'flexible') return null;
  const dom = parseInt(rule.day_of_month, 10);
  if (!dom || dom < 1 || dom > 31) return null;
  const clamp = (y, m) => Math.min(dom, new Date(y, m, 0).getDate());
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  const thisMonth = `${y}-${pad(m)}`;
  const doneThisMonth = rule.last_applied_month === thisMonth
    || (rule.payment_history || []).some((h) => h && h.month === thisMonth && !h.marked_only);
  const next = () => { m += 1; if (m > 12) { m = 1; y += 1; } };
  // Already handled this month, or its day has passed: next month.
  if (doneThisMonth || clamp(y, m) < now.getDate()) next();
  // Paid ahead (marked for a later month): skip past that month too.
  const applied = typeof rule.last_applied_month === 'string' ? rule.last_applied_month : '';
  for (let i = 0; i < 24 && applied >= `${y}-${pad(m)}`; i++) next();
  // Temporarily paused: skip the months before it resumes.
  for (let i = 0; i < 1200 && resume && `${y}-${pad(m)}` < resume; i++) next();
  return [y, m, clamp(y, m)];
};

/**
 * @param {{ bills?: any[], rules?: any[], now?: Date }} input
 * @returns {{ id: number, key: string, at: Date, title: string, body: string, route: string }[]}
 */
export function planReminders({ bills = [], rules = [], now = new Date() } = {}) {
  const all = [];
  for (const bill of bills || []) {
    if (!bill || bill.paid || bill.id == null) continue;
    const due = parseYMD(bill.due_date);
    if (!due) continue;
    all.push(...remindersFor({ key: `bill:${bill.id}`, name: cleanName(bill.name, 'Bill'), dueYMD: due, route: '/bills', verb: 'is due' }));
  }
  for (const rule of rules || []) {
    if (!rule || rule.id == null) continue;
    const due = nextRuleDate(rule, now);
    if (!due) continue;
    const income = rule.type === 'Income';
    all.push(...remindersFor({
      key: `rule:${rule.id}`,
      name: cleanName(rule.name || rule.category, income ? 'Income' : 'Payment'),
      dueYMD: due,
      route: '/recurring',
      verb: income ? 'is expected' : 'is due',
    }));
  }

  const end = now.getTime() + WINDOW_DAYS * DAY_MS;
  const seen = new Set();
  const usedIds = new Set();
  const out = [];
  for (const r of all
    .filter((r) => r.at.getTime() > now.getTime() && r.at.getTime() <= end)
    .sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))) {
    if (seen.has(r.key)) continue; // same bill listed twice
    seen.add(r.key);
    let id = reminderId(r.key);
    while (usedIds.has(id)) id = id % 2147483646 + 1; // rare hash clash
    usedIds.add(id);
    out.push({ id, ...r });
    if (out.length >= MAX_REMINDERS) break;
  }
  return out;
}

/**
 * Compare what the phone already has pending with the new plan.
 * A pending reminder whose time or text changed is replaced.
 * @param {{ id: number, title?: string, body?: string, extra?: { at?: number }, schedule?: { at?: string | Date } }[]} pending
 * @param {ReturnType<typeof planReminders>} planned
 */
export function diffReminders(pending = [], planned = []) {
  const want = new Map(planned.map((p) => [p.id, p]));
  const have = new Map((pending || []).map((p) => [p.id, p]));
  const same = (p, q) => {
    // extra.at is the planned time in ms, set by nativeReminders; Android's
    // own schedule.at comes back in a date format that may not parse.
    const at = Number(p?.extra?.at) || (p?.schedule?.at ? new Date(p.schedule.at).getTime() : NaN);
    return at === q.at.getTime() && p.title === q.title && p.body === q.body;
  };
  const cancel = [...have.keys()].filter((id) => !want.has(id) || !same(have.get(id), want.get(id)));
  const schedule = planned.filter((q) => !have.has(q.id) || !same(have.get(q.id), q));
  return { cancel, schedule };
}
