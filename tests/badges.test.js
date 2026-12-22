// Tests for js/badges.js: the counts on the Due and Settings tabs, and the dot
// on Summary after an update.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './helpers/database.js';
import { forget } from './helpers/page.js';
import { el } from '../js/ui.js';
import { save, setSetting } from '../js/db.js';
import { refreshBadges } from '../js/badges.js';
import { SEEN_KEY } from '../js/news.js';
import { VERSION } from '../js/version.js';

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const links = {};

beforeEach(() => {
  database.wipe();
  forget();
  for (const tab of ['due', 'summary', 'settings']) {
    links[tab] = el('a', { 'data-tab': tab }, el('span', {}, tab), el('b', { class: 'badge', hidden: true }));
  }
  document.body.append(el('nav', { class: 'tab-bar' }, Object.values(links)));
});
const badge = (tab) => links[tab].querySelector('.badge');
const yearly = (id, days, extra = {}) =>
  save('scheduleItems', { id, name: id, enabled: true, intervalMonths: 12, historyUnknown: false, lastDoneDate: ago(days), ...extra });

test('Due counts what is overdue and what is urgent, and nothing else', async () => {
  await yearly('late', 500);
  await yearly('fine', 10);
  await yearly('unknown', 500, { historyUnknown: true });
  await yearly('off', 500, { enabled: false });
  await refreshBadges();
  assert.equal(badge('due').textContent, '1');
  assert.equal(links.due.getAttribute('aria-label'), 'due, 1 overdue');

  await save('problems', { id: 'p', title: 'Leak', urgency: 'urgent', date: ago(1) });
  await save('problems', { id: 'q', title: 'Rattle', urgency: 'later', date: ago(1) });
  await refreshBadges();
  assert.equal(badge('due').textContent, '2');
  assert.equal(links.due.getAttribute('aria-label'), 'due, 2 overdue or urgent');
});

test('Settings counts waiting photos, and a badge goes when there is nothing left', async () => {
  const photo = await save('photos', { id: 'p', takenAt: ago(1), linkedTo: null, blob: new Blob(['x']) });
  await refreshBadges();
  assert.equal(badge('settings').hidden, false);
  assert.equal(links.settings.getAttribute('aria-label'), 'settings, 1 photo waiting');
  await save('photos', { ...photo, linkedTo: { store: 'fillups', id: 'f' } });
  await refreshBadges();
  assert.equal(badge('settings').hidden, true);
  assert.equal(links.settings.getAttribute('aria-label'), null);
});

test('Summary has a dot after an update, until its news has been seen', async () => {
  await refreshBadges();
  assert.equal(badge('summary').hidden, true); // a new device has nothing to catch up on
  await setSetting(SEEN_KEY, VERSION - 1);
  await refreshBadges();
  assert.equal(badge('summary').hidden, false);
  await setSetting(SEEN_KEY, VERSION);
  await refreshBadges();
  assert.equal(badge('summary').hidden, true);
});
