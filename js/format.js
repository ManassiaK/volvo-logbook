// format.js: turning numbers and dates into text for the screen, and text
// typed into a field back into numbers. A missing value always shows as a dash.

const DASH = '—';
const ok = (n) => typeof n === 'number' && Number.isFinite(n);

export const fmtMoney = (n) => (ok(n) ? `$${n.toFixed(2)}` : DASH);
export const fmtMiles = (n) => (ok(n) ? Math.round(n).toLocaleString('en-US') : DASH);
export const fmtMpg = (n) => (ok(n) ? n.toFixed(1) : DASH);
export const fmtGallons = (n) =>
  ok(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 3 }) : DASH;

/** "Dec 3, 2026" */
export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Reads a typed number. Allows "123,456" and "$41.20". Empty or junk gives NaN. */
export function parseNumber(text) {
  const cleaned = String(text).replace(/[,$\s]/g, '');
  return cleaned === '' ? NaN : Number(cleaned);
}

/** A date in the shape a date-and-time field wants: "2026-12-03T14:05", local time. */
export function toDateTimeField(date) {
  const d = new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
