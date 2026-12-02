import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import LZString from 'lz-string';
import * as hmac from '@core/crypto/hmac.js';
import * as cart from './utils/cart.js';
import * as storefront from './utils/storefront.js';
import * as studioStorage from './utils/studio-storage.js';
import * as vision from './utils/vision.js';
import App from './App.tsx';
import { StorefrontView } from './StorefrontView.tsx';
import { render, button, buttons, click, type, pickFile, waitFor, text, type Rendered } from '../../../test/react-dom.js';

vi.mock('./utils/vision.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./utils/vision.js')>();
  return { ...actual, readPhoto: vi.fn() };
});

const KEY = 'a1b2c3d4e5f678901234567890abcdef';
const BBQ = [{ name: 'Smoked Pulled Pork', price: 10.5 }, { name: 'Chicken Burger', price: 10.5 }, { name: 'Coleslaw', price: 3 }];
const PHONE = '+12025550123';

/** A link made the way the studio made them before the phone existed: no `p`, tag over [v, n, c, i]. */
async function oldLink(items: Array<{ name: string; price: number }>, currency: string, shopName: string): Promise<string> {
  const tuples = items.map(i => [i.name, i.price]);
  const tag = await hmac.generateHmacTag(JSON.stringify([1, shopName, currency, tuples]), KEY);
  return `${storefront.VIEW_ORIGIN}/#s=${LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, n: shopName, c: currency, i: tuples, t: tag }))}`;
}

// ============================================================================
// Cart maths and the order message
// ============================================================================

describe('cart', () => {
  it('works line totals and the total out in minor units, so they are exact', () => {
    expect(cart.lineTotal(0.1, 3, 'USD')).toBe(0.3);
    expect(cart.lineTotal(10.5, 2, 'USD')).toBe(21);
    expect(cart.cartTotal([{ name: 'A', price: 0.1, quantity: 3 }, { name: 'B', price: 0.2, quantity: 1 }], 'USD')).toBe(0.5);
    expect(cart.cartTotal([{ name: 'Rice', price: 1200, quantity: 3 }], 'JPY')).toBe(3600);
  });

  it('keeps quantities to whole numbers from 0 to 99', () => {
    expect([-1, 0, 2.7, 99, 100, NaN].map(cart.clampQuantity)).toEqual([0, 0, 2, 99, 99, 0]);
  });

  it('writes the order in the format Step 4 reads, then the total', () => {
    const lines = cart.cartLines(BBQ, [2, 1, 0]);
    expect(cart.orderMessage(lines, 'USD')).toBe('2x Smoked Pulled Pork $10.50, 1x Chicken Burger $10.50\nTotal: $31.50');
    // Thousands separators and currencies with no symbol stay one price token.
    expect(cart.orderMessage([{ name: 'Rice', price: 2500, quantity: 2 }], 'NGN')).toBe('2x Rice ₦2,500\nTotal: ₦5,000');
    expect(cart.orderMessage([{ name: 'Attiéké', price: 1000, quantity: 1 }], 'XOF')).toBe('1x Attiéké XOF1,000\nTotal: XOF1,000');
  });

  it('opens api.whatsapp.com/send to the shop phone, or with no phone so the buyer picks the chat', () => {
    const withPhone = new URL(cart.orderWhatsAppUrl('1x Tea $2\nTotal: $2', PHONE));
    expect(withPhone.origin + withPhone.pathname).toBe('https://api.whatsapp.com/send');
    expect(withPhone.searchParams.get('phone')).toBe('12025550123');
    expect(withPhone.searchParams.get('text')).toBe('1x Tea $2\nTotal: $2');

    const noPhone = new URL(cart.orderWhatsAppUrl('1x Tea $2\nTotal: $2', null));
    expect([...noPhone.searchParams.keys()]).toEqual(['text']);
  });
});

// ============================================================================
// The phone in the storefront link
// ============================================================================

describe('storefront link phone', () => {
  it('travels in the link and is signed: changing it changes the tag, and editing it breaks the tag', async () => {
    const none = await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY);
    const withPhone = await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY, PHONE);
    const otherPhone = await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY, '+2348012345678');
    expect(new Set([none.tag, withPhone.tag, otherPhone.tag]).size).toBe(3);

    const store = storefront.parseStorefront(new URL(withPhone.url).hash)!;
    expect(store.phone).toBe(PHONE);
    expect(await storefront.verifyStorefront(store, KEY)).toBe(true);
    expect(await storefront.verifyStorefront({ ...store, phone: '+2348012345678' }, KEY)).toBe(false);
    expect(await storefront.verifyStorefront({ ...store, phone: null }, KEY)).toBe(false);
  });

  it('rejects a link whose phone is not E.164, and refuses to build one', async () => {
    const { url } = await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY, PHONE);
    const json = JSON.parse(LZString.decompressFromEncodedURIComponent(new URL(url).hash.slice(3))!);
    for (const p of ['2025550123', '+0123456789', '+12', 5, 'javascript:alert(1)']) {
      const hash = '#s=' + LZString.compressToEncodedURIComponent(JSON.stringify({ ...json, p }));
      expect(storefront.parseStorefront(hash), String(p)).toBeNull();
    }
    await expect(storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY, '(202) 555-0123')).rejects.toThrow('E.164');
  });

  it('keeps old links without a phone working: same tag as before, and no phone', async () => {
    const url = await oldLink(BBQ, 'USD', 'Smokehouse');
    const store = storefront.parseStorefront(new URL(url).hash)!;
    expect(store.phone).toBeNull();
    expect(await storefront.verifyStorefront(store, KEY)).toBe(true);
    // A link built today without a phone is the same link, tag included.
    expect((await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY)).url).toBe(url);
  });
});

