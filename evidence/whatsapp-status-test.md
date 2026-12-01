# WhatsApp Status QR Survival Test

Run on 2026-12-01 with `node scripts/whatsapp-status-qr.mjs` (Node v26.13.1, about 5 minutes, no network).
Raw results: `evidence/whatsapp-status-test.json`. Sample images: `evidence/whatsapp-status/`.

## Result

**The storefront QR survives simulated WhatsApp Status compression** when it is drawn at error correction level M with at least 4 pixels per module on the Paperbone 608 × 1080 Status card. That means a QR about 60% of the card width (292 px) for an 8-item store. A 20-item store needs 70% of the width (425 px, 5 px per module) to also pass the camera test.

| Setting | Recommendation |
| --- | --- |
| Error correction | **M** (15%). The protocol rules already require it. L also works; Q and H need a larger QR for the same payload (see below). |
| Module size on the card | **At least 4 px per module on the 608 card, at least 6 px on the 1080 card.** No configuration at those sizes failed. The 1080 card needs more because WhatsApp shrinks it to 900 px wide and a 720-px screenshot shrinks it again. |
| QR size on a 608 × 1080 card | **60% of card width** for up to about 270 characters (8 items, QR version 12). **70%** for up to about 410 characters (20 items, version 15). |
| Card size | **608 × 1080**, as the invariants specify. The JPEG WhatsApp returns is 33 to 84 KB, under the 100 KB budget. A 1080 × 1920 card also survives, but WhatsApp downscales it to 900 × 1600 and returns 97 to 109 KB at q65. |
| Payload length on a Status QR | **Keep it under about 410 characters.** The 1,600-character single-QR budget does not fit reliably on a Status card (see below). |

The recommended card (8-item store, level M, QR at 60%) passed every channel, including the camera proxy, with both decoders:

| Channel | File returned | jsQR | ZXing |
| --- | --- | --- | --- |
| Card as rendered (PNG) | 55,771 B | ✅ | ✅ |
| WhatsApp upload, JPEG q65 | 45,336 B | ✅ | ✅ |
| WhatsApp upload, JPEG q30 | 33,020 B | ✅ | ✅ |
| q65, then screenshot on a 720-px-wide phone | PNG | ✅ | ✅ |
| q30, then screenshot on a 720-px-wide phone | PNG | ✅ | ✅ |
| Saved and re-posted twice more (3 × q65), then screenshot | PNG | ✅ | ✅ |
| q65, then scanned off the screen by a second phone camera (proxy) | 35,185 B | ✅ | ✅ |

## What was tested

### Sample storefront

SnapShop does not generate a storefront QR yet, so the test defines one. The link is the viewer origin plus the store in the URL fragment:

```
https://snapshop-view.pages.dev/#s=<LZString.compressToEncodedURIComponent(JSON)>
JSON: {"v":1,"n":"Mama Put Kitchen","c":"USD","p":"+12025550123","i":[["Jollof Rice",12.5], ...]}
```

| Payload | Characters | QR version at L / M / Q / H |
| --- | --- | --- |
| Storefront, 8 items (the SnapShop food stall demo) | 270 | 10 / 12 / 15 / 17 |
| Storefront, 20 items (the most SnapShop puts on one QR before switching to multi-QR) | 408 | 13 / 15 / 19 / 22 |
| 1,600-character `SS1:1/2:` packet (the single-QR budget ceiling) | 1,600 | 29 / 33 / 40 / does not fit |

I used lz-string's URI-safe encoder instead of `compressForQR` in `packages/core/qrcode/compress.ts`. That function returns UTF-16 text (code points up to U+C263), not URL-safe ASCII. For the 8-item JSON it gave 40 characters that are 109 UTF-8 bytes and cannot go in a URL fragment as they are.

### Status card

Each payload was drawn on two 9:16 cards:

- **608 × 1080**: the Paperbone Status size.
- **1080 × 1920**: the common full-HD Status size.

Both cards have a dark emerald background, the shop name, and a dashed amber border around a white QR panel with a 4-module quiet zone. The QR uses whole-pixel modules. It was tested at 30% to 90% of the card width in 10-point steps, at each of the 4 error correction levels. That gives 153 configurations, each sent through 7 channels and read by 2 decoders: 2,142 decodes in all.

### Simulated WhatsApp Status compression

