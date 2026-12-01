/**
 * Check the medicines (Tap-to-Fix): every medicine read from the prescription is a card. Tap a card to
 * edit it, add a medicine the photo missed, or delete a wrong one. Each card says how the app read the
 * frequency and duration, so the user can see what will go on the schedule before confirming.
 */

import { useState } from 'react';
import { describeMedication, parseFrequency, type Medication } from './utils/schedule.js';

const FIELDS: Array<{ key: keyof Omit<Medication, 'id'>; label: string; placeholder: string; hint: string }> = [
  { key: 'name', label: 'Medicine', placeholder: 'Amoxicillin', hint: 'As printed on the prescription.' },
  { key: 'strength', label: 'Strength', placeholder: '500 mg', hint: 'For example 500 mg or 5 mg/5 ml.' },
  { key: 'dose', label: 'Dose', placeholder: '1 capsule', hint: 'How much each time, for example 1 capsule or 5 ml.' },
  { key: 'frequency', label: 'How often', placeholder: 'TDS', hint: 'As printed: TDS, twice a day, every 6 hours, nocte, 1-0-1, when required.' },
  { key: 'instructions', label: 'Instructions', placeholder: 'after food', hint: 'For example after food, before breakfast, maximum 8 in 24 hours.' },
  { key: 'duration', label: 'For how long', placeholder: '7 days', hint: 'For example 7 days or 2 weeks. Leave empty if not printed.' },
];

let added = 0;

export interface MedicineFixerProps {
  initial: Medication[];
  onConfirm: (meds: Medication[]) => void;
}

export function MedicineFixer({ initial, onConfirm }: MedicineFixerProps) {
  const [meds, setMeds] = useState<Medication[]>(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (id: string, key: keyof Medication, value: string) => {
    setMeds(ms => ms.map(m => (m.id === id ? { ...m, [key]: value } : m)));
    setChecked(false); // a change needs checking again
    setError(null);
  };

  const add = () => {
    const med: Medication = { id: `added-${++added}`, name: '', strength: '', dose: '', frequency: '', instructions: '', duration: '' };
    setMeds(ms => [...ms, med]);
    setOpen(med.id);
    setChecked(false);
  };

  const remove = (id: string) => {
    setMeds(ms => ms.filter(m => m.id !== id));
    setOpen(null);
    setChecked(false);
  };

  const done = (med: Medication) => {
    if (!med.name.trim()) {
      setError('Enter the medicine name, or delete this medicine.');
      return;
    }
    setError(null);
    setOpen(null);
  };

  const confirm = () => {
    const unnamed = meds.find(m => !m.name.trim());
    if (unnamed) {
      setOpen(unnamed.id);
      setError('Enter the medicine name, or delete this medicine.');
      return;
    }
    if (meds.length === 0) {
      setError('Add at least one medicine.');
      return;
    }
    if (!checked) {
      setError('Tick the box to confirm you have checked each medicine against the prescription.');
      return;
    }
    onConfirm(meds.map(m => ({ ...m, name: m.name.trim() })));
  };

  return (
    <section className="card" aria-labelledby="fix-heading">
      <p className="eyebrow">Step 2 · Check</p>
      <h2 className="card__title" id="fix-heading">Check each medicine</h2>
      <p className="card__sub">
        Compare every line with the prescription. Tap a medicine to correct it, add one the photo missed,
        or delete one that is wrong.
      </p>

      {meds.length === 0 ? (
        <div className="empty">
          <p className="empty__title">No medicines yet</p>
          <p className="empty__text">Tap Add medicine and type each one from the prescription.</p>
        </div>
      ) : (
        <ul className="meds" aria-label="Medicines">
          {meds.map((med, i) => {
            const reading = describeMedication(med);
            const unclear = parseFrequency(med.frequency, med.instructions).kind === 'unknown';
            return (
              <li key={med.id}>
                {open === med.id ? (
                  <div className="med-edit" role="group" aria-label={`Medicine ${i + 1}`}>
                    {FIELDS.map(f => (
                      <div key={f.key}>
                        <label className="label" htmlFor={`${med.id}-${f.key}`}>{f.label}</label>
                        <input
                          id={`${med.id}-${f.key}`}
                          className="input"
                          value={med[f.key]}
                          onChange={e => update(med.id, f.key, e.target.value)}
                          placeholder={f.placeholder}
                          autoComplete="off"
                          autoFocus={f.key === 'name'}
                        />
                        <p className="hint">{f.hint}</p>
                      </div>
                    ))}
                    <p className={unclear ? 'reading reading--warn' : 'reading'}>{reading}</p>
                    <div className="row">
                      <button type="button" className="btn btn--primary" onClick={() => done(med)}>Done</button>
                      <button type="button" className="btn btn--danger" onClick={() => remove(med.id)}>Delete medicine</button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`med${unclear ? ' med--warn' : ''}`}
                    onClick={() => { setOpen(med.id); setError(null); }}
                    aria-label={`Edit medicine ${i + 1}: ${med.name || 'unnamed'}`}
                  >
                    <span className="med__name">{med.name || 'Unnamed medicine'} {med.strength && <span className="med__strength">{med.strength}</span>}</span>
                    <span className="med__line">{[med.dose, med.frequency, med.instructions, med.duration].filter(Boolean).join(' · ') || 'No directions yet'}</span>
                    <span className={unclear ? 'reading reading--warn' : 'reading'}>{reading}</span>
                    <span className="med__edit" aria-hidden="true">✎ Edit</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="stack">
        <button type="button" className="btn btn--ghost" onClick={add}>＋ Add medicine</button>
        <label className="check">
          <input type="checkbox" checked={checked} onChange={e => { setChecked(e.target.checked); setError(null); }} />
          <span>I have checked each medicine, dose and direction against the prescription.</span>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn btn--primary" onClick={confirm}>Show my schedule</button>
      </div>
    </section>
  );
}
