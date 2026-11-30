/**
 * Bounding Box Cropping Module
 * 
 * Extracts cropped thumbnails from images using normalized bounding boxes.
 */

import type { BoundingBox } from '../types.js';

/**
 * Extract a cropped region from an image using normalized coordinates
 */
export async function cropRegion(
  imageSource: string | HTMLImageElement | HTMLCanvasElement,
  box: BoundingBox,
  outputSize?: { width: number; height: number }
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  
  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }
  
  // Load image
  const img = await loadImage(imageSource);
  
  // Calculate crop dimensions
  const cropX = Math.floor(img.width * box.xmin);
  const cropY = Math.floor(img.height * box.ymin);
  const cropWidth = Math.floor(img.width * (box.xmax - box.xmin));
  const cropHeight = Math.floor(img.height * (box.ymax - box.ymin));
  
  // Set output size
  canvas.width = outputSize?.width || cropWidth;
  canvas.height = outputSize?.height || cropHeight;
  
  // Draw cropped region
  ctx.drawImage(
    img,
    cropX, cropY, cropWidth, cropHeight,
    0, 0, canvas.width, canvas.height
  );
  
  // Return as JPEG blob
  return await new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to create blob'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      0.9
    );
  });
}

/**
 * Extract multiple regions from an image
 */
export async function cropMultiple(
  imageSource: string | HTMLImageElement | HTMLCanvasElement,
  boxes: BoundingBox[],
  outputSize?: { width: number; height: number }
): Promise<Blob[]> {
  return await Promise.all(
    boxes.map(box => cropRegion(imageSource, box, outputSize))
  );
}

/**
 * Load image from various sources
 */
export async function loadImage(
  source: string | HTMLImageElement | HTMLCanvasElement
): Promise<HTMLImageElement> {
  if (source instanceof HTMLImageElement) {
    return source;
  }
  
  if (source instanceof HTMLCanvasElement) {
    const img = new Image();
    img.src = source.toDataURL();
    await new Promise((resolve) => { img.onload = resolve; });
    return img;
  }
  
  const img = new Image();
  img.src = source;
  await new Promise((resolve) => { img.onload = resolve; });
  return img;
}

/**
 * Normalize bounding box coordinates (ensure valid range)
 */
export function normalizeBoundingBox(box: BoundingBox): BoundingBox {
  return {
    ymin: Math.max(0, Math.min(1, box.ymin)),
    xmin: Math.max(0, Math.min(1, box.xmin)),
    ymax: Math.max(0, Math.min(1, box.ymax)),
    xmax: Math.max(0, Math.min(1, box.xmax))
  };
}

/**
 * Check if bounding box is valid
 */
export function isValidBoundingBox(box: BoundingBox): boolean {
  return (
    box.ymin >= 0 && box.ymin < 1 &&
    box.xmin >= 0 && box.xmin < 1 &&
    box.ymax > box.ymin && box.ymax <= 1 &&
    box.xmax > box.xmin && box.xmax <= 1
  );
}

/**
 * Convert pixel coordinates to normalized coordinates
 */
export function pixelToNormalized(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(1, x / width)),
    y: Math.max(0, Math.min(1, y / height))
  };
}

/**
 * Convert normalized coordinates to pixel coordinates
 */
export function normalizedToPixel(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: Math.floor(x * width),
    y: Math.floor(y * height)
  };
}
