/**
 * SnapDose - Paper-to-Schedule application (scaffold)
 *
 * Photo of a printed prescription -> the medicines read by the vision worker -> the user checks each
 * medicine (Tap-to-Fix) -> a medication schedule page. Spec: .kiro/specs/snapdose/requirements.md.
 *
 * A reading aid, not medical advice. The demo uses only the SAMPLE prescription in public/.
 */

import { useEffect, useRef, useState } from 'react';
import { MedicineFixer } from './MedicineFixer.tsx';
import { SchedulePage } from './SchedulePage.tsx';
import { Shell } from './Shell.tsx';
import { useReminders, RemindersCard } from './Reminders.tsx';
import * as vision from './utils/vision.js';
import * as share from './utils/share.js';
import type { Medication } from './utils/schedule.js';
import './styles.css';

export const SAMPLE_URL = '/sample-prescription.jpg';

/** Shown when the check screen reopens from a scan kept before a reload. */
export const RESTORED_NOTE = 'Your scan was restored from before the page reloaded. The photo is not kept, only the medicines read from it.';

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
  // A schedule confirmed earlier on this device opens straight away after a reload.
  const [saved] = useState(() => share.loadSchedule());
  // With no saved schedule, medicines read before a reload reopen the check screen. The photo is not kept.
  const [step, setStep] = useState<Step>(() => {
    if (saved) return { name: 'schedule', meds: saved.meds };
    const draft = share.loadDraft();
    return draft
      ? { name: 'check', preview: null, meds: draft, key: 0, note: RESTORED_NOTE, error: null }
      : { name: 'capture' };
  });
  const [start, setStart] = useState(() => saved?.start ?? today());

  // Only a schedule the user has confirmed is kept, and only the medicines as printed and the first day.
  const confirmedMeds = step.name === 'schedule' ? step.meds : null;
  useEffect(() => {
    if (confirmedMeds) share.saveSchedule({ meds: confirmedMeds, start });
  }, [confirmedMeds, start]);

  const reminders = useReminders();

  const clear = () => {
    share.clearSchedule();
    share.clearDraft();
    setStep({ name: 'capture' });
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const snapRef = useRef<HTMLInputElement>(null);

  async function read(image: Blob) {
    // A new photo: the last scan's draft goes before the worker is called.
    share.clearDraft();
    // A local preview only; some test environments have no object URLs, and the scan works without one.
    const preview = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(image) : null;
    setStep({ name: 'reading', preview });
    try {
      const reply = await vision.readPrescription(image);
      const meds = toMedications(reply);
      // Keep the medicines as read until they are confirmed or discarded, so a reload does not lose them.
      share.saveDraft(meds);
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
    // Picking the sample is picking a new photo, so the last draft goes even if the sample fails to load.
    share.clearDraft();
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
    <Shell tag="Prescription → Schedule">
        {/* Snap opens the rear camera on phones; desktop browsers ignore capture and show the file picker.
            Upload has no capture, so it opens the picker for an existing photo, such as one saved from WhatsApp. */}
        <input type="file" accept="image/*" capture="environment" ref={snapRef} onChange={onFile} className="sr-only" aria-label="Take a photo of the prescription" />
        <input type="file" accept="image/*" ref={fileRef} onChange={onFile} className="sr-only" aria-label="Upload a photo of the prescription" />

        {step.name === 'capture' && (
          <section className="card" aria-labelledby="capture-heading">
            <p className="eyebrow">Step 1 · Capture</p>
            <h2 className="card__title" id="capture-heading">Photograph the prescription</h2>
            <p className="card__sub">
              The photo is sent once to the Paperbone vision service (Google Gemini) to read the medicines.
              The photo is not saved. The medicines read from it are kept on this device, with no name, so a reload does not lose them; once you confirm them, the schedule stays until you remove it. For a demo, use the sample prescription; it is fictional and marked SAMPLE.
            </p>
            <div className="stack">
              <div className="row">
                <button type="button" className="btn btn--primary" onClick={() => snapRef.current?.click()}>📷 Snap</button>
                <button type="button" className="btn btn--ghost" onClick={() => fileRef.current?.click()}>🖼️ Upload</button>
              </div>
              <p className="hint">Snap opens the camera. Upload picks a photo you already have, including one saved from WhatsApp.</p>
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
              onConfirm={meds => {
                setStep({ name: 'schedule', meds });
                share.clearDraft();
                // Ask while the click is still the user's gesture, which Firefox and Safari require.
                reminders.offerOnSchedule();
              }}
            />
            <button type="button" className="btn btn--ghost" onClick={() => { share.clearDraft(); setStep({ name: 'capture' }); }}>Start again</button>
          </>
        )}

        {step.name === 'schedule' && (
          <>
            <SchedulePage
              meds={step.meds}
              start={start}
              onStartChange={setStart}
              onEdit={() => setStep({ name: 'check', preview: null, meds: step.meds, key: Date.now(), note: null, error: null })}
              onClear={clear}
              reminders={<RemindersCard reminders={reminders} meds={step.meds} start={start} />}
              shareLink={share.scheduleLink({ meds: step.meds, start })}
            />
            <button type="button" className="btn btn--ghost" onClick={() => setStep({ name: 'capture' })}>Scan another prescription</button>
          </>
        )}
    </Shell>
  );
}

export default App;
