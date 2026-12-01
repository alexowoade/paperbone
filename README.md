# Paperbone

**Skeleton Crew Entry - Kiroween 2026**

> "One lean, zero-backend Paper-to-Protocol skeleton powering two completely different mobile apps, with zero edits to core."

## Overview

Paperbone is a domain-agnostic core engine that converts paper documents into verifiable digital protocols using QR codes and cryptographic verification. It powers two distinct applications:

- **SnapShop**: Shelf/Price List → Store + Price-Lock
- **SnapFlyer**: Printed Flyer → Event + .ics + Gate Mode

## Architecture

```
paperbone/
├── packages/core/          # FROZEN AFTER DEC 1 - Domain-agnostic skeleton
├── apps/
│   ├── snapshop/          # App 1: Global Commerce + Five Limbs
│   ├── snapflyer/         # App 2: Event Management + Gate Mode
│   └── _template/         # Minimal blueprint for new apps
├── workers/parse-paper.ts # Gemini + OpenRouter vision router
├── .kiro/                 # Kiro CLI configuration
└── powers/paperbone-builder/ # Visual MCP tools
```

## Quick Start

```bash
# Clone the repository
git clone <repository-url>
cd paperbone

# Install dependencies for core module
cd packages/core
npm install

# Install dependencies for app (e.g., snapshop)
cd ../apps/snapshop
npm install

# Build core module
cd ../../packages/core
npm run build

# Run tests
npm test
```

## Features

- **Zero-Backend**: All logic runs in browser, no server required
- **Multi-QR Support**: Automatic splitting of long payloads
- **Cryptographic Verification**: HMAC-SHA-256 tags for tamper detection
- **Visual QR**: Optimized for WhatsApp Status compression
- **Offline Key Transfer**: Printable Key Cards (#k=... format)
- **Vision Router**: Gemini-primary with Gemini Flash and OpenRouter failover

## Core Engine Modules

### Canvas Processing
- `canvas/downscale.ts` - Resize images to max 1,400px, <400KB
- `canvas/crop.ts` - Extract bounding boxes from images
- `canvas/slice.ts` - Auto-split tall images into overlapping strips

### Multi-QR Packet Engine
- `qrcode/compress.ts` - LZ-String compression for efficient encoding
- `qrcode/split.ts` - Split payloads into indexed packets (SS1:X/Y:...)
- `qrcode/merge.ts` - Order-independent reassembly of scanned packets

### Cryptography
- `crypto/hmac.ts` - WebCrypto HMAC-SHA-256 tagging and verification
- `crypto/keycard.ts` - Printable key card generation (#k=... format)

### Theme & Rendering
- `theme/extract.ts` - Dominant color extraction (k-means clustering)
- `theme/contrast.ts` - WCAG AA contrast normalization
- `theme/render.ts` - WhatsApp Status, print signs, key card rendering

## Kiro Features Used

| Feature | File |
|---------|------|
| EARS Specs + fast-check | `.kiro/specs/core-engine/` |
| Custom Agent | `.kiro/agents/app-builder.json` |
| SessionStart Hook | `.kiro/hooks/session-freeze-status.json` |
| Stop Hook | `.kiro/hooks/stop-require-green-tests.json` |
| Scoped Steering | `.kiro/steering/` |
| Visual Poster MCP | `powers/paperbone-builder/mcp-server.mjs` |

## Vision Router

The `workers/parse-paper.ts` Cloudflare Worker implements automatic failover:

1. **Primary**: Gemini API, gemini-3.5-flash-lite
2. **Fallback A**: Gemini API, gemini-3.8-flash
3. **Fallback B**: OpenRouter free vision (nvidia/nemotron-3.5-super-vl:free)
4. **Floor**: Local canvas Manual Tap-to-Fix (the worker returns 503)

The worker returns `type`, `confidence`, `currency`, `items` (name and price, for price lists, menus and receipts), `event` (title, date and venue, for flyers) and `metadata` (timestamp, provider, model). Its prompt and response shape match `scripts/eval-vision.mjs` (eval version `items-only-v1`), so the eval measures what the worker returns.

## Testing

```bash
# Run all tests
npx vitest run

# Run with coverage
npx vitest run --coverage
```

## Project Status

- **Core Engine**: Initialized and frozen after Dec 1, 2026
- **SnapShop**: Spec defined, implementation pending
- **SnapFlyer**: Spec defined, implementation pending
- **Template App**: Ready for scaffolding

## License

MIT License - See LICENSE file for details.

## Submission Links

- **Devpost**: TBA
- **Live Demo**: TBA
- **GitHub**: TBA
- **YouTube Demo**: TBA

## Build Schedule

- **Nov 30**: Repository creation, core spec, scaffold
- **Dec 1**: Core implementation, freeze core
- **Dec 2**: SnapShop implementation, evidence tests
- **Dec 3**: SnapFlyer implementation, finalization
- **Dec 4**: Documentation, demo, submission
