import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as studioStorage from './utils/studio-storage.js';
import * as storefront from './utils/storefront.js';
import * as vision from './utils/vision.js';
import App from './App.tsx';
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
  it('round-trips the price list, currency, shop name and key', () => {
    studioStorage.saveStudio({ priceList: ITEMS, currency: 'NGN', shopName: 'Mama Put', keyHex: KEY });
    expect(studioStorage.loadStudio()).toEqual({ priceList: ITEMS, currency: 'NGN', shopName: 'Mama Put', keyHex: KEY });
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
    expect(studioStorage.loadStudio()).toEqual({ priceList: [], currency: 'USD', shopName: 'Mama Put', keyHex: KEY });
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
});
