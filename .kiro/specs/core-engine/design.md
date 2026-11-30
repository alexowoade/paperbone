# Paperbone Core Engine - Design Document

**Version:** 1.0.0  
**Status:** Frozen after Dec 1, 2026

## 1. Architecture Overview

```
packages/core/
├── types.ts                  # Shared types (PaperBlueprint, BoundingBox, Tuple)
├── blueprint.ts              # Blueprint interface and implementations
├── canvas/                   # Image preprocessing
│   ├── downscale.ts          # Resize to max 1400px, <400KB JPEG
│   ├── crop.ts               # Extract bounding boxes
│   └── slice.ts              # Strip splitting for tall images
├── qrcode/                   # Multi-QR packet engine
│   ├── compress.ts           # lz-string compression
│   ├── split.ts              # Packet splitting with checksums
│   └── merge.ts              # Order-independent reassembly
├── crypto/                   # Zero-backend cryptography
│   ├── hmac.ts               # HMAC/SHA-256 tagging
│   └── keycard.ts            # Printable key card generation
├── theme/                    # Color extraction and rendering
│   ├── extract.ts            # Dominant color extraction (64x64 canvas)
│   ├── contrast.ts           # WCAG AA normalization
│   └── render.ts             # Poster/Status/Key Card rendering
└── index.ts                  # Barrel exports
```

## 2. Component Specifications

### 2.1 Blueprint Contract

```typescript
// types.ts
export interface PaperBlueprint<TData, TTuple> {
  id: string;
  version: string;
  visionInstructions: string;  // JSON string
  pack(data: TData): TTuple;
  unpack(tuple: TTuple): TData;
  canonicalPayload(tuple: TTuple): string;
}
```

**Implementation Notes:**
- `visionInstructions` is JSON-stringified to pass to vision routers
- Generic types allow different apps to define their own data/tuple structures
- `canonicalPayload` produces the string that gets QR-encoded

### 2.2 Canvas Preprocessing

#### Downscaling
- Input: `Blob` or `File` from camera
- Output: `Blob` (JPEG, max 1400px, <400KB)
- Algorithm: Progressive resize with quality adjustment

#### Bounding Box Extraction
- Input: Image, array of `[ymin, xmin, ymax, xmax]` normalized (0-1)
- Output: Array of cropped `Blob` thumbnails
- Format: Normalized coordinates (ymin=0.1, xmax=0.9, etc.)

#### Strip Splitting
- Detect tall images: `height / width > 2.2`
- Split into the fewest equal strips that leave none taller than 2.2:1, computed from the image's width and height
- Split into overlapping strips (10% vertical overlap)
- Deduplicate boundaries using image similarity

### 2.3 Multi-QR Packet Engine

#### Compression
- Use `lz-string` library for lossless compression
- Target: Reduce payloads to <80% original size

#### Packet Splitting
```
Format: SS1:X/Y:<compressed_payload><checksum>
- SS1: Magic header "Paperbone Single-Stream v1"
- X: Packet number (1-indexed)
- Y: Total packets
- <checksum>: SHA-256 of entire payload for verification
```

#### Order-Independent Reassembly
- Each packet contains full metadata
- Checksum allows verification before reassembly
- Packets can be scanned in any order

### 2.4 Zero-Backend Cryptography

#### HMAC Tagging
- Algorithm: HMAC-SHA-256
- Key: 32-byte random key (stored in localStorage or Key Card)
- Input: Canonical payload string
- Output: 16-character hex tag

#### Key Card Generation
```
Format: #k=<base64-encoded-key><checksum>
- Base64 encoding for easy typing
- Checksum for error detection
- Printable 9:16 card for offline transfer
```

### 2.5 Theme and Poster Rendering

#### Dominant Color Extraction
- Resize to 64x64 canvas
- Bucket opaque pixels at 5 bits per channel, keeping each bucket's pixel count and exact mean colour
- Use count-weighted k-means clustering (k=2-3), seeded deterministically
- Order colours by image coverage; the most dominant is the background, the strongest contrast in the palette is the foreground
- Return hex values

#### WCAG AA Contrast Normalization
- Calculate contrast ratio between text and background
- Adjust colors if ratio < 4.5:1
- Preserve hue while modifying lightness

#### Renderer
- Output formats: PNG (9:16), PNG (printable), PNG (key card)
- QR embedding: Central QR code with decorative border
- Text overlay: Title, description, and optional instructions

## 3. Integration Points

### 3.1 With Vision Router
```
apps/ -> packages/core/canvas/ -> workers/parse-paper.ts
  -> packages/core/blueprint.ts -> apps/
```

### 3.2 With App-Specific Logic
```
apps/snapshop/ -> packages/core/crypto/
apps/snapshop/ -> packages/core/theme/
apps/snapflyer/ -> packages/core/crypto/
apps/snapflyer/ -> packages/core/theme/
```

## 4. Testing Strategy

### 4.1 Fast-Check Properties
- **PC-1:** Compression/decompression round-trip preserves data
- **PC-2:** Multi-QR split/merge preserves data in any packet order
- **PC-3:** HMAC verification rejects tampered payloads
- **PC-4:** Dominant color extraction returns valid hex colors
- **PC-5:** Key Card generation produces valid base64 with checksum

### 4.2 Manual Testing
- Visual inspection of cropped thumbnails
- QR scan testing with WhatsApp compression
- Key Card printing and scanning

## 5. Future Considerations

- Support for additional compression algorithms
- Optional image enhancement (contrast, sharpness)
- Caching layer for expensive operations
- Web Worker offload for large images
