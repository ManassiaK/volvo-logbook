// Tests for js/format.js: figures and dates as they are shown, and what is typed
// read back.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fmtMoney, spendingCells, fmtMiles, fmtMpg, fmtGallons, fmtDate, fmtMonths, fmtInterval, fmtDue, odometerWarning,
  partWay, firstNumber, parseNumber, toDateField, fromDateField, STATUS_LABEL, URGENCY_LABEL,
} from '../js/format.js';
import { URGENCIES, dueStatus } from '../js/calc.js';

// ---------- figures ----------

test('a missing figure is a dash, never a zero or "NaN"', () => {
  for (const show of [fmtMoney, fmtMiles, fmtMpg, fmtGallons]) {
    for (const missing of [null, undefined, NaN, Infinity, '12']) assert.equal(show(missing), '—');
  }
  assert.equal(fmtDate('nonsense'), '—');
});

test('figures are rounded and spaced as people write them', () => {
  assert.deepEqual([fmtMoney(1250), fmtMoney(3.5), fmtMoney(0)], ['$1,250.00', '$3.50', '$0.00']);
  assert.equal(fmtMiles(123456.7), '123,457');
  assert.equal(fmtMpg(25), '25.0');
  assert.deepEqual([fmtGallons(12), fmtGallons(12.3456)], ['12', '12.346']);
  assert.equal(fmtDate(new Date(2026, 11, 3, 23, 59)), 'Dec 3, 2026');
});

test('intervals: long ones in years, one month is not "1 months"', () => {
  assert.deepEqual([1, 12, 18, 24, 30, 120].map(fmtMonths), ['1 month', '12 months', '18 months', '2 years', '30 months', '10 years']);
  assert.equal(fmtInterval({ intervalMiles: 120000, intervalMonths: 120 }), 'every 120,000 mi or 10 years');
  assert.equal(fmtInterval({ intervalMiles: null, intervalMonths: 6 }), 'every 6 months');
  assert.equal(fmtInterval({ intervalMiles: null, intervalMonths: null }), 'no interval set');
});

// ---------- what is left on a job ----------

test('fmtDue never says "0 mi", nor "Overdue" and "due now" at once', () => {
  const due = (status, milesLeft) => ({ status, milesLeft, timeDaysLeft: null, timeDate: null, dueDate: new Date(2026, 5, 1) });
  assert.equal(fmtDue(due('overdue', -2)), 'a few miles over');
  assert.equal(fmtDue(due('overdue', -1204)), '1,200 mi over');
  assert.equal(fmtDue(due('soon', 3)), 'due now');
  assert.equal(fmtDue(due('soon', 360)), 'in about 360 mi, around Jun 1, 2026');
});

test('fmtDue mentions only what is late, and both if both are', () => {
  const job = { intervalMiles: 5000, intervalMonths: 12, historyUnknown: false };
  const on = (lastDoneOdometer, lastDoneDate) => fmtDue(dueStatus({ ...job, lastDoneOdometer, lastDoneDate: lastDoneDate.toISOString() },
    { odometer: 100000, dailyRate: 40, now: new Date(2026, 5, 15, 12) }));
  assert.equal(on(94000, new Date(2025, 0, 10, 12)), '1,000 mi over, was due Jan 10, 2026');
  assert.equal(on(99000, new Date(2025, 0, 10, 12)), 'was due Jan 10, 2026');
  assert.equal(on(94000, new Date(2026, 5, 1, 12)), '1,000 mi over');
  assert.equal(fmtDue({ status: 'unknown' }), 'No record. Assume due.');
});

test('every status and urgency has a name to show', () => {
  assert.deepEqual(Object.keys(URGENCY_LABEL), URGENCIES);
  assert.deepEqual(Object.keys(STATUS_LABEL).sort(), ['fine', 'overdue', 'soon', 'unknown']);
});

test('odometerWarning says the same thing in every form', () => {
  const last = { odometer: 91320 };
  assert.equal(odometerWarning(91400, last), '');
  assert.equal(odometerWarning(910000, last), 'That is 818,680 mi more than the last reading (91,320). Save anyway if it is right.');
  assert.equal(odometerWarning(9100, last, { which: 'the reading before it' }), 'That is lower than the reading before it (91,320). Save anyway if it is right.');
  assert.equal(odometerWarning(91320, last), '');
  assert.match(odometerWarning(91320, last, { sameToo: true }), /the same as/);
  assert.equal(odometerWarning(NaN, last), '');
  assert.equal(odometerWarning(910000, null), '');
});

// ---------- date boxes ----------

