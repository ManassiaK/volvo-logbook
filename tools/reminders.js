// reminders.js: the daily reminder job. It is run by GitHub, not by the app
// (see .github/workflows/reminders.yml).
//
// Once a day it reads the logbook that automatic sync keeps in the private
// gist, works out what is overdue or coming up with the very same maths the
// app uses, and keeps one GitHub issue open per item that needs attention.
// GitHub emails the repo's owner when an issue is opened, and that email is
// the reminder. When the item is logged as done, its issue is closed.
//
// Nothing from the logbook is printed to the job's log, because the log of a
// public repo can be read by anyone. Only counts are printed.

import { readBackup } from '../js/exportformat.js';
import { collectReadings, estimateOdometer, dueStatus, sortDue, DEFAULT_DAILY_MILES } from '../js/calc.js';
import { fmtDue, fmtMiles, STATUS_LABEL } from '../js/format.js';

const STORES = ['vehicles', 'fillups', 'odometerReadings', 'scheduleItems', 'services', 'photos', 'settings'];
const FILE_NAME = 'volvo-logbook-sync.json';
const PREFIX = 'Reminder: ';
const APP_URL = 'https://manassiak.github.io/volvo-logbook/#due';

/**
 * Decides what to do. Pure: data in, a plan out, so it is tested in
 * tests/reminders.test.js.
 *
 *   stores      the logbook, as in a sync file (deleted records included)
 *   openTitles  titles of the reminder issues that are open right now
 *   now         today
 *
 * Returns { open: [{ title, body }], close: [title] }.
 * Items with no record ("unknown") get no reminder: there would be a dozen
 * of them on day one, and the app already lists them.
 */
export function reminderPlan(stores, openTitles, now) {
  const live = (name) => (stores[name] ?? []).filter((record) => !record.deletedAt);
  const estimate = estimateOdometer(
    collectReadings(live('fillups'), live('services'), live('odometerReadings')), now);
  const car = {
    odometer: estimate ? estimate.odometer : null,
    dailyRate: estimate ? estimate.dailyRate : DEFAULT_DAILY_MILES,
    now,
  };
  const rows = sortDue(live('scheduleItems')
    .filter((item) => item.enabled)
    .map((item) => ({ item, due: dueStatus(item, car) })))
    .filter((row) => row.due.status === 'overdue' || row.due.status === 'soon');

  const wanted = new Map(rows.map(({ item, due }) => [PREFIX + item.name, [
    `**${STATUS_LABEL[due.status]}:** ${fmtDue(due)}`,
    estimate ? `Odometer is estimated at about ${fmtMiles(estimate.odometer)} mi.` : '',
    `When it is done, log it in the app: ${APP_URL}`,
    'This issue closes by itself the day after it is logged.',
  ].filter(Boolean).join('\n\n')]));

  const already = new Set(openTitles);
  return {
    open: [...wanted].filter(([title]) => !already.has(title)).map(([title, body]) => ({ title, body })),
    close: openTitles.filter((title) => title.startsWith(PREFIX) && !wanted.has(title)),
  };
}

// ---------- talking to GitHub (only when run as a script) ----------

/**
 * An address made safe to print in the job's log, which anyone can read.
 * The sync file is a "secret" gist: unlisted, but open to anybody who knows
 * its id. So the id must never appear in the log. Everything after "/gists/"
 * is dropped, and so is anything after a "?".
 */
export function pathForLog(path) {
  return path.split('?')[0].replace(/^\/gists\/.+/, '/gists/(id hidden)');
}

async function github(token, path, options = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'volvo-logbook-reminders',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${options.method ?? 'GET'} ${pathForLog(path)}`);
  return response.json();
}

async function readLogbook(gistToken) {
  const list = await github(gistToken, '/gists?per_page=100');
  const found = list.find((gist) => gist.files && gist.files[FILE_NAME]);
  if (!found) return null;
  const file = (await github(gistToken, `/gists/${found.id}`)).files[FILE_NAME];
  let text = file.content;
  if (file.truncated) {
    // A long file is cut short in the answer above, with a link to the rest.
    // That link contains the gist's id, so a failure here must not print it.
    const rest = await fetch(file.raw_url).catch(() => null);
    if (!rest || !rest.ok) throw new Error('The rest of the sync file could not be fetched.');
    text = await rest.text();
  }
  const backup = readBackup(text, STORES);
  if (!backup.ok) throw new Error('The sync file could not be read.');
  return backup.stores;
}

export async function main() {
  const { GIST_TOKEN, GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_REPOSITORY_OWNER } = process.env;
  if (!GIST_TOKEN) {
    console.log('No GIST_TOKEN secret is set, so reminders are switched off. Nothing to do.');
    return;
  }
  const stores = await readLogbook(GIST_TOKEN);
  if (!stores) {
    console.log('No sync file found. Turn on automatic sync in the app first.');
    return;
  }

  const issues = await github(GITHUB_TOKEN, `/repos/${GITHUB_REPOSITORY}/issues?state=open&per_page=100`);
  const mine = issues.filter((issue) => !issue.pull_request && issue.title.startsWith(PREFIX));
  const plan = reminderPlan(stores, mine.map((issue) => issue.title), new Date());

  for (const { title, body } of plan.open) {
    await github(GITHUB_TOKEN, `/repos/${GITHUB_REPOSITORY}/issues`, {
      // Assigning the issue to the owner is what makes GitHub email them, even
      // if they are not "watching" the repo.
      method: 'POST', body: JSON.stringify({ title, body, assignees: [GITHUB_REPOSITORY_OWNER].filter(Boolean) }),
    });
  }
  for (const title of plan.close) {
    const issue = mine.find((candidate) => candidate.title === title);
    await github(GITHUB_TOKEN, `/repos/${GITHUB_REPOSITORY}/issues/${issue.number}`, {
      method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed' }),
    });
  }
  console.log(`Reminders opened: ${plan.open.length}. Closed: ${plan.close.length}. Open now: ${mine.length - plan.close.length + plan.open.length}.`);
}

// Run only when started directly (node tools/reminders.js), not when a test imports it.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1; // marks the run as failed, so GitHub shows a red cross
  });
}
