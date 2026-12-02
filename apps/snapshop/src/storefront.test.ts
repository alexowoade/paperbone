import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import LZString from 'lz-string';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';
import * as storefront from './utils/storefront.js';
import * as vision from './utils/vision.js';
import App from './App.tsx';
import { StorefrontView } from './StorefrontView.tsx';
import { SharePanel } from './SharePanel.tsx';
import { render, button, buttons, click, type, field, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';
import type { PriceListItem } from './types.js';
import type { VisionResponse } from './utils/vision.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPhoto: vi.fn() };
});

const KEY = 'a1b2c3d4e5f678901234567890abcdef';
const OTHER_KEY = '0123456789abcdef0123456789abcdef';
const ITEMS = [{ name: 'Jollof Rice', price: 12.5 }, { name: 'Chicken', price: 9 }, { name: 'Moi Moi', price: 3.5 }];

/** Re-packs a link's JSON, for building damaged or tampered links. */
function repack(url: string, edit: (o: Record<string, unknown>) => unknown): string {
  const json = JSON.parse(LZString.decompressFromEncodedURIComponent(new URL(url).hash.slice(3))!);
  return '#s=' + LZString.compressToEncodedURIComponent(JSON.stringify(edit(json)));
}

/** The storefront viewer's rows, as "name price each". */
const rows = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('.order-row__item')).map(r => Array.from(r.children).map(text).join(' '));

// ============================================================================
// Link format
// ============================================================================

describe('storefront links', () => {
  it('pack the list into the viewer URL fragment and read back the same store', async () => {
    const { url, tag } = await storefront.buildStorefront(ITEMS, 'usd', '  Mama Put  ', KEY);
    expect(url.startsWith('https://snapshop-view.pages.dev/#s=')).toBe(true);
    expect(tag).toMatch(/^[0-9a-f]{16}$/);
    expect(url).toMatch(/^[A-Za-z0-9:/.#=+$-]+$/); // URL-safe ASCII only
    expect(storefront.parseStorefront(new URL(url).hash)).toEqual({
      shopName: 'Mama Put', currency: 'USD', items: ITEMS, phone: null, tag,
    });
  });

  it('carry a price-lock tag that only the shop key matches, and that breaks when a price is changed', async () => {
    const { url } = await storefront.buildStorefront(ITEMS, 'USD', 'Mama Put', KEY);
    const store = storefront.parseStorefront(new URL(url).hash)!;
    expect(await storefront.verifyStorefront(store, KEY)).toBe(true);
    expect(await storefront.verifyStorefront(store, OTHER_KEY)).toBe(false);

    const cheaper = storefront.parseStorefront(repack(url, o => ({ ...o, i: [['Jollof Rice', 10], ['Chicken', 9], ['Moi Moi', 3.5]] })))!;
    expect(cheaper.items[0].price).toBe(10);
    expect(await storefront.verifyStorefront(cheaper, KEY)).toBe(false);

    const renamed = storefront.parseStorefront(repack(url, o => ({ ...o, n: 'Other Shop' })))!;
    expect(await storefront.verifyStorefront(renamed, KEY)).toBe(false);
  });

  it('give a new tag when the list changes', async () => {
    const a = await storefront.buildStorefront(ITEMS, 'USD', 'Mama Put', KEY);
    const b = await storefront.buildStorefront([{ ...ITEMS[0], price: 13 }, ...ITEMS.slice(1)], 'USD', 'Mama Put', KEY);
    expect(b.tag).not.toBe(a.tag);
  });

  it('reject anything that is not a well-formed store', async () => {
    const { url } = await storefront.buildStorefront(ITEMS, 'USD', 'Mama Put', KEY);
    const bad = [
      '',
      '#k=abc',
      '#s=',
      '#s=not-compressed-data',
      '#s=' + 'A'.repeat(9000),
      repack(url, () => [1, 2, 3]),
      repack(url, o => ({ ...o, v: 2 })),
      repack(url, o => ({ ...o, c: 'dollars' })),
      repack(url, o => ({ ...o, t: 'not-a-tag' })),
      repack(url, o => ({ ...o, i: [] })),
      repack(url, o => ({ ...o, i: [['Rice', -1]] })),
      repack(url, o => ({ ...o, i: [['Rice', '5']] })),
      repack(url, o => ({ ...o, i: [['   ', 5]] })),
      repack(url, o => ({ ...o, i: [['<b>x</b>'.repeat(20), 5]] })),
      repack(url, o => ({ ...o, i: Array.from({ length: 201 }, (_, k) => [`Item ${k}`, 1]) })),
      repack(url, o => ({ ...o, n: 'N'.repeat(61) })),
    ];
    for (const hash of bad) expect(storefront.parseStorefront(hash), hash.slice(0, 40)).toBeNull();
  });

  it('show the storefront only on the viewer origin, or on a dev server opening a link', () => {
    expect(storefront.isViewerPage({ hostname: 'snapshop-view.pages.dev', hash: '' })).toBe(true);
    expect(storefront.isViewerPage({ hostname: 'fe990fd6.snapshop-view.pages.dev', hash: '#s=x' })).toBe(true);
    expect(storefront.isViewerPage({ hostname: 'snapshop-studio.pages.dev', hash: '#s=x' })).toBe(false);
    expect(storefront.isViewerPage({ hostname: 'evil-snapshop-view.pages.dev', hash: '#s=x' })).toBe(false);
    expect(storefront.isViewerPage({ hostname: 'localhost', hash: '#s=x' })).toBe(true);
    expect(storefront.isViewerPage({ hostname: 'localhost', hash: '' })).toBe(false);
  });

  it('build a WhatsApp share link with the store link in the message', () => {
    const link = storefront.whatsAppShareLink('https://snapshop-view.pages.dev/#s=abc+def', 'Mama Put');
    expect(link.startsWith('https://wa.me/?text=')).toBe(true);
    expect(new URL(link).searchParams.get('text')).toBe('Mama Put price list: https://snapshop-view.pages.dev/#s=abc+def');
  });
});

// ============================================================================
// Scanning the rendered QR
// ============================================================================

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasm = fs.readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
  await prepareZXingModule({
    overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) },
    fireImmediately: true,
  });
});

