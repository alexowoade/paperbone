/**
 * Tap-to-Fix screen for SnapFlyer: the event title, date, start and end time, time zone and venue the
 * vision router read are tap-to-edit buttons. When the router failed they start empty and are typed in.
 */

import { useState } from 'react';
import * as fix from './utils/tap-to-fix.js';
import { describeEventTime, validZone, zoneLabel } from './utils/when.js';
import type { EventFields, FieldName } from './utils/tap-to-fix.js';

export interface EventFixerProps {
  initialFields: EventFields;
  /** This device's zone, used when the time zone field is empty. */
  deviceZone: string;
  onSave: (fields: EventFields) => void;
  onCancel: () => void;
}

const FIELDS: Array<{ name: FieldName; label: string; icon: string; placeholder: string; empty: string }> = [
  { name: 'title', label: 'Event title', icon: '🎉', placeholder: 'Afrobeats Night', empty: 'No title, tap to add' },
  { name: 'date', label: 'Date', icon: '📅', placeholder: '15 Oct - 14 Dec 2026', empty: 'No date, tap to add' },
  { name: 'startTime', label: 'Start time', icon: '🕑', placeholder: '14H', empty: 'Not on flyer, tap to add' },
  { name: 'endTime', label: 'End time', icon: '🕔', placeholder: '17H', empty: 'Not on flyer, tap to add' },
  { name: 'timezone', label: 'Time zone', icon: '🌍', placeholder: 'Europe/Brussels', empty: '' },
  { name: 'venue', label: 'Venue', icon: '📍', placeholder: 'Hall B, 6FR5CHXQ+M2', empty: 'No venue, tap to add' },
];

/** Zones offered while typing, where the browser can list them. */
const ZONES: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  } catch {
    return [];
  }
})();

