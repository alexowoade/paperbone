/**
 * Dominant Color Extraction Tests
 *
 * Exercise the pixel pipeline directly, since jsdom has no 2D canvas.
 */

import { describe, it, expect } from 'vitest';
import { extractDominantColorsFromPixels } from './extract.js';
import { calculateContrastRatio, hexToRgb } from './contrast.js';

type Region = { hex: string; count: number; alpha?: number; jitter?: number };

/** Deterministic pseudo-random sequence, so noisy fixtures are repeatable. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Build RGBA pixel data from solid or jittered colour regions. */
function pixels(regions: Region[], seed = 1): Uint8ClampedArray {
  const total = regions.reduce((n, r) => n + r.count, 0);
  const out = new Uint8ClampedArray(total * 4);
  const random = rng(seed);
  let i = 0;

  for (const region of regions) {
    const { r, g, b } = hexToRgb(region.hex);
    const jitter = region.jitter ?? 0;
    for (let n = 0; n < region.count; n++) {
      const noise = () => Math.round((random() * 2 - 1) * jitter);
      out[i++] = r + noise();
      out[i++] = g + noise();
      out[i++] = b + noise();
      out[i++] = region.alpha ?? 255;
    }
  }

  return out;
}

function distance(a: string, b: string): number {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b);
}

// A dark party poster: 60% background, 30% purple panel, 10% pink headline.
// 64x64 = 4096 pixels, the size the extractor samples.
const POSTER: Region[] = [
  { hex: '#1e1b4b', count: 2458 },
  { hex: '#7c3aed', count: 1229 },
  { hex: '#db2777', count: 409 }
];

describe('extractDominantColorsFromPixels', () => {
  it('finds the real colours instead of collapsing everything to black', () => {
    // Regression: the old quantizer divided by 256, so every channel became 0
    const result = extractDominantColorsFromPixels(pixels(POSTER), 3);
    expect(result.colors).not.toContain('#000000');
    expect(result.colors).toEqual(['#1e1b4b', '#7c3aed', '#db2777']);
  });

  it('orders colours by how much of the image they cover', () => {
    const reversed = [...POSTER].reverse();
    expect(extractDominantColorsFromPixels(pixels(reversed), 3).colors).toEqual(['#1e1b4b', '#7c3aed', '#db2777']);
  });

  it('uses the dominant colour as background and the strongest contrast as foreground', () => {
    const result = extractDominantColorsFromPixels(pixels(POSTER), 3);
    expect(result.background).toBe('#1e1b4b');

    const best = result.colors
      .slice(1)
      .reduce((a, b) => (calculateContrastRatio(result.background, b) > calculateContrastRatio(result.background, a) ? b : a));
    expect(result.foreground).toBe(best);
  });

  it('does not crash when the image has fewer colours than requested', () => {
    // Regression: k-means seeded fewer centroids than k and then read undefined
    const solid = extractDominantColorsFromPixels(pixels([{ hex: '#fef9c3', count: 4096 }]), 3);
    expect(solid.colors).toEqual(['#fef9c3']);
    expect(solid.background).toBe('#fef9c3');
    expect(solid.foreground).toBe('#000000'); // black reads better on cream

    const dark = extractDominantColorsFromPixels(pixels([{ hex: '#042f2e', count: 4096 }]), 3);
    expect(dark.foreground).toBe('#FFFFFF');

    const two = extractDominantColorsFromPixels(pixels([
      { hex: '#ffffff', count: 3000 },
      { hex: '#111111', count: 1096 }
    ]), 3);
    expect(two.colors).toEqual(['#ffffff', '#111111']);
  });

  it('survives JPEG-style noise', () => {
    const noisy = POSTER.map(r => ({ ...r, jitter: 6 }));
    const result = extractDominantColorsFromPixels(pixels(noisy, 42), 3);

    expect(result.colors.length).toBe(3);
    const expected = ['#1e1b4b', '#7c3aed', '#db2777'];
    result.colors.forEach((color, i) => {
      // Noise averages out; each recovered colour stays close to the truth
      expect(distance(color, expected[i])).toBeLessThan(6);
    });
  });

  it('keeps full 8-bit precision for flat colours', () => {
    // Bucketing must not round pure white down to the bucket floor
    const result = extractDominantColorsFromPixels(pixels([
      { hex: '#ffffff', count: 3000 },
      { hex: '#000000', count: 1096 }
    ]), 2);
    expect(result.colors).toEqual(['#ffffff', '#000000']);
  });

  it('ignores transparent pixels', () => {
    const result = extractDominantColorsFromPixels(pixels([
      { hex: '#ff0000', count: 3500, alpha: 0 },
      { hex: '#1e1b4b', count: 400 },
      { hex: '#fbbf24', count: 196 }
    ]), 3);
    expect(result.colors).toEqual(['#1e1b4b', '#fbbf24']);
  });

  it('returns the documented fallback for a fully transparent image', () => {
    const result = extractDominantColorsFromPixels(pixels([{ hex: '#ff0000', count: 100, alpha: 0 }]), 3);
    expect(result).toEqual({ colors: ['#000000', '#FFFFFF'], background: '#FFFFFF', foreground: '#000000' });
  });

  it('honours numColors', () => {
    // Each cluster reports the pixel-weighted mean of its members, so asking
    // for fewer colours than the poster has blends the ones that share a cluster
    const weightedMean = (regions: Region[]) => {
      const total = regions.reduce((n, r) => n + r.count, 0);
      const mix = (channel: 'r' | 'g' | 'b') =>
        Math.round(regions.reduce((sum, r) => sum + hexToRgb(r.hex)[channel] * r.count, 0) / total);
      return '#' + (['r', 'g', 'b'] as const).map(c => mix(c).toString(16).padStart(2, '0')).join('');
    };

    // One cluster: the whole poster's average
    expect(extractDominantColorsFromPixels(pixels(POSTER), 1).colors).toEqual([weightedMean(POSTER)]);

    // Two clusters: the background stays; purple and pink merge, leaning purple
    const two = extractDominantColorsFromPixels(pixels(POSTER), 2).colors;
    const blend = weightedMean([POSTER[1], POSTER[2]]);
    expect(two).toEqual(['#1e1b4b', blend]);
    expect(distance(blend, POSTER[1].hex)).toBeLessThan(distance(blend, POSTER[2].hex));
  });

  it('is deterministic and always returns valid hex (PC-4)', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const random = rng(seed);
      const regions: Region[] = Array.from({ length: 2 + Math.floor(random() * 5) }, () => ({
        hex: '#' + Math.floor(random() * 0xffffff).toString(16).padStart(6, '0'),
        count: 50 + Math.floor(random() * 1000),
        jitter: Math.floor(random() * 10)
      }));
      const data = pixels(regions, seed);

      const first = extractDominantColorsFromPixels(data, 3);
      const second = extractDominantColorsFromPixels(data, 3);
      expect(second).toEqual(first);

      expect(first.colors.length).toBeGreaterThanOrEqual(1);
      expect(first.colors.length).toBeLessThanOrEqual(3);
      for (const color of [...first.colors, first.background, first.foreground]) {
        expect(color).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(new Set(first.colors).size).toBe(first.colors.length);
    }
  });
});