// ============================================================================
// The viewer: quantity pickers, totals and Order on WhatsApp
// ============================================================================

describe('Storefront viewer cart', () => {
  let viewer: Rendered | null = null;
  afterEach(() => {
    viewer?.unmount();
    viewer = null;
    window.location.hash = '';
  });

  const c = () => viewer!.container;
  const open = async (url: string) => {
    window.location.hash = new URL(url).hash;
    viewer = await render(StorefrontView);
  };
  const qty = (name: string) => text(c().querySelector(`[aria-label="Quantity of ${name}"] .qty__value`)!);
  const lineTotal = (row: number) => text(c().querySelectorAll('.order-row__total')[row]);
  const bar = () => text(c().querySelector('.cart-bar__sum')!);
  const order = () => Array.from(c().querySelectorAll('a')).find(a => text(a).includes('Order on WhatsApp'));

  it('quantity pickers start at 0 and update each line total and the order total', async () => {
    await open((await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY, PHONE)).url);
    expect(BBQ.map(i => qty(i.name))).toEqual(['0', '0', '0']);
    expect([0, 1, 2].map(lineTotal)).toEqual(['$0', '$0', '$0']);
    expect(bar()).toBe('No items yetTotal $0');
    expect(button(c(), 'One less Smoked Pulled Pork').disabled).toBe(true);
    // Nothing to order yet.
    expect(order()).toBeUndefined();
    expect(button(c(), 'Order on WhatsApp').disabled).toBe(true);

    await click(button(c(), 'One more Smoked Pulled Pork'));
    await click(button(c(), 'One more Smoked Pulled Pork'));
    await click(button(c(), 'One more Chicken Burger'));
    expect(qty('Smoked Pulled Pork')).toBe('2');
    expect([0, 1, 2].map(lineTotal)).toEqual(['$21', '$10.50', '$0']);
    expect(bar()).toBe('3 itemsTotal $31.50');

    await click(button(c(), 'One less Smoked Pulled Pork'));
    expect(lineTotal(0)).toBe('$10.50');
    expect(bar()).toBe('2 itemsTotal $21');
  });

  it('Order on WhatsApp opens a chat to the shop phone with the order and total typed out', async () => {
    await open((await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY, PHONE)).url);
    await click(button(c(), 'One more Smoked Pulled Pork'));
    await click(button(c(), 'One more Smoked Pulled Pork'));
    await click(button(c(), 'One more Chicken Burger'));

    const link = order()!;
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    const url = new URL(link.href);
    expect(url.origin + url.pathname).toBe('https://api.whatsapp.com/send');
    expect(url.searchParams.get('phone')).toBe('12025550123');
    expect(url.searchParams.get('text')).toBe('2x Smoked Pulled Pork $10.50, 1x Chicken Burger $10.50\nTotal: $31.50');
    expect(c().textContent).toContain('opens a chat with the shop');
  });

  it('opens WhatsApp with no recipient when the link has no phone', async () => {
    await open((await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY)).url);
    await click(button(c(), 'One more Coleslaw'));
    const url = new URL(order()!.href);
    expect([...url.searchParams.keys()]).toEqual(['text']);
    expect(url.searchParams.get('text')).toBe('1x Coleslaw $3\nTotal: $3');
    expect(c().textContent).toContain("Pick the shop's chat");
  });

  it('shows an old link without a phone as before, and orders from it with no recipient', async () => {
    await open(await oldLink([{ name: 'Jollof Rice', price: 2500 }, { name: 'Suya', price: 1200 }], 'NGN', 'Mama Put'));
    expect(text(c().querySelector('h1')!)).toBe('Mama Put');
    expect(Array.from(c().querySelectorAll('.order-row__name')).map(text)).toEqual(['Jollof Rice', 'Suya']);
    expect(Array.from(c().querySelectorAll('.order-row__price')).map(text)).toEqual(['₦2,500 each', '₦1,200 each']);
    expect(c().textContent).toContain('Prices in NGN');

    await click(button(c(), 'One more Jollof Rice'));
    await click(button(c(), 'One more Suya'));
    expect(bar()).toBe('2 itemsTotal ₦3,700');
    const url = new URL(order()!.href);
    expect(url.searchParams.has('phone')).toBe(false);
    expect(url.searchParams.get('text')).toBe('1x Jollof Rice ₦2,500, 1x Suya ₦1,200\nTotal: ₦3,700');
  });

  it('starts a new, empty cart when another store link opens in the same tab', async () => {
    await open((await storefront.buildStorefront(BBQ, 'USD', 'Smokehouse', KEY)).url);
    await click(button(c(), 'One more Coleslaw'));
    const other = await storefront.buildStorefront([{ name: 'Tea', price: 2 }], 'USD', 'Tea Shop', KEY);
    window.location.hash = new URL(other.url).hash;
    await waitFor(() => expect(text(c().querySelector('h1')!)).toBe('Tea Shop'));
    expect(bar()).toBe('No items yetTotal $0');
  });
});

