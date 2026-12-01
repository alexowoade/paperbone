/**
 * The medication schedule: the day's doses grouped by time, as-needed medicines apart, and anything
 * the app could not read listed for the pharmacist.
 */

import { buildSchedule, clockText, partOfDay, type Medication, type DoseLine } from './utils/schedule.js';

function dateText(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function Dose({ line }: { line: DoseLine }) {
  return (
    <li className="dose">
      <span className="dose__name">{line.name}{line.strength && <span className="med__strength"> {line.strength}</span>}</span>
      <span className="dose__amount">{line.dose || 'Dose not given'}</span>
      {line.instructions && <span className="dose__note">{line.instructions}</span>}
      <span className="dose__until">{line.until ? `Until ${dateText(line.until)}` : 'No end date printed'}</span>
    </li>
  );
}

export interface SchedulePageProps {
  meds: Medication[];
  start: string;
  onStartChange: (iso: string) => void;
  onEdit: () => void;
}

export function SchedulePage({ meds, start, onStartChange, onEdit }: SchedulePageProps) {
  const schedule = buildSchedule(meds, start);

  return (
    <>
      <section className="card" aria-labelledby="schedule-heading">
        <p className="eyebrow">Step 3 · Schedule</p>
        <h2 className="card__title" id="schedule-heading">Your medication schedule</h2>
        <div className="field-inline">
          <label className="label" htmlFor="start-date">First day</label>
          <input id="start-date" type="date" className="input" value={start} onChange={e => e.target.value && onStartChange(e.target.value)} />
        </div>

        {schedule.slots.length === 0 ? (
          <p className="hint">No medicine has a fixed time of day.</p>
        ) : (
          <ol className="slots" aria-label="Doses by time of day">
            {schedule.slots.map(slot => (
              <li className="slot" key={`${slot.time.hour}:${slot.time.minute}`}>
                <p className="slot__time">
                  <span className="slot__clock">{clockText(slot.time)}</span>
                  <span className="slot__part">{partOfDay(slot.time)}</span>
                </p>
                <ul className="doses">
                  {slot.doses.map(line => <Dose key={line.medId} line={line} />)}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>

      {schedule.asNeeded.length > 0 && (
        <section className="card" aria-labelledby="prn-heading">
          <h3 className="card__title" id="prn-heading">Only when needed</h3>
          <p className="card__sub">Not at fixed times. Take only as the prescription says.</p>
          <ul className="doses">
            {schedule.asNeeded.map(line => (
              <li className="dose" key={line.medId}>
                <span className="dose__name">{line.name}{line.strength && <span className="med__strength"> {line.strength}</span>}</span>
                <span className="dose__amount">{line.dose || 'Dose not given'}</span>
                <span className="dose__note">{line.label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {schedule.unclear.length > 0 && (
        <section className="card card--warn" aria-labelledby="unclear-heading">
          <h3 className="card__title" id="unclear-heading">Ask your pharmacist</h3>
          <p className="card__sub">These are not on the schedule because the app could not read when to take them.</p>
          <ul className="doses">
            {schedule.unclear.map(u => (
              <li className="dose" key={u.medId}>
                <span className="dose__name">{u.name}</span>
                <span className="dose__note">{u.label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button type="button" className="btn btn--ghost" onClick={onEdit}>✎ Change the medicines</button>
    </>
  );
}