WhatsApp does not publish its image pipeline. The simulation follows measurements of files WhatsApp returned ([Shweta Dinkar, dev.to](https://dev.to/shwetadinkar/what-whatsapp-instagram-and-telegram-actually-do-to-your-photos-2gjd); [Samma, dev.to](https://dev.to/samma1997/whatsapp-image-quality-loss-fix-it-before-sending-2026-223)):

- **Resize:** the long edge is capped at 1,600 px (Lanczos). Smaller images pass through at their own size.
- **Re-encode:** baseline JPEG with 4:2:0 chroma subsampling.
- **Quality:** WhatsApp's standard-quality luma table is not a scaled version of the standard (Annex K) table. Its average step is close to quality 65, but its high-frequency steps (up to 167) are as coarse as quality 30. The test runs both **q65** and **q30** as bounds, and a configuration must pass both.

### How the viewer reaches a scanner

A survival test also has to cover what happens after compression:

- **Screenshot:** the Status is shown full width on a 720-px-wide phone (common budget Android), screenshotted, and opened in a scanner.
- **Re-share:** the Status is saved and re-posted twice more, so it is compressed three times at q65, then screenshotted.
- **Camera proxy:** a second phone scans it off the screen. The image is downscaled to 60%, tilted 6°, blurred (σ 0.9), washed out, and saved as a camera JPEG. This is a rough proxy that does not model screen moiré or glare. It is reported separately and is not part of the pass rule.

### Pass rule

The exact payload must decode in all 5 WhatsApp channels: q65, q30, each followed by a screenshot, and the triple re-share. It must decode with **both** decoders:

- **jsQR 1.4.0:** pure JavaScript.
- **ZXing-C++** (zxing-wasm 3.1.8): the same decoder family as many phone scanners. Run with `tryHarder` off, which is closer to a live phone scanner.

A size counts only if it and every larger size pass.

## Findings

### 1. Pixels per module decide survival, not JPEG quality

At the recommended setting, the QR decoded with both decoders even at **JPEG quality 5** (16 KB). It also decoded in a 360-px-wide screenshot, where each module is only 2.37 px.

Across all configurations, every failure in the WhatsApp channels had at most 3.55 px per module by the time the image reached the decoder. On the 608 card, no QR drawn at 4 px per module or more failed.

Several failures happened before any compression. On the 608 card, a QR with 2 px per module fails ZXing even as a clean PNG. WhatsApp's JPEG step barely matters; what matters is how many pixels each module gets.

One irregular result: the 8-item QR, screenshotted at 480 px wide (3.16 px per module), failed jsQR at every quality from q10 to q80 while ZXing read it. Downscaling by a non-integer factor can alias the module grid. Larger modules avoid this.

### 2. Higher error correction does not help on Status

Raising the level from M to Q or H adds modules (version 12 → 15 → 17 for the 8-item store). At a fixed QR size, that makes each module smaller. The damage here is blur and resampling spread over the whole image, not a localised scratch or logo, so the extra recovery does not pay for the smaller modules.

Smallest QR size that passed:

| Card | Payload | L | M | Q | H |
| --- | --- | --- | --- | --- | --- |
| 608 × 1080 | 8 items | 40% | 40% | 50% | 50% |
| 608 × 1080 | 8 items, camera proxy too | 50% | 50% | 60% | 70% |
| 608 × 1080 | 20 items | 40% | 50% | 50% | 80% |
| 608 × 1080 | 20 items, camera proxy too | 60% | 70% | 90% | never |
| 1080 × 1920 | 8 items | 40% | 30% | 40% | 50% |
| 1080 × 1920 | 20 items | 30% | 40% | 50% | 60% |

At level H, a 20-item store never passed the camera proxy on the 608 card. M is the right level for Status cards.

### 3. The 1,600-character budget is too large for a Status card

At level M a 1,600-character payload needs QR version 33 (149 modules):

- **608 card:** it survives WhatsApp only at 80% of the card width (3 px per module), and it fails the camera proxy at every size.
- **1080 card:** it survives WhatsApp from 60% width but passes the camera proxy only with ZXing, at 90%.

A Status QR should carry a storefront link of about 410 characters or less. Larger catalogues need the numbered multi-QR cards or a shorter link. Payloads between 408 and 1,600 characters were not tested.

### 4. The core Status renderer draws a placeholder

`renderStatusCard` in `packages/core/theme/render.ts` draws a fixed 21 × 21 grid of random modules, not a QR code of `qrData`. The MCP poster tool in `powers/paperbone-builder/mcp-server.mjs` does the same. A Status card made with either would not scan at all. Core is frozen, so a real Status card has to be drawn in the app layer, for example with the `qrcode` library this test uses, at the settings above.

## Limits

- **Simulated, not real WhatsApp.** The resize and quality bounds come from published measurements of chat sends, and Status may differ. The q65 and q30 Annex K tables bracket WhatsApp's custom table but do not reproduce it.
- **Software decoders.** Two decoders read the images; no phone scanned them. Phone scanners usually read more than jsQR and about as much as ZXing.
- **Rough camera proxy.** Real screen-to-camera scans add moiré, glare and shake.
- **Proposed storefront format.** The `#s=` format above is a proposal: no app produces it yet, and the viewer does not read it.

### Real-phone confirmation (still to do)

1. Post `evidence/whatsapp-status/store-8-M-608x1080.png` as a WhatsApp Status.
2. On a second phone, screenshot the Status and also scan it off the screen with the camera app. Note whether the camera opens `https://snapshop-view.pages.dev/#s=...`.
3. Download the posted Status image and check that its JPEG quantisation table matches the published WhatsApp table, to confirm the simulation.

The field study in `docs/field-study-plan.md` repeats this on real shop phones.

## Reproduce

```
npm install
node scripts/whatsapp-status-qr.mjs
```

Libraries: qrcode 1.5.4, jsqr 1.4.0, zxing-wasm 3.1.8, sharp 0.35.6, lz-string 1.5.0. The run is deterministic.
