/**
 * Poster/Status/Key Card Renderer Module
 * 
 * Renders WhatsApp Status cards, printable QR signs, and Staff/Gate Key Cards.
 */

import type { PosterOptions, DominantColors } from '../types.js';
import { normalizeForContrast } from './contrast.js';

const QR_SIZE = 180;  // Size of QR code in pixels
const STATUS_RATIO = 9 / 16;  // WhatsApp Status aspect ratio

/**
 * Render a poster with QR code
 */
export async function renderPoster(options: PosterOptions): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  
  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }
  
  // Set canvas size based on format
  let width, height;
  
  switch (options.format) {
    case 'status':
      // 9:16 ratio, max 1080px height
      width = 608;
      height = 1080;
      break;
    case 'print':
      // Letter size
      width = 816;
      height = 1056;
      break;
    case 'keycard':
      // Credit card size
      width = 350;
      height = 210;
      break;
  }
  
  canvas.width = width;
  canvas.height = height;
  
  // Determine colors
  const colors = options.colors || await generateDefaultColors();
  
  // Fill background
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);
  
  // Draw QR code (simplified - would use actual QR library)
  const qrX = (width - QR_SIZE) / 2;
  const qrY = (height - QR_SIZE) / 2;
  
  ctx.fillStyle = colors.foreground;
  drawPlaceholderQR(ctx, qrX, qrY, QR_SIZE);
  
  // Add title
  if (options.title) {
    ctx.fillStyle = colors.foreground;
    ctx.font = `bold ${width * 0.08}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.title, width / 2, height * 0.25);
  }
  
  // Add subtitle
  if (options.subtitle) {
    ctx.fillStyle = colors.foreground;
    ctx.font = `${width * 0.04}px sans-serif`;
    ctx.fillText(options.subtitle, width / 2, height * 0.35);
  }
  
  // Return as PNG blob
  return await new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to create blob'));
          return;
        }
        resolve(blob);
      },
      'image/png',
      0.95
    );
  });
}

/**
 * Draw a placeholder QR code
 */
function drawPlaceholderQR(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const moduleSize = size / 21;  // Standard QR has 21x21 modules
  
  // Draw position markers (corners)
  drawPositionMarker(ctx, x, y, size);
  drawPositionMarker(ctx, x + size - 4 * moduleSize, y, size);
  drawPositionMarker(ctx, x, y + size - 4 * moduleSize, size);
  
  // Draw random data pattern
  ctx.fillStyle = '#000000';
  for (let row = 2; row < 19; row++) {
    for (let col = 2; col < 19; col++) {
      // Skip position markers
      if ((row < 7 && col < 7) || 
          (row < 7 && col > 13) || 
          (row > 13 && col < 7)) {
        continue;
      }
      
      // Random pattern
      if (Math.random() > 0.5) {
        ctx.fillRect(
          x + col * moduleSize,
          y + row * moduleSize,
          moduleSize,
          moduleSize
        );
      }
    }
  }
}

/**
 * Draw position marker (corner square)
 */
function drawPositionMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  const moduleSize = size / 21;
  
  // Outer square
  ctx.fillStyle = '#000000';
  ctx.fillRect(x, y, 7 * moduleSize, 7 * moduleSize);
  
  // Middle square
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x + moduleSize, y + moduleSize, 5 * moduleSize, 5 * moduleSize);
  
  // Inner square
  ctx.fillStyle = '#000000';
  ctx.fillRect(x + 2 * moduleSize, y + 2 * moduleSize, 3 * moduleSize, 3 * moduleSize);
}

/**
 * Generate default colors from QR data
 */
async function generateDefaultColors(): Promise<DominantColors> {
  // Use theme colors
  return {
    colors: ['#1a1a2e', '#16213e', '#0f3460'],
    background: '#1a1a2e',
    foreground: '#FFFFFF'
  };
}

/**
 * Render WhatsApp Status card specifically
 */
export async function renderStatusCard(
  qrData: string,
  title: string,
  subtitle?: string
): Promise<Blob> {
  return await renderPoster({
    format: 'status',
    qrData,
    title,
    subtitle
  });
}

/**
 * Render printable QR sign
 */
export async function renderPrintSign(
  qrData: string,
  title: string,
  subtitle?: string
): Promise<Blob> {
  return await renderPoster({
    format: 'print',
    qrData,
    title,
    subtitle
  });
}

/**
 * Render key card
 */
export async function renderKeyCard(
  qrData: string,
  title: string,
  subtitle?: string
): Promise<Blob> {
  return await renderPoster({
    format: 'keycard',
    qrData,
    title,
    subtitle
  });
}

/**
 * Batch render multiple posters
 */
export async function renderPosters(options: PosterOptions[]): Promise<Blob[]> {
  return await Promise.all(options.map(opt => renderPoster(opt)));
}

/**
 * Get recommended font size for text
 */
export function getFontSize(
  canvasWidth: number,
  canvasHeight: number,
  text: string,
  targetLines: number = 1
): number {
  const charWidth = canvasWidth * 0.05;
  const charHeight = canvasHeight * 0.05;
  
  return Math.max(12, Math.min(charWidth, charHeight));
}
