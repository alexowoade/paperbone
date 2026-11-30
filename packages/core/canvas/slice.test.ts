/**
 * Strip Splitting Tests
 */

import { describe, it, expect } from 'vitest';
import { calculateStripBoundaries, getStripCount, needsSplitting } from './slice.js';

const THRESHOLD = 2.2;
const OVERLAP = 0.1;

/** Strip height in pixels divided by image width. */
function stripAspect(box: { ymin: number; ymax: number }, width: number, height: number): number {
  return ((box.ymax - box.ymin) * height) / width;
}

describe('calculateStripBoundaries', () => {
  it('returns one full-frame box for an image that is not tall', () => {
    for (const [w, h] of [[1000, 1000], [1080, 1920], [1000, 2200]]) {
      expect(calculateStripBoundaries(w, h)).toEqual([{ ymin: 0, xmin: 0, ymax: 1, xmax: 1 }]);
      expect(needsSplitting(w, h)).toBe(false);
    }
  });

  it('uses the image dimensions to choose the strip count', () => {
    // Same width, taller images need more strips
    expect(getStripCount(1000, 3000)).toBe(2);
    expect(getStripCount(1000, 5000)).toBe(3);
    expect(getStripCount(1000, 10000)).toBe(5);

    // Only the ratio matters, not absolute size
    expect(getStripCount(500, 2500)).toBe(getStripCount(1000, 5000));
  });

  it('agrees with needsSplitting about when to split', () => {
    for (const h of [1000, 2200, 2201, 3000, 8000]) {
      const split = calculateStripBoundaries(1000, h).length > 1;
      expect(split).toBe(needsSplitting(1000, h));
    }
  });

  // Aspect ratios from just over the threshold to a very long receipt
  const tallRatios = [2.21, 2.5, 3, 4.4, 5, 7.3, 10, 25];

  it.each(tallRatios)('covers the whole image with no gaps at ratio %s', (ratio) => {
    const width = 1000;
    const height = width * ratio;
    const strips = calculateStripBoundaries(width, height);

    expect(strips[0].ymin).toBe(0);
    expect(strips[strips.length - 1].ymax).toBe(1);

    for (let i = 1; i < strips.length; i++) {
      // Each strip starts before the previous one ends
      expect(strips[i].ymin).toBeLessThan(strips[i - 1].ymax);
    }

    for (const box of strips) {
      expect(box.xmin).toBe(0);
      expect(box.xmax).toBe(1);
      expect(box.ymin).toBeGreaterThanOrEqual(0);
      expect(box.ymax).toBeLessThanOrEqual(1);
      expect(box.ymax).toBeGreaterThan(box.ymin);
    }
  });

  it.each(tallRatios)('leaves no strip tall enough to need splitting at ratio %s', (ratio) => {
    const width = 1000;
    const height = width * ratio;

    for (const box of calculateStripBoundaries(width, height)) {
      expect(stripAspect(box, width, height)).toBeLessThanOrEqual(THRESHOLD + 1e-9);
    }
  });

  it.each(tallRatios)('overlaps neighbours by 10%% of a strip at ratio %s', (ratio) => {
    const strips = calculateStripBoundaries(1000, 1000 * ratio);

    for (let i = 1; i < strips.length; i++) {
      const shared = strips[i - 1].ymax - strips[i].ymin;
      const stripHeight = strips[i - 1].ymax - strips[i - 1].ymin;
      expect(shared / stripHeight).toBeCloseTo(OVERLAP, 9);
    }
  });

  it.each(tallRatios)('uses the fewest strips that fit at ratio %s', (ratio) => {
    const width = 1000;
    const height = width * ratio;
    const count = calculateStripBoundaries(width, height).length;

    // One strip fewer would make each strip taller than the threshold
    const fewer = count - 1;
    const fewerStripHeight = 1 / (1 + (fewer - 1) * (1 - OVERLAP));
    expect(fewerStripHeight * ratio).toBeGreaterThan(THRESHOLD);
  });

  it('respects custom options', () => {
    // No overlap at exactly twice the threshold: two strips, each at the threshold
    const strips = calculateStripBoundaries(1000, 4000, { minAspectRatio: 2, overlap: 0 });
    expect(strips).toEqual([
      { ymin: 0, xmin: 0, ymax: 0.5, xmax: 1 },
      { ymin: 0.5, xmin: 0, ymax: 1, xmax: 1 }
    ]);
  });

  it('rejects dimensions and options that cannot produce strips', () => {
    expect(() => calculateStripBoundaries(0, 1000)).toThrow(RangeError);
    expect(() => calculateStripBoundaries(1000, -1)).toThrow(RangeError);
    expect(() => calculateStripBoundaries(Number.NaN, 1000)).toThrow(RangeError);
    expect(() => calculateStripBoundaries(1000, 5000, { overlap: 1 })).toThrow(RangeError);
    expect(() => calculateStripBoundaries(1000, 5000, { minAspectRatio: 0 })).toThrow(RangeError);
  });
});
