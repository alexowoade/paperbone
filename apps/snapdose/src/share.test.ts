import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import LZString from 'lz-string';
import * as share from './utils/share.js';
import * as vision from './utils/vision.js';
import App, { RESTORED_NOTE } from './App.tsx';
import { ScheduleViewer } from './ScheduleViewer.tsx';
import { DISCLAIMER } from './Shell.tsx';
import { render, button, buttons, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';
import type { Medication } from './utils/schedule.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPrescription: vi.fn() };
});

const med = (id: string, name: string, strength: string, dose: string, frequency: string, instructions: string, duration: string): Medication =>
  ({ id, name, strength, dose, frequency, instructions, duration });
const SAMPLE = [
  med('a', 'Amoxicillin', '500 mg', '1 capsule', 'TDS', 'after food', '7 days'),
  med('p', 'Paracetamol', '500 mg', '2 tablets', 'every 6 hours', 'when required for pain, Max 8 tablets in 24 hours', ''),
  med('o', 'Omeprazole', '20 mg', '1 capsule', 'OD', 'before breakfast', '14 days'),
  med('c', 'Cetirizine', '10 mg', '1 tablet', 'nocte', '', '5 days'),
];
const strip = (meds: Medication[]) => meds.map(({ id: _id, ...rest }) => rest);

function repack(link: string, edit: (o: Record<string, unknown>) => unknown): string {
  const o = JSON.parse(LZString.decompressFromEncodedURIComponent(new URL(link).hash.slice(3))!);
  return '#d=' + LZString.compressToEncodedURIComponent(JSON.stringify(edit(o)));
}

describe('schedule link', () => {
  it('puts the medicines and first day in the #d= fragment of the viewer origin', () => {
    const link = share.scheduleLink({ meds: SAMPLE, start: '2026-12-02' });
    expect(link.startsWith('https://snapdose-view.pages.dev/#d=')).toBe(true);
    expect(new URL(link).search).toBe('');
    const back = share.parseScheduleLink(new URL(link).hash)!;
    expect(back.start).toBe('2026-12-02');
    expect(strip(back.meds)).toEqual(strip(SAMPLE));
  });

  it('carries only the medicine fields as printed and the first day: no times, ids or other data', () => {
    const link = share.scheduleLink({ meds: SAMPLE, start: '2026-12-02' });
    const o = JSON.parse(LZString.decompressFromEncodedURIComponent(new URL(link).hash.slice(3))!);
    expect(Object.keys(o).sort()).toEqual(['m', 's', 'v']);
    expect(o.m[0]).toEqual(['Amoxicillin', '500 mg', '1 capsule', 'TDS', 'after food', '7 days']);
    expect(JSON.stringify(o)).not.toMatch(/8:00|14:00|AM|PM|"id"|rx-/);
  });

  it('rejects anything that is not a well-formed schedule', () => {
    const link = share.scheduleLink({ meds: SAMPLE, start: '2026-12-02' });
    const bad = [
      '', '#s=abc', '#d=', '#d=garbage', '#d=' + 'A'.repeat(9000),
      repack(link, o => ({ ...o, v: 2 })),
      repack(link, o => ({ ...o, s: '2026-13-45' })),
      repack(link, o => ({ ...o, m: [] })),
      repack(link, o => ({ ...o, m: [['', '', '', '', '', '']] })),
      repack(link, o => ({ ...o, m: [['Amoxicillin', '500 mg']] })),
      repack(link, o => ({ ...o, m: [['A'.repeat(201), '', '', 'OD', '', '']] })),
      repack(link, o => ({ ...o, m: Array.from({ length: 31 }, (_, i) => [`Med ${i}`, '', '', 'OD', '', '']) })),
    ];
    for (const hash of bad) expect(share.parseScheduleLink(hash), hash.slice(0, 30)).toBeNull();
  });

  it('shows the viewer only on the viewer origin, or on a dev server opening a link', () => {
    expect(share.isViewerPage({ hostname: 'snapdose-view.pages.dev', hash: '' })).toBe(true);
    expect(share.isViewerPage({ hostname: 'a1b2.snapdose-view.pages.dev', hash: '' })).toBe(true);
    expect(share.isViewerPage({ hostname: 'snapdose-studio.pages.dev', hash: '#d=x' })).toBe(false);
    expect(share.isViewerPage({ hostname: 'evil-snapdose-view.pages.dev', hash: '#d=x' })).toBe(false);
    expect(share.isViewerPage({ hostname: 'localhost', hash: '#d=x' })).toBe(true);
    expect(share.isViewerPage({ hostname: 'localhost', hash: '' })).toBe(false);
  });

  it('shares on WhatsApp with only the link and a plain label', () => {
    const url = new URL(share.whatsAppShareUrl('https://snapdose-view.pages.dev/#d=abc'));
    expect(url.origin + url.pathname).toBe('https://wa.me/');
    expect(url.searchParams.get('text')).toBe('Medication schedule (check with the pharmacist): https://snapdose-view.pages.dev/#d=abc');
  });
});

