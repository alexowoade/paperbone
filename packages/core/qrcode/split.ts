/**
 * Multi-QR Packet Splitting Module
 * 
 * Splits large payloads into indexed packets for order-independent scanning.
 */

import type { QrPacket, PacketMetadata } from '../types.js';

const MAGIC_HEADER = 'SS1';
const CHECKSUM_LENGTH = 16;  // 16 hex chars = 8 bytes

/**
 * Split a payload into multiple QR packets
 */
export function splitIntoPackets(
  payload: string,
  maxPacketSize: number = 1500,
  packetCount?: number
): QrPacket[] {
  // Calculate optimal packet count
  const optimalPacketCount = packetCount || Math.ceil(payload.length / maxPacketSize);
  const safePacketCount = Math.max(1, Math.min(optimalPacketCount, 99));  // Limit to 2 digits
  
  // Calculate packet size
  const overheadPerPacket = calculateOverhead(safePacketCount);
  const payloadPerPacket = Math.floor((maxPacketSize - overheadPerPacket) / safePacketCount);
  
  const packets: QrPacket[] = [];
  
  for (let i = 0; i < safePacketCount; i++) {
    const start = i * payloadPerPacket;
    const end = Math.min(start + payloadPerPacket, payload.length);
    const chunk = payload.substring(start, end);
    
    const packet: QrPacket = {
      magic: MAGIC_HEADER,
      packetNum: i + 1,
      totalPackets: safePacketCount,
      payload: chunk,
      checksum: calculateChecksum(payload)
    };
    
    packets.push(packet);
  }
  
  return packets;
}

/**
 * Merge packets in any order
 */
export function mergePackets(packets: QrPacket[]): string {
  // Sort by packet number
  const sorted = [...packets].sort((a, b) => a.packetNum - b.packetNum);
  
  // Verify checksums
  for (const packet of sorted) {
    if (!verifyPacketChecksum(packet)) {
      throw new Error(`Packet ${packet.packetNum} checksum mismatch`);
    }
  }
  
  // Concatenate payloads
  return sorted.map(p => p.payload).join('');
}

/**
 * Create packet from string
 */
export function createPacket(
  packetNum: number,
  totalPackets: number,
  payload: string
): QrPacket {
  return {
    magic: MAGIC_HEADER,
    packetNum,
    totalPackets,
    payload,
    checksum: calculateChecksum(payload)
  };
}

/**
 * Create packet string for QR encoding
 */
export function formatPacketString(packet: QrPacket): string {
  return `${packet.magic}:${packet.packetNum}/${packet.totalPackets}:${packet.payload}${packet.checksum}`;
}

/**
 * Parse packet string from QR
 */
export function parsePacketString(str: string): QrPacket | null {
  try {
    const colonIndex = str.indexOf(':');
    if (colonIndex === -1) return null;
    
    const header = str.substring(0, colonIndex);
    if (header !== MAGIC_HEADER) return null;
    
    const rest = str.substring(colonIndex + 1);
    const slashIndex = rest.indexOf('/');
    if (slashIndex === -1) return null;
    
    const packetNum = parseInt(rest.substring(0, slashIndex), 10);
    const totalEnd = rest.indexOf(':');
    if (totalEnd === -1) return null;
    
    const totalPackets = parseInt(rest.substring(slashIndex + 1, totalEnd), 10);
    const payloadAndChecksum = rest.substring(totalEnd + 1);
    
    if (payloadAndChecksum.length < CHECKSUM_LENGTH) return null;
    
    const payload = payloadAndChecksum.substring(0, payloadAndChecksum.length - CHECKSUM_LENGTH);
    const checksum = payloadAndChecksum.substring(payloadAndChecksum.length - CHECKSUM_LENGTH);
    
    return {
      magic: header,
      packetNum,
      totalPackets,
      payload,
      checksum
    };
  } catch {
    return null;
  }
}

/**
 * Extract metadata from packet string
 */
export function extractPacketMetadata(str: string): PacketMetadata | null {
  const packet = parsePacketString(str);
  if (!packet) return null;
  
  return {
    magic: packet.magic,
    packetNum: packet.packetNum,
    totalPackets: packet.totalPackets
  };
}

/**
 * Verify packet checksum
 */
export function verifyPacketChecksum(packet: QrPacket): boolean {
  return packet.checksum === calculateChecksum(packet.payload);
}

/**
 * Calculate checksum for payload
 */
export function calculateChecksum(payload: string): string {
  // Use simple hash for now (can be upgraded to SHA-256)
  let hash = 0;
  for (let i = 0; i < payload.length; i++) {
    const char = payload.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;  // Convert to 32-bit integer
  }
  
  // Convert to hex
  const hex = Math.abs(hash).toString(16);
  return hex.padStart(CHECKSUM_LENGTH, '0').substring(0, CHECKSUM_LENGTH);
}

/**
 * Calculate overhead per packet
 */
function calculateOverhead(totalPackets: number): number {
  // SS1:X/Y:<payload><checksum>
  // Overhead = length of "SS1:X/Y:" + checksum length
  const headerLength = `SS1:${totalPackets}/${totalPackets}:`.length;
  return headerLength + CHECKSUM_LENGTH;
}

/**
 * Validate packet format
 */
export function isValidPacketFormat(str: string): boolean {
  return parsePacketString(str) !== null;
}

/**
 * Format packet metadata for display
 */
export function formatPacketMetadata(packet: QrPacket): string {
  return `${packet.magic} ${packet.packetNum}/${packet.totalPackets}`;
}
