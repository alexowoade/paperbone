/**
 * Multi-QR Packet Merging Module
 * 
 * Order-independent merging of scanned QR packets.
 */

import type { QrPacket } from '../types.js';
import { verifyPacketChecksum } from './split.js';

/**
 * Merge packets in any order
 */
export function mergePackets(packets: QrPacket[]): string {
  // Sort by packet number
  const sorted = [...packets].sort((a, b) => a.packetNum - b.packetNum);
  
  // Verify all checksums
  for (const packet of sorted) {
    if (!verifyPacketChecksum(packet)) {
      throw new Error(`Packet ${packet.packetNum} checksum mismatch`);
    }
  }
  
  // Concatenate payloads
  return sorted.map(p => p.payload).join('');
}

/**
 * Verify all packet checksums
 */
export function verifyAllChecksums(packets: QrPacket[]): boolean {
  return packets.every(verifyPacketChecksum);
}

/**
 * Validate packet sequence
 */
export function validatePacketSequence(packets: QrPacket[]): boolean {
  if (packets.length === 0) return false;
  
  // Check all packets have same total
  const total = packets[0].totalPackets;
  if (!packets.every(p => p.totalPackets === total)) return false;
  
  // Check all packet numbers are present
  const numbers = packets.map(p => p.packetNum).sort((a, b) => a - b);
  for (let i = 1; i <= total; i++) {
    if (numbers[i - 1] !== i) return false;
  }
  
  return true;
}

/**
 * Merge packets with partial data recovery
 */
export function mergeWithRecovery(packets: QrPacket[]): string {
  // Sort by packet number
  const sorted = [...packets].sort((a, b) => a.packetNum - b.packetNum);
  
  // Verify available checksums
  const validPackets = sorted.filter(verifyPacketChecksum);
  
  if (validPackets.length === 0) {
    throw new Error('No valid packets available');
  }
  
  // Concatenate valid payloads
  return validPackets.map(p => p.payload).join('');
}

/**
 * Identify missing packets
 */
export function findMissingPackets(packets: QrPacket[]): number[] {
  if (packets.length === 0) return [];
  
  const total = packets[0].totalPackets;
  const present = new Set(packets.map(p => p.packetNum));
  
  const missing: number[] = [];
  for (let i = 1; i <= total; i++) {
    if (!present.has(i)) {
      missing.push(i);
    }
  }
  
  return missing;
}

/**
 * Calculate completeness ratio
 */
export function calculateCompleteness(packets: QrPacket[]): number {
  if (packets.length === 0) return 0;
  
  const total = packets[0].totalPackets;
  return packets.length / total;
}

/**
 * Validate all packets before merge
 */
export function validateForMerge(packets: QrPacket[]): boolean {
  if (packets.length === 0) return false;
  
  // Check all have same magic
  const magic = packets[0].magic;
  if (!packets.every(p => p.magic === magic)) return false;
  
  // Check checksums
  if (!verifyAllChecksums(packets)) return false;
  
  // Check sequence
  if (!validatePacketSequence(packets)) return false;
  
  return true;
}

/**
 * Sort packets by packet number
 */
export function sortPackets(packets: QrPacket[]): QrPacket[] {
  return [...packets].sort((a, b) => a.packetNum - b.packetNum);
}

/**
 * Group packets by metadata
 */
export function groupPacketsByTotal(packets: QrPacket[]): Map<number, QrPacket[]> {
  const groups = new Map<number, QrPacket[]>();
  
  for (const packet of packets) {
    const group = groups.get(packet.totalPackets) || [];
    group.push(packet);
    groups.set(packet.totalPackets, group);
  }
  
  return groups;
}

/**
 * Merge multiple packet groups
 */
export function mergeMultipleGroups(packets: QrPacket[]): Map<number, string> {
  const groups = groupPacketsByTotal(packets);
  const results = new Map<number, string>();
  
  for (const [total, groupPackets] of groups) {
    try {
      results.set(total, mergePackets(groupPackets));
    } catch {
      // Skip groups that fail to merge
    }
  }
  
  return results;
}
