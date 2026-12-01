/**
 * The medication schedule: the day's doses grouped by time, as-needed medicines apart, and anything
 * the app could not read listed for the pharmacist.
 */

import { useEffect, useRef, useState } from 'react';
import { buildSchedule, clockText, partOfDay, type Medication, type DoseLine } from './utils/schedule.js';
import * as share from './utils/share.js';
import { CalendarCard } from './CalendarCard.tsx';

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
  onStartChange?: (iso: string) => void;
  onEdit?: () => void;
  /** Removes the saved schedule from this device. */
  onClear?: () => void;
  /** The share link for this schedule; null on the viewer, which does not re-share. */
  shareLink?: string | null;
  /** The dose reminders card; studio only. */
  reminders?: React.ReactNode;
  /** The shared copy on the viewer origin: no editing, saving or sharing. */
  readOnly?: boolean;
}

export function SchedulePage({ meds, start, onStartChange, onEdit, onClear, reminders, shareLink = null, readOnly = false }: SchedulePageProps) {
  const schedule = buildSchedule(meds, start);

  return (
    <>
      <section className="card" aria-labelledby="schedule-heading">
        <p className="eyebrow">{readOnly ? 'Shared schedule' : 'Step 3 · Schedule'}</p>
        <h2 className="card__title" id="schedule-heading">{readOnly ? 'Medication schedule' : 'Your medication schedule'}</h2>
        {readOnly ? (
          <p className="card__sub">
            Shared from SnapDose, starting {dateText(start)}. The person who shared it checked these medicines
            against their prescription. Check with the pharmacist before helping with any dose.
          </p>
        ) : (
          <div className="field-inline">
            <label className="label" htmlFor="start-date">First day</label>
            <input id="start-date" type="date" className="input" value={start} onChange={e => e.target.value && onStartChange?.(e.target.value)} />
          </div>
        )}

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

      {!readOnly && <CalendarCard meds={meds} start={start} />}

      {!readOnly && reminders}

      {!readOnly && shareLink && <ShareCard link={shareLink} />}

      {!readOnly && onEdit && <button type="button" className="btn btn--ghost" onClick={onEdit}>✎ Change the medicines</button>}
      {!readOnly && onClear && (
        <button type="button" className="btn btn--danger" onClick={onClear}>Remove this schedule from this device</button>
      )}
    </>
  );
}

/** The share link for family or a carer, with Copy and a WhatsApp button. */
function ShareCard({ link }: { link: string }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => setCopy('idle'), [link]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopy('copied');
    } catch {
      // No clipboard access: select the link for a manual copy.
      inputRef.current?.focus();
      inputRef.current?.select();
      setCopy('manual');
    }
  };

  return (
    <section className="card" aria-labelledby="share-heading">
      <h3 className="card__title" id="share-heading">Share with family or a carer</h3>
      <p className="card__sub">
        The link opens this schedule, read-only, on {new URL(share.VIEW_ORIGIN).hostname}. It holds the
        medicines and the first day, and no name. Anyone with the link can see these medicines, so send it
        only to people you trust.
      </p>
      <div>
        <label className="label" htmlFor="share-link">Schedule link</label>
        <div className="share-link">
          <input id="share-link" ref={inputRef} className="input" value={link} readOnly onFocus={e => e.currentTarget.select()} />
          <button type="button" className="btn btn--primary" onClick={copyLink}>Copy</button>
        </div>
        <p className="hint" role="status" aria-live="polite">
          {copy === 'copied' && 'Link copied.'}
          {copy === 'manual' && 'Copying is blocked here. The link is selected; copy it from your keyboard menu.'}
        </p>
      </div>
      <a className="btn btn--ghost" href={share.whatsAppShareUrl(link)} target="_blank" rel="noopener noreferrer">
        Share on WhatsApp
      </a>
    </section>
  );
}
