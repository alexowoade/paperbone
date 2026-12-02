/**
 * The buyer's cart on the storefront viewer: quantities picked against the prices in the storefront
 * link, the order total, and the WhatsApp message that carries the order to the shop.
 *
 * Prices come only from the link; the buyer changes quantities, never prices. The message uses the
 * order format the studio's Step 4 reads ("2x Jollof Rice $12.50, 1x Chicken $9"), so the shop can
 * paste it in and check every line against its own price list.
 */

import { formatPrice, getMinorUnits } from './currency.js';
import type { StorefrontItem } from './storefront.js';

/** Most of one item a buyer can pick; enough for a real basket, small enough to rule out typos. */
export const MAX_QUANTITY = 99;

export interface CartLine {
  name: string;
  price: number;
  quantity: number;
}

/** The items with a quantity above 0, in the store's order. `quantities[i]` belongs to `items[i]`. */
export function cartLines(items: StorefrontItem[], quantities: ReadonlyArray<number | undefined>): CartLine[] {
  return items.flatMap((item, i) => {
    const quantity = quantities[i] ?? 0;
    return quantity > 0 ? [{ name: item.name, price: item.price, quantity }] : [];
  });
}

/** Clamps a quantity to 0..MAX_QUANTITY whole units. */
export function clampQuantity(quantity: number): number {
  if (!Number.isFinite(quantity)) return 0;
  return Math.min(MAX_QUANTITY, Math.max(0, Math.trunc(quantity)));
}

/**
 * Quantity times price, worked out in the currency's minor units so the sum is exact:
 * 3 x $0.10 is $0.30, not $0.30000000000000004.
 */
export function lineTotal(price: number, quantity: number, currency: string): number {
  const factor = 10 ** getMinorUnits(currency);
  return (Math.round(price * factor) * quantity) / factor;
}

export function cartTotal(lines: CartLine[], currency: string): number {
  const factor = 10 ** getMinorUnits(currency);
  return lines.reduce((sum, l) => sum + Math.round(l.price * factor) * l.quantity, 0) / factor;
}

export function itemCount(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity, 0);
}

/**
 * A price as one token with no spaces, as Step 4 reads it: "$10.50", "₦2,500", and "XOF1,000" for a
 * currency with no symbol (formatPrice writes "XOF 1,000", which would split into two words).
 */
function priceToken(price: number, currency: string): string {
  return formatPrice(price, currency).replace(/\s+/g, '');
}

/**
 * The order message: the lines in Step 4's format on one line, then the total.
 *
 *   2x Smoked Pulled Pork $10.50, 1x Chicken Burger $10.50
 *   Total: $31.50
 *
 * Step 4 skips the Total line, since it does not start with a quantity; the shop sees it, and Step 4
 * works the total out again from the lines.
 */
export function orderMessage(lines: CartLine[], currency: string): string {
  const items = lines.map(l => `${l.quantity}x ${l.name.trim()} ${priceToken(l.price, currency)}`).join(', ');
  return `${items}\nTotal: ${priceToken(cartTotal(lines, currency), currency)}`;
}

/**
 * api.whatsapp.com/send with the order typed out. With the shop's phone the chat opens to the shop;
 * without one, WhatsApp asks which chat to use. Opening the link sends nothing: the buyer presses send.
 */
export function orderWhatsAppUrl(message: string, phone: string | null): string {
  const to = phone ? `phone=${phone.replace(/\D/g, '')}&` : '';
  return `https://api.whatsapp.com/send?${to}text=${encodeURIComponent(message)}`;
}
