// history.js: searching and filtering the history on Summary.
// Pure: records in, records out, tested in tests/history.test.js.

import { fmtDate, fmtMiles, fmtMoney } from './format.js';

/** The filter buttons that choose one kind of entry, as [kind, words on the button]. */
export const HISTORY_KINDS = [
  ['fuel', 'Fuel'],
  ['repair', 'Repairs'],
  ['maintenance', 'Maintenance'],
  ['other', 'Other'],
  ['odometer', 'Odometer'],
];

export const NO_FILTER = { text: '', kind: null, thisYear: false };

export const isFiltering = ({ text, kind, thisYear }) => Boolean(text.trim() || kind || thisYear);

// Small letters, and one spelling of "tire", so either way of writing it
// finds both.
const plain = (text) => text.toLowerCase().replace(/tire/g, 'tyre');

// The month's full name ("March"). Making one of these is slow, so it is
// made once and used for every entry.
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' });

// Everything about an entry that can be searched for, as one line of text.
function wordsOf(record, ...more) {
  const date = new Date(record.date);
  const month = Number.isNaN(date.getTime()) ? null : MONTH.format(date);
  return plain([fmtDate(record.date), month, record.odometer, fmtMiles(record.odometer), ...more]
    .filter((x) => x != null).join(' '));
}
// A cost both ways it might be typed: "$1250.00" and "$1,250.00".
const money = (n) => (Number.isFinite(n) ? `$${n.toFixed(2)} ${fmtMoney(n)}` : null);

const fillupWords = (f) => wordsOf(f, 'fill-up fuel gas', money(f.totalCost));
const readingWords = (r) => wordsOf(r, 'odometer update reading');
const serviceWords = (s) => wordsOf(s, s.title, s.notes, s.kind, s.doneBy, money(s.cost));

// Each entry's words are worked out the first time they are searched, and
// kept for the next letter typed. A record is never changed once loaded (a
// save makes a new one), so what is kept cannot go out of date.
const known = new WeakMap();
function wordsFor(record, make) {
  if (!known.has(record)) known.set(record, make(record));
  return known.get(record);
}

/**
 * The entries that match the filter: { fillups, services, readings }, each in the order
 * it came in. Every word typed has to be found somewhere in an entry, in any
 * order, and part of a word is enough ("brak" finds "Front brakes").
 */
export function filterHistory({ fillups, services, readings = [] }, { text, kind, thisYear }, now) {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const keep = (record, make) =>
    (!thisYear || new Date(record.date).getFullYear() === now.getFullYear()) &&
    (words.length === 0 || words.every((word) => wordsFor(record, make).includes(word)));
  return {
    fillups: fillups.filter((f) => (!kind || kind === 'fuel') && keep(f, fillupWords)),
    services: services.filter((s) => (!kind || kind === s.kind) && keep(s, serviceWords)),
    readings: readings.filter((r) => (!kind || kind === 'odometer') && keep(r, readingWords)),
  };
}

/** "3 entries, $420.50 in all": the line above what was found. */
export function historyTotal({ fillups, services, readings = [] }) {
  const costs = [...fillups.map((f) => f.totalCost), ...services.map((s) => s.cost)];
  const known = costs.filter(Number.isFinite);
  const missing = costs.length - known.length;
  const sum = known.reduce((a, b) => a + b, 0);
  const entries = costs.length + readings.length;
  const count = `${entries} ${entries === 1 ? 'entry' : 'entries'}`;
  if (costs.length === 0) return count; // odometer updates only, which cost nothing
  if (known.length === 0) return `${count}, no cost recorded`;
  const total = `${count}, $${sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // A total with gaps in it has to say so.
  return total + (missing > 0 ? ` (${missing} without a cost)` : costs.length > 1 ? ' in all' : '');
}