describe('saved schedule', () => {
  it('round-trips the checked medicines and first day, and ignores a damaged entry', () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    const back = share.loadSchedule()!;
    expect(back.start).toBe('2026-12-02');
    expect(strip(back.meds)).toEqual(strip(SAMPLE));
    localStorage.setItem(share.STORAGE_KEY, '{"v":1,"m":[');
    expect(share.loadSchedule()).toBeNull();
    share.clearSchedule();
    expect(localStorage.getItem(share.STORAGE_KEY)).toBeNull();
  });
});

describe('scan draft', () => {
  it('round-trips the medicines as read, and drops a damaged draft whole', () => {
    share.saveDraft(SAMPLE);
    expect(strip(share.loadDraft()!)).toEqual(strip(SAMPLE));
    const row = ['Amoxicillin', '500 mg', '1 capsule', 'TDS', 'after food', '7 days'];
    const bad = [
      '{"v":1,"m":[', '[]', JSON.stringify({ v: 2, m: [row] }), JSON.stringify({ v: 1, m: [] }),
      JSON.stringify({ v: 1, m: [row, ['', '', '', 'OD', '', '']] }), JSON.stringify({ v: 1, m: [row, row.slice(0, 5)] }),
      JSON.stringify({ v: 1, m: [row, [...row.slice(0, 5), 7]] }),
    ];
    for (const raw of bad) {
      localStorage.setItem(share.DRAFT_KEY, raw);
      expect(share.loadDraft(), raw).toBeNull();
      expect(localStorage.getItem(share.DRAFT_KEY)).toBeNull();
    }
  });
});

// ============================================================================
// Studio and viewer, through the UI
// ============================================================================

const REPLY: vision.PrescriptionReply = {
  type: 'prescription', confidence: 0.95,
  medications: SAMPLE.map(m => ({
    name: m.name, strength: m.strength, dose: m.dose, frequency: m.frequency,
    instructions: m.instructions || null, duration: m.duration || null,
  })),
  metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
};

