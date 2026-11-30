/**
 * LZ-String Compression Module
 * 
 * Compresses blueprint tuples for efficient QR encoding.
 */

import LZString from 'lz-string';

/**
 * Compress a string using LZ-String algorithm
 */
export function compressLZString(data: string): string {
  try {
    return LZString.compress(data);
  } catch (error) {
    console.error('Compression failed:', error);
    throw error;
  }
}

/**
 * Decompress a LZ-String compressed string
 */
export function decompressLZString(compressed: string): string {
  try {
    // decompress returns null for input it cannot parse
    const result = LZString.decompress(compressed);
    if (result === null) {
      throw new Error('Decompression produced no output');
    }
    return result;
  } catch (error) {
    console.error('Decompression failed:', error);
    throw error;
  }
}

/**
 * Check if compression is beneficial
 */
export function isCompressionBeneficial(data: string, minSavings: number = 0.1): boolean {
  const compressed = compressLZString(data);
  const savings = 1 - (compressed.length / data.length);
  return savings >= minSavings;
}

/**
 * Get compression ratio
 */
export function getCompressionRatio(data: string): number {
  const compressed = compressLZString(data);
  return compressed.length / data.length;
}

/**
 * Compress and encode for QR
 */
export function compressForQR(data: string): string {
  const compressed = compressLZString(data);
  // URL-safe base64 encoding
  return compressed.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/**
 * Decode and decompress from QR
 */
export function decompressFromQR(encoded: string): string {
  // Restore base64 format
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  // Add padding if needed
  const paddedWithEquals = padded + '='.repeat((4 - (padded.length % 4)) % 4);
  return decompressLZString(paddedWithEquals);
}

/**
 * Estimate compressed size
 */
export function estimateCompressedSize(data: string): number {
  // LZ-String typically achieves 60-80% compression for text
  const estimate = data.length * 0.7;
  return Math.ceil(estimate);
}
