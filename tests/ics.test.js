import { test } from 'node:test';
import assert from 'node:assert/strict';
import { icsEscape, foldLine, allDayEvent, calendarFile, itemReminder, monthlyNudge } from '../js/ics.js';

const NOW = new Date(2026, 11, 3, 14, 5); // 3 Dec 2026, local time

test('icsEscape protects the characters the format treats specially', () => {
  assert.equal(icsEscape('Timing belt, tensioner; idler'), 'Timing belt\\, tensioner\\; idler');
  assert.equal(icsEscape('line one\nline two'), 'line one\\nline two');
  assert.equal(icsEscape('back\\slash'), 'back\\\\slash');
});

test('foldLine leaves short lines alone and wraps long ones', () => {
  assert.equal(foldLine('SUMMARY:short'), 'SUMMARY:short');
  const folded = foldLine('DESCRIPTION:' + 'x'.repeat(200)).split('\r\n');
  assert.ok(folded.length > 1);
  assert.ok(folded.every((l) => l.length <= 75));
  assert.ok(folded.slice(1).every((l) => l.startsWith(' ')));
  // Unfolding gives the original back.
  assert.equal(folded.map((l, i) => (i ? l.slice(1) : l)).join(''), 'DESCRIPTION:' + 'x'.repeat(200));
});

test('an all-day event starts on the day and ends the next day', () => {
  const lines = allDayEvent({ uid: 'a@b', date: new Date(2027, 2, 14, 9), title: 'Oil', now: NOW });
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20270314'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20270315'));
  assert.ok(lines.includes('UID:a@b'));
  assert.ok(lines.includes('SUMMARY:Oil'));
  assert.ok(!lines.some((l) => l.startsWith('RRULE')));
});

test('an event on the last day of the month ends on the 1st', () => {
  const lines = allDayEvent({ uid: 'a@b', date: new Date(2027, 0, 31), title: 'x', now: NOW });
  assert.ok(lines.includes('DTEND;VALUE=DATE:20270201'));
});

test('calendarFile is a complete file with CRLF line endings', () => {
  const file = calendarFile([allDayEvent({ uid: 'a@b', date: NOW, title: 'x', now: NOW })]);
  assert.ok(file.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(file.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(file));
});

test('itemReminder names the item, keeps a fixed uid, and mentions the mileage', () => {
  const item = { id: 'sched-oil', name: 'Engine oil and filter' };
  const file = itemReminder({ item, dueDate: new Date(2027, 2, 14), dueOdometer: 105500, now: NOW });
  assert.ok(file.includes('UID:sched-oil@volvo-logbook'));
  assert.ok(file.includes('SUMMARY:Volvo: Engine oil and filter due'));
  assert.ok(file.includes('DTSTART;VALUE=DATE:20270314'));
  assert.ok(file.replace(/\r\n /g, '').includes('105\\,500 mi'));
});

test('monthlyNudge repeats monthly from the 1st of next month', () => {
  const file = monthlyNudge(NOW);
  assert.ok(file.includes('DTSTART;VALUE=DATE:20270101'));
  assert.ok(file.includes('RRULE:FREQ=MONTHLY'));
  assert.ok(file.includes('SUMMARY:Update Volvo odometer'));
});

test('foldLine never cuts a letter or emoji in two, and keeps lines to 75 bytes', () => {
  const line = 'SUMMARY:' + 'x'.repeat(65) + '🚗 Café brake check ' + 'é'.repeat(60);
  const parts = foldLine(line).split('\r\n');
  assert.equal(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join(''), line);
  for (const part of parts) {
    assert.ok(Buffer.byteLength(part, 'utf8') <= 75, part);
    assert.ok(!/[\uD800-\uDBFF]$/.test(part), 'a line ends half way through an emoji');
  }
});
