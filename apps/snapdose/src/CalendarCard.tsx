/**
 * Download calendar: every timed dose as an event in the phone's own calendar, which can alert at each
 * dose time even when SnapDose is closed.
 */

import { calendarFile, calendarFileName, downloadCalendar, planCalendar, OPEN_ENDED_DAYS } from './utils/calendar.js';
import type { Medication } from './utils/schedule.js';

function dateText(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
}

export function CalendarCard({ meds, start }: { meds: Medication[]; start: string }) {
  const plan = planCalendar(meds, start);

  return (
    <section className="card" aria-labelledby="calendar-heading">
      <h3 className="card__title" id="calendar-heading">Add to your calendar</h3>
      {plan.doses.length === 0 ? (
        <p className="card__sub">No medicine on this schedule has a fixed time, so there is nothing to add.</p>
      ) : (
        <>
          <p className="card__sub" role="status">
            {plan.doses.length} {plan.doses.length === 1 ? 'dose' : 'doses'} from {dateText(plan.firstDay!)} to{' '}
            {dateText(plan.lastDay!)}, each as an event at its dose time with an alert. Your calendar can then
            remind you even when SnapDose is closed.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => downloadCalendar(calendarFile(plan), calendarFileName(start))}
          >
            Download calendar
          </button>
        </>
      )}
      {plan.openEnded.length > 0 && (
        <p className="hint">
          No end date is printed for {plan.openEnded.join(', ')}, so the calendar covers the first {OPEN_ENDED_DAYS} days.
          Download it again later to add more.
        </p>
      )}
      {plan.leftOff.length > 0 && (
        <p className="hint">Not in the calendar, because they have no fixed time: {plan.leftOff.join(', ')}.</p>
      )}
      <p className="hint">
        Open the file to add the events. If you change the medicines or the first day, download it again and
        remove the old events. Some calendar apps use their own alert settings instead of the alert in the file.
      </p>
    </section>
  );
}