/**
 * Strip Splitting Module
 * 
 * Automatically splits tall images into overlapping horizontal strips
 * for better OCR and QR processing.
 */

import type { BoundingBox, SliceOptions } from '../types.js';
import { cropRegion, loadImage } from './crop.js';

const DEFAULT_OPTIONS: SliceOptions = {
  overlap: 0.1,        // 10% vertical overlap
  minAspectRatio: 2.2  // Aspect ratio threshold
};

/**
 * Check if an image needs strip splitting
 */
export function needsSplitting(
  width: number,
  height: number,
  options: Partial<SliceOptions> = {}
): boolean {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const aspectRatio = height / width;
  return aspectRatio > opts.minAspectRatio;
}

/**
 * Calculate strip boundaries for an image.
 *
 * An image whose height/width ratio is at or below `minAspectRatio` is not
 * split and comes back as one full-frame box. A taller image is cut into the
 * fewest equal-height strips that leave no strip taller than `minAspectRatio`,
 * so no strip would itself trigger splitting. Neighbouring strips share
 * `overlap` of a strip's height, so a line of text on a seam is whole in at
 * least one strip.
 *
 * With n strips of normalized height h and step s = h * (1 - overlap):
 *   coverage   h + (n - 1) * s = 1   =>   h = 1 / (1 + (n - 1) * (1 - overlap))
 *   strip ratio  h * A <= T, where A = height / width and T = minAspectRatio
 *   smallest n   n = ceil(1 + (A / T - 1) / (1 - overlap))
 *
 * Boxes are normalized [0, 1] and span the full width.
 *
 * @throws RangeError if the dimensions are not positive finite numbers, or
 *   the options would never cover the image.
 */
export function calculateStripBoundaries(
  width: number,
  height: number,
  options: Partial<SliceOptions> = {}
): BoundingBox[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  if (!(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0)) {
    throw new RangeError(`Image dimensions must be positive, got ${width}x${height}`);
  }
  if (!(opts.overlap >= 0 && opts.overlap < 1)) {
    // An overlap of 1 or more means each strip advances by nothing
    throw new RangeError(`overlap must be in [0, 1), got ${opts.overlap}`);
  }
  if (!(Number.isFinite(opts.minAspectRatio) && opts.minAspectRatio > 0)) {
    throw new RangeError(`minAspectRatio must be positive, got ${opts.minAspectRatio}`);
  }
  
  const aspectRatio = height / width;
  
  if (aspectRatio <= opts.minAspectRatio) {
    return [{ ymin: 0, xmin: 0, ymax: 1, xmax: 1 }];
  }
  
  const keep = 1 - opts.overlap;
  
  // The epsilon absorbs float error when A / T lands exactly on a strip
  // boundary (for example A = 2T with no overlap), which would otherwise add
  // a needless extra strip.
  const count = Math.max(
    2,
    Math.ceil(1 + (aspectRatio / opts.minAspectRatio - 1) / keep - 1e-9)
  );
  
  const stripHeight = 1 / (1 + (count - 1) * keep);
  const step = stripHeight * keep;
  
  const strips: BoundingBox[] = [];
  
  for (let i = 0; i < count; i++) {
    const ymin = i * step;
    // Pin the last strip to the bottom edge so rounding never leaves a gap
    const ymax = i === count - 1 ? 1 : Math.min(1, ymin + stripHeight);
    strips.push({ ymin, xmin: 0, ymax, xmax: 1 });
  }
  
  return strips;
}

/**
 * Get strip count for an image
 */
export function getStripCount(
  width: number,
  height: number,
  options: Partial<SliceOptions> = {}
): number {
  const boxes = calculateStripBoundaries(width, height, options);
  return boxes.length;
}

/**
 * Split image into strips
 */
export async function splitIntoStrips(
  imageSource: string | HTMLImageElement | HTMLCanvasElement,
  options: Partial<SliceOptions> = {}
): Promise<Blob[]> {
  const img = await loadImage(imageSource);
  const strips = calculateStripBoundaries(
    img.width,
    img.height,
    options
  );
  
  const crops: Blob[] = [];
  for (const box of strips) {
    const crop = await cropRegion(img, box);
    crops.push(crop);
  }
  
  return crops;
}

/**
 * Deduplicate overlapping boundaries between strips
 * Uses simple height comparison to remove duplicate regions
 */
export function deduplicateBoundaries(
  boxes: BoundingBox[],
  threshold: number = 0.05
): BoundingBox[] {
  if (boxes.length <= 1) {
    return boxes;
  }
  
  const deduped = [boxes[0]];
  
  for (let i = 1; i < boxes.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = boxes[i];
    
    // Calculate overlap
    const prevHeight = prev.ymax - prev.ymin;
    const currHeight = curr.ymax - curr.ymin;
    const overlap = Math.min(prev.ymax, curr.ymax) - Math.max(prev.ymin, curr.ymin);
    const overlapRatio = overlap / Math.min(prevHeight, currHeight);
    
    // If overlap is too high, skip this strip
    if (overlapRatio < threshold) {
      deduped.push(curr);
    }
  }
  
  return deduped;
}

/**
 * Merge strip bounding boxes back into full image coordinates
 */
export function mergeStripCoordinates(
  strips: BoundingBox[],
  stripIndices: number[]
): BoundingBox {
  if (strips.length === 0) {
    throw new Error('Cannot merge empty strips');
  }
  
  // Get the range of strips to merge
  const minIdx = Math.min(...stripIndices);
  const maxIdx = Math.max(...stripIndices);
  
  // Calculate merged bounds
  let minY = strips[minIdx].ymin;
  let maxY = strips[maxIdx].ymax;
  
  return {
    ymin: minY,
    xmin: 0,
    ymax: maxY,
    xmax: 1
  };
}

/**
 * Calculate overlap percentage between two strips
 */
export function calculateOverlap(
  box1: BoundingBox,
  box2: BoundingBox
): number {
  const overlapY = Math.max(0, 
    Math.min(box1.ymax, box2.ymax) - Math.max(box1.ymin, box2.ymin)
  );
  
  const height1 = box1.ymax - box1.ymin;
  const height2 = box2.ymax - box2.ymin;
  
  return overlapY / Math.min(height1, height2);
}

/**
 * Sort strips by vertical position
 */
export function sortStripsByPosition(strips: BoundingBox[]): BoundingBox[] {
  return [...strips].sort((a, b) => a.ymin - b.ymin);
}
