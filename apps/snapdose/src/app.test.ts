import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as vision from './utils/vision.js';
import App, { SAMPLE_URL } from './App.tsx';
import { render, button, buttons, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPrescription: vi.fn() };
});

/** What the worker returns for the SAMPLE prescription (public/sample-prescription.jpg). */
const SAMPLE_REPLY: vision.PrescriptionReply = {
  type: 'prescription',
  confidence: 0.93,
  medications: [
    { name: 'Amoxicillin', strength: '500 mg', dose: '1 capsule', frequency: 'TDS', instructions: 'after food', duration: '7 days' },
    { name: 'Paracetamol', strength: '500 mg', dose: '2 tablets', frequency: 'every 6 hours when required', instructions: 'for pain. Max 8 tablets in 24 hours', duration: null },
    { name: 'Omeprazole', strength: '20 mg', dose: '1 capsule', frequency: 'OD', instructions: 'before breakfast', duration: '14 days' },
    { name: 'Cetirizine', strength: '10 mg', dose: '1 tablet', frequency: 'nocte', instructions: null, duration: '5 days' },
  ],
  metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
};

describe('parsePrescriptionReply', () => {
  it('keeps named medicines, trims text and turns empty fields into null', () => {
    const parsed = vision.parsePrescriptionReply({
      type: 'prescription', confidence: 1.4,
      medications: [{ name: ' Amoxicillin ', strength: '', dose: '1 capsule' }, { dose: '2 tablets' }, null],
    })!;
    expect(parsed.confidence).toBe(1);
    expect(parsed.medications).toEqual([
      { name: 'Amoxicillin', strength: null, dose: '1 capsule', frequency: null, instructions: null, duration: null },
    ]);
  });

  it('rejects replies in another shape', () => {
    expect(vision.parsePrescriptionReply(null)).toBeNull();
    expect(vision.parsePrescriptionReply({ type: 'price-list', confidence: 0.9, items: [] })).toBeNull();
    expect(vision.parsePrescriptionReply({ type: 'prescription', confidence: '0.9', medications: [] })).toBeNull();
    expect(vision.parsePrescriptionReply({ type: 'prescription', confidence: 0.9, medications: 'none' })).toBeNull();
  });
});

/** A file in apps/snapdose, whether the tests run from the app folder or the repo root. */
function appFile(relative: string): string {
  const here = path.resolve(relative);
  return fs.existsSync(here) ? here : path.resolve('apps/snapdose', relative);
}

describe('the SAMPLE prescription', () => {
  it('ships with the app, within the upload budget', () => {
    const file = appFile('public/sample-prescription.jpg');
    const bytes = fs.readFileSync(file);
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff])); // a JPEG
    expect(bytes.length).toBeLessThan(400 * 1024);
    expect(SAMPLE_URL).toBe('/sample-prescription.jpg');
  });

  it('is generated from a script that marks it SAMPLE and fictional', () => {
    const script = fs.readFileSync(appFile('scripts/make-sample-prescription.mjs'), 'utf8');
    expect(script).toContain('SAMPLE · NOT A REAL PRESCRIPTION · DEMO ONLY');
    expect(script).toContain('Sample Patient (fictional)');
    expect(script).toContain('Do not dispense.');
  });
});

