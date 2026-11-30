/**
 * Key Card Module
 * 
 * Generates printable key cards for offline key transfer using #k= format.
 */

import type { KeyCardData, KeyCard } from '../types.js';
import { hexToBytes, bytesToHex } from './hmac.js';

const MAGIC_HEADER = '#k=';
const CHECKSUM_LENGTH = 8;  // 8 hex chars = 4 bytes

/**
 * Generate a printable key card
 */
export function generateKeyCard(keyHex: string): string {
  if (!isValidKeyFormat(keyHex)) {
    throw new Error('Invalid key format. Must be hex string.');
  }
  
  // Calculate checksum
  const checksum = calculateChecksum(keyHex);
  
  // Create encoded string
  const encoded = btoa(keyHex);
  
  // Format: #k=<encoded><checksum>
  return `${MAGIC_HEADER}${encoded}${checksum}`;
}

/**
 * Parse a key card string
 */
export function parseKeyCard(card: string): KeyCard | null {
  if (!card.startsWith(MAGIC_HEADER)) {
    return null;
  }
  
  try {
    const encodedPart = card.substring(MAGIC_HEADER.length);
    
    if (encodedPart.length < CHECKSUM_LENGTH) {
      return null;
    }
    
    const checksum = encodedPart.substring(encodedPart.length - CHECKSUM_LENGTH);
    const encoded = encodedPart.substring(0, encodedPart.length - CHECKSUM_LENGTH);
    
    // Decode key
    const keyHex = atob(encoded);
    
    return {
      raw: card,
      encoded,
      checksum
    };
  } catch {
    return null;
  }
}

/**
 * Validate a key card
 */
export function validateKeyCard(card: string): boolean {
  const parsed = parseKeyCard(card);
  if (!parsed) return false;
  
  try {
    const keyHex = atob(parsed.encoded);
    const expectedChecksum = calculateChecksum(keyHex);
    return parsed.checksum === expectedChecksum;
  } catch {
    return false;
  }
}

/**
 * Extract key from key card
 */
export function extractKey(card: string): string | null {
  const parsed = parseKeyCard(card);
  if (!parsed) return null;
  
  try {
    return atob(parsed.encoded);
  } catch {
    return null;
  }
}

/**
 * Generate key card data
 */
export function generateKeyCardData(keyHex: string): KeyCardData {
  return {
    keyHex,
    checksum: calculateChecksum(keyHex)
  };
}

/**
 * Create key card from data
 */
export function createKeyCardFromData(data: KeyCardData): string {
  const encoded = btoa(data.keyHex);
  return `${MAGIC_HEADER}${encoded}${data.checksum}`;
}

/**
 * Calculate checksum for key
 */
function calculateChecksum(keyHex: string): string {
  // Simple checksum using hash
  let hash = 0;
  for (let i = 0; i < keyHex.length; i++) {
    const char = keyHex.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  
  // Convert to hex
  const hex = Math.abs(hash).toString(16);
  return hex.padStart(CHECKSUM_LENGTH, '0').substring(0, CHECKSUM_LENGTH);
}

/**
 * Generate random key card
 */
export function generateRandomKeyCard(): string {
  const key = generateRandomKey();
  return generateKeyCard(key);
}

/**
 * Generate random key
 */
function generateRandomKey(length: number = 16): string {
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Validate key format
 */
export function isValidKeyFormat(key: string): boolean {
  const hexRegex = /^[0-9a-fA-F]+$/;
  return hexRegex.test(key) && key.length >= 32;  // At least 16 bytes
}

/**
 * Format key card for printing
 */
export function formatKeyCardForPrint(card: string): string {
  const parsed = parseKeyCard(card);
  if (!parsed) return '';
  
  const keyHex = atob(parsed.encoded);
  
  return `
┌─────────────────────────────────────┐
│           KEY CARD                  │
├─────────────────────────────────────┤
│ Key: ${keyHex}                  │
│ Checksum: ${parsed.checksum}           │
├─────────────────────────────────────┤
│ Scan or type: ${card}        │
└─────────────────────────────────────┘
  `.trim();
}

/**
 * Encode key card for URL
 */
export function encodeKeyCardForUrl(card: string): string {
  return encodeURIComponent(card);
}

/**
 * Decode key card from URL
 */
export function decodeKeyCardFromUrl(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

/**
 * Split key card into printable lines
 */
export function splitKeyCardLines(card: string): string[] {
  const parsed = parseKeyCard(card);
  if (!parsed) return [];
  
  const keyHex = atob(parsed.encoded);
  
  return [
    'Key Card',
    '',
    `Key: ${keyHex}`,
    `Checksum: ${parsed.checksum}`,
    '',
    `Use: ${card}`
  ];
}
