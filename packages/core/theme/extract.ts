/**
 * Dominant Color Extraction Module
 * 
 * Extracts 2-3 dominant colors from images using k-means clustering.
 *
 * Pipeline:
 *   1. Draw the image onto a 64x64 canvas (FR-1.13).
 *   2. Bucket opaque pixels at BUCKET_BITS per channel. Each bucket keeps its
 *      pixel count and the exact mean of its pixels, so output colours keep
 *      full 8-bit precision while JPEG noise and gradients collapse together.
 *   3. Run k-means over the buckets, weighted by pixel count, seeded
 *      deterministically (most common colour first, then k-means++ style).
 *   4. Order the clusters by how much of the image they cover.
 *
 * The result's `colors` are ordered by dominance, `background` is the most
 * dominant colour, and `foreground` is the palette colour that contrasts most
 * with it. Callers still run WCAG normalization (see contrast.ts), because a
 * poster's own colours do not always reach 4.5:1.
 */

import type { DominantColors } from '../types.js';
import { calculateContrastRatio } from './contrast.js';

/** Side of the analysis canvas, per FR-1.13. */
const ANALYSIS_SIZE = 64;

/**
 * Bits kept per channel when bucketing. 5 bits gives 32 levels per channel,
 * coarse enough that JPEG ringing (WhatsApp recompression) lands in the same
 * bucket as the flat colour around it.
 */
const BUCKET_BITS = 5;

/** Pixels below this alpha are ignored (transparent PNG margins). */
const MIN_ALPHA = 128;

/** k-means stops after this many passes even if still moving. */
const MAX_ITERATIONS = 20;

/** Returned when an image has no opaque pixels at all. */
const EMPTY_RESULT: DominantColors = {
  colors: ['#000000', '#FFFFFF'],
  background: '#FFFFFF',
  foreground: '#000000'
};

interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** A colour bucket: the mean of its pixels and how many there were. */
interface WeightedColor extends Rgb {
  weight: number;
}

/**
 * Extract dominant colors from an image
 */
export async function extractDominantColors(
  imageSource: string | HTMLImageElement | HTMLCanvasElement,
  numColors: number = 3
): Promise<DominantColors> {
  // A canvas can be drawn directly; only URLs and unloaded images need loading
  const drawable = imageSource instanceof HTMLCanvasElement
    ? imageSource
    : await loadImage(imageSource);
  
  const canvas = document.createElement('canvas');
  canvas.width = ANALYSIS_SIZE;
  canvas.height = ANALYSIS_SIZE;
  
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }
  
  ctx.drawImage(drawable, 0, 0, ANALYSIS_SIZE, ANALYSIS_SIZE);
  const { data } = ctx.getImageData(0, 0, ANALYSIS_SIZE, ANALYSIS_SIZE);
  
  return extractDominantColorsFromPixels(data, numColors);
}

/**
 * Find dominant colours in raw RGBA pixel data.
 *
 * Pure and deterministic, so it can be tested without a canvas. Returns at
 * most `numColors` colours, and fewer when the image has fewer distinct
 * colours: a solid flyer yields one, rather than an invented second.
 *
 * Each colour is the pixel-weighted mean of its cluster. Asking for fewer
 * colours than the poster contains therefore blends the ones that end up
 * sharing a cluster; numColors = 1 gives the image's average colour.
 */
export function extractDominantColorsFromPixels(
  pixels: Uint8ClampedArray | Uint8Array | number[],
  numColors: number = 3
): DominantColors {
  const k = Math.max(1, Math.floor(numColors));
  const buckets = bucketPixels(pixels);
  
  if (buckets.length === 0) {
    return { ...EMPTY_RESULT, colors: [...EMPTY_RESULT.colors] };
  }
  
  const clusters = weightedKMeans(buckets, Math.min(k, buckets.length));
  
  // Most dominant first; merge clusters that round to the same hex colour
  const ordered: { hex: string; weight: number }[] = [];
  for (const cluster of clusters.sort((a, b) => b.weight - a.weight)) {
    const hex = rgbToHex(cluster);
    const existing = ordered.find(c => c.hex === hex);
    if (existing) {
      existing.weight += cluster.weight;
    } else {
      ordered.push({ hex, weight: cluster.weight });
    }
  }
  
  const colors = ordered.map(c => c.hex);
  const background = colors[0];
  
  return {
    colors,
    background,
    foreground: pickForeground(background, colors)
  };
}

/**
 * Group opaque pixels into buckets of similar colour.
 */
