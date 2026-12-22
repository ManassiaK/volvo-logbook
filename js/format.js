// format.js: turning numbers and dates into text for the screen, and text
// typed into a field back into numbers. A missing value always shows as a dash.

import { odometerDoubt } from './calc.js';

const DASH = '—';
const ok = (n) => typeof n === 'number' && Number.isFinite(n);

// Always two decimals, with commas in the thousands: $1,250.00
export const fmtMoney = (n) => (ok(n)
  ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : DASH);
export const fmtDollars = (n) => (ok(n) ? `$${Math.round(n).toLocaleString('en-US')}` : DASH);

/**
 * The spending table: fuel, other and total of each month or year, as text.
 * From five figures on, cents say nothing and the columns no longer fit a small
 * phone, so then the whole table is in dollars. The total is the figure printed
 * above the chart, and "other" is what is left of it, so that each row adds up.
 */
export function spendingCells(columns) {
  const large = columns.some((m) => m.fuel + m.other >= 10000);
  return columns.map(({ fuel, other }) => (large
    ? [fmtDollars(fuel), fmtDollars(Math.round(fuel + other) - Math.round(fuel)), fmtDollars(fuel + other)]
    : [fmtMoney(fuel), fmtMoney(other), fmtMoney(fuel + other)]));
}

export const fmtMiles = (n) => (ok(n) ? Math.round(n).toLocaleString('en-US') : DASH);
export const fmtMpg = (n) => (ok(n) ? n.toFixed(1) : DASH);
export const fmtGallons = (n) =>
  ok(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 3 }) : DASH;

// Making a date formatter is slow, and a long history asks for thousands of
// dates, so this one is made once and used for every date.
const SHORT_DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** "Dec 3, 2026" */
export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return SHORT_DATE.format(d);
}

/**
 * The text of a figure part of the way through counting up to it, for the
 * numbers that roll up when a screen opens (see countUp in ui.js).
 *
 *   partWay('$1,250.00', 0.5)  ->  '$625.00'
 *   partWay('25.6', 0)         ->  '0.0'
 *
 * `share` runs from 0 (the start) to 1 (the figure itself). It counts up from
 * zero, or from another number if `from` gives one. Whatever is
 * round the number is kept, and so are its decimal places and commas, so the
 * text keeps its shape as it counts. Text with no number in it (the dash for
 * a missing value) comes back unchanged, and so does any text once share
 * reaches 1: the finished figure is always exactly the text that was given.
 */
export function partWay(text, share, from = 0) {
  // The first number in the text: digits and commas, then perhaps a decimal part.
  const found = /\d[\d,]*(?:\.(\d+))?/.exec(text);
  if (!found || share >= 1) return text;
  const [number, decimals = ''] = found;
  const value = from + (Number(number.replace(/,/g, '')) - from) * Math.max(0, share);
  const shown = value.toLocaleString('en-US', {
    minimumFractionDigits: decimals.length,
    maximumFractionDigits: decimals.length,
    useGrouping: number.includes(','),
  });
  return text.slice(0, found.index) + shown + text.slice(found.index + number.length);
}

/** The first number in a text that was made by the functions above, or 0: 25.6 for "25.6 MPG". */
export const firstNumber = (text) => Number((/\d[\d,]*(?:\.\d+)?/.exec(text)?.[0] ?? '0').replace(/,/g, ''));

/**
 * Reads a typed number. Allows "123,456" and "$41.20". Empty or junk gives NaN.
 * A comma has to sit between thousands, so "12,5" (a decimal comma, as some
 * keyboards type it) gives NaN, which the form questions, rather than 125.
 */
export function parseNumber(text) {
  const cleaned = String(text).replace(/[$\s]/g, '');
  if (cleaned.includes(',') && !/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(cleaned)) return NaN;
  const digits = cleaned.replace(/,/g, '');
  return digits === '' ? NaN : Number(digits);
}

