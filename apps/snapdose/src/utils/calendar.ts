/**
 * Calendar (.ics) export: one event per dose, so the phone's own calendar can remind at each dose time
 * even when SnapDose is closed.
 *
 * The doses come from dosesBetween, which takes its times from buildSchedule: the same tested rules as
 * the schedule page and the in-app reminders. As-needed medicines and unreadable frequencies are never
 * in buildSchedule's timed slots, so they never become events.
 *
 * Times are floating local times (no time zone, RFC 5545 section 3.3.5 form 1), like the schedule page:
 * an 8:00 AM dose is at 8:00 AM on whatever clock the phone shows. Lines are folded at 75 octets (bytes)
 * with CRLF, never splitting a multi-byte character, per the protocol rules.
 */

import { dosesBetween, type DueDose } from './reminders.js';
import { buildSchedule, clockText, DAY_STARTS_AT_HOUR, lastDay, type Medication } from './schedule.js';

/** A medicine with no duration printed is put on the calendar for this many days. */
export const OPEN_ENDED_DAYS = 30;
/** Each event blocks this long in the calendar. */
const EVENT_MINUTES = 15;
const CRLF = '\r\n';
const MAX_OCTETS = 75;

export interface CalendarPlan {
  doses: DueDose[];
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

/** Every timed dose from the first day to the end of each course. */
export function planCalendar(meds: Medication[], start: string): CalendarPlan {
  const schedule = buildSchedule(meds, start);
  const openEndLast = lastDay(start, OPEN_ENDED_DAYS);
  const lastByMed = new Map<string, string>();
  const openEnded = new Set<string>();
  for (const slot of schedule.slots) {
    for (const line of slot.doses) {
      lastByMed.set(line.medId, line.until ?? openEndLast);
      if (line.until === null) openEnded.add(nameOf(line));
    }
  }
  const leftOff = [...schedule.asNeeded.map(nameOf), ...schedule.unclear.map(u => u.name)];
  if (lastByMed.size === 0) return { doses: [], openEnded: [], leftOff, firstDay: null, lastDay: null };

  const ends = [...lastByMed.values()].sort();
  const last = ends[ends.length - 1];
  const [y, m, d] = start.split('-').map(Number);
  const [ly, lm, ld] = last.split('-').map(Number);
  // From just before midnight on the first day to the small hours after the last day.
  const from = new Date(y, m - 1, d, 0, 0, 0, -1);
  const to = new Date(ly, lm - 1, ld + 1, DAY_STARTS_AT_HOUR, 0, 0, 0);
  const doses = dosesBetween(meds, start, from, to).filter(dose => dose.courseDay <= (lastByMed.get(dose.medId) ?? start));

  return { doses, openEnded: [...openEnded], leftOff, firstDay: start, lastDay: last };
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

/** A UID that stays the same for the same dose, so a calendar can recognise a re-imported event. */
function uid(dose: DueDose): string {
  const slug = `${dose.courseDay}-${pad(dose.time.hour)}${pad(dose.time.minute)}-${dose.name}-${dose.strength}`
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug}@snapdose.paperbone`;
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
  for (const dose of plan.doses) {
    const medicine = dose.strength ? `${dose.name} ${dose.strength}` : dose.name;
    const what = dose.dose || 'Dose not given on the schedule';
    const description = [
      [what, dose.instructions].filter(Boolean).join(', '),
      `${clockText(dose.time)} dose. Check the label before you take it.`,
      CALENDAR_NOTE,
    ].join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid(dose)}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${floating(dose.at)}`,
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
