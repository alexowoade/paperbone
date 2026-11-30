/**
 * Image Downscaling Module
 * 
 * Reduces phone camera photos to optimal size for QR encoding:
 * - Max 1,400px JPEG
 * - Under 400KB file size
 * - Maintains aspect ratio
 */

import type { ImageSource, ResizeOptions } from '../types.js';

const DEFAULT_OPTIONS: ResizeOptions = {
  maxWidth: 1400,
  maxHeight: 1400,
  maxSizeKB: 400,
  quality: 0.85
};

/**
 * Resize a file to meet size and dimension constraints
 */
export async function downscaleImage(
  source: ImageSource,
  options: Partial<ResizeOptions> = {}
): Promise<Blob> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  // Convert source to canvas
  const canvas = await sourceToCanvas(source);
  const ctx = canvas.getContext('2d');
  
  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }
  
  // Calculate new dimensions
  let width = canvas.width;
  let height = canvas.height;
  
  // Scale down if dimensions exceed limits
  if (width > opts.maxWidth || height > opts.maxHeight) {
    const ratio = Math.min(
      opts.maxWidth / width,
      opts.maxHeight / height
    );
    width = Math.floor(width * ratio);
    height = Math.floor(height * ratio);
  }
  
  // Create resized canvas
  const resizedCanvas = document.createElement('canvas');
  resizedCanvas.width = width;
  resizedCanvas.height = height;
  
  // Draw with high-quality scaling
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(resizedCanvas, 0, 0, width, height);
  
  // Convert to blob with quality adjustment
  return await new Promise((resolve, reject) => {
    resizedCanvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to create blob'));
          return;
        }
        
        // If still too large, recursively compress
        if (blob.size > opts.maxSizeKB * 1024 && opts.quality > 0.3) {
          const newQuality = opts.quality - 0.1;
          downscaleImage({ type: 'blob', data: blob }, { ...opts, quality: newQuality })
            .then(resolve)
            .catch(reject);
          return;
        }
        
        resolve(blob);
      },
      'image/jpeg',
      opts.quality
    );
  });
}

/**
 * Convert various image sources to HTMLCanvasElement
 */
async function sourceToCanvas(source: ImageSource): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  
  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }
  
  return await new Promise((resolve, reject) => {
    const img = new Image();
    
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
      resolve(canvas);
    };
    
    img.onerror = () => {
      reject(new Error('Failed to load image'));
    };
    
    switch (source.type) {
      case 'file':
        img.src = URL.createObjectURL(source.data as File);
        break;
      case 'blob':
        img.src = URL.createObjectURL(source.data as Blob);
        break;
      case 'base64':
        img.src = source.data as string;
        break;
    }
  });
}

/**
 * Estimate file size before conversion
 */
export function estimateFileSize(width: number, height: number, quality: number = 0.85): number {
  // Rough estimate: RGB image + JPEG compression
  const rawSize = width * height * 3;
  const compressionRatio = quality > 0.9 ? 10 : quality > 0.7 ? 15 : 20;
  return Math.floor(rawSize / compressionRatio);
}
