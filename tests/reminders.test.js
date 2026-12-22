// Tests for tools/reminders.js: which reminders are due, and that the daily job
// (run here against a pretend GitHub) opens and closes them without letting
// anything private into the open.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { github, gist } from './helpers/github.js';
import { reminderPlan, pathForLog, main } from '../tools/reminders.js';
import { buildBackup } from '../js/exportformat.js';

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

test('an error message never shows the id of the secret sync file', () => {
  assert.equal(pathForLog('/gists/0123456789abcdef'), '/gists/(id hidden)');
  assert.equal(pathForLog('/gists?per_page=100'), '/gists');
  assert.equal(pathForLog('/repos/someone/volvo-logbook/issues?state=open'), '/repos/someone/volvo-logbook/issues');
});

test('problems on the to-fix list never become issues, which anyone could read', () => {
  const stores = { problems: [{ id: 'p', title: 'Coolant leak', urgency: 'urgent', date: ago(3), deletedAt: null }] };
  assert.deepEqual(reminderPlan(stores, [], NOW), { open: [], worse: [], close: [] });
});

// ---------- the job itself ----------

const FILE = 'volvo-logbook-sync.json';
const SECRET_ID = 'secret0123456789';
const DAY = 86400000;
const daysBeforeToday = (days) => new Date(Date.now() - days * DAY).toISOString();
const reminder = (number, name, body) => ({ number, title: `Reminder: ${name}`, body, state: 'open' });

/** Runs the job with this schedule in the gist. Returns all that it printed. */
async function runJob(scheduleItems, { issues = [], ...settings } = {}) {
  github.reset();
  Object.assign(github, { issues }, settings);
  const stores = { scheduleItems, odometerReadings: [{ id: 'r', date: daysBeforeToday(1), odometer: 123456, deletedAt: null }] };
  github.gists = [gist({ 'notes.txt': { content: 'x' } }), gist({ [FILE]: { content: JSON.stringify(buildBackup(stores, new Date(), 'sync')) } }, SECRET_ID)];
  Object.assign(process.env, {
    GIST_TOKEN: 'gist-token', GITHUB_TOKEN: 'repo-token', GITHUB_REPOSITORY: 'someone/logbook', GITHUB_REPOSITORY_OWNER: 'someone',
  });
  const printed = [];
  const { log } = console;
  console.log = (...words) => printed.push(words.join(' '));
  try {
    await main();
  } catch (err) {
    printed.push(`failed: ${err.message}`); // the script prints this too
  } finally {
    console.log = log;
  }
  return printed.join('\n');
}

test('the job opens, updates and closes reminders in one go, and assigns new ones to the owner', async () => {
  const printed = await runJob([
    item('Wipers', { lastDoneDate: daysBeforeToday(400) }),
    item('Battery', { lastDoneDate: daysBeforeToday(400) }),
    item('Oil', { lastDoneDate: daysBeforeToday(5) }),
  ], { issues: [
    reminder(1, 'Battery', '**Coming up:** around Jan 1, 2026'),
    reminder(2, 'Oil', '**Overdue:** was due Jan 1, 2026'),
    { number: 3, title: 'A bug somebody reported', body: '', state: 'open' },
    { ...reminder(4, 'Gone', ''), pull_request: {} },
  ] });
  assert.equal(printed, 'Reminders opened: 1. Now overdue: 1. Closed: 1. Open now: 2.');
  const opened = github.issues.at(-1);
  assert.equal(opened.title, 'Reminder: Wipers');
  assert.deepEqual(opened.assignees, ['someone']); // this is what makes GitHub send the email
  assert.match(github.issues[0].body, /^\*\*Overdue/);
  assert.deepEqual(github.comments.map((comment) => comment.number), [1]);
  assert.match(github.comments[0].body, /^Now overdue/);
  assert.equal(github.issues[1].state, 'closed');
  assert.deepEqual([github.issues[2].state, github.issues[3].state], ['open', 'open']); // not ours to touch

  // Each token goes only where it belongs.
  for (const { request, headers } of github.sent) {
    assert.equal(headers.Authorization, `Bearer ${request.includes('/gists') ? 'gist-token' : 'repo-token'}`, request);
  }
});

test('the job never prints the gist\'s id or the mileage, whatever goes wrong', async () => {
  const items = [item('Wipers', { lastDoneDate: daysBeforeToday(400) })];
  const failAt = (part, answer) => ({ answer: (request) => (request.includes(part) ? answer : undefined) });
  const outcomes = {
    'reading the gist': await runJob(items, failAt(`/gists/${SECRET_ID}`, 500)),
    'the rest of a long file': await runJob(items, { cutShort: true, ...failAt('/raw/', 'offline') }),
    'an error for the rest': await runJob(items, { cutShort: true, ...failAt('/raw/', 404) }),
    'opening an issue': await runJob(items, failAt('POST /repos', 403)),
  };
  for (const [when, printed] of Object.entries(outcomes)) {
    assert.match(printed, /^failed: (GitHub answered \d+ for|The rest of the sync file)/, when);
    assert.doesNotMatch(printed, new RegExp(`${SECRET_ID}|123,?456|token`), when);
  }
});

test('the job reads a long file whole, and does nothing without a token or a sync file', async () => {
  const items = [item('Wipers', { lastDoneDate: daysBeforeToday(400) })];
  assert.match(await runJob(items, { cutShort: true }), /opened: 1/);

  github.reset();
  console.log = ((log) => (...words) => { if (!/No sync file|No GIST_TOKEN/.test(words[0])) log(...words); })(console.log);
  await main(); // no gist at all
  assert.deepEqual(github.requests, ['GET /gists']);
  delete process.env.GIST_TOKEN;
  await main();
  assert.equal(github.requests.length, 1);
});
