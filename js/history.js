// history.js: searching and filtering the history on Summary.
// Pure: records in, records out, tested in tests/history.test.js.

import { fmtDate, fmtMiles } from './format.js';

/** The filter buttons that choose one kind of entry, as [kind, words on the button]. */
export const HISTORY_KINDS = [
  ['fuel', 'Fuel'],
  ['repair', 'Repairs'],
  ['maintenance', 'Maintenance'],
];

export const NO_FILTER = { text: '', kind: null, thisYear: false };

export const isFiltering = ({ text, kind, thisYear }) => Boolean(text.trim() || kind || thisYear);

// Small letters, and one spelling of "tire", so either way of writing it
// finds both.
const plain = (text) => text.toLowerCase().replace(/tire/g, 'tyre');

// Everything about an entry that can be searched for, as one line of text.
function wordsOf(record, ...more) {
  const month = new Date(record.date).toLocaleDateString('en-US', { month: 'long' });
  return plain([fmtDate(record.date), month, record.odometer, fmtMiles(record.odometer), ...more]
    .filter((x) => x != null).join(' '));
}
const money = (n) => (Number.isFinite(n) ? `$${n.toFixed(2)}` : null);

/**
 * The entries that match the filter: { fillups, services }, each in the order
 * it came in. Every word typed has to be found somewhere in an entry, in any
 * order, and part of a word is enough ("brak" finds "Front brakes").
 */
export function filterHistory({ fillups, services }, { text, kind, thisYear }, now) {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const keep = (record, itsWords) =>
    (!thisYear || new Date(record.date).getFullYear() === now.getFullYear()) &&
    words.every((word) => itsWords.includes(word));
  return {
    fillups: fillups.filter((f) => (!kind || kind === 'fuel') &&
      keep(f, wordsOf(f, 'fill-up fuel gas', money(f.totalCost)))),
    services: services.filter((s) => (!kind || kind === s.kind) &&
      keep(s, wordsOf(s, s.title, s.notes, s.kind, s.doneBy, money(s.cost)))),
  };
}

/** "3 entries, $420.50 in all": the line above what was found. */
export function historyTotal({ fillups, services }) {
  const costs = [...fillups.map((f) => f.totalCost), ...services.map((s) => s.cost)];
  const known = costs.filter(Number.isFinite);
  const missing = costs.length - known.length;
  const sum = known.reduce((a, b) => a + b, 0);
  const count = `${costs.length} ${costs.length === 1 ? 'entry' : 'entries'}`;
  if (known.length === 0) return `${count}, no cost recorded`;
  const total = `${count}, $${sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // A total with gaps in it has to say so.
  return total + (missing > 0 ? ` (${missing} without a cost)` : costs.length > 1 ? ' in all' : '');
}