/** Rasterises the QR SVG the app rendered, at 6 px per module, and reads it with jsQR and ZXing. */
async function scanQr(svg: SVGSVGElement): Promise<{ jsqr: string | undefined; zxing: string | undefined }> {
  const full = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
  const markup = svg.outerHTML.replace('<svg ', `<svg width="${full * 6}" height="${full * 6}" `);
  const { data, info } = await sharp(Buffer.from(markup)).flatten({ background: '#ffffff' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  const zx = await readBarcodes(
    { data: pixels, width: info.width, height: info.height, colorSpace: 'srgb' },
    { formats: ['QRCode'], maxNumberOfSymbols: 1 },
  );
  return { jsqr: jsQR(pixels, info.width, info.height)?.data, zxing: zx[0]?.text };
}

// ============================================================================
// Sharing from the studio, and opening the link as a buyer
// ============================================================================

function reply(items: VisionResponse['items']): VisionResponse {
  return {
    type: 'price-list', confidence: 0.9, currency: 'USD', items, event: null,
    metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  };
}

describe('Share section in SnapShop Studio', () => {
  let app: Rendered;
  const readPhoto = vi.mocked(vision.readPhoto);
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
    app = await render(App);
  });

  afterEach(() => {
    app.unmount();
    readPhoto.mockReset();
    writeText.mockReset();
    vi.restoreAllMocks();
  });

  const c = () => app.container;
  /** A navigation tab, by its label. */
  const tab = (label: string) => Array.from(c().querySelectorAll('.tab')).find(t => text(t).endsWith(label))!;
  const linkInput = () => c().querySelector<HTMLInputElement>('#share-link');

  async function scanAndSave(items: VisionResponse['items']) {
    readPhoto.mockResolvedValueOnce(reply(items));
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'menu.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check the price list'));
  }

  async function generateKey() {
    await click(tab('Key Card'));
    await click(button(c(), 'Generate New Key'));
    await waitFor(() => expect(c().textContent).toContain('Key loaded'));
    await click(tab('Camera'));
  }

  it('appears only after the price list is saved, and asks for the signing key first', async () => {
    await scanAndSave([{ name: 'Tea', price: 2 }]);
    expect(c().textContent).not.toContain('Share your store'); // not while Tap-to-Fix is open
    await click(button(c(), 'Save price list'));
    expect(c().textContent).toContain('Share your store');
    expect(c().textContent).toContain('Sharing needs your signing key');
    expect(c().querySelector('svg.share-qr__code')).toBeNull();

    await click(button(c(), 'Open Key Card'));
    expect(c().textContent).toContain('Generate New Key');
  });

  it('shares a QR, a link and a WhatsApp message that open the saved items at the saved prices', async () => {
    await generateKey();
    await scanAndSave([{ name: 'Jollof Rice', price: 12.5 }, { name: 'Chikin', price: 9 }, { name: 'Moi Moi', price: null }]);
    // Fix the scan: correct a name and add the missing price.
    await click(button(c(), 'Edit line 2: Chikin'));
    await type(field(c(), 'Item name'), 'Chicken');
    await click(button(c(), /^Done$/));
    await click(button(c(), 'Edit line 3: Moi Moi'));
    await type(field(c(), 'Price ('), '3.50');
    await click(button(c(), /^Done$/));
    await click(button(c(), 'Save price list'));
    await type(field(c(), 'Shop name'), 'Mama Put Kitchen');
    await waitFor(() => expect(linkInput()?.value).toMatch(/^https:\/\/snapshop-view\.pages\.dev\/#s=/));
    await waitFor(() => expect(storefront.parseStorefront(new URL(linkInput()!.value).hash)?.shopName).toBe('Mama Put Kitchen'));

    const url = linkInput()!.value;

    // 1. The QR decodes to exactly the link, with both decoders.
    const svg = c().querySelector<SVGSVGElement>('svg.share-qr__code')!;
    expect(await scanQr(svg)).toEqual({ jsqr: url, zxing: url });

    // The link carries the corrected list and a tag the shop's key verifies.
    const store = storefront.parseStorefront(new URL(url).hash)!;
    expect(store.items).toEqual([
      { name: 'Jollof Rice', price: 12.5 }, { name: 'Chicken', price: 9 }, { name: 'Moi Moi', price: 3.5 },
    ]);
    expect(c().textContent).toContain(`Price-lock tag ${store.tag}`);

    // 2. Copy puts the same link on the clipboard.
    await click(button(c(), /^Copy$/));
    expect(writeText).toHaveBeenCalledWith(url);
    expect(c().textContent).toContain('Link copied.');

    // 3. WhatsApp share opens wa.me with the same link in the message.
    const wa = Array.from(c().querySelectorAll('a')).find(a => text(a).includes('Share on WhatsApp'))!;
    expect(wa.getAttribute('target')).toBe('_blank');
    const message = new URL(wa.href).searchParams.get('text')!;
    expect(new URL(wa.href).origin + new URL(wa.href).pathname).toBe('https://wa.me/');
    expect(message).toBe(`Mama Put Kitchen price list: ${url}`);

    // The buyer opens the scanned link: the viewer shows the saved items at the saved prices.
    window.location.hash = new URL(url).hash;
    const viewer = await render(StorefrontView);
    try {
      expect(text(viewer.container.querySelector('h1')!)).toBe('Mama Put Kitchen');
      expect(rows(viewer.container)).toEqual([
        'Jollof Rice $12.50 each', 'Chicken $9 each', 'Moi Moi $3.50 each',
      ]);
      expect(viewer.container.textContent).toContain(`Price-lock ${store.tag}`);
      expect(viewer.container.textContent).toContain('Prices in USD');
    } finally {
      viewer.unmount();
      window.location.hash = '';
    }
  });

  it('makes a new link and tag when a price is corrected later', async () => {
    await generateKey();
    await scanAndSave([{ name: 'Tea', price: 2 }]);
    await click(button(c(), 'Save price list'));
    await waitFor(() => expect(linkInput()).not.toBeNull());
    const before = linkInput()!.value;

    await click(button(c(), 'Edit list'));
    await click(button(c(), 'Edit line 1: Tea'));
    await type(field(c(), 'Price ('), '2.50');
    await click(button(c(), /^Done$/));
    await click(button(c(), 'Save price list'));
    await waitFor(() => expect(linkInput()?.value).toMatch(/^https:/));
    expect(linkInput()!.value).not.toBe(before);
    expect(storefront.parseStorefront(new URL(linkInput()!.value).hash)!.items).toEqual([{ name: 'Tea', price: 2.5 }]);
  });

  it('selects the link for a manual copy when the clipboard is blocked', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    await generateKey();
    await scanAndSave([{ name: 'Tea', price: 2 }]);
    await click(button(c(), 'Save price list'));
    await waitFor(() => expect(linkInput()).not.toBeNull());
    await click(button(c(), /^Copy$/));
    expect(c().textContent).toContain('Copying is blocked here. The link is selected');
    expect(document.activeElement).toBe(linkInput());
  });
});

