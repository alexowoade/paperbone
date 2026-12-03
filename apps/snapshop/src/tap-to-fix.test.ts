import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fix from './utils/tap-to-fix.js';
import * as vision from './utils/vision.js';
import * as studioStorage from './utils/studio-storage.js';
import App from './App.tsx';
import { render, button, buttons, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';
import type { VisionResponse } from './utils/vision.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPhoto: vi.fn() };
});

function reply(items: VisionResponse['items'], extra: Partial<VisionResponse> = {}): VisionResponse {
  return {
    type: 'price-list',
    confidence: 0.8,
    currency: 'USD',
    items,
    event: null,
    metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    ...extra,
  };
}

// ============================================================================
// Line checks
// ============================================================================

describe('Tap-to-Fix lines', () => {
  it('starts from the scan in printed order, leaving unreadable prices blank', () => {
    const lines = fix.draftsFromReply(
      reply([{ name: 'Jollof Rice', price: 12.5 }, { name: 'Chicken', price: null }, { name: 'Egusi', price: 14 }]),
      'USD',
      'cam',
    );
    expect(lines).toEqual([
      { id: 'cam-0', name: 'Jollof Rice', price: '12.50' },
      { id: 'cam-1', name: 'Chicken', price: '' },
      { id: 'cam-2', name: 'Egusi', price: '14' },
    ]);
  });

  it('writes prices back without grouping, so they read back as the same number', () => {
    for (const [price, currency] of [[2500, 'NGN'], [12.5, 'USD'], [1200, 'JPY'], [0.99, 'EUR']] as const) {
      const text = fix.priceToText(price, currency);
      const result = fix.checkDrafts([{ id: 'a', name: 'X', price: text }], currency);
      expect(result.ok && result.items[0].price).toBe(price);
    }
  });

  it('reads prices with the store currency parser, including shorthand', () => {
    const result = fix.checkDrafts(
      [
        { id: 'a', name: ' Rice ', price: '₦2,500' },
        { id: 'b', name: 'Party pack', price: '2.3k' },
        { id: 'c', name: 'Soup', price: '2.500,00' },
      ],
      'NGN',
    );
    expect(result).toEqual({
      ok: true,
      items: [
        { id: 'a', name: 'Rice', price: 2500 },
        { id: 'b', name: 'Party pack', price: 2300 },
        { id: 'c', name: 'Soup', price: 2500 },
      ],
    });
  });

  it('flags a missing name, a missing or unreadable price, and too many decimals', () => {
    expect(fix.checkLine({ id: 'a', name: '  ', price: '' }, 'USD')).toEqual({
      name: 'Enter the item name.',
      price: 'Enter a price.',
    });
    expect(fix.checkLine({ id: 'a', name: 'Tea', price: 'about five' }, 'USD').price).toBe('"about five" is not a price in USD.');
    expect(fix.checkLine({ id: 'a', name: 'Tea', price: '1.2555' }, 'USD').price).toBe('USD prices have at most 2 decimals.');
    expect(fix.checkLine({ id: 'a', name: 'Tea', price: '120.5' }, 'JPY').price).toBe('JPY prices have no decimals.');
    expect(fix.checkLine({ id: 'a', name: 'Tea', price: '1.25' }, 'USD')).toEqual({});
  });

  it('rejects duplicate names, since the order verifier finds lines by name', () => {
    const result = fix.checkDrafts(
      [{ id: 'a', name: 'Rice', price: '5' }, { id: 'b', name: 'rice ', price: '6' }],
      'USD',
    );
    expect(result).toEqual({ ok: false, lineErrors: { b: { name: 'This item is already on the list.' } }, listError: null });
  });

  it('needs at least one line', () => {
    expect(fix.checkDrafts([], 'USD')).toEqual({ ok: false, lineErrors: {}, listError: 'Add at least one item before saving.' });
  });

  it('marks corrected lines as fully confident in the store currency', () => {
    expect(fix.toPriceList([{ id: 'a', name: 'Rice', price: 5 }], 'GBP')).toEqual([
      { id: 'a', name: 'Rice', price: 5, currency: 'GBP', confidence: 1 },
    ]);
  });
});

