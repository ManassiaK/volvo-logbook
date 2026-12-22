import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderPlan } from '../tools/reminders.js';

const NOW = new Date(2026, 5, 1, 12);
const ago = (days) => new Date(+NOW - days * 86400000).toISOString();
const item = (name, extra = {}) => ({
  id: name, name, enabled: true, intervalMiles: null, intervalMonths: 12,
  historyUnknown: false, lastDoneDate: ago(30), lastDoneOdometer: null, deletedAt: null, ...extra,
});
const overdueIssue = (name) => ({ title: `Reminder: ${name}`, body: '**Overdue:** was due Jan 1, 2026' });
const logbook = (scheduleItems) => ({
  scheduleItems,
  odometerReadings: [{ id: 'r', date: ago(1), odometer: 100000, deletedAt: null }],
});

test('overdue and coming-up items get a reminder; fine and unknown ones do not', () => {
  const plan = reminderPlan(logbook([
    item('Wipers', { lastDoneDate: ago(400) }),            // overdue
    item('Battery', { lastDoneDate: ago(350) }),           // due in about two weeks
    item('Oil'),                                           // fine
    item('Belt', { historyUnknown: true }),                // no record
    item('Winter tyres', { lastDoneDate: ago(400), enabled: false }),
    item('Old item', { lastDoneDate: ago(400), deletedAt: ago(2) }),
  ]), [], NOW);
  assert.deepEqual(plan.open.map((issue) => issue.title), ['Reminder: Wipers', 'Reminder: Battery']);
  assert.match(plan.open[0].body, /Overdue/);
  assert.match(plan.open[1].body, /Coming up/);
  assert.deepEqual(plan.close, []);
});

test('an item that already has an open reminder is not sent again', () => {
  const plan = reminderPlan(logbook([item('Wipers', { lastDoneDate: ago(400) })]), [overdueIssue('Wipers')], NOW);
  assert.deepEqual(plan, { open: [], worse: [], close: [] });
});

test('one that was coming up and is now overdue is mentioned again, once', () => {
  const first = reminderPlan(logbook([item('Wipers', { lastDoneDate: ago(350) })]), [], NOW).open;
  assert.match(first[0].body, /Coming up/);
  const later = logbook([item('Wipers', { lastDoneDate: ago(400) })]);
  const plan = reminderPlan(later, first, NOW);
  assert.deepEqual([plan.open, plan.close], [[], []]);
  assert.equal(plan.worse.length, 1);
  assert.match(plan.worse[0].body, /^\*\*Overdue/);
  assert.deepEqual(reminderPlan(later, plan.worse, NOW).worse, []); // the issue says so now
});

test('the odometer is never mentioned, because anyone could read it', () => {
  const oil = item('Oil', { intervalMiles: 5000, intervalMonths: null, lastDoneDate: null, lastDoneOdometer: 95200 });
  const { body } = reminderPlan(logbook([oil, item('Wipers', { lastDoneDate: ago(400) })]), [], NOW).open[0];
  assert.doesNotMatch(body, /odometer|100,0|95,2/i);
});

test('a reminder is closed once the item has been logged as done', () => {
  const plan = reminderPlan(logbook([item('Wipers', { lastDoneDate: ago(1) })]), [overdueIssue('Wipers')], NOW);
  assert.deepEqual(plan, { open: [], worse: [], close: ['Reminder: Wipers'] });
});

test('mileage counts too, using the estimated odometer', () => {
  const oil = item('Oil', { intervalMiles: 5000, intervalMonths: null, lastDoneDate: null, lastDoneOdometer: 95200 });
  const plan = reminderPlan(logbook([oil]), [], NOW);
  assert.deepEqual(plan.open.map((issue) => issue.title), ['Reminder: Oil']);
});

test('an empty logbook asks for nothing', () => {
  assert.deepEqual(reminderPlan({}, [], NOW), { open: [], worse: [], close: [] });
});

test('an error message never shows the id of the secret sync file', async () => {
  const { pathForLog } = await import('../tools/reminders.js');
  assert.equal(pathForLog('/gists/0123456789abcdef'), '/gists/(id hidden)');
  assert.equal(pathForLog('/gists?per_page=100'), '/gists');
  assert.equal(pathForLog('/repos/someone/volvo-logbook/issues?state=open'), '/repos/someone/volvo-logbook/issues');
});

test('problems on the to-fix list never become issues, which anyone could read', () => {
  const stores = { problems: [{ id: 'p', title: 'Coolant leak', urgency: 'urgent', date: ago(3), deletedAt: null }] };
  assert.deepEqual(reminderPlan(stores, [], NOW), { open: [], worse: [], close: [] });
});
