/**
 * HMAC/SHA-256 Tagging Module
 * 
 * Implements zero-backend cryptographic verification using WebCrypto API.
 */

/**
 * Length of an emitted tag, in hex characters.
 *
 * The protocol specifies a 16-char hex tag (8 bytes), so the 32-byte
 * HMAC-SHA-256 output is truncated. Truncating a MAC is standard practice
 * (see RFC 2104 §5); 8 bytes keeps the QR payload budget small while leaving
 * a forgery probability of 2^-64 per attempt.
 */
export const TAG_LENGTH = 16;

/** Hex characters consumed by one key, per the 32-char (16-byte) key format. */
export const KEY_LENGTH = 32;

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
    cryptoKey = await createCryptoKey(encoder.encode(key));
  } else {
    cryptoKey = key;
  }
  
  const signature = await getCrypto().subtle.sign(
    { name: 'HMAC', hash: 'SHA-256' },
    cryptoKey,
    data
  );
  
  // Truncate to the protocol's 16-char hex tag
  return arrayBufferToHex(signature).substring(0, TAG_LENGTH);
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
  return bytesToHex(hash).substring(0, TAG_LENGTH);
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
 * Resolve the WebCrypto implementation.
 *
 * Reads from globalThis rather than window so the module also works inside a
 * Web Worker and under test runners, where window may be absent.
 */
function getCrypto(): Crypto {
  const webcrypto = globalThis.crypto;
  if (!webcrypto?.subtle) {
    throw new Error('WebCrypto is unavailable in this context');
  }
  return webcrypto;
}

/**
 * Create CryptoKey from raw key bytes
 */
async function createCryptoKey(keyData: Uint8Array): Promise<CryptoKey> {
  // Copy into a standalone ArrayBuffer. A Uint8Array view is typed over
  // ArrayBufferLike, which lib.dom's BufferSource no longer accepts, and the
  // copy also guards against the caller's buffer being a SharedArrayBuffer.
  const buffer = new ArrayBuffer(keyData.byteLength);
  new Uint8Array(buffer).set(keyData);
  
  return await getCrypto().subtle.importKey(
    'raw',
    buffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/**
 * Convert ArrayBuffer to hex string
 */
function arrayBufferToHex(buffer: ArrayBuffer): string {
  return bytesToHex(new Uint8Array(buffer));
}

/**
 * Convert hex string to bytes
 */
export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Convert bytes to hex string
 */
export function bytesToHex(bytes: Uint8Array): string {
  // Array.from, not bytes.map: TypedArray.prototype.map coerces the callback's
  // result back into the array's numeric element type, so mapping to strings
  // silently produced garbage digits instead of hex.
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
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
    result[i] = (hash >>> ((i % 4) * 8)) & 0xFF;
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
  getCrypto().getRandomValues(bytes);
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
