/**
 * Tap-to-Fix for SnapShop: the merchant checks what the vision router read, or types the list in
 * when it failed, before the price list is published.
 *
 * Lines are edited as text so a half-typed price never turns into a number by accident. Prices go
 * through the store currency parser, so 2.5k, ₦2,500 and 2.500,00 all work as they do in orders.
 */

import { parsePrice, getMinorUnits } from './currency.js';
import type { PriceListItem } from '../types.js';
import type { VisionResponse } from './vision.js';

/** One editable line. `price` is the text in the price box. */
export interface DraftLine {
  id: string;
  name: string;
  price: string;
}

export interface LineErrors {
  name?: string;
  price?: string;
}

export type CheckResult =
  | { ok: true; items: Array<{ id: string; name: string; price: number }> }
  | { ok: false; lineErrors: Record<string, LineErrors>; listError: string | null };

/**
 * Price as plain text with no grouping separators, so it reads back as the same number:
 * 9 -> "9", 12.5 -> "12.50" in USD, 2500 -> "2500".
 */
export function priceToText(price: number, currency: string): string {
  return Number.isInteger(price) ? String(price) : price.toFixed(getMinorUnits(currency));
}

/** Lines from the worker's reply, in printed order. Lines it read without a price get an empty box. */
export function draftsFromReply(reply: VisionResponse, currency: string, idPrefix: string): DraftLine[] {
  return draftsFromScan(reply.items, currency, idPrefix);
}

/** Lines from scanned items (a reply's, or a kept scan draft's). */
export function draftsFromScan(items: Array<{ name: string; price: number | null }>, currency: string, idPrefix: string): DraftLine[] {
  return items.map((item, i) => ({
    id: `${idPrefix}-${i}`,
    name: item.name,
    price: item.price === null ? '' : priceToText(item.price, currency),
  }));
}

/** Lines from a published price list, for editing it again. */
export function draftsFromItems(items: PriceListItem[], currency: string): DraftLine[] {
  return items.map(item => ({ id: item.id, name: item.name, price: priceToText(item.price, currency) }));
}

/** Checks one line on its own; duplicates across lines are checked by checkDrafts. */
export function checkLine(line: DraftLine, currency: string): LineErrors {
  const errors: LineErrors = {};
  if (!line.name.trim()) errors.name = 'Enter the item name.';

  const text = line.price.trim();
  if (!text) {
    errors.price = 'Enter a price.';
  } else {
    const price = parsePrice(text, currency);
    const units = getMinorUnits(currency);
    if (price === null || !Number.isFinite(price) || price < 0) {
      errors.price = `"${text}" is not a price in ${currency}.`;
    } else if (!fitsMinorUnits(price, units)) {
      errors.price = units === 0
        ? `${currency} prices have no decimals.`
        : `${currency} prices have at most ${units} decimals.`;
    }
  }
  return errors;
}

/**
 * Checks every line. Names must be unique (ignoring case and outer spaces) because the order
 * verifier finds catalogue lines by name, so a second line with the same name could never be matched.
 */
export function checkDrafts(lines: DraftLine[], currency: string): CheckResult {
  if (lines.length === 0) {
    return { ok: false, lineErrors: {}, listError: 'Add at least one item before saving.' };
  }

  const lineErrors: Record<string, LineErrors> = {};
  const seen = new Set<string>();
  for (const line of lines) {
    const errors = checkLine(line, currency);
    const key = line.name.trim().toLowerCase();
    if (!errors.name && seen.has(key)) errors.name = 'This item is already on the list.';
    seen.add(key);
    if (errors.name || errors.price) lineErrors[line.id] = errors;
  }
  if (Object.keys(lineErrors).length > 0) return { ok: false, lineErrors, listError: null };

  return {
    ok: true,
    items: lines.map(line => ({
      id: line.id,
      name: line.name.trim(),
      price: roundToMinorUnits(parsePrice(line.price.trim(), currency)!, getMinorUnits(currency)),
    })),
  };
}

/**
 * The corrected price list. The merchant has checked every line, so each one is marked fully
 * confident and shows the emerald stitch.
 */
export function toPriceList(items: Array<{ id: string; name: string; price: number }>, currency: string): PriceListItem[] {
  return items.map(item => ({ ...item, currency, confidence: 1 }));
}

function fitsMinorUnits(price: number, units: number): boolean {
  const scaled = price * 10 ** units;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

/** Removes float noise such as 2.3 * 1000 = 2299.9999999999995, so price-lock compares exact values. */
function roundToMinorUnits(price: number, units: number): number {
  const factor = 10 ** units;
  return Math.round(price * factor) / factor;
}