// ============================================================================
// The studio: shop phone in Share, through to the viewer and back into Step 4
// ============================================================================

describe('Shop phone in SnapShop Studio', () => {
  let app: Rendered | null = null;
  const readPhoto = vi.mocked(vision.readPhoto);

  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => {
    app?.unmount();
    app = null;
    readPhoto.mockReset();
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  const c = () => app!.container;
  const tab = (label: string) => Array.from(c().querySelectorAll('.tab')).find(t => text(t).endsWith(label))!;
  const phoneInput = () => c().querySelector<HTMLInputElement>('#shop-phone')!;
  const link = () => c().querySelector<HTMLInputElement>('#share-link')?.value ?? '';
  const linkStore = () => storefront.parseStorefront(new URL(link() || 'https://x/').hash);

  async function shareBbq() {
    app = await render(App);
    await click(tab('Key Card'));
    await click(button(c(), 'Generate New Key'));
    await waitFor(() => expect(c().textContent).toContain('Key loaded'));
    await click(tab('Camera'));
    readPhoto.mockResolvedValueOnce({
      type: 'price-list', confidence: 0.9, currency: 'USD', items: BBQ, event: null,
      metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    });
    await pickFile(c().querySelector<HTMLInputElement>('input[type=file]')!, new File([new Uint8Array([1])], 'm.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(c().textContent).toContain('Check the price list'));
    await click(button(c(), 'Save price list'));
    await waitFor(() => expect(linkStore()).not.toBeNull());
  }

  it('starts empty, puts a typed number in the link in E.164, and makes a new link and tag when it changes', async () => {
    await shareBbq();
    expect(phoneInput().value).toBe('');
    expect(linkStore()!.phone).toBeNull();
    const before = linkStore()!.tag;

    await type(phoneInput(), '(202) 555-0123');
    await waitFor(() => expect(linkStore()!.phone).toBe(PHONE));
    expect(c().textContent).toContain(`Buyers' orders open WhatsApp to ${PHONE}`);
    const withPhone = linkStore()!.tag;
    expect(withPhone).not.toBe(before);

    await type(phoneInput(), '+234 801 234 5678');
    await waitFor(() => expect(linkStore()!.phone).toBe('+2348012345678'));
    expect(linkStore()!.tag).not.toBe(withPhone);

    // A number that is not complete stays out of the link, and the field says so.
    await type(phoneInput(), '55');
    await waitFor(() => expect(linkStore()!.phone).toBeNull());
    expect(c().textContent).toContain('This is not a full phone number yet, so the link leaves it out.');
    expect(linkStore()!.tag).toBe(before);
  });

  it('keeps the phone across a reload, with the same link', async () => {
    await shareBbq();
    await type(phoneInput(), '+234 801 234 5678');
    await waitFor(() => expect(linkStore()!.phone).toBe('+2348012345678'));
    const before = link();
    expect(studioStorage.loadStudio()!.shopPhone).toBe('+234 801 234 5678');

    app!.unmount();
    app = await render(App);
    expect(phoneInput().value).toBe('+234 801 234 5678');
    expect(c().querySelector<HTMLInputElement>('#checkout-phone')).toBeNull(); // no order checked yet
    await waitFor(() => expect(link()).toBe(before));
  });

  it("the viewer's order, pasted into Step 4, matches the catalogue", async () => {
    await shareBbq();
    await type(phoneInput(), '(202) 555-0123');
    await waitFor(() => expect(linkStore()!.phone).toBe(PHONE));

    // The buyer opens the link and orders.
    window.location.hash = new URL(link()).hash;
    const viewer = await render(StorefrontView);
    let message: string;
    try {
      await click(button(viewer.container, 'One more Smoked Pulled Pork'));
      await click(button(viewer.container, 'One more Smoked Pulled Pork'));
      await click(button(viewer.container, 'One more Chicken Burger'));
      const a = Array.from(viewer.container.querySelectorAll('a')).find(x => text(x).includes('Order on WhatsApp'))!;
      message = new URL(a.href).searchParams.get('text')!;
    } finally {
      viewer.unmount();
      window.location.hash = '';
    }

    // The shop pastes the WhatsApp message into Step 4.
    await type(c().querySelector<HTMLTextAreaElement>('#order-input')!, message);
    await click(button(c(), 'Verify Price Lock'));
    await waitFor(() => expect(c().textContent).toContain('Matches catalogue'));
    // Step 5 addresses the shop's checkout to the same saved number.
    expect(c().querySelector<HTMLInputElement>('#checkout-phone')!.value).toBe('(202) 555-0123');
    expect(buttons(c(), /Order on WhatsApp/)).toHaveLength(0); // the studio has no buyer cart
  });
});