export function EventFixer({ initialFields, deviceZone, onSave, onCancel }: EventFixerProps) {
  const [fields, setFields] = useState<EventFields>(initialFields);
  const [open, setOpen] = useState<FieldName | null>(null);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});

  const change = (name: FieldName, value: string) => {
    setFields(f => ({ ...f, [name]: value }));
    setErrors(e => ({ ...e, [name]: undefined }));
  };

  const done = () => {
    const found = fix.checkFields(fields);
    if (open && found[open]) {
      setErrors(e => ({ ...e, [open]: found[open] }));
      return;
    }
    setOpen(null);
  };

  const save = () => {
    const found = fix.checkFields(fields);
    const firstBad = FIELDS.find(f => found[f.name]);
    if (firstBad) {
      setErrors(found);
      setOpen(firstBad.name);
      return;
    }
    onSave(fields);
  };

  const resolved = fix.previewWhen(fields, deviceZone);
  const zoneShown = validZone(fields.timezone) ?? deviceZone;
  const preview = resolved
    ? describeEventTime({ date: resolved.start, endDate: resolved.end, timezone: resolved.timezone, when: fields }).calendar
    : null;
  const missing = FIELDS.filter(f => f.name !== 'timezone' && f.name !== 'endTime' && !fields[f.name].trim()).length;

  const shown = (name: FieldName, value: string, empty: string) => {
    if (name === 'timezone') return value ? `${zoneLabel(zoneShown)} (${zoneShown})` : `Your time zone, ${deviceZone}`;
    return value || empty;
  };

  return (
    <section className="card" aria-labelledby="fix-heading">
      <div className="card__head">
        <div>
          <p className="eyebrow">
            <span className="dot" aria-hidden="true" />
            Step 2 · Tap to fix
          </p>
          <h2 className="card__title" id="fix-heading">Check the event details</h2>
          <p className="card__sub">
            Tap a detail to change it. Saving builds the event page and the calendar file from these details.
          </p>
        </div>
        {missing > 0 && <span className="chip chip--warn">{missing} missing</span>}
      </div>

      <ul className="fix-list" aria-label="Event details">
        {FIELDS.map(f => {
          const value = fields[f.name].trim();
          const error = errors[f.name];
          return (
            <li className="fix-item" key={f.name}>
              {open === f.name ? (
                <div
                  className="fix-edit"
                  role="group"
                  aria-label={f.label}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
                      e.preventDefault();
                      done();
                    }
                  }}
                >
                  <div>
                    <label className="label" htmlFor={`fix-field-${f.name}`}>{f.label}</label>
                    <input
                      id={`fix-field-${f.name}`}
                      className="input"
                      value={fields[f.name]}
                      onChange={e => change(f.name, e.target.value)}
                      placeholder={f.placeholder}
                      list={f.name === 'timezone' && ZONES.length ? 'fix-zones' : undefined}
                      autoFocus
                      autoComplete="off"
                      autoCapitalize={f.name === 'timezone' ? 'off' : undefined}
                      aria-invalid={Boolean(error)}
                      aria-describedby={`fix-field-${f.name}-note`}
                    />
                    {f.name === 'timezone' && ZONES.length > 0 && (
                      <datalist id="fix-zones">
                        {ZONES.map(z => <option key={z} value={z} />)}
                      </datalist>
                    )}
                    {error ? (
                      <p className="fix-error" id={`fix-field-${f.name}-note`}>{error}</p>
                    ) : (
                      <p className="hint" id={`fix-field-${f.name}-note`}>{fieldHint(f.name, preview, deviceZone)}</p>
                    )}
                  </div>
                  <div className="btn-row btn-row--grow">
                    <button type="button" className="btn btn--primary btn--sm" onClick={done}>Done</button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={`fix-line${error ? ' fix-line--error' : !value && f.name !== 'timezone' ? ' fix-line--missing' : ''}`}
                  onClick={() => setOpen(f.name)}
                  aria-label={`Edit ${f.label.toLowerCase()}: ${f.name === 'timezone' ? shown(f.name, value, f.empty) : value || 'empty'}`}
                >
                  <span className="fix-line__icon" aria-hidden="true">{f.icon}</span>
                  <span className="fix-line__body">
                    <span className="fix-line__label">{f.label}</span>
                    <span className="fix-line__value">{shown(f.name, value, f.empty)}</span>
                    {f.name === 'date' && value && (
                      <span className="fix-line__meta">{resolved ? 'Calendar date' : 'Kept as printed text'}</span>
                    )}
                  </span>
                  <span className="fix-line__edit" aria-hidden="true">✎ Edit</span>
                </button>
              )}
              {open !== f.name && error && <p className="fix-error">{error}</p>}
            </li>
          );
        })}
      </ul>

      <div className="stack stack--sm fix-actions">
        <p className="hint" role="status">
          {preview ?? (fields.date.trim()
            ? 'This date is kept as printed text, so there is no calendar file. Include the year, such as 15 Oct 2026, for one.'
            : 'No date yet, so there is no calendar file.')}
        </p>
        <button type="button" className="btn btn--primary btn--block" onClick={save}>
          <span aria-hidden="true">✓</span>
          Save event page
        </button>
        <button type="button" className="btn btn--ghost btn--block" onClick={onCancel}>
          Discard changes
        </button>
      </div>
    </section>
  );
}

function fieldHint(name: FieldName, preview: string | null, deviceZone: string): string {
  switch (name) {
    case 'title': return 'As printed on the flyer.';
    case 'date': return 'A date or a range, such as 15 Oct - 14 Dec 2026. Include the year for a calendar file.';
    case 'startTime': return 'As printed, such as 14H, 14:00 or 2pm. Leave empty when the flyer gives no time.';
    case 'endTime': return 'Leave empty when the flyer gives no end time; the event then runs 2 hours.';
    case 'timezone': return `The venue's time zone, such as Europe/Brussels. Leave empty to use yours (${deviceZone}).`;
    case 'venue': return 'Include a plus code, such as 6FR5CHXQ+M2, to pin the venue on maps.';
  }
  return preview ?? '';
}