// ============================================================================
// The screen, driven through the app
// ============================================================================

describe('Tap-to-Fix screen in SnapShop', () => {
  let app: Rendered;
  const readPhoto = vi.mocked(vision.readPhoto);
  const photo = () => new File([new Uint8Array([0xff, 0xd8, 0xff])], 'menu.jpg', { type: 'image/jpeg' });

  beforeEach(async () => {
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    app = await render(App);
  });

  afterEach(() => {
    app.unmount();
    readPhoto.mockReset();
    vi.restoreAllMocks();
  });

  const c = () => app.container;
  /** A navigation tab, by its label. */
  const tab = (label: string) => Array.from(c().querySelectorAll('.tab')).find(t => text(t).endsWith(label))!;
  const lineButtons = () => buttons(c(), /^Edit line \d+:/);
  const catalogue = () => Array.from(c().querySelectorAll('.ledger-row')).map(text);

  async function scan() {
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, photo());
    await waitFor(() => expect(c().textContent).toMatch(/Check the price list/));
  }

  async function editLine(label: string | RegExp, name: string | null, price: string | null) {
    await click(button(c(), label));
    if (name !== null) await type(field(c(), 'Item name'), name);
    if (price !== null) await type(field(c(), 'Price ('), price);
    await click(button(c(), /^Done$/));
  }

  async function verify(orderText: string, expected: string) {
    await type(c().querySelector<HTMLTextAreaElement>('#order-input')!, orderText);
    await click(button(c(), 'Verify Price Lock'));
    await waitFor(() => expect(c().textContent).toContain(expected));
  }

  async function generateKey() {
    await click(tab('Key Card'));
    await click(button(c(), 'Generate New Key'));
    await waitFor(() => expect(c().textContent).toContain('Key loaded'));
    await click(tab('Camera'));
  }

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

    readPhoto.mockResolvedValueOnce(reply([{ name: 'Jollof Rice', price: 12.5 }]));
    await pickFile(upload, photo());
    await waitFor(() => expect(c().textContent).toMatch(/Check the price list/));
    expect(lineButtons().map(b => b.getAttribute('aria-label'))).toEqual(['Edit line 1: Jollof Rice, $12.50']);
  });

  it('opens after a scan; fixes, adds and deletes lines; saves the corrected store and price-locks it', async () => {
    readPhoto.mockResolvedValueOnce(reply([
      { name: 'Jollof Rice', price: 12.5 },
      { name: 'Chikin', price: 9 },
      { name: 'Plantain', price: null },
      { name: 'TOTAL', price: 26 },
    ]));
    await scan();

    // Every line is a tap-to-edit button; the unpriced one is called out.
    expect(lineButtons().map(b => b.getAttribute('aria-label'))).toEqual([
      'Edit line 1: Jollof Rice, $12.50',
      'Edit line 2: Chikin, $9',
      'Edit line 3: Plantain, No price',
      'Edit line 4: TOTAL, $26',
    ]);
    expect(c().textContent).toContain('1 line has no price yet.');
    expect(catalogue()).toEqual([]); // nothing is published before saving

    // Saving with a blank price is refused and opens that line.
    await click(button(c(), 'Save price list'));
    expect(c().textContent).toContain('Fix 1 line before saving.');
    expect(field(c(), 'Item name').value).toBe('Plantain');
    expect(c().textContent).toContain('Enter a price.');
    await type(field(c(), 'Price ('), '4.5');
    await click(button(c(), /^Done$/));

    // Change a name and a price.
    await editLine('Edit line 2: Chikin', 'Chicken', '9.50');
    // Delete a wrong line.
    await click(button(c(), 'Edit line 4: TOTAL'));
    await click(button(c(), 'Delete line'));
    // Add a missing line.
    await click(button(c(), 'Add item'));
    await type(field(c(), 'Item name'), 'Moi Moi');
    await type(field(c(), 'Price ('), '3.5');
    await click(button(c(), /^Done$/));

    expect(lineButtons().map(b => b.getAttribute('aria-label'))).toEqual([
      'Edit line 1: Jollof Rice, $12.50',
      'Edit line 2: Chicken, $9.50',
      'Edit line 3: Plantain, $4.50',
      'Edit line 4: Moi Moi, $3.50',
    ]);

    await click(button(c(), 'Save price list'));
    expect(c().textContent).not.toContain('Check the price list');
    expect(catalogue()).toEqual(['1Jollof Rice$12.50', '2Chicken$9.50', '3Plantain$4.50', '4Moi Moi$3.50']);

    // Orders are checked against the corrected prices.
    await generateKey();
    await verify('1x Chicken $9.50, 2x Moi Moi $3.50', 'Matches catalogue');
    expect(c().querySelector('.payload')?.textContent).toMatch(/^[0-9a-f]{16}$/);

    await verify('1x Chicken $9', '1 mismatch');
    expect(c().textContent).toContain('Published $9.50');
  });

  it('re-checks an already verified order against prices corrected later', async () => {
    readPhoto.mockResolvedValueOnce(reply([{ name: 'Tea', price: 2 }, { name: 'Bread', price: 3 }]));
    await scan();
    await click(button(c(), 'Save price list'));
    await generateKey();
    await verify('1x Tea $2', 'Matches catalogue');

    await click(button(c(), 'Edit list'));
    await editLine('Edit line 1: Tea', null, '2.50');
    await click(button(c(), 'Save price list'));

    await waitFor(() => expect(c().textContent).toContain('1 mismatch'));
    expect(c().textContent).toContain('Published $2.50');
    // A broken lock carries no tag, so the old one cannot be sent.
    expect(c().querySelector('.payload')).toBeNull();
  });

  it('clears the verification banner when a new catalog is saved', async () => {
    readPhoto.mockResolvedValueOnce(reply([{ name: 'Tea', price: 2 }, { name: 'Bread', price: 3 }]));
    await scan();
    await click(button(c(), 'Save price list'));
    await generateKey();
    await verify('1x Tea $2', 'Matches catalogue');

    // A new menu, not a correction of the old one: none of the checked
    // order's items are on it.
    readPhoto.mockResolvedValueOnce(reply([{ name: 'Coffee', price: 5 }, { name: 'Cake', price: 4 }]));
    await scan();
    await click(button(c(), 'Save price list'));

    // The check belonged to the old catalog, so no banner or result remains.
    expect(c().textContent).not.toContain('Price lock verified');
    expect(c().textContent).not.toContain('Price lock broken');
    expect(c().textContent).not.toContain('Price tampering detected');
    expect(c().querySelector('.payload')).toBeNull();
  });

  it('reopens a newer scan draft even when a saved list exists', async () => {
    // A saved list, then a newer scan that was never saved: the state a
    // reload finds in the middle of Tap-to-Fix.
    studioStorage.saveStudio({
      priceList: [{ id: 'old-1', name: 'Tea', price: 2, currency: 'USD', confidence: 1 }],
      currency: 'USD',
      shopName: '',
      shopPhone: '',
      keyHex: null,
    });
    studioStorage.saveDraft({
      items: [{ name: 'Coffee', price: 5 }, { name: 'Cake', price: 4 }],
      currency: 'USD',
    });
    // Reload: the app mounts fresh and reads storage.
    app.unmount();
    app = await render(App);

    // Tap-to-Fix opens with the newer scan, and the restore note shows.
    await waitFor(() => expect(c().textContent).toMatch(/Check the price list/));
    expect(c().textContent).toContain('Your scan was restored from before the page reloaded.');
    expect(lineButtons().map(b => b.getAttribute('aria-label'))).toEqual([
      'Edit line 1: Coffee, $5',
      'Edit line 2: Cake, $4',
    ]);
    // Saving it replaces the saved list.
    await click(button(c(), 'Save price list'));
    expect(c().textContent).not.toContain('Check the price list');
    expect(catalogue()).toEqual(['1Coffee$5', '2Cake$4']);
  });

  it('keeps the saved list when a restored draft is discarded', async () => {
    studioStorage.saveStudio({
      priceList: [{ id: 'old-1', name: 'Tea', price: 2, currency: 'USD', confidence: 1 }],
      currency: 'USD',
      shopName: '',
      shopPhone: '',
      keyHex: null,
    });
    studioStorage.saveDraft({
      items: [{ name: 'Coffee', price: 5 }],
      currency: 'USD',
    });
    app.unmount();
    app = await render(App);

    await waitFor(() => expect(c().textContent).toMatch(/Check the price list/));
    await click(button(c(), 'Discard changes'));
    expect(catalogue()).toEqual(['1Tea$2']);
  });

  it('simulate tamper rewrites the pasted order box to the tampered prices', async () => {
    readPhoto.mockResolvedValueOnce(reply([{ name: 'Tea', price: 2 }, { name: 'Bread', price: 3 }]));
    await scan();
    await click(button(c(), 'Save price list'));
    await generateKey();
    await verify('1x Tea $2', 'Matches catalogue');

    await click(button(c(), 'Simulate Buyer Price Tamper'));
    // The pasted-order box now shows what was actually checked, so the
    // banner below it agrees with the text above it.
    expect(c().querySelector<HTMLTextAreaElement>('#order-input')!.value)
      .toBe('1x Tea $1.60\nTotal: $1.60');
    await waitFor(() => expect(c().textContent).toContain('1 mismatch'));
    expect(c().textContent).toContain('Published $2');
  });

  it('opens empty when the vision router fails, so the list can be typed in', async () => {
    readPhoto.mockRejectedValueOnce(new vision.VisionError('All vision providers unavailable. Use local Tap-to-Fix.'));
    await scan();

    expect(c().textContent).toContain('All vision providers unavailable. Use local Tap-to-Fix. Type the items in below from the photo');
    expect(c().querySelector('.snapshot img')).not.toBeNull();
    expect(c().textContent).toContain('No lines yet');

    await click(button(c(), 'Save price list'));
    expect(c().textContent).toContain('Add at least one item before saving.');

    await click(button(c(), 'Add item'));
    await type(field(c(), 'Item name'), 'Suya');
    await type(field(c(), 'Price ('), '2.5k');
    await click(button(c(), /^Done$/));
    await click(button(c(), 'Save price list'));

    expect(catalogue()).toEqual(['1Suya$2,500']);
  });

  it('opens empty with a note when the photo is not a price list', async () => {
    readPhoto.mockResolvedValueOnce(reply([], {
      type: 'event-flyer',
      event: { title: 'Party', date: null, startTime: null, endTime: null, timezone: null, venue: null },
    }));
    await scan();
    expect(c().textContent).toContain('This looks like an event flyer, not a price list. Type the items in below');
    expect(lineButtons()).toHaveLength(0);
  });

  it('keeps the published list when changes are discarded', async () => {
    readPhoto.mockResolvedValueOnce(reply([{ name: 'Tea', price: 2 }]));
    await scan();
    await click(button(c(), 'Save price list'));

    await click(button(c(), 'Edit list'));
    await editLine('Edit line 1: Tea', 'Coffee', '5');
    await click(button(c(), 'Discard changes'));
    expect(catalogue()).toEqual(['1Tea$2']);
  });

  it('switches the store to the currency the photo shows', async () => {
    readPhoto.mockResolvedValueOnce(reply([{ name: 'Rice', price: 2500 }], { currency: 'NGN' }));
    await scan();
    expect(lineButtons()[0].getAttribute('aria-label')).toBe('Edit line 1: Rice, ₦2,500');
    expect(field(c(), 'Currency').value).toBe('NGN');
  });
});
