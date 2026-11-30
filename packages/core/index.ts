/**
 * Paperbone Core Engine
 * Domain-agnostic skeleton for Paper-to-Protocol conversion
 */

export * from './types.js';
export * from './blueprint.js';
export * from './canvas/downscale.js';
export * from './canvas/crop.js';
export * from './canvas/slice.js';
export * from './qrcode/compress.js';
export * from './qrcode/merge.js';
export * from './theme/extract.js';
export * from './theme/contrast.js';
export * from './theme/render.js';

// Two modules below export overlapping names, so they are re-exported
// explicitly. A bare `export *` would silently drop the ambiguous members.

// split.js also defines mergePackets; merge.js owns the public one because it
// verifies every packet checksum before concatenating.
export {
  splitIntoPackets,
  createPacket,
  formatPacketString,
  parsePacketString,
  extractPacketMetadata,
  verifyPacketChecksum,
  calculateChecksum,
  isValidPacketFormat,
  formatPacketMetadata
} from './qrcode/split.js';

// hmac.js and keycard.js both define isValidKeyFormat with different rules:
// hmac accepts any hex, keycard additionally requires >= 32 chars. Exported
// under distinct names so callers pick deliberately.
export {
  TAG_LENGTH,
  KEY_LENGTH,
  generateHmacTag,
  verifyHmacTag,
  generateHmacTagSync,
  verifyHmacTagSync,
  hexToBytes,
  bytesToHex,
  generateRandomKey,
  isValidKeyFormat as isValidHexKey
} from './crypto/hmac.js';

export {
  generateKeyCard,
  parseKeyCard,
  validateKeyCard,
  extractKey,
  generateKeyCardData,
  createKeyCardFromData,
  generateRandomKeyCard,
  formatKeyCardForPrint,
  encodeKeyCardForUrl,
  decodeKeyCardFromUrl,
  splitKeyCardLines,
  isValidKeyFormat as isValidKeyCardKey
} from './crypto/keycard.js';
