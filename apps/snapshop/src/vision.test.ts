import { describe, it, expect } from 'vitest';
import { parseVisionResponse } from './utils/vision.js';
import { toPriceList } from './utils/scan.js';

const reply = {
  type: 'price-list',
  confidence: 0.85,
  currency: 'usd',
  items: [
    { name: 'Hotwings - 4 pc.', price: 8.5 },
    { name: 'Market price fish', price: null },
    { name: '  Rib Eye ', price: 16 },
    { name: '', price: 3 },
    { price: 4 },
  ],
  event: null,
  metadata: { timestamp: 1, provider: 'gemini', model: 'gemini-3.5-flash-lite' },
};

describe('parseVisionResponse', () => {
  it('keeps named items, normalises currency and trims names', () => {
    const parsed = parseVisionResponse(reply);
    expect(parsed?.currency).toBe('USD');
    expect(parsed?.items).toEqual([
      { name: 'Hotwings - 4 pc.', price: 8.5 },
      { name: 'Market price fish', price: null },
      { name: 'Rib Eye', price: 16 },
    ]);
  });

  it('rejects replies that are not in the worker response shape', () => {
    expect(parseVisionResponse(null)).toBeNull();
    expect(parseVisionResponse({ error: 'All vision providers unavailable.' })).toBeNull();
    expect(parseVisionResponse({ ...reply, type: 'receipt' })).toBeNull();
    expect(parseVisionResponse({ ...reply, items: 'none' })).toBeNull();
    expect(parseVisionResponse({ ...reply, confidence: '0.9' })).toBeNull();
  });

  it('treats negative or non-numeric prices as unreadable', () => {
    const parsed = parseVisionResponse({ ...reply, items: [{ name: 'A', price: -1 }, { name: 'B', price: '5' }] });
    expect(parsed?.items.map(i => i.price)).toEqual([null, null]);
  });
});

describe('toPriceList', () => {
  it('keeps priced lines in order, counts the rest as skipped, and carries the scan confidence', () => {
    const parsed = parseVisionResponse(reply)!;
    const { items, skipped } = toPriceList(parsed, 'USD', 'cam');
    expect(skipped).toBe(1);
    expect(items).toEqual([
      { id: 'cam-0', name: 'Hotwings - 4 pc.', price: 8.5, currency: 'USD', confidence: 0.85 },
      { id: 'cam-1', name: 'Rib Eye', price: 16, currency: 'USD', confidence: 0.85 },
    ]);
  });
});
