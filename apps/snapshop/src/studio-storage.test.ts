import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import * as studioStorage from './utils/studio-storage.js';
import * as storefront from './utils/storefront.js';
import * as vision from './utils/vision.js';
import App, { RESTORED_NOTE } from './App.tsx';
import { render, button, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';
import type { PriceListItem } from './types.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPhoto: vi.fn() };
});

const ITEMS: PriceListItem[] = [
  { id: 'cam-0', name: 'Rice', price: 2500, currency: 'NGN', confidence: 1 },
  { id: 'cam-1', name: 'Suya', price: 1200, currency: 'NGN', confidence: 1 },
];
const KEY = 'a1b2c3d4e5f678901234567890abcdef';

describe('studio storage', () => {
  it('round-trips the price list, currency, shop name, phone and key', () => {
    studioStorage.saveStudio({ priceList: ITEMS, currency: 'NGN', shopName: 'Mama Put', shopPhone: '+234 801 234 5678', keyHex: KEY });
    expect(studioStorage.loadStudio()).toEqual({ priceList: ITEMS, currency: 'NGN', shopName: 'Mama Put', shopPhone: '+234 801 234 5678', keyHex: KEY });
  });

  it('returns nothing for a missing, damaged or other-version entry', () => {
    expect(studioStorage.loadStudio()).toBeNull();
    localStorage.setItem(studioStorage.STORAGE_KEY, '{"v":1,"i":[');
    expect(studioStorage.loadStudio()).toBeNull();
    localStorage.setItem(studioStorage.STORAGE_KEY, JSON.stringify({ v: 2, i: ITEMS }));
    expect(studioStorage.loadStudio()).toBeNull();
  });

  it('drops a damaged price list whole, keeps a valid key, and ignores a bad key or currency', () => {
    localStorage.setItem(studioStorage.STORAGE_KEY, JSON.stringify({
      v: 1, i: [ITEMS[0], { ...ITEMS[1], price: -5 }], c: 'naira', n: 'Mama Put', k: KEY,
    }));
    expect(studioStorage.loadStudio()).toEqual({ priceList: [], currency: 'USD', shopName: 'Mama Put', shopPhone: '', keyHex: KEY });
    localStorage.setItem(studioStorage.STORAGE_KEY, JSON.stringify({ v: 1, i: ITEMS, c: 'NGN', n: '', k: 'not-hex' }));
    expect(studioStorage.loadStudio()!.keyHex).toBeNull();
  });
});

