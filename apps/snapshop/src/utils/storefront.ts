/**
 * Storefront links: the saved price list, packed into the URL fragment of the viewer origin.
 *
 *   https://snapshop-view.pages.dev/#s=<lz-string URI-safe compression of the store JSON>
 *
 * The store JSON is {"v":1,"n":shop name,"c":currency,"i":[[name, price], ...],"p":phone,"t":tag}.
 * `p` is the shop's WhatsApp number in E.164 (+12025550123), where buyers' orders go. It is optional:
 * links made before it existed, and shops that give no number, leave it out.
 * `t` is the price-lock tag: HMAC-SHA-256 of [v, n, c, i], or [v, n, c, i, p] when there is a phone,
 * under the shop's signing key, 16 hex characters. A link without a phone signs exactly what it did
 * before the phone was added, so its tag is unchanged. The key never leaves the studio; the viewer
 * only shows the tag, and the studio can check a link it is shown with verifyStorefront.
 *
 * The data sits in the fragment, so it is never sent to the server, and the viewer is a
 * separate origin from the studio, so an untrusted link cannot reach the studio's keys.
 */

import LZString from 'lz-string';
import * as hmac from '@core/crypto/hmac.js';
import type { PriceListItem } from '../types.js';

export const VIEW_ORIGIN = 'https://snapshop-view.pages.dev';
const VIEW_HOST = new URL(VIEW_ORIGIN).hostname;
const FRAGMENT = '#s=';
const VERSION = 1;

/** Single-QR payload budget from the protocol rules. Longer links can be shared but not put in one QR. */
export const SINGLE_QR_LIMIT = 1600;

// Limits for reading an untrusted link. Generous for a real shop, small enough to stay cheap.
const MAX_FRAGMENT_CHARS = 8000;
const MAX_JSON_CHARS = 20000;
const MAX_ITEMS = 200;
const MAX_NAME_CHARS = 80;
export const MAX_SHOP_NAME_CHARS = 60;

/** E.164 with at least 7 digits: a country code and a number long enough to be dialled. */
const PHONE = /^\+[1-9]\d{6,14}$/;

/** True for a phone the link can carry: E.164, such as +12025550123. */
export function isShopPhone(phone: string): boolean {
  return PHONE.test(phone);
}

export interface StorefrontItem {
  name: string;
  price: number;
}

export interface Storefront {
  shopName: string;
  currency: string;
  items: StorefrontItem[];
  /** The shop's WhatsApp number in E.164, or null when the link has none. */
  phone: string | null;
  /** Price-lock tag: 16 hex characters. */
  tag: string;
}

type Tuple = [string, number];

/**
 * The exact text the tag signs. Item order is part of it, so a reordered list needs a new tag.
 * The phone is added only when there is one, so links without a phone keep their old tags.
 */
function signedText(shopName: string, currency: string, items: Tuple[], phone: string | null): string {
  return JSON.stringify(phone ? [VERSION, shopName, currency, items, phone] : [VERSION, shopName, currency, items]);
}

function toTuples(items: Array<Pick<PriceListItem, 'name' | 'price'>>): Tuple[] {
  return items.map(item => [item.name.trim(), item.price]);
}

/**
 * Builds the storefront link for a saved price list, with its price-lock tag. `phone`, when given,
 * must already be E.164 (see isShopPhone).
 */
export async function buildStorefront(
  items: Array<Pick<PriceListItem, 'name' | 'price'>>,
  currency: string,
  shopName: string,
  keyHex: string,
  phone: string | null = null,
): Promise<{ url: string; tag: string }> {
  if (phone !== null && !isShopPhone(phone)) throw new Error('The shop phone must be in E.164 form, such as +12025550123.');
  const name = shopName.trim().slice(0, MAX_SHOP_NAME_CHARS);
  const code = currency.toUpperCase();
  const tuples = toTuples(items);
  const tag = await hmac.generateHmacTag(signedText(name, code, tuples, phone), keyHex);
  const store: Record<string, unknown> = { v: VERSION, n: name, c: code, i: tuples };
  if (phone) store.p = phone;
  store.t = tag;
  return { url: `${VIEW_ORIGIN}/${FRAGMENT}${LZString.compressToEncodedURIComponent(JSON.stringify(store))}`, tag };
}

/**
 * Reads a storefront from a URL fragment (location.hash). Returns null for anything that is not
 * a well-formed storefront: the link comes from whoever shared it, so every field is checked.
 */
export function parseStorefront(hash: string): Storefront | null {
  if (!hash.startsWith(FRAGMENT) || hash.length > MAX_FRAGMENT_CHARS) return null;

  let json: string | null;
  try {
    json = LZString.decompressFromEncodedURIComponent(hash.slice(FRAGMENT.length));
  } catch {
    return null;
  }
  if (!json || json.length > MAX_JSON_CHARS) return null;

  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const o = data as Record<string, unknown>;

  if (o.v !== VERSION) return null;
  if (typeof o.n !== 'string' || o.n.length > MAX_SHOP_NAME_CHARS) return null;
  if (typeof o.c !== 'string' || !/^[A-Z]{3}$/.test(o.c)) return null;
  if (typeof o.t !== 'string' || !/^[0-9a-f]{16}$/.test(o.t)) return null;
  if (o.p !== undefined && (typeof o.p !== 'string' || !isShopPhone(o.p))) return null;
  if (!Array.isArray(o.i) || o.i.length === 0 || o.i.length > MAX_ITEMS) return null;

  const items: StorefrontItem[] = [];
  for (const entry of o.i) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [name, price] = entry;
    if (typeof name !== 'string' || !name.trim() || name.length > MAX_NAME_CHARS) return null;
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) return null;
    items.push({ name, price });
  }
  return { shopName: o.n, currency: o.c, items, phone: typeof o.p === 'string' ? o.p : null, tag: o.t };
}

/** True when the link's tag was made with this key for exactly these items, prices, name, currency and phone. */
export async function verifyStorefront(store: Storefront, keyHex: string): Promise<boolean> {
  const text = signedText(store.shopName, store.currency, toTuples(store.items), store.phone);
  return hmac.verifyHmacTag(text, store.tag, keyHex);
}

/**
 * Whether this page should be the buyer's storefront rather than the studio: always on the viewer
 * origin (including its preview deployments), and on a local dev server when a link is opened.
 * The studio origin never renders a storefront, so a shared link never runs next to its keys.
 */
export function isViewerPage(location: Pick<Location, 'hostname' | 'hash'>): boolean {
  const host = location.hostname;
  if (host === VIEW_HOST || host.endsWith(`.${VIEW_HOST}`)) return true;
  const local = host === 'localhost' || host === '127.0.0.1';
  return local && location.hash.startsWith(FRAGMENT);
}

/** wa.me share link: opens WhatsApp with the storefront link typed out, ready to send to any chat. */
export function whatsAppShareLink(url: string, shopName: string): string {
  const name = shopName.trim();
  const text = `${name ? `${name} price list` : 'Our price list'}: ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
