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
 * Load an image from a URL, a canvas, or an existing image element.
 *
 * Resolves with a decoded image that has real dimensions, and rejects
 * otherwise, so callers never wait on an image that will not arrive:
 *   - a URL that fails to fetch or decode (corrupt file, 404, wrong type)
 *   - an empty URL
 *   - an element that already failed, or has no source; it reports
 *     `complete` but will never fire load or error again
 *   - an element that loads but has no intrinsic size (an SVG without one)
 *   - a canvas that cannot be read back (cross-origin taint, zero size)
 *
 * An element still loading is waited for. Listeners are added with
 * addEventListener and removed afterwards, so a caller's own onload and
 * onerror handlers are left untouched.
 */
export function loadImage(
  source: string | HTMLImageElement | HTMLCanvasElement
): Promise<HTMLImageElement> {
  if (source instanceof HTMLCanvasElement) {
    let url: string;
    try {
      // Throws SecurityError on a canvas tainted by cross-origin drawing
      url = source.toDataURL();
    } catch (err) {
      // Read name directly: DOMException is not an Error subclass everywhere
      const raw = (err as { name?: unknown } | null)?.name;
      const name = typeof raw === 'string' && raw ? raw : 'Error';
      return Promise.reject(new Error(`Failed to read canvas pixels (${name})`));
    }
    return loadImage(url);
  }
  
  if (typeof source === 'string' && source.trim() === '') {
    return Promise.reject(new Error('Failed to load image: empty source'));
  }
  
  return new Promise((resolve, reject) => {
    const img = typeof source === 'string' ? new Image() : source;
    
    // Error messages describe the failure without echoing the source, which
    // may be a large data URL or carry a #s=/#k= fragment.
    const settle = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Failed to load image: it has no pixels'));
      }
    };
    
    // An element that has finished, successfully or not, fires nothing more
    if (typeof source !== 'string' && img.complete) {
      settle();
      return;
    }
    
    const onLoad = () => {
      img.removeEventListener('error', onError);
      settle();
    };
    const onError = () => {
      img.removeEventListener('load', onLoad);
      reject(new Error('Failed to load image: the file could not be fetched or decoded'));
    };
    
    // Listen before assigning src so a fast decode cannot be missed
    img.addEventListener('load', onLoad, { once: true });
    img.addEventListener('error', onError, { once: true });
    
    if (typeof source === 'string') {
      img.src = source;
    }
  });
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
