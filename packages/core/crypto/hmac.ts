/**
 * HMAC/SHA-256 Tagging Module
 * 
 * Implements zero-backend cryptographic verification using WebCrypto API.
 */

/**
 * Generate HMAC-SHA-256 tag for payload
 */
export async function generateHmacTag(
  payload: string,
  key: string | CryptoKey
): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);
  
  let cryptoKey: CryptoKey;
  if (typeof key === 'string') {
    const keyData = encoder.encode(key);
    cryptoKey = await createCryptoKey(keyData);
  } else {
    cryptoKey = key;
  }
  
  const signature = await window.crypto.subtle.sign(
    { name: 'HMAC', hash: 'SHA-256' },
    cryptoKey,
    data
  );
  
  // Convert to hex string
  return arrayBufferToHex(signature);
}

/**
 * Verify HMAC-SHA-256 tag
 */
export async function verifyHmacTag(
  payload: string,
  tag: string,
  key: string | CryptoKey
): Promise<boolean> {
  try {
    const expectedTag = await generateHmacTag(payload, key);
    return constantTimeEqual(tag, expectedTag);
  } catch {
    return false;
  }
}

/**
 * Generate HMAC-SHA-256 tag (synchronous, for demo/testing)
 */
export function generateHmacTagSync(payload: string, keyHex: string): string {
  // Simplified synchronous version for environments without WebCrypto
  const keyBytes = hexToBytes(keyHex);
  const payloadBytes = new TextEncoder().encode(payload);
  
  // This is a placeholder - in production use async version
  const hash = simpleHash(payloadBytes, keyBytes);
  return bytesToHex(hash);
}

/**
 * Verify HMAC-SHA-256 tag (synchronous, for demo/testing)
 */
export function verifyHmacTagSync(
  payload: string,
  tag: string,
  keyHex: string
): boolean {
  const expected = generateHmacTagSync(payload, keyHex);
  return constantTimeEqual(tag, expected);
}

/**
 * Create CryptoKey from raw key bytes
 */
async function createCryptoKey(keyData: Uint8Array): Promise<CryptoKey> {
  return await window.crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/**
 * Convert ArrayBuffer to hex string
 */
function arrayBufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  return bytes.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Convert hex string to bytes
 */
export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Convert bytes to hex string
 */
function bytesToHex(bytes: Uint8Array): string {
  return bytes.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Simple hash function (placeholder for WebCrypto)
 */
function simpleHash(data: Uint8Array, key: Uint8Array): Uint8Array {
  // This is a placeholder implementation
  // In production, use WebCrypto API (async version)
  const result = new Uint8Array(32);
  
  // Combine key and data
  const combined = new Uint8Array(key.length + data.length);
  combined.set(key);
  combined.set(data, key.length);
  
  // Simple hash (FNV-1a)
  let hash = 2166136261;
  for (const byte of combined) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619);
  }
  
  for (let i = 0; i < 32; i++) {
    result[i] = (hash >> (i * 8)) & 0xFF;
  }
  
  return result;
}

/**
 * Constant-time string comparison
 */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  
  return result === 0;
}

/**
 * Generate a random key
 */
export function generateRandomKey(length: number = 16): string {
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Key format validation
 */
export function isValidKeyFormat(key: string): boolean {
  // Should be hex string
  const hexRegex = /^[0-9a-fA-F]+$/;
  return hexRegex.test(key);
}
