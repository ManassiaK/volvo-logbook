// ics.js: builds calendar files (.ics), the format every calendar app can
// open. A web app cannot send its own notifications without a server, so
// reminders are handed to the phone's calendar instead.
//
// Everything here is pure text-building (no page, no database), so it is
// tested in tests/ics.test.js.

const pad = (n) => String(n).padStart(2, '0');

/** A calendar date with no time: 20261203. Uses local time, as an all-day event should. */
function dateOnly(date) {
  const d = new Date(date);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

/** An exact moment in UTC: 20261203T140500Z. */
function utcStamp(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** Commas, semicolons, backslashes and line breaks have special meaning in the format. */
export function icsEscape(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * The format caps lines at 75 bytes; longer ones continue on a line starting
 * with a space. The cap is in bytes, and a letter such as é or an emoji
 * takes two to four of them, so each line is cut at 74 bytes or just before,
 * and never through the middle of a letter.
 */
export function foldLine(line) {
  const bytes = (ch) => {
    const code = ch.codePointAt(0);
    return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  };
  const parts = [];
  let part = '';
  let size = 0;
  for (const ch of line) { // one whole letter at a time, emoji included
    if (size + bytes(ch) > 74) {
      parts.push(part);
      part = ' ';
      size = 1;
    }
    part += ch;
    size += bytes(ch);
  }
  parts.push(part);
  return parts.join('\r\n');
}

/**
 * One all-day event.
 *   uid          a fixed name for this event. Exporting again with the same
 *                uid lets most calendars update the old entry instead of
 *                adding a second one.
 *   date         the day it falls on
 *   title, description
 *   now          when the file was made
 *   monthly      true to repeat on the same day every month
 */
export function allDayEvent({ uid, date, title, description = '', now, monthly = false }) {
  const start = new Date(date);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${utcStamp(now)}`,
    // A rising number tells the calendar this version is newer than the last.
    `SEQUENCE:${Math.floor(+new Date(now) / 60000)}`,
    `DTSTART;VALUE=DATE:${dateOnly(start)}`,
    `DTEND;VALUE=DATE:${dateOnly(end)}`,
    monthly && 'RRULE:FREQ=MONTHLY',
    `SUMMARY:${icsEscape(title)}`,
    description && `DESCRIPTION:${icsEscape(description)}`,
    'TRANSP:TRANSPARENT', // do not mark the whole day as busy
    // A pop-up at 9 in the morning on the day.
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(title)}`,
    'TRIGGER:PT9H',
    'END:VALARM',
    'END:VEVENT',
  ].filter(Boolean);
}

/** Wraps events into a complete calendar file. */
export function calendarFile(events) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Volvo Logbook//EN',
    'CALSCALE:GREGORIAN',
    ...events.flat(),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** The calendar file for one maintenance item falling due. */
export function itemReminder({ item, dueDate, dueOdometer, now }) {
  const about = dueOdometer != null
    ? `Due at about ${Math.round(dueOdometer).toLocaleString('en-US')} mi. `
    : '';
  return calendarFile([allDayEvent({
    uid: `${item.id}@volvo-logbook`,
    date: dueDate,
    title: `Volvo: ${item.name} due`,
    description: `${about}This date is an estimate. Open Volvo Logbook to check it.`,
    now,
  })]);
}

/** A repeating nudge on the 1st of every month, starting next month. */
export function monthlyNudge(now) {
  const d = new Date(now);
  return calendarFile([allDayEvent({
    uid: 'odometer-nudge@volvo-logbook',
    date: new Date(d.getFullYear(), d.getMonth() + 1, 1),
    title: 'Update Volvo odometer',
    description: 'Open Volvo Logbook > Settings and enter the current odometer reading.',
    now,
    monthly: true,
  })]);
}
