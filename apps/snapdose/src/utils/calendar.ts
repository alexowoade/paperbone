/**
 * Calendar (.ics) export: one repeating event per medicine and dose time (RRULE FREQ=DAILY with COUNT,
 * the course length), so the phone's own calendar can remind at each dose time even when SnapDose is
 * closed. Amoxicillin TDS for 7 days is three series of 7; deleting a series in the calendar removes
 * the whole course at that time.
 *
 * The series come from buildSchedule: the same tested rules as the schedule page and the in-app
 * reminders. As-needed medicines and unreadable frequencies are never in buildSchedule's timed slots,
 * so they never become events.
 *
 * Times are floating local times (no time zone, RFC 5545 section 3.3.5 form 1), like the schedule page:
 * an 8:00 AM dose is at 8:00 AM on whatever clock the phone shows, every day of the course. Lines are
 * folded at 75 octets (bytes) with CRLF, never splitting a multi-byte character, per the protocol rules.
 */

import { buildSchedule, clockText, DAY_STARTS_AT_HOUR, lastDay, type Clock, type Medication } from './schedule.js';

/** A medicine with no duration printed is put on the calendar for this many days. */
export const OPEN_ENDED_DAYS = 30;
/** Each event blocks this long in the calendar. */
const EVENT_MINUTES = 15;
const CRLF = '\r\n';
const MAX_OCTETS = 75;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One medicine at one dose time, every day of its course. */
export interface CalendarSeries {
  medId: string;
  name: string;
  strength: string;
  dose: string;
  instructions: string;
  time: Clock;
  /** The first dose, local time. A small-hours dose falls on the morning after its first course day. */
  first: Date;
  /** Doses in the series, one a day: the course length, or OPEN_ENDED_DAYS with no printed duration. */
  count: number;
  openEnded: boolean;
}

export interface CalendarPlan {
  /** In the order of the first doses. */
  series: CalendarSeries[];
  /** Doses across all series. */
  doseCount: number;
  /** Medicines with no printed duration, covered for OPEN_ENDED_DAYS. */
  openEnded: string[];
  /** Medicines left off the calendar: taken only when needed, or a frequency that could not be read. */
  leftOff: string[];
  /** First and last course day on the calendar (YYYY-MM-DD), or null when there are no timed doses. */
  firstDay: string | null;
  lastDay: string | null;
}

function nameOf(line: { name: string; strength: string }): string {
  return line.strength ? `${line.name} ${line.strength}` : line.name;
}

const utcDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };

/** One daily series per medicine and dose time, from the first day to the end of each course. */
export function planCalendar(meds: Medication[], start: string): CalendarPlan {
  const schedule = buildSchedule(meds, start);
  const leftOff = [...schedule.asNeeded.map(nameOf), ...schedule.unclear.map(u => u.name)];
  const openEndLast = lastDay(start, OPEN_ENDED_DAYS);
  const [y, m, d] = start.split('-').map(Number);
  const series: CalendarSeries[] = [];
  const openEnded = new Set<string>();
  let last: string | null = null;

  for (const slot of schedule.slots) {
    // Slots are in day order, small hours last, so the first doses are in time order too.
    const first = new Date(y, m - 1, d + (slot.time.hour < DAY_STARTS_AT_HOUR ? 1 : 0), slot.time.hour, slot.time.minute, 0, 0);
    for (const line of slot.doses) {
      const until = line.until ?? openEndLast;
      if (line.until === null) openEnded.add(nameOf(line));
      if (last === null || until > last) last = until;
      series.push({
        medId: line.medId,
        name: line.name,
        strength: line.strength,
        dose: line.dose,
        instructions: line.instructions,
        time: slot.time,
        first,
        count: Math.round((utcDay(until) - utcDay(start)) / DAY_MS) + 1,
        openEnded: line.until === null,
      });
    }
  }
  if (series.length === 0) return { series, doseCount: 0, openEnded: [], leftOff, firstDay: null, lastDay: null };
  const doseCount = series.reduce((sum, s) => sum + s.count, 0);
  return { series, doseCount, openEnded: [...openEnded], leftOff, firstDay: start, lastDay: last };
}
// ============================================================================
// RFC 5545 text
// ============================================================================

/** Escapes text values: backslash, semicolon, comma and newlines (RFC 5545 section 3.3.11). */
export function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

const encoder = new TextEncoder();
const octets = (s: string) => encoder.encode(s).length;

/** Folds one content line at 75 octets; each continuation starts with a space, which counts too. */
export function foldLine(line: string): string {
  if (octets(line) <= MAX_OCTETS) return line;
  const parts: string[] = [];
  let current = '';
  let budget = MAX_OCTETS;
  for (const ch of line) { // by code point, so a multi-byte character is never split
    const size = octets(ch);
    if (octets(current) + size > budget) {
      parts.push(current);
      current = '';
      budget = MAX_OCTETS - 1;
    }
    current += ch;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

const pad = (n: number) => String(n).padStart(2, '0');
const floating = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const utcStamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

/**
 * A UID that stays the same for the same series (first day, time, medicine), so a calendar can recognise
 * a re-imported event. "-daily" keeps it apart from the one-event-per-dose UIDs of earlier files.
 */
function uidSlug(series: CalendarSeries, start: string): string {
  return `${start}-${pad(series.time.hour)}${pad(series.time.minute)}-${series.name}-${series.strength}-daily`
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export const CALENDAR_NOTE =
  'SnapDose is a reading aid, not medical advice. Check every medicine and dose against the label, ' +
  'and with your pharmacist or doctor.';

/** The .ics file for a plan. `now` is the DTSTAMP. */
export function calendarFile(plan: CalendarPlan, now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Paperbone//SnapDose//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:SnapDose medication schedule',
  ];
  const stamp = utcStamp(now);
  const used = new Map<string, number>();
  for (const series of plan.series) {
    const medicine = nameOf(series);
    const what = series.dose || 'Dose not given on the schedule';
    const description = [
      [what, series.instructions].filter(Boolean).join(', '),
      `${clockText(series.time)} dose. Check the label before you take it.`,
      series.openEnded
        ? `Every day for the first ${series.count} days. No end date is printed, so download the calendar again to add more.`
        : `Every day for ${series.count} ${series.count === 1 ? 'day' : 'days'}.`,
      CALENDAR_NOTE,
    ].join('\n');
    // The same medicine twice at one time (a duplicated line) still gets two distinct UIDs.
    const slug = uidSlug(series, plan.firstDay!);
    const n = (used.get(slug) ?? 0) + 1;
    used.set(slug, n);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${n === 1 ? slug : `${slug}-${n}`}@snapdose.paperbone`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${floating(series.first)}`,
      `RRULE:FREQ=DAILY;COUNT=${series.count}`,
      `DURATION:PT${EVENT_MINUTES}M`,
      `SUMMARY:${escapeText(`${medicine}: ${what}`)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(`Time for ${medicine}: ${what}`)}`,
      'TRIGGER:PT0S',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** The file name for a download, with the first day: snapdose-schedule-2026-12-02.ics */
export function calendarFileName(start: string): string {
  return `snapdose-schedule-${start}.ics`;
}

/** Saves the calendar file through the browser's download. */
export function downloadCalendar(contents: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