/** A date in the shape a date-and-time field wants: "2026-12-03T14:05", local time. */
export function toDateTimeField(date) {
  const d = new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** A date in the shape a date field wants: "2026-12-03", local time. */
export function toDateField(date) {
  return date ? toDateTimeField(date).slice(0, 10) : '';
}

/**
 * Reads a date field back into a stored date, or null if it is empty.
 *
 * If the day is the same as `previous` (the stored date being edited), that
 * is kept exactly. Today means this moment, so that it sorts correctly against
 * fill-ups made earlier or later in the day. For any other day midday is used so the day cannot slip to the one before or after when
 * the clocks change or the phone travels across a time zone.
 */
export function fromDateField(text, previous = null, now = new Date()) {
  if (!text) return null;
  if (previous && toDateField(previous) === text) return previous;
  if (toDateField(now) === text) return new Date(now).toISOString();
  const d = new Date(`${text}T12:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** "12 months", but "10 years" rather than "120 months". */
export function fmtMonths(months) {
  if (months >= 24 && months % 12 === 0) return `${months / 12} years`;
  return `${months} ${months === 1 ? 'month' : 'months'}`;
}

/** "every 7,500 mi or 12 months" */
export function fmtInterval(item) {
  const parts = [];
  if (item.intervalMiles) parts.push(`${fmtMiles(item.intervalMiles)} mi`);
  if (item.intervalMonths) parts.push(fmtMonths(item.intervalMonths));
  return parts.length ? `every ${parts.join(' or ')}` : 'no interval set';
}

/**
 * The gentle warning under an odometer box, or '' if the figure looks fine.
 * Every form that takes a reading uses this one, so they all question the same
 * things in the same words. Nothing is ever blocked.
 *
 *   value     what has been typed
 *   previous  the reading to compare it with (a record), or null
 *   which     what to call that one: "the last reading"
 *   sameToo   also mention a figure that has not moved
 */
export function odometerWarning(value, previous, { which = 'the last reading', sameToo = false } = {}) {
  const doubt = odometerDoubt(value, previous);
  if (!doubt || (doubt === 'same' && !sameToo)) return '';
  const before = `${which} (${fmtMiles(previous.odometer)})`;
  const what = doubt === 'lower' ? `lower than ${before}`
    : doubt === 'same' ? `the same as ${before}`
    : `${fmtMiles(value - previous.odometer)} mi more than ${before}`;
  return `That is ${what}. Save anyway if it is right.`;
}

export const STATUS_LABEL = {
  overdue: 'Overdue',
  unknown: 'Unknown',
  soon: 'Coming up',
  fine: 'Fine',
};

/** How urgent a problem is, in words. The keys are URGENCIES in calc.js. */
export const URGENCY_LABEL = {
  urgent: 'Urgent',
  soon: 'Soon',
  later: 'Can wait',
};

/**
 * One line saying what is left on a maintenance item, from the result of
 * calc.js dueStatus(): "in about 1,200 mi, around Mar 14, 2027".
 */
export function fmtDue(due) {
  if (due.status === 'unknown') return 'No record. Assume due.';
  // Miles are shown to the nearest ten. Within five miles either way that
  // would read "0 mi", so it is said in words instead.
  const round10 = (n) => Math.round(n / 10) * 10;
  const parts = [];

  if (due.status === 'overdue') {
    if (due.milesLeft != null && due.milesLeft < 0) {
      const over = round10(-due.milesLeft);
      parts.push(over > 0 ? `${fmtMiles(over)} mi over` : 'a few miles over');
    }
    if (due.timeDaysLeft != null && due.timeDaysLeft < 0) parts.push(`was due ${fmtDate(due.timeDate)}`);
    return parts.join(', ');
  }
  if (due.milesLeft != null) {
    const left = round10(due.milesLeft);
    if (left <= 0) return 'due now';
    parts.push(`in about ${fmtMiles(left)} mi`);
  }
  if (due.dueDate) parts.push(`around ${fmtDate(due.dueDate)}`);
  return parts.join(', ');
}
