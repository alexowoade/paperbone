/**
 * SnapDose - Paper-to-Schedule application (scaffold)
 *
 * Photo of a printed prescription -> the medicines read by the vision worker -> the user checks each
 * medicine (Tap-to-Fix) -> a medication schedule page. Spec: .kiro/specs/snapdose/requirements.md.
 *
 * A reading aid, not medical advice. The demo uses only the SAMPLE prescription in public/.
 */

import { useRef, useState } from 'react';
import { MedicineFixer } from './MedicineFixer.tsx';
import { SchedulePage } from './SchedulePage.tsx';
import * as vision from './utils/vision.js';
import type { Medication } from './utils/schedule.js';
import './styles.css';

export const SAMPLE_URL = '/sample-prescription.jpg';

type Step =
  | { name: 'capture' }
  | { name: 'reading'; preview: string | null }
  | { name: 'check'; preview: string | null; meds: Medication[]; key: number; note: string | null; error: string | null }
  | { name: 'schedule'; meds: Medication[] };

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toMedications(reply: vision.PrescriptionReply): Medication[] {
  const stamp = Date.now();
  return reply.medications.map((m, i) => ({
    id: `rx-${stamp}-${i}`,
    name: m.name,
    strength: m.strength ?? '',
    dose: m.dose ?? '',
    frequency: m.frequency ?? '',
    instructions: m.instructions ?? '',
    duration: m.duration ?? '',
  }));
}

function App() {
  const [step, setStep] = useState<Step>({ name: 'capture' });
  const [start, setStart] = useState(today);
  const fileRef = useRef<HTMLInputElement>(null);

  async function read(image: Blob) {
    // A local preview only; some test environments have no object URLs, and the scan works without one.
    const preview = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(image) : null;
    setStep({ name: 'reading', preview });
    try {
      const reply = await vision.readPrescription(image);
      const meds = toMedications(reply);
      setStep({
        name: 'check', preview, meds, key: Date.now(), error: null,
        note: meds.length === 0 ? 'No medicines could be read from this photo. Type them in below, or try a sharper, closer shot.' : null,
      });
    } catch (err) {
      // Tap-to-Fix floor: the medicines can still be typed in from the paper.
      console.error('Prescription scan failed:', err);
      const message = err instanceof vision.VisionError ? err.message : 'Something went wrong reading this photo.';
      setStep({ name: 'check', preview, meds: [], key: Date.now(), note: null, error: `${message} Type the medicines in below from the prescription.` });
    }
  }

  async function useSample() {
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await read(await res.blob());
    } catch (err) {
      console.error('Could not load the sample prescription:', err);
      setStep({ name: 'check', preview: null, meds: [], key: Date.now(), note: null, error: 'The sample prescription could not be loaded.' });
    }
  }

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void read(file);
  };

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand__mark" aria-hidden="true">💊</span>
        <span className="brand__text">
          <span className="brand__name">SnapDose</span>
          <span className="brand__tag">Prescription → Schedule</span>
        </span>
      </header>

      <p className="disclaimer" role="note">
        A reading aid, not medical advice. Check every medicine and dose against the label, and with your
        pharmacist or doctor, before you follow this schedule.
      </p>

      <main className="main">
        <input type="file" accept="image/*" ref={fileRef} onChange={onFile} className="sr-only" aria-label="Prescription photo" />

        {step.name === 'capture' && (
          <section className="card" aria-labelledby="capture-heading">
            <p className="eyebrow">Step 1 · Capture</p>
            <h2 className="card__title" id="capture-heading">Photograph the prescription</h2>
            <p className="card__sub">
              The photo is sent once to the Paperbone vision service (Google Gemini) to read the medicines.
              Nothing is saved. For a demo, use the sample prescription; it is fictional and marked SAMPLE.
            </p>
            <div className="stack">
              <button type="button" className="btn btn--primary" onClick={() => fileRef.current?.click()}>📷 Snap prescription</button>
              <button type="button" className="btn btn--ghost" onClick={() => void useSample()}>Use the SAMPLE prescription</button>
            </div>
          </section>
        )}

        {step.name === 'reading' && (
          <section className="card" aria-live="polite">
            {step.preview && <img className="snapshot" src={step.preview} alt="Prescription being read" />}
            <p className="card__title">Reading the medicines…</p>
            <p className="hint">This can take up to a minute.</p>
          </section>
        )}

        {step.name === 'check' && (
          <>
            {step.preview && <img className="snapshot" src={step.preview} alt="Scanned prescription" />}
            {step.error && <p className="notice notice--error" role="alert">{step.error}</p>}
            {step.note && <p className="notice">{step.note}</p>}
            <MedicineFixer
              key={step.key}
              initial={step.meds}
              onConfirm={meds => setStep({ name: 'schedule', meds })}
            />
            <button type="button" className="btn btn--ghost" onClick={() => setStep({ name: 'capture' })}>Start again</button>
          </>
        )}

        {step.name === 'schedule' && (
          <>
            <SchedulePage
              meds={step.meds}
              start={start}
              onStartChange={setStart}
              onEdit={() => setStep({ name: 'check', preview: null, meds: step.meds, key: Date.now(), note: null, error: null })}
            />
            <button type="button" className="btn btn--ghost" onClick={() => setStep({ name: 'capture' })}>Scan another prescription</button>
          </>
        )}
      </main>
    </div>
  );
}

export default App;
