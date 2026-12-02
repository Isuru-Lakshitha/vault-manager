import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planReminders, diffReminders, nextRuleDate, reminderId, MAX_REMINDERS, REMINDER_HOUR } from '../src/utils/reminderPlan.js';

// Local time, like the phone. 2026-12-02 08:00.
const NOW = new Date(2026, 11, 2, 8, 0, 0);
const at = (y, m, d, h = REMINDER_HOUR) => new Date(y, m - 1, d, h, 0, 0).getTime();

test('an unpaid bill gets "due tomorrow" and "due today" reminders at 9:00 local time', () => {
  const plan = planReminders({ bills: [{ id: 'b1', name: 'Rent', amount: 85000, due_date: '2026-12-05' }], now: NOW });
  assert.equal(plan.length, 2);
  assert.deepEqual(plan.map(p => p.at.getTime()), [at(2026, 12, 4), at(2026, 12, 5)]);
  assert.deepEqual(plan.map(p => p.title), ['Rent is due tomorrow', 'Rent is due today']);
  assert.ok(plan.every(p => p.route === '/bills'));
  // Amounts stay off the lock screen.
  assert.ok(plan.every(p => !`${p.title} ${p.body}`.includes('85')));
});

test('paid bills, bad dates and past times are skipped', () => {
  const plan = planReminders({
    bills: [
      { id: 'paid', name: 'Paid', due_date: '2026-12-10', paid: true },
      { id: 'bad', name: 'Bad', due_date: '2026-02-30' },
      { id: 'none', name: 'No date' },
      { id: 'past', name: 'Past', due_date: '2026-11-30' },
      // Due today: the "tomorrow" reminder (yesterday 9:00) is past, today's 9:00 is not.
      { id: 'today', name: 'Phone', due_date: '2026-12-02' },
    ],
    now: NOW,
  });
  assert.deepEqual(plan.map(p => p.title), ['Phone is due today']);
});

test('after 9:00 on the due day nothing is left to schedule for it', () => {
  const plan = planReminders({ bills: [{ id: 'x', name: 'Water', due_date: '2026-12-02' }], now: new Date(2026, 11, 2, 9, 0, 1) });
  assert.equal(plan.length, 0);
});

test('reminders beyond the 45-day window wait until a later re-plan', () => {
  const plan = planReminders({ bills: [{ id: 'far', name: 'Insurance', due_date: '2027-06-01' }], now: NOW });
  assert.equal(plan.length, 0);
});

test('de-duplicates a bill listed twice and keeps ids unique and stable', () => {
  const bill = { id: 'b1', name: 'Rent', due_date: '2026-12-05' };
  const a = planReminders({ bills: [bill, { ...bill }], now: NOW });
  const b = planReminders({ bills: [bill], now: NOW });
  assert.equal(a.length, 2);
  assert.deepEqual(a.map(p => p.id), b.map(p => p.id));
  assert.equal(new Set(a.map(p => p.id)).size, a.length);
});

test('ids are positive 32-bit ints and change when the due date changes', () => {
  for (const key of ['', 'bill:1:2026-12-05:0', 'rule:x'.repeat(200)]) {
    const id = reminderId(key);
    assert.ok(Number.isInteger(id) && id >= 1 && id <= 2147483647, `${key} -> ${id}`);
  }
  const [first] = planReminders({ bills: [{ id: 'b1', name: 'Rent', due_date: '2026-12-05' }], now: NOW });
  const [moved] = planReminders({ bills: [{ id: 'b1', name: 'Rent', due_date: '2026-12-06' }], now: NOW });
  assert.notEqual(first.id, moved.id);
});

test('caps the number of reminders and keeps the soonest', () => {
  const bills = Array.from({ length: 100 }, (_, i) => ({ id: `b${i}`, name: `Bill ${i}`, due_date: `2026-12-${String(10 + (i % 15)).padStart(2, '0')}` }));
  const plan = planReminders({ bills, now: NOW });
  assert.equal(plan.length, MAX_REMINDERS);
  for (let i = 1; i < plan.length; i++) assert.ok(plan[i - 1].at <= plan[i].at);
  assert.equal(plan[0].at.getTime(), at(2026, 12, 9));
});

test('monthly fixed-day rules: this month, next month once done, clamped to short months', () => {
  assert.deepEqual(nextRuleDate({ day_of_month: 10 }, NOW), [2026, 12, 10]);
  assert.deepEqual(nextRuleDate({ day_of_month: 10, last_applied_month: '2026-12' }, NOW), [2027, 1, 10]);
  assert.deepEqual(nextRuleDate({ day_of_month: 10, payment_history: [{ month: '2026-12' }] }, NOW), [2027, 1, 10]);
  // A "marked only" entry doesn't count as paid.
  assert.deepEqual(nextRuleDate({ day_of_month: 10, payment_history: [{ month: '2026-12', marked_only: true }] }, NOW), [2026, 12, 10]);
  // Paid ahead for January: next reminder is February.
  assert.deepEqual(nextRuleDate({ day_of_month: 10, last_applied_month: '2027-01' }, NOW), [2027, 2, 10]);
  // Day already passed this month.
  assert.deepEqual(nextRuleDate({ day_of_month: 1 }, NOW), [2027, 1, 1]);
  // 31st in February.
  assert.deepEqual(nextRuleDate({ day_of_month: 31 }, new Date(2027, 1, 3)), [2027, 2, 28]);
  // Paused, flexible, weekly, or no day: no reminder.
  assert.equal(nextRuleDate({ day_of_month: 10, paused: true }, NOW), null);
  assert.equal(nextRuleDate({ day_of_month: 10, schedule_mode: 'flexible' }, NOW), null);
  assert.equal(nextRuleDate({ day_of_month: 10, frequency: 'Weekly' }, NOW), null);
  assert.equal(nextRuleDate({ day_of_month: null }, NOW), null);
});

test('recurring rules get reminders that open the recurring page; income is "expected"', () => {
  const plan = planReminders({
    rules: [
      { id: 'r1', name: 'Rent', type: 'Expense', day_of_month: 5 },
      { id: 'r2', name: 'Salary', type: 'Income', day_of_month: 25 },
    ],
    now: NOW,
  });
  assert.deepEqual(plan.map(p => p.title), ['Rent is due tomorrow', 'Rent is due today', 'Salary is expected tomorrow', 'Salary is expected today']);
  assert.ok(plan.every(p => p.route === '/recurring'));
});

test('diff only touches reminders that are new, gone or changed', () => {
  const plan = planReminders({ bills: [{ id: 'b1', name: 'Rent', due_date: '2026-12-05' }, { id: 'b2', name: 'Phone', due_date: '2026-12-08' }], now: NOW });
  const asPending = (p) => ({ id: p.id, title: p.title, body: p.body, extra: { at: p.at.getTime(), route: p.route } });
  const pending = [asPending(plan[0]), { ...asPending(plan[1]), title: 'Old name is due today' }, { id: 42, title: 'Gone', body: '', extra: { at: 1 } }];
  const { cancel, schedule } = diffReminders(pending, plan);
  assert.deepEqual(cancel.sort(), [plan[1].id, 42].sort());
  assert.deepEqual(schedule.map(s => s.id), plan.slice(1).map(p => p.id));
  // Nothing changed: nothing to do.
  assert.deepEqual(diffReminders(plan.map(asPending), plan), { cancel: [], schedule: [] });
  // Empty plan (signed out or turned off) cancels everything.
  assert.deepEqual(diffReminders(plan.map(asPending), []).cancel, plan.map(p => p.id));
});
