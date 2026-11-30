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
 * Calculate strip boundaries for an image
 */
export function calculateStripBoundaries(
  width: number,
  height: number,
  options: Partial<SliceOptions> = {}
): BoundingBox[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  // Annotated: without it the array's element type is inferred from pushes
  // that depend on stripHeight, which makes stripHeight's own type circular.
  const strips: BoundingBox[] = [];
  let y = 0;
  
  while (y < 1) {
    const stripHeight = (1 - (strips.length * opts.overlap)) / 
                        (1 / (1 - opts.overlap));
    
    if (y + stripHeight > 1) {
      strips.push({
        ymin: y,
        xmin: 0,
        ymax: 1,
        xmax: 1
      });
      break;
    }
    
    strips.push({
      ymin: y,
      xmin: 0,
      ymax: y + stripHeight,
      xmax: 1
    });
    
    y += stripHeight * (1 - opts.overlap);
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
