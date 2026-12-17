import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isRulePausedInMonth, isRulePausedNow, activeResumeMonth, monthsAhead, validResumeMonth, pendingRecurringRules,
} from '../src/utils/recurringDue.js';
import { nextRuleDate } from '../src/utils/reminderPlan.js';
import { computeRecurringAlerts } from '../src/utils/alertEngine.js';

const NOW = new Date(2026, 11, 14, 12, 0, 0); // 14 Dec 2026, local

test('a rule without resume_month stays paused in every month', () => {
  const r = { paused: true };
  assert.equal(isRulePausedInMonth(r, '2026-12'), true);
  assert.equal(isRulePausedInMonth(r, '2030-01'), true);
  assert.equal(isRulePausedNow(r, NOW), true);
  assert.equal(activeResumeMonth(r, NOW), null);
});

test('a timed pause skips months before resume_month and ends on its own', () => {
  const r = { paused: true, resume_month: '2027-02' };
  assert.equal(isRulePausedInMonth(r, '2026-12'), true);
  assert.equal(isRulePausedInMonth(r, '2027-01'), true);
  assert.equal(isRulePausedInMonth(r, '2027-02'), false);
  assert.equal(isRulePausedInMonth(r, '2027-03'), false);
  assert.equal(activeResumeMonth(r, NOW), '2027-02');
  // Once the resume month arrives it reads as active, with no write needed.
  assert.equal(isRulePausedNow(r, new Date(2027, 1, 1)), false);
  assert.equal(activeResumeMonth(r, new Date(2027, 1, 1)), null);
});

test('resume_month is ignored when the rule is not paused, and bad values mean indefinite', () => {
  assert.equal(isRulePausedInMonth({ paused: false, resume_month: '2027-02' }, '2026-12'), false);
  assert.equal(isRulePausedInMonth({ paused: true, resume_month: 'soon' }, '2099-01'), true);
  assert.equal(validResumeMonth('2027-13'), null);
  assert.equal(validResumeMonth('2027-01'), '2027-01');
  assert.equal(isRulePausedInMonth(null, '2026-12'), false);
});

test('monthsAhead rolls over the year', () => {
  assert.equal(monthsAhead(1, NOW), '2027-01');
  assert.equal(monthsAhead(3, NOW), '2027-03');
  assert.equal(monthsAhead(1, new Date(2027, 0, 31)), '2027-02');
});

test('pendingRecurringRules (auto-post) never posts a paused month', () => {
  const rules = [
    { id: 'a', day_of_month: 5, paused: true, resume_month: '2027-01' },
    { id: 'b', day_of_month: 5, paused: true, resume_month: '2026-12' }, // pause already over
    { id: 'c', day_of_month: 5, paused: true },
    { id: 'd', day_of_month: 5 },
  ];
  assert.deepEqual(pendingRecurringRules(rules, '2026-12-14').map(r => r.id), ['b', 'd']);
  assert.deepEqual(pendingRecurringRules(rules, '2027-01-14').map(r => r.id), ['a', 'b', 'd']);
});

test('nextRuleDate schedules phone reminders for the resume month', () => {
  assert.deepEqual(nextRuleDate({ day_of_month: 20, paused: true, resume_month: '2027-03' }, NOW), [2027, 3, 20]);
  assert.deepEqual(nextRuleDate({ day_of_month: 31, paused: true, resume_month: '2027-02' }, NOW), [2027, 2, 28]);
  // An ended pause behaves like an active rule.
  assert.deepEqual(nextRuleDate({ day_of_month: 20, paused: true, resume_month: '2026-12' }, NOW), [2026, 12, 20]);
  assert.equal(nextRuleDate({ day_of_month: 20, paused: true }, NOW), null);
});

test('computeRecurringAlerts stays quiet for a month that is paused', () => {
  const recurring = [
    { id: 'p', name: 'Gym', schedule_mode: 'fixed', day_of_month: 15, paused: true, resume_month: '2027-01' },
    { id: 'q', name: 'Rent', schedule_mode: 'fixed', day_of_month: 15, paused: true, resume_month: '2026-12' },
  ];
  const alerts = computeRecurringAlerts({ recurring, now: NOW });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].title, /Rent/);
});

test('rulesBackInMonth finds timed pauses that end in that month only', async () => {
  const { rulesBackInMonth } = await import('../src/utils/recurringDue.js');
  const rules = [
    { id: 'a', paused: true, resume_month: '2027-01' },
    { id: 'b', paused: true, resume_month: '2027-02' },
    { id: 'c', paused: true },
    { id: 'd', paused: false, resume_month: '2027-01' },
  ];
  assert.deepEqual(rulesBackInMonth(rules, '2027-01').map(r => r.id), ['a']);
  assert.deepEqual(rulesBackInMonth(null, '2027-01'), []);
});
