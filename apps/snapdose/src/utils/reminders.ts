/**
 * Dose reminders: which doses on the saved schedule fall due in a time window.
 *
 * The times come from buildSchedule, the same tested rules as the schedule page, so a reminder can only
 * ever be for a dose the page shows at that time. As-needed medicines and medicines whose frequency
 * could not be read are never in buildSchedule's timed slots, so they never get a reminder.
 *
 * Times are this device's local wall-clock time, like the schedule page.
 */

import { buildSchedule, clockText, DAY_STARTS_AT_HOUR, type Clock, type Medication } from './schedule.js';

export interface DueDose {
  /** Stable for one dose on one day: used to show each reminder once. */
  key: string;
  at: Date;
  /** The course day this dose belongs to (YYYY-MM-DD); a small-hours dose falls on the next date. */
  courseDay: string;
  medId: string;
  time: Clock;
  name: string;
  strength: string;
  dose: string;
  instructions: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayAt(iso: string, offsetDays: number, time: Clock): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d + offsetDays, time.hour, time.minute, 0, 0);
}

/**
 * Doses due after `from` and up to and including `to`, in time order. A dose belongs to a course day
 * from its first day to its last day; a dose before DAY_STARTS_AT_HOUR is the small hours after that
 * course day, so it falls on the next calendar date.
 */
export function dosesBetween(meds: Medication[], start: string, from: Date, to: Date): DueDose[] {
  if (to <= from) return [];
  const schedule = buildSchedule(meds, start);
  const due: DueDose[] = [];

  // Course days that can have a dose in the window: the day before `from` (small-hours doses) to `to`.
  for (let t = from.getTime() - DAY_MS; t <= to.getTime() + DAY_MS; t += DAY_MS) {
    const courseDay = isoDay(new Date(t));
    if (courseDay < start) continue;
    for (const slot of schedule.slots) {
      const at = dayAt(courseDay, slot.time.hour < DAY_STARTS_AT_HOUR ? 1 : 0, slot.time);
      if (at <= from || at > to) continue;
      for (const line of slot.doses) {
        if (line.until !== null && courseDay > line.until) continue;
        due.push({
          key: `${courseDay}|${clockText(slot.time)}|${line.medId}`,
          at,
          courseDay,
          medId: line.medId,
          time: slot.time,
          name: line.name,
          strength: line.strength,
          dose: line.dose,
          instructions: line.instructions,
        });
      }
    }
  }
  const seen = new Set<string>();
  return due
    .filter(d => (seen.has(d.key) ? false : (seen.add(d.key), true)))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The next doses due after `now` (all doses at that same time), within two weeks; empty when none. */
export function nextDoses(meds: Medication[], start: string, now: Date): DueDose[] {
  const upcoming = dosesBetween(meds, start, now, new Date(now.getTime() + 14 * DAY_MS));
  if (upcoming.length === 0) return [];
  const first = upcoming[0].at.getTime();
  return upcoming.filter(d => d.at.getTime() === first);
}

/** The notification for one dose: the medicine and dose, and a reminder to check the label. */
export function reminderText(d: DueDose): { title: string; body: string } {
  const medicine = d.strength ? `${d.name} ${d.strength}` : d.name;
  const body = [
    d.dose || 'Dose not given on the schedule',
    d.instructions,
    `${clockText(d.time)} dose. Check the label before you take it.`,
  ].filter(Boolean).join(' · ');
  return { title: `Time for ${medicine}`, body };
}
