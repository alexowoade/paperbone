/**
 * Turns a vision router reply into SnapShop price list lines.
 */

import type { PriceListItem } from '../types.js';
import type { VisionResponse } from './vision.js';

export interface ScannedPriceList {
  items: PriceListItem[];
  /** Lines the worker read a name for but no unambiguous price. */
  skipped: number;
}

/**
 * Keeps lines with a price, in the order printed. The worker gives one confidence for the
 * whole photo, so every line carries it and low-confidence scans show the amber check marker.
 */
export function toPriceList(reply: VisionResponse, currency: string, idPrefix: string): ScannedPriceList {
  const priced = reply.items.filter((i): i is { name: string; price: number } => i.price !== null);
  return {
    items: priced.map((item, i) => ({
      id: `${idPrefix}-${i}`,
      name: item.name,
      price: item.price,
      currency,
      confidence: reply.confidence,
    })),
    skipped: reply.items.length - priced.length,
  };
}
