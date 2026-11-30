/**
 * Paperbone Core Types
 */

// ============================================================================
// Bounding Box
// ============================================================================

export interface BoundingBox {
  ymin: number;  // Normalized (0-1)
  xmin: number;  // Normalized (0-1)
  ymax: number;  // Normalized (0-1)
  xmax: number;  // Normalized (0-1)
}

// ============================================================================
// Blueprint Contract
// ============================================================================

export interface PaperBlueprint<TData, TTuple> {
  id: string;
  version: string;
  visionInstructions: string;  // JSON-stringified
  pack(data: TData): TTuple;
  unpack(tuple: TTuple): TData;
  canonicalPayload(tuple: TTuple): string;
}

// ============================================================================
// Multi-QR Packet
// ============================================================================

export interface QrPacket {
  magic: string;           // "SS1" (Paperbone Single-Stream v1)
  packetNum: number;       // 1-indexed
  totalPackets: number;    // Total count
  payload: string;         // Data portion
  checksum: string;        // SHA-256 (16 hex chars)
}

export interface PacketMetadata {
  magic: string;
  packetNum: number;
  totalPackets: number;
}

// ============================================================================
// Key Card
// ============================================================================

export interface KeyCardData {
  keyHex: string;         // 32-char hex (16 bytes)
  checksum: string;       // 8-char checksum
}

export interface KeyCard {
  raw: string;            // Full #k=... string
  encoded: string;        // Base64-encoded key portion
  checksum: string;       // Validation checksum
}

// ============================================================================
// Theme Data
// ============================================================================

export interface DominantColors {
  colors: string[];       // Hex colors
  background: string;     // Primary background color
  foreground: string;     // Primary text color
}

export interface PosterOptions {
  format: 'status' | 'print' | 'keycard';
  qrData: string;
  title?: string;
  subtitle?: string;
  colors?: DominantColors;
}

// ============================================================================
// Canvas Types
// ============================================================================

export interface ImageSource {
  type: 'file' | 'blob' | 'base64';
  data: File | Blob | string;
}

export interface ResizeOptions {
  maxWidth: number;       // Max width in pixels
  maxHeight: number;      // Max height in pixels
  maxSizeKB: number;      // Max file size in KB
  quality: number;        // JPEG quality (0-1)
}

export interface SliceOptions {
  overlap: number;        // Overlap percentage (0-1)
  minAspectRatio: number; // Minimum aspect ratio to trigger slicing
}