function bucketPixels(pixels: ArrayLike<number>): WeightedColor[] {
  const shift = 8 - BUCKET_BITS;
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < MIN_ALPHA) continue;
    
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const key = ((r >> shift) << (2 * BUCKET_BITS)) | ((g >> shift) << BUCKET_BITS) | (b >> shift);
    
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.n += 1;
    } else {
      buckets.set(key, { r, g, b, n: 1 });
    }
  }
  
  return Array.from(buckets.values(), (s) => ({
    r: s.r / s.n,
    g: s.g / s.n,
    b: s.b / s.n,
    weight: s.n
  }));
}

/**
 * Count-weighted k-means. Requires k <= points.length.
 *
 * Seeding is deterministic: the heaviest bucket first, then repeatedly the
 * bucket with the largest weight * squaredDistanceToNearestSeed (the
 * expectation k-means++ samples from). That picks colours that are both
 * common and distinct, so a few noisy pixels never become a seed.
 */
function weightedKMeans(points: WeightedColor[], k: number): WeightedColor[] {
  const centroids: Rgb[] = [];
  
  let heaviest = points[0];
  for (const p of points) {
    if (p.weight > heaviest.weight) heaviest = p;
  }
  centroids.push({ r: heaviest.r, g: heaviest.g, b: heaviest.b });
  
  while (centroids.length < k) {
    let best: WeightedColor | null = null;
    let bestScore = -1;
    
    for (const p of points) {
      const score = p.weight * nearest(p, centroids).distance;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    
    // Every remaining point coincides with a seed; no more distinct colours
    if (!best || bestScore <= 0) break;
    centroids.push({ r: best.r, g: best.g, b: best.b });
  }
  
  const assignment = new Array<number>(points.length).fill(-1);
  
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    let moved = false;
    
    for (let i = 0; i < points.length; i++) {
      const { index } = nearest(points[i], centroids);
      if (assignment[i] !== index) {
        assignment[i] = index;
        moved = true;
      }
    }
    
    if (!moved && iteration > 0) break;
    
    // Recompute each centroid as the weighted mean of its members. A cluster
    // left with no members keeps its previous centroid.
    const sums = centroids.map(() => ({ r: 0, g: 0, b: 0, w: 0 }));
    for (let i = 0; i < points.length; i++) {
      const s = sums[assignment[i]];
      const p = points[i];
      s.r += p.r * p.weight;
      s.g += p.g * p.weight;
      s.b += p.b * p.weight;
      s.w += p.weight;
    }
    
    for (let c = 0; c < centroids.length; c++) {
      const s = sums[c];
      if (s.w > 0) {
        centroids[c] = { r: s.r / s.w, g: s.g / s.w, b: s.b / s.w };
      }
    }
  }
  
  // Report each centroid with the pixel weight it covers, dropping empties
  const weights = centroids.map(() => 0);
  for (let i = 0; i < points.length; i++) {
    weights[assignment[i]] += points[i].weight;
  }
  
  return centroids
    .map((c, i) => ({ ...c, weight: weights[i] }))
    .filter(c => c.weight > 0);
}

/** Nearest centroid by squared RGB distance. */
function nearest(p: Rgb, centroids: Rgb[]): { index: number; distance: number } {
  let index = 0;
  let distance = Infinity;
  
  for (let i = 0; i < centroids.length; i++) {
    const c = centroids[i];
    const d = (p.r - c.r) ** 2 + (p.g - c.g) ** 2 + (p.b - c.b) ** 2;
    if (d < distance) {
      distance = d;
      index = i;
    }
  }
  
  return { index, distance };
}

/**
 * The palette colour that contrasts most with the background. A one-colour
 * palette falls back to black or white, whichever reads better.
 */
function pickForeground(background: string, colors: string[]): string {
  const candidates = colors.length > 1 ? colors.slice(1) : ['#000000', '#FFFFFF'];
  
  let best = candidates[0];
  let bestRatio = -1;
  
  for (const color of candidates) {
    const ratio = calculateContrastRatio(background, color);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = color;
    }
  }
  
  return best;
}

/**
 * Convert RGB to hex
 */
function rgbToHex(rgb: Rgb): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

/**
 * Load an image from a URL or an existing element.
 *
 * Rejects when the image fails to decode. Without an error handler, a
 * corrupt or unsupported file left the returned promise pending forever and
 * the caller waiting with it.
 */
function loadImage(source: string | HTMLImageElement): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = typeof source === 'string' ? new Image() : source;
    
    // An element that already finished loading will not fire load again
    if (typeof source !== 'string' && img.complete && img.naturalWidth > 0) {
      resolve(img);
      return;
    }
    
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for colour extraction'));
    
    // Handlers are attached before src so a fast decode cannot be missed
    if (typeof source === 'string') {
      img.src = source;
    }
  });
}