describe('SnapDose app', () => {
  let app: Rendered;
  const readPrescription = vi.mocked(vision.readPrescription);

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    app = await render(App);
  });
  afterEach(() => {
    app.unmount();
    readPrescription.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const c = () => app.container;
  const cards = () => buttons(c(), /^Edit medicine \d+:/).map(b => text(b));
  const slots = () => Array.from(c().querySelectorAll('.slot')).map(s => [
    text(s.querySelector('.slot__clock')!), Array.from(s.querySelectorAll('.dose__name')).map(text),
  ]);
  const tick = (box: boolean) => click(c().querySelector<HTMLInputElement>('.check input')!).then(() =>
    expect(c().querySelector<HTMLInputElement>('.check input')!.checked).toBe(box));

  it('reads the SAMPLE prescription, lets the user check each medicine, and shows the schedule', async () => {
    const fetchMock = vi.fn(async () => new Response(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })));
    vi.stubGlobal('fetch', fetchMock);
    readPrescription.mockResolvedValueOnce(SAMPLE_REPLY);

    expect(c().textContent).toContain('A reading aid, not medical advice.');
    await click(button(c(), 'Use the SAMPLE prescription'));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    expect(fetchMock).toHaveBeenCalledWith('/sample-prescription.jpg');

    expect(cards()).toEqual([
      'Amoxicillin 500 mg1 capsule · TDS · after food · 7 days3 times a day: 8:00 AM, 2:00 PM, 8:00 PM, for 7 days✎ Edit',
      'Paracetamol 500 mg2 tablets · every 6 hours when required · for pain. Max 8 tablets in 24 hoursAs needed, at least 6 hours apart, no more than 8 tablets in 24 hours✎ Edit',
      'Omeprazole 20 mg1 capsule · OD · before breakfast · 14 daysOnce a day, before breakfast: 7:30 AM, for 14 days✎ Edit',
      'Cetirizine 10 mg1 tablet · nocte · 5 daysOnce a day at night: 9:00 PM, for 5 days✎ Edit',
    ]);

    // The schedule needs the user's confirmation first.
    await click(button(c(), 'Show my schedule'));
    expect(c().textContent).toContain('Tick the box to confirm you have checked each medicine');
    expect(c().querySelector('.slot')).toBeNull();

    await tick(true);
    await click(button(c(), 'Show my schedule'));
    expect(c().textContent).toContain('Your medication schedule');
    expect(slots()).toEqual([
      ['7:30 AM', ['Omeprazole 20 mg']],
      ['8:00 AM', ['Amoxicillin 500 mg']],
      ['2:00 PM', ['Amoxicillin 500 mg']],
      ['8:00 PM', ['Amoxicillin 500 mg']],
      ['9:00 PM', ['Cetirizine 10 mg']],
    ]);
    expect(text(c().querySelector('#prn-heading')!.closest('section')!)).toContain('Paracetamol 500 mg2 tablets');
    expect(c().textContent).toContain('A reading aid, not medical advice.');

    // The course end dates follow the first day.
    await type(field(c(), 'First day'), '2026-12-02');
    const amox = Array.from(c().querySelectorAll('.slot')[1].querySelectorAll('.dose'))[0];
    expect(text(amox)).toContain('Until Tue, Dec 8, 2026');
  });

  it('offers Snap (rear camera) and Upload (file picker), both reading the photo the same way', async () => {
    const [snap, upload] = Array.from(c().querySelectorAll<HTMLInputElement>('input[type=file]'));
    expect(snap.getAttribute('capture')).toBe('environment');
    expect(upload.hasAttribute('capture')).toBe(false);
    const snapPicker = vi.spyOn(snap, 'click').mockImplementation(() => {});
    const uploadPicker = vi.spyOn(upload, 'click').mockImplementation(() => {});
    await click(button(c(), /^\W*Snap$/));
    expect([snapPicker.mock.calls.length, uploadPicker.mock.calls.length]).toEqual([1, 0]);
    await click(button(c(), /^\W*Upload$/));
    expect([snapPicker.mock.calls.length, uploadPicker.mock.calls.length]).toEqual([1, 1]);

    readPrescription.mockResolvedValueOnce(SAMPLE_REPLY);
    await pickFile(upload, new File([new Uint8Array([1])], 'rx.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    expect(cards()).toHaveLength(4);
  });

  it('lets the user fix a misread medicine, delete a wrong one and add a missing one', async () => {
    readPrescription.mockResolvedValueOnce({
      ...SAMPLE_REPLY,
      medications: [
        { name: 'Amoxicilin', strength: '500 mg', dose: '1 capsule', frequency: 'TOS', instructions: null, duration: '7 days' },
        { name: 'Qty: 21', strength: null, dose: null, frequency: null, instructions: null, duration: null },
      ],
    });
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'rx.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    // A misread frequency is flagged, not guessed.
    expect(cards()[0]).toContain('"TOS" could not be read. Check with your pharmacist.');

    await click(button(c(), 'Edit medicine 1:'));
    await type(field(c(), 'Medicine'), 'Amoxicillin');
    await type(field(c(), 'How often'), 'TDS');
    await click(button(c(), /^Done$/));
    await click(button(c(), 'Edit medicine 2:'));
    await click(button(c(), 'Delete medicine'));
    await click(button(c(), 'Add medicine'));
    await type(field(c(), 'Medicine'), 'Ibuprofen');
    await type(field(c(), 'Strength'), '200 mg');
    await type(field(c(), 'Dose'), '1 tablet');
    await type(field(c(), 'How often'), 'BD');
    await type(field(c(), 'Instructions'), 'with food');
    await click(button(c(), /^Done$/));

    await tick(true);
    await click(button(c(), 'Show my schedule'));
    expect(slots()).toEqual([
      ['8:00 AM', ['Amoxicillin 500 mg', 'Ibuprofen 200 mg']],
      ['2:00 PM', ['Amoxicillin 500 mg']],
      ['8:00 PM', ['Amoxicillin 500 mg', 'Ibuprofen 200 mg']],
    ]);
  });

  it('puts a medicine with an unreadable frequency under Ask your pharmacist, not on the schedule', async () => {
    readPrescription.mockResolvedValueOnce({
      ...SAMPLE_REPLY,
      medications: [{ name: 'Prednisolone', strength: '5 mg', dose: '6 tablets', frequency: 'as directed', instructions: null, duration: null }],
    });
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'rx.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    await tick(true);
    await click(button(c(), 'Show my schedule'));
    expect(c().querySelector('.slot')).toBeNull();
    expect(text(c().querySelector('#unclear-heading')!.closest('section')!)).toContain('Prednisolone"as directed" could not be read. Check with your pharmacist.');
  });

  it('opens empty when the vision service fails, so the medicines can be typed in', async () => {
    readPrescription.mockRejectedValueOnce(new vision.VisionError('All vision providers unavailable. Use local Tap-to-Fix.'));
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'rx.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    expect(c().textContent).toContain('All vision providers unavailable. Use local Tap-to-Fix. Type the medicines in below from the prescription.');
    expect(c().textContent).toContain('No medicines yet');

    await tick(true);
    await click(button(c(), 'Show my schedule'));
    expect(c().textContent).toContain('Add at least one medicine.');

    await click(button(c(), 'Add medicine'));
    await click(button(c(), 'Show my schedule'));
    expect(c().textContent).toContain('Enter the medicine name, or delete this medicine.');
    await type(field(c(), 'Medicine'), 'Metformin');
    await type(field(c(), 'Dose'), '1 tablet');
    await type(field(c(), 'How often'), 'twice daily');
    await click(button(c(), /^Done$/));
    // Editing cleared the confirmation, so it must be ticked again.
    expect(c().querySelector<HTMLInputElement>('.check input')!.checked).toBe(false);
    await tick(true);
    await click(button(c(), 'Show my schedule'));
    expect(slots()).toEqual([['8:00 AM', ['Metformin']], ['8:00 PM', ['Metformin']]]);
  });

  it('can go back from the schedule to change the medicines', async () => {
    readPrescription.mockResolvedValueOnce(SAMPLE_REPLY);
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'rx.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    await tick(true);
    await click(button(c(), 'Show my schedule'));
    await click(button(c(), 'Change the medicines'));
    expect(cards()).toHaveLength(4);
  });
});