test('a date field means now for today, midday for other days, unchanged if not edited', () => {
  const now = new Date(2026, 5, 10, 8, 30);
  assert.equal(fromDateField('2026-06-10', null, now), now.toISOString());
  assert.equal(fromDateField('2026-06-09', null, now), new Date(2026, 5, 9, 12).toISOString());
  const stored = new Date(2026, 5, 9, 17, 45).toISOString();
  assert.equal(fromDateField('2026-06-09', stored, now), stored);
  assert.equal(fromDateField('2026-06-08', stored, now), new Date(2026, 5, 8, 12).toISOString()); // edited after all
  assert.deepEqual([fromDateField('', stored, now), fromDateField('nonsense', null, now)], [null, null]);
  assert.deepEqual([toDateField(stored), toDateField(null)], ['2026-06-09', '']);
});

// ---------- a figure on its way up ----------

test('partWay: starts at zero and keeps the decimal places', () => {
  assert.equal(partWay('25.6', 0), '0.0');
  assert.equal(partWay('$0.42', 0), '$0.00');
  assert.equal(partWay('122,010', 0), '0');
});

test('partWay: half way is half the figure, in the same shape', () => {
  assert.equal(partWay('25.6', 0.5), '12.8');
  assert.equal(partWay('$1,250.00', 0.5), '$625.00');
  assert.equal(partWay('$0.42', 0.5), '$0.21');
});

test('partWay: commas appear as the number grows, only if the figure has them', () => {
  assert.equal(partWay('122,010', 0.5), '61,005');
  assert.equal(partWay('122010', 0.5), '61005');
});

test('partWay: can start from another number, above or below', () => {
  assert.deepEqual([0, 0.5, 1].map((share) => partWay('30.0', share, 25)), ['25.0', '27.5', '30.0']);
  assert.deepEqual([0, 0.5, 1].map((share) => partWay('20.0', share, 25)), ['25.0', '22.5', '20.0']);
});

test('firstNumber reads a figure back, and a dash as nothing', () => {
  assert.deepEqual(['25.6 MPG', '$1,250.50', '122,010', '—'].map(firstNumber), [25.6, 1250.5, 122010, 0]);
});

test('partWay: only the first number moves; the text round it stays', () => {
  assert.equal(partWay('25.6 MPG', 0.5), '12.8 MPG');
  assert.equal(partWay('$3.20/gal · average 25.7', 0.5), '$1.60/gal · average 25.7');
});

test('partWay: at the end it is the very text it was given', () => {
  // Not re-formatted: "39.90" must not come back as "39.9".
  for (const text of ['25.6', '$39.90', '122,010', '1,000.50 mi']) {
    assert.equal(partWay(text, 1), text);
    assert.equal(partWay(text, 1.2), text);
  }
});

test('partWay: text with no number in it is left alone', () => {
  assert.equal(partWay('—', 0), '—');
  assert.equal(partWay('—', 0.5), '—');
  assert.equal(partWay('Engine oil and filter', 0.3), 'Engine oil and filter');
  assert.equal(partWay('', 0.3), '');
});

test('partWay: never goes below zero', () => {
  assert.equal(partWay('25.6', -0.2), '0.0');
});

// ---------- typed numbers ----------

test('parseNumber reads thousands commas and dollar signs', () => {
  assert.equal(parseNumber('123,456'), 123456);
  assert.equal(parseNumber('$1,250.00'), 1250);
  assert.equal(parseNumber(' 41.20 '), 41.2);
  assert.equal(parseNumber('7500'), 7500);
});

test('parseNumber refuses a decimal comma rather than reading it ten times too big', () => {
  assert.ok(Number.isNaN(parseNumber('12,5')));
  assert.ok(Number.isNaN(parseNumber('3,49')));
  assert.ok(Number.isNaN(parseNumber('1,2,3')));
  assert.ok(Number.isNaN(parseNumber('')));
  assert.ok(Number.isNaN(parseNumber('abc')));
});

test('the spending table shows cents until a total reaches five figures, and then every row still adds up', () => {
  assert.deepEqual(spendingCells([{ fuel: 45.5, other: 310 }]), [['$45.50', '$310.00', '$355.50']]);
  assert.deepEqual(spendingCells([{ fuel: 45.5, other: 9954.49 }]), [['$45.50', '$9,954.49', '$9,999.99']]);
  assert.deepEqual(spendingCells([{ fuel: 100.4, other: 9900.4 }, { fuel: 45.5, other: 0 }]),
    [['$100', '$9,901', '$10,001'], ['$46', '$0', '$46']]);
});