describe('SnapShop studio reload', () => {
  let app: Rendered | null = null;
  const readPhoto = vi.mocked(vision.readPhoto);

  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => {
    app?.unmount();
    app = null;
    readPhoto.mockReset();
    vi.restoreAllMocks();
  });

  const c = () => app!.container;
  const tab = (label: string) => Array.from(c().querySelectorAll('.tab')).find(t => text(t).endsWith(label))!;
  const ledger = () => Array.from(c().querySelectorAll('.ledger-row')).map(text);
  const link = () => c().querySelector<HTMLInputElement>('#share-link')?.value;

  it('restores the price list, currency, shop name, key and Share section after a reload', async () => {
    app = await render(App);
    await click(tab('Key Card'));
    await click(button(c(), 'Generate New Key'));
    await waitFor(() => expect(c().textContent).toContain('Key loaded'));
    await click(tab('Camera'));

    readPhoto.mockResolvedValueOnce({
      type: 'price-list', confidence: 0.9, currency: 'NGN', items: [{ name: 'Rice', price: 2500 }, { name: 'Suya', price: 1200 }],
      event: null, metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    });
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'm.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check the price list'));
    await click(button(c(), 'Save price list'));
    await type(field(c(), 'Shop name'), 'Mama Put');
    await waitFor(() => expect(storefront.parseStorefront(new URL(link() ?? 'https://x/').hash)?.shopName).toBe('Mama Put'));
    const before = { rows: ledger(), link: link() };
    expect(before.rows).toEqual(['1Rice₦2,500', '2Suya₦1,200']);

    // Reload.
    app.unmount();
    app = await render(App);
    expect(ledger()).toEqual(before.rows);
    expect(field(c(), 'Currency').value).toBe('NGN');
    expect(field(c(), 'Shop name').value).toBe('Mama Put');
    expect(c().textContent).toContain('Share your store');
    await waitFor(() => expect(c().querySelector('svg.share-qr__code')).not.toBeNull());
    // Same key, same list: the same link and price-lock tag as before the reload.
    expect(link()).toBe(before.link);
    await click(tab('Key Card'));
    expect(c().textContent).toContain('Key loaded');
  });

  it('starts empty when nothing is saved', async () => {
    app = await render(App);
    expect(ledger()).toEqual([]);
    expect(c().textContent).not.toContain('Share your store');
    expect(field(c(), 'Currency').value).toBe('USD');
  });

  const scan = async (items: Array<{ name: string; price: number | null }>, currency: string | null = 'NGN') => {
    readPhoto.mockResolvedValueOnce({
      type: 'price-list', confidence: 0.9, currency, items, event: null,
      metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    });
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'm.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check the price list'));
  };
  const fixLines = () => Array.from(c().querySelectorAll('.fix-line')).map(b => b.getAttribute('aria-label'));

  it('keeps an unsaved scan as a draft, so a reload reopens Tap-to-Fix, and saving clears the draft', async () => {
    app = await render(App);
    await scan([{ name: 'Rice', price: 2500 }, { name: 'Suya', price: null }]);
    expect(studioStorage.loadDraft()).toEqual({ items: [{ name: 'Rice', price: 2500 }, { name: 'Suya', price: null }], currency: 'NGN' });
    expect(studioStorage.loadStudio()!.priceList).toEqual([]);

    // Reload before saving.
    app.unmount();
    app = await render(App);
    expect(c().textContent).toContain('Check the price list');
    expect(c().textContent).toContain(RESTORED_NOTE);
    expect(c().querySelector('.snapshot')).toBeNull(); // the photo is not restored
    expect(field(c(), 'Currency').value).toBe('NGN');
    expect(fixLines()).toEqual(['Edit line 1: Rice, ₦2,500', 'Edit line 2: Suya, No price']);

    await click(button(c(), 'Edit line 2'));
    await type(field(c(), 'Price'), '1200');
    await click(button(c(), 'Save price list'));
    expect(ledger()).toEqual(['1Rice₦2,500', '2Suya₦1,200']);
    expect(localStorage.getItem(studioStorage.DRAFT_KEY)).toBeNull();

    // The saved list, not the scan, comes back after the next reload.
    app.unmount();
    app = await render(App);
    expect(ledger()).toEqual(['1Rice₦2,500', '2Suya₦1,200']);
    expect(c().textContent).not.toContain('Check the price list');
    expect(c().textContent).not.toContain(RESTORED_NOTE);
  });

  it('a new photo clears the draft before the worker is called, its results become the new draft, and Discard changes deletes it', async () => {
    app = await render(App);
    await scan([{ name: 'Rice', price: 2500 }]);
    expect(studioStorage.loadDraft()!.items).toEqual([{ name: 'Rice', price: 2500 }]);

    // Hold the worker's reply, and note the draft at the moment the worker is called.
    let reply!: (r: vision.VisionResponse) => void;
    let draftWhenCalled: string | null | undefined;
    readPhoto.mockImplementationOnce(() => {
      draftWhenCalled = localStorage.getItem(studioStorage.DRAFT_KEY);
      return new Promise(resolve => { reply = resolve; });
    });
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([2])], 'n.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(readPhoto).toHaveBeenCalledTimes(2));
    expect(draftWhenCalled).toBeNull();
    expect(localStorage.getItem(studioStorage.DRAFT_KEY)).toBeNull();

    await act(async () => reply({
      type: 'price-list', confidence: 0.9, currency: 'NGN', items: [{ name: 'Jollof', price: 3000 }], event: null,
      metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    }));
    await waitFor(() => expect(fixLines()).toEqual(['Edit line 1: Jollof, ₦3,000']));
    expect(studioStorage.loadDraft()!.items).toEqual([{ name: 'Jollof', price: 3000 }]);

    await click(button(c(), 'Discard changes'));
    expect(localStorage.getItem(studioStorage.DRAFT_KEY)).toBeNull();
    app.unmount();
    app = await render(App);
    expect(c().textContent).not.toContain('Check the price list');
  });

  it('a failed scan leaves no draft', async () => {
    app = await render(App);
    await scan([{ name: 'Rice', price: 2500 }]);
    readPhoto.mockRejectedValueOnce(new vision.VisionError('All vision providers unavailable. Use local Tap-to-Fix.'));
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([2])], 'n.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('All vision providers unavailable'));
    expect(localStorage.getItem(studioStorage.DRAFT_KEY)).toBeNull();
  });

  it('offers the newer scan draft over a saved list, and discarding it keeps the saved list', async () => {
    studioStorage.saveStudio({ priceList: ITEMS, currency: 'NGN', shopName: '', shopPhone: '', keyHex: null });
    studioStorage.saveDraft({ items: [{ name: 'Jollof', price: 3000 }], currency: 'NGN' });
    app = await render(App);
    // The newer scan is offered first, not hidden behind the saved list.
    await waitFor(() => expect(c().textContent).toContain('Check the price list'));
    expect(fixLines()).toEqual(['Edit line 1: Jollof, ₦3,000']);
    // Discarding it keeps the saved list.
    await click(button(c(), 'Discard changes'));
    expect(ledger()).toEqual(['1Rice₦2,500', '2Suya₦1,200']);
  });
});

describe('scan draft', () => {
  it('drops a damaged draft whole', () => {
    const bad = [
      '{"v":1,"i":[', '[]', JSON.stringify({ v: 2, i: [{ name: 'Rice', price: 1 }], c: 'NGN' }),
      JSON.stringify({ v: 1, i: [{ name: 'Rice', price: 1 }, { name: 'Suya', price: -1 }], c: 'NGN' }),
      JSON.stringify({ v: 1, i: [{ name: 'Rice', price: 1 }, { name: ' ', price: 1 }], c: 'NGN' }),
      JSON.stringify({ v: 1, i: [{ name: 'Rice', price: 1 }], c: 'naira' }),
      JSON.stringify({ v: 1, i: [], c: 'NGN' }),
    ];
    for (const raw of bad) {
      localStorage.setItem(studioStorage.DRAFT_KEY, raw);
      expect(studioStorage.loadDraft(), raw).toBeNull();
      expect(localStorage.getItem(studioStorage.DRAFT_KEY)).toBeNull();
    }
  });
});