describe('SnapDose studio and viewer', () => {
  let app: Rendered | null = null;
  const readPrescription = vi.mocked(vision.readPrescription);
  const writeText = vi.fn<(t: string) => Promise<void>>();

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
  });
  afterEach(() => {
    app?.unmount();
    app = null;
    readPrescription.mockReset();
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  const c = () => app!.container;
  const slots = () => Array.from(c().querySelectorAll('.slot')).map(s => [
    text(s.querySelector('.slot__clock')!), Array.from(s.querySelectorAll('.dose__name')).map(text),
  ]);
  const SAMPLE_SLOTS = [
    ['7:30 AM', ['Omeprazole 20 mg']],
    ['8:00 AM', ['Amoxicillin 500 mg']],
    ['2:00 PM', ['Amoxicillin 500 mg']],
    ['8:00 PM', ['Amoxicillin 500 mg']],
    ['9:00 PM', ['Cetirizine 10 mg']],
  ];

  async function scanAndConfirm() {
    app = await render(App);
    readPrescription.mockResolvedValueOnce(REPLY);
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'rx.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
  }

  it('keeps the medicines as read as a draft, not a schedule, so a reload reopens the check screen; confirming clears the draft', async () => {
    await scanAndConfirm();
    expect(localStorage.getItem(share.STORAGE_KEY)).toBeNull();
    expect(strip(share.loadDraft()!)).toEqual(strip(SAMPLE));

    // Reload before confirming.
    app!.unmount();
    app = await render(App);
    expect(c().textContent).toContain('Check each medicine');
    expect(c().textContent).toContain(RESTORED_NOTE);
    expect(c().querySelector('.snapshot')).toBeNull(); // the photo is not restored
    expect(buttons(c(), /^Edit medicine \d+:/).map(b => b.getAttribute('aria-label')))
      .toEqual(SAMPLE.map((m, i) => `Edit medicine ${i + 1}: ${m.name}`));
    expect(text(c().querySelector('.meds')!)).toContain('1 capsule · TDS · after food · 7 days');

    await click(c().querySelector<HTMLInputElement>('.check input')!);
    await click(button(c(), 'Show my schedule'));
    expect(slots()).toEqual(SAMPLE_SLOTS);
    expect(localStorage.getItem(share.DRAFT_KEY)).toBeNull();
    expect(strip(share.loadSchedule()!.meds)).toEqual(strip(SAMPLE));

    // The schedule, not the scan, comes back after the next reload.
    app!.unmount();
    app = await render(App);
    expect(slots()).toEqual(SAMPLE_SLOTS);
    expect(c().textContent).not.toContain(RESTORED_NOTE);
  });

  it('a new photo clears the draft before the worker is called, its results become the new draft, and Start again deletes it', async () => {
    await scanAndConfirm();
    expect(share.loadDraft()).toHaveLength(4);

    // Hold the worker's reply, and note the draft at the moment the worker is called.
    let resolve!: (r: vision.PrescriptionReply) => void;
    let draftWhenCalled: string | null | undefined;
    readPrescription.mockImplementationOnce(() => {
      draftWhenCalled = localStorage.getItem(share.DRAFT_KEY);
      return new Promise(r => { resolve = r; });
    });
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([2])], 'rx2.jpg', { type: 'image/jpeg' }));
    expect(readPrescription).toHaveBeenCalledTimes(2);
    expect(draftWhenCalled).toBeNull();
    expect(localStorage.getItem(share.DRAFT_KEY)).toBeNull();

    await act(async () => resolve({ ...REPLY, medications: [REPLY.medications[0]] }));
    await waitFor(() => expect(c().textContent).toContain('Check each medicine'));
    expect(share.loadDraft()!.map(m => m.name)).toEqual(['Amoxicillin']);

    await click(button(c(), 'Start again'));
    expect(localStorage.getItem(share.DRAFT_KEY)).toBeNull();
    app!.unmount();
    app = await render(App);
    expect(c().textContent).toContain('Photograph the prescription');
  });

  it('a failed scan leaves no draft', async () => {
    await scanAndConfirm();
    readPrescription.mockRejectedValueOnce(new vision.VisionError('All vision providers unavailable. Use local Tap-to-Fix.'));
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([2])], 'rx2.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('All vision providers unavailable'));
    expect(localStorage.getItem(share.DRAFT_KEY)).toBeNull();
  });

  it('keeps the confirmed schedule across a reload, shares it, and the viewer shows the same schedule read-only', async () => {
    await scanAndConfirm();
    await click(c().querySelector<HTMLInputElement>('.check input')!);
    await click(button(c(), 'Show my schedule'));
    await type(field(c(), 'First day'), '2026-12-02');
    expect(slots()).toEqual(SAMPLE_SLOTS);

    // Saved: only the medicine fields and the first day.
    const stored = JSON.parse(localStorage.getItem(share.STORAGE_KEY)!);
    expect(Object.keys(stored).sort()).toEqual(['m', 's', 'v']);
    expect(stored.s).toBe('2026-12-02');

    // Share card.
    const link = c().querySelector<HTMLInputElement>('#share-link')!.value;
    expect(link.startsWith('https://snapdose-view.pages.dev/#d=')).toBe(true);
    await click(button(c(), /^Copy$/));
    expect(writeText).toHaveBeenCalledWith(link);
    expect(c().textContent).toContain('Link copied.');
    const wa = Array.from(c().querySelectorAll('a')).find(a => text(a) === 'Share on WhatsApp')!;
    expect(new URL(wa.href).searchParams.get('text')).toContain(link);

    // Reload: straight back to the schedule, same first day, same link.
    app!.unmount();
    app = await render(App);
    expect(slots()).toEqual(SAMPLE_SLOTS);
    expect(field(c(), 'First day').value).toBe('2026-12-02');
    expect(c().querySelector<HTMLInputElement>('#share-link')!.value).toBe(link);
    expect(c().textContent).toContain(DISCLAIMER);
    app!.unmount();

    // A carer opens the link: same times, worked out again by the rules; read-only; nothing stored.
    localStorage.clear();
    window.location.hash = new URL(link).hash;
    app = await render(ScheduleViewer);
    expect(slots()).toEqual(SAMPLE_SLOTS);
    expect(text(c().querySelector('#prn-heading')!.closest('section')!)).toContain('Paracetamol 500 mg2 tablets');
    expect(c().textContent).toContain(DISCLAIMER);
    expect(c().textContent).toContain('starting Wed, Dec 2, 2026');
    expect(c().textContent).toContain('Until Tue, Dec 8, 2026');
    expect(c().querySelector('#share-link, #start-date, input[type=file], .check')).toBeNull();
    expect(buttons(c(), /Change the medicines|Remove this schedule/)).toHaveLength(0);
    expect(localStorage.getItem(share.STORAGE_KEY)).toBeNull();
  });

  it('removes the schedule from the device', async () => {
    share.saveSchedule({ meds: SAMPLE, start: '2026-12-02' });
    app = await render(App);
    await click(button(c(), 'Remove this schedule from this device'));
    expect(localStorage.getItem(share.STORAGE_KEY)).toBeNull();
    expect(c().textContent).toContain('Photograph the prescription');
  });

  it('keeps as needed off fixed times in the viewer, even if a link is edited to look timed', async () => {
    const link = share.scheduleLink({ meds: [med('p', 'Paracetamol', '500 mg', '2 tablets', 'QDS', 'when required', '')], start: '2026-12-02' });
    window.location.hash = new URL(link).hash;
    app = await render(ScheduleViewer);
    expect(c().querySelector('.slot')).toBeNull();
    expect(text(c().querySelector('#prn-heading')!.closest('section')!)).toContain('As needed');
  });

  it('viewer explains a damaged link and an empty page, with the disclaimer', async () => {
    window.location.hash = '#d=broken';
    app = await render(ScheduleViewer);
    expect(c().textContent).toContain('This schedule link is damaged');
    expect(c().textContent).toContain(DISCLAIMER);
    app.unmount();
    window.location.hash = '';
    app = await render(ScheduleViewer);
    expect(c().textContent).toContain('Open a schedule link that was shared with you.');
  });

  it('viewer shows text from the link as text, never as markup', async () => {
    const link = share.scheduleLink({ meds: [med('x', '<img src=x onerror=alert(1)>', '', '', 'OD', '', '')], start: '2026-12-02' });
    window.location.hash = new URL(link).hash;
    app = await render(ScheduleViewer);
    expect(c().querySelector('img')).toBeNull();
    expect(c().textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