describe('Share section limits', () => {
  it('offers the link but no QR when the list is past the single-QR budget', async () => {
    // Distinct, hard-to-compress names, so the link really is past the budget.
    let seed = 7;
    const word = () => Array.from({ length: 9 }, () => 'bcdfghjklmnpqrstvwxz'[(seed = (seed * 48271) % 2147483647) % 20]).join('');
    const items: PriceListItem[] = Array.from({ length: 120 }, (_, k) => ({
      id: `i${k}`, name: `Item ${word()} ${k}`, price: 1.49 + k, currency: 'USD', confidence: 1,
    }));
    const panel = await render(() => createElement(SharePanel, {
      items, currency: 'USD', keyHex: KEY, shopName: 'Big Shop', setShopName: () => {}, shopPhone: '', setShopPhone: () => {}, onOpenKeyCard: () => {},
    }));
    try {
      await waitFor(() => expect(panel.container.querySelector('#share-link')).not.toBeNull());
      expect(panel.container.querySelector('svg.share-qr__code')).toBeNull();
      expect(panel.container.textContent).toMatch(/too long for one QR code \(\d+ of 1600 characters\)/);
      expect(buttons(panel.container, /^Copy$/)).toHaveLength(1);
    } finally {
      panel.unmount();
    }
  });
});

describe('Storefront viewer', () => {
  afterEach(() => { window.location.hash = ''; });

  it('explains a damaged link and an empty page', async () => {
    window.location.hash = '#s=broken';
    const damaged = await render(StorefrontView);
    expect(damaged.container.textContent).toContain('This store link is damaged');
    damaged.unmount();

    window.location.hash = '';
    const empty = await render(StorefrontView);
    expect(empty.container.textContent).toContain("Scan a shop's QR code or open its link");
    empty.unmount();
  });

  it('shows names as text, never as markup', async () => {
    const { url } = await storefront.buildStorefront([{ name: '<img src=x onerror=alert(1)>', price: 1 }], 'USD', '<b>Shop</b>', KEY);
    window.location.hash = new URL(url).hash;
    const viewer = await render(StorefrontView);
    expect(viewer.container.querySelector('img, b')).toBeNull();
    expect(viewer.container.textContent).toContain('<img src=x onerror=alert(1)>');
    viewer.unmount();
  });
});
