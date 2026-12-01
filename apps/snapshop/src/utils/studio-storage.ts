/**
 * Keeps the SnapShop studio's saved work on this device: the published price list, the store
 * currency, the shop name and the signing key, so a reload restores the store and its Share section.
 *
 * Studio origin only. The viewer origin is separate, so it can never read this entry, and the
 * viewer has nothing to save: its storefront travels in the link.
 */

import type { PriceListItem } from '../types.js';

export const STORAGE_KEY = 'snapshop.studio';
const VERSION = 1;
const MAX_ITEMS = 500;
const MAX_TEXT = 200;

export interface StudioState {
  priceList: PriceListItem[];
  currency: string;
  shopName: string;
  /** The signing key as hex, or null when none has been made or imported yet. */
  keyHex: string | null;
}

const isText = (v: unknown, max = MAX_TEXT): v is string => typeof v === 'string' && v.length <= max;
const isKeyHex = (v: unknown): v is string => typeof v === 'string' && /^(?:[0-9a-f]{2}){8,64}$/i.test(v);
const isCurrency = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{3}$/.test(v);

function readItem(v: unknown): PriceListItem | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!isText(o.id) || !isText(o.name) || !o.name.trim() || !isCurrency(o.currency)) return null;
  if (typeof o.price !== 'number' || !Number.isFinite(o.price) || o.price < 0) return null;
  if (typeof o.confidence !== 'number' || !Number.isFinite(o.confidence) || o.confidence < 0 || o.confidence > 1) return null;
  return { id: o.id, name: o.name, price: o.price, currency: o.currency, confidence: o.confidence };
}

/**
 * The saved studio state, or null when there is none or it is damaged. A damaged price list is
 * dropped as a whole rather than restored with lines missing; a valid key is kept either way.
 */
export function loadStudio(storage: Storage = localStorage): StudioState | null {
  let o: Record<string, unknown>;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    o = data as Record<string, unknown>;
  } catch {
    return null;
  }
  if (o.v !== VERSION) return null;

  const keyHex = isKeyHex(o.k) ? o.k.toLowerCase() : null;
  const currency = isCurrency(o.c) ? o.c : 'USD';
  const shopName = isText(o.n, 60) ? o.n : '';
  let priceList: PriceListItem[] = [];
  if (Array.isArray(o.i) && o.i.length <= MAX_ITEMS) {
    const items = o.i.map(readItem);
    if (items.every((i): i is PriceListItem => i !== null)) priceList = items;
  }
  return { priceList, currency, shopName, keyHex };
}

export function saveStudio(state: StudioState, storage: Storage = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({
      v: VERSION, i: state.priceList, c: state.currency, n: state.shopName, k: state.keyHex,
    }));
  } catch (err) {
    // Storage full or blocked (private mode): the studio still works for this session.
    console.error('Could not save the store on this device:', err);
  }
}
