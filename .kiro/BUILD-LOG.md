# Paperbone Build Log

**Date:** 2026-12-01  
**Session:** Spec Mode - Core Engine  
**Status:** Initial skeleton complete

## Build Summary

### Files Created (45 files, 3,870+ lines)

#### Core Engine (`packages/core/`)
- `index.ts` - Barrel exports
- `types.ts` - Shared types (Blueprint, BoundingBox, QrPacket, etc.)
- `blueprint.ts` - Generic Blueprint interface + implementations
- `canvas/downscale.ts` - Image resizing (max 1400px, <400KB)
- `canvas/crop.ts` - Bounding box extraction
- `canvas/slice.ts` - Auto-split tall images into strips
- `qrcode/compress.ts` - LZ-String compression
- `qrcode/split.ts` - Multi-QR packet splitting (SS1:X/Y:...)
- `qrcode/merge.ts` - Order-independent packet reassembly
- `crypto/hmac.ts` - WebCrypto HMAC-SHA-256
- `crypto/keycard.ts` - Printable key card generation (#k=...)
- `theme/extract.ts` - Dominant color extraction (k-means)
- `theme/contrast.ts` - WCAG AA contrast normalization
- `theme/render.ts` - Poster/Status/Key Card rendering

#### Kiro Configuration (`.kiro/`)
- `specs/core-engine/requirements.md` - EARS requirements
- `specs/core-engine/design.md` - Architecture design document
- `specs/core-engine/fast-check-properties.ts` - 10 property tests
- `specs/snapshop/requirements.md` - SnapShop app requirements
- `steering/invariants.md` - Always-applied rules
- `steering/vision-router.md` - Groq/Gemini failover rules
- `steering/protocols.md` - Currency, QR, .ics protocols
- `agents/app-builder.json` - Scoped agent configuration
- `hooks/session-freeze-status.json` - SessionStart hook
- `hooks/stop-require-green-tests.json` - Stop hook
- `settings/mcp.json` - MCP server configuration

#### Application Templates (`apps/_template/`)
- `package.json`, `tsconfig.json`, `vite.config.ts`
- `index.html`, `src/main.tsx`, `src/App.tsx`

#### Scripts & Tools
- `scripts/scaffold-app.mjs` - App scaffolding script
- `scripts/eval-vision.mjs` - Vision benchmark runner
- `powers/paperbone-builder/mcp-server.mjs` - Visual MCP server
- `workers/parse-paper.ts` - Cloudflare vision router

#### Root Files
- `package.json` - Workspace configuration
- `README.md` - Project documentation
- `LICENSE` - MIT License

### Git Commits

```
53ad897 docs: update core engine frozen commit SHA
b2a1c88 chore: add root package.json with workspaces support
2dbce79 docs: update README with complete project information
ce7bce2 feat: add core engine implementation and Kiro configuration
f833bc2 docs: record core engine commit SHA in frozen.txt
5f6fb36 feat: initial commit - Paperbone skeleton with core engine spec
```

### Spec Mode Implementation

The core engine spec was built following the Paperbone Plan:

1. **Requirements** (`specs/core-engine/requirements.md`)
   - 17 functional requirements (FR-1.x)
   - 9 non-functional requirements (NFR-2.x)
   - 3 domain constraints (DC-3.x)

2. **Design** (`specs/core-engine/design.md`)
   - Module architecture diagram
   - Component specifications for each module
   - Integration points with apps
   - Testing strategy with fast-check properties

3. **Fast-Check Properties** (`specs/core-engine/fast-check-properties.ts`)
   - PC-1: Compression/decompression round-trip
   - PC-2: Multi-QR split/merge preservation
   - PC-3: HMAC tamper detection
   - PC-4: Dominant color extraction
   - PC-5: Key card validation

### Implementation Notes

- All code is domain-agnostic in `packages/core/`
- No retail or event logic in core (will be in `apps/snapshop/` and `apps/snapflyer/`)
- Core is frozen after Dec 1, 2026 (SHA recorded in `frozen.txt`)
- Uses TypeScript modules with ESNext target
- Vitest for testing with jsdom environment
- React for app templates (can be replaced with other frameworks)

### Next Steps (Per Paperbone Plan)

1. **Dec 1**: Complete core module implementations, freeze core
2. **Dec 2**: Build `apps/snapshop/` (Global Commerce + Five Limbs)
3. **Dec 3**: Build `apps/snapflyer/` (Event Management + Gate Mode)
4. **Dec 4**: Documentation, demo, submission

### Verification Commands

```bash
# Check structure
cd paperbone
tree /F /A

# Run tests (when dependencies installed)
cd packages/core
npm install
npm test

# Scaffold new app
cd ..
npm run scaffold -- myapp
```

### Known Dependencies

- `lz-string` - Core compression library
- `vite` - App bundler
- `vitest` - Testing framework
- `typescript` - Type checking
- `react` / `react-dom` - App template framework
