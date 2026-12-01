/**
 * Tap-to-Fix screen for SnapFlyer: the event title, date and venue the vision router read are
 * tap-to-edit buttons. When the router failed they start empty and are typed in by hand.
 */

import { useState } from 'react';
import * as fix from './utils/tap-to-fix.js';
import type { EventFields, FieldName } from './utils/tap-to-fix.js';

export interface EventFixerProps {
  initialFields: EventFields;
  onSave: (fields: EventFields) => void;
  onCancel: () => void;
}

const FIELDS: Array<{ name: FieldName; label: string; icon: string; placeholder: string; empty: string }> = [
  { name: 'title', label: 'Event title', icon: '🎉', placeholder: 'Afrobeats Night', empty: 'No title, tap to add' },
  { name: 'date', label: 'Date and time', icon: '📅', placeholder: 'December 20, 2026 18:00', empty: 'No date, tap to add' },
  { name: 'venue', label: 'Venue', icon: '📍', placeholder: 'Hall B, 6FR5CHXQ+M2', empty: 'No venue, tap to add' },
];

export function EventFixer({ initialFields, onSave, onCancel }: EventFixerProps) {
  const [fields, setFields] = useState<EventFields>(initialFields);
  const [open, setOpen] = useState<FieldName | null>(null);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});

  const change = (name: FieldName, value: string) => {
    setFields(f => ({ ...f, [name]: value }));
    setErrors(e => ({ ...e, [name]: undefined }));
  };

  const done = () => {
    if (open === 'title' && !fields.title.trim()) {
      setErrors(fix.checkFields(fields));
      return;
    }
    setOpen(null);
  };

  const save = () => {
    const found = fix.checkFields(fields);
    if (found.title) {
      setErrors(found);
      setOpen('title');
      return;
    }
    onSave(fields);
  };

  const date = fix.describeDate(fields.date);
  const missing = FIELDS.filter(f => !fields[f.name].trim()).length;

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
            Tap the title, date or venue to change it. Saving builds the event page from these details.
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
                      autoFocus
                      autoComplete="off"
                      aria-invalid={Boolean(error)}
                      aria-describedby={`fix-field-${f.name}-note`}
                    />
                    {error ? (
                      <p className="fix-error" id={`fix-field-${f.name}-note`}>{error}</p>
                    ) : (
                      <p className="hint" id={`fix-field-${f.name}-note`}>{fieldHint(f.name, date)}</p>
                    )}
                  </div>
                  <div className="btn-row btn-row--grow">
                    <button type="button" className="btn btn--primary btn--sm" onClick={done}>Done</button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={`fix-line${error ? ' fix-line--error' : !value ? ' fix-line--missing' : ''}`}
                  onClick={() => setOpen(f.name)}
                  aria-label={`Edit ${f.label.toLowerCase()}: ${value || 'empty'}`}
                >
                  <span className="fix-line__icon" aria-hidden="true">{f.icon}</span>
                  <span className="fix-line__body">
                    <span className="fix-line__label">{f.label}</span>
                    <span className="fix-line__value">{value || f.empty}</span>
                    {f.name === 'date' && value && (
                      <span className="fix-line__meta">{date.calendar ? 'Calendar date' : 'Kept as printed text'}</span>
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

function fieldHint(name: FieldName, date: { calendar: boolean; iso: string | null }): string {
  if (name === 'title') return 'As printed on the flyer.';
  if (name === 'venue') return 'Include a plus code, such as 6FR5CHXQ+M2, to pin the venue on maps.';
  if (date.iso) {
    const when = new Date(date.iso).toLocaleString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    return `Read as ${when}, your time. Calendar file and timezone check will use it.`;
  }
  return 'Include the year, such as December 20, 2026 18:00, for a calendar file. Otherwise it is kept as text.';
}
