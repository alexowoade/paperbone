/**
 * Dominant Color Extraction Module
 * 
 * Extracts 2-3 dominant colors from images using k-means clustering.
 */

import type { DominantColors } from '../types.js';

/**
 * Extract dominant colors from an image
 */
export async function extractDominantColors(
  imageSource: string | HTMLImageElement | HTMLCanvasElement,
  numColors: number = 3
): Promise<DominantColors> {
  const img = await loadImage(imageSource);
  
  // Resize to 64x64 for analysis
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }
  
  ctx.drawImage(img, 0, 0, 64, 64);
  
  // Get pixel data
  const imageData = ctx.getImageData(0, 0, 64, 64);
  const pixels = imageData.data;
  
  // Quantize colors
  const quantizedColors = quantizeColors(pixels, 8);  // 8 bits per channel
  
  // Run k-means clustering
  const colors = kMeansClustering(quantizedColors, numColors);
  
  // Find best foreground/background
  const { background, foreground } = determineContrastPair(colors);
  
  return {
    colors,
    background,
    foreground
  };
}

/**
 * Quantize colors to reduce dimensionality
 */
function quantizeColors(pixels: Uint8ClampedArray, bitsPerChannel: number = 8): Map<string, number> {
  const colorMap = new Map<string, number>();
  const pixelsPerChannel = 256 / (256 >> bitsPerChannel);
  
  for (let i = 0; i < pixels.length; i += 4) {
    const r = Math.floor(pixels[i] / pixelsPerChannel) * pixelsPerChannel;
    const g = Math.floor(pixels[i + 1] / pixelsPerChannel) * pixelsPerChannel;
    const b = Math.floor(pixels[i + 2] / pixelsPerChannel) * pixelsPerChannel;
    const a = pixels[i + 3];
    
    // Skip transparent pixels
    if (a < 128) continue;
    
    const key = `${r},${g},${b}`;
    colorMap.set(key, (colorMap.get(key) || 0) + 1);
  }
  
  return colorMap;
}

/**
 * K-means clustering for color extraction
 */
function kMeansClustering(
  colorMap: Map<string, number>,
  k: number,
  maxIterations: number = 10
): string[] {
  if (colorMap.size === 0) {
    return ['#000000', '#FFFFFF'];
  }
  
  // Initialize centroids randomly
  const colors = Array.from(colorMap.keys());
  const centroids = [];
  
  for (let i = 0; i < k && i < colors.length; i++) {
    centroids.push(parseColor(colors[i]));
  }
  
  // Iterate k-means
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    // Assign colors to nearest centroid
    const clusters: Map<number, string[]> = new Map();
    for (let i = 0; i < k; i++) {
      clusters.set(i, []);
    }
    
    for (const color of colors) {
      const rgb = parseColor(color);
      const distances = centroids.map(centroid => 
        colorDistance(rgb, centroid)
      );
      const nearest = distances.indexOf(Math.min(...distances));
      clusters.get(nearest)?.push(color);
    }
    
    // Update centroids
    const newCentroids = [];
    for (let i = 0; i < k; i++) {
      const clusterColors = clusters.get(i);
      if (clusterColors && clusterColors.length > 0) {
        const avg = averageColors(clusterColors);
        newCentroids.push(avg);
      } else {
        newCentroids.push(centroids[i]);
      }
    }
    
    centroids.splice(0, k, ...newCentroids);
  }
  
  // Convert centroids to hex
  return centroids.map(centroid => rgbToHex(centroid));
}

/**
 * Parse color string to RGB
 */
function parseColor(color: string): { r: number; g: number; b: number } {
  const [r, g, b] = color.split(',').map(Number);
  return { r, g, b };
}

/**
 * Calculate color distance
 */
function colorDistance(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  return Math.sqrt(
    Math.pow(a.r - b.r, 2) +
    Math.pow(a.g - b.g, 2) +
    Math.pow(a.b - b.b, 2)
  );
}

/**
 * Average multiple colors
 */
function averageColors(colors: string[]): { r: number; g: number; b: number } {
  let totalR = 0, totalG = 0, totalB = 0;
  
  for (const color of colors) {
    const rgb = parseColor(color);
    totalR += rgb.r;
    totalG += rgb.g;
    totalB += rgb.b;
  }
  
  const count = colors.length;
  return {
    r: Math.floor(totalR / count),
    g: Math.floor(totalG / count),
    b: Math.floor(totalB / count)
  };
}

/**
 * Convert RGB to hex
 */
function rgbToHex(rgb: { r: number; g: number; b: number }): string {
  const r = Math.max(0, Math.min(255, rgb.r));
  const g = Math.max(0, Math.min(255, rgb.g));
  const b = Math.max(0, Math.min(255, rgb.b));
  
  const toHex = (n: number) => {
    const hex = n.toString(16);
    return hex.length === 1 ? `0${hex}` : hex;
  };
  
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Determine contrast pair (background and foreground)
 */
function determineContrastPair(colors: string[]): { background: string; foreground: string } {
  if (colors.length === 0) {
    return { background: '#FFFFFF', foreground: '#000000' };
  }
  
  // Sort by luminance
  const sorted = [...colors].sort((a, b) => {
    return luminance(b) - luminance(a);
  });
  
  // Take lightest as background
  const background = sorted[0];
  
  // Find darkest as foreground
  const foreground = sorted[sorted.length - 1];
  
  return { background, foreground };
}

/**
 * Calculate luminance
 */
function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  return 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
}

/**
 * Convert hex to RGB
 */
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const r = parseInt(hex.substring(1, 3), 16);
  const g = parseInt(hex.substring(3, 5), 16);
  const b = parseInt(hex.substring(5, 7), 16);
  return { r, g, b };
}

/**
 * Load image from various sources
 */
async function loadImage(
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
