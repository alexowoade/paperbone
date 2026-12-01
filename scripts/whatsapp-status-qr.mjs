/**
 * WhatsApp Status QR survival test.
 *
 * Renders a SnapShop storefront QR on a Status card, runs the card through simulated WhatsApp
 * Status recompression and the ways a viewer gets it to a scanner, then checks that two
 * independent decoders (jsQR and ZXing-C++) still read the exact payload.
 *
 * Usage:  node scripts/whatsapp-status-qr.mjs
 * Writes: evidence/whatsapp-status-test.json, evidence/whatsapp-status/*.png|jpg
 *         (evidence/whatsapp-status-test.md is written by hand from the JSON.)
 *
 * No network calls. Deterministic: the same inputs give the same images and results.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import LZString from 'lz-string';
import QRCode from 'qrcode';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'evidence', 'whatsapp-status');
const require = createRequire(import.meta.url);

// ============================================================================
// Payloads
// ============================================================================

const VIEWER = 'https://snapshop-view.pages.dev/#s=';

// The SnapShop food stall demo (apps/snapshop/src/App.tsx, DEMO_FOOD_STALL) and its demo phone.
const FOOD_STALL = [
  ['Jollof Rice', 12.5], ['Plantain', 4.5], ['Chicken', 9], ['Sauce', 1.5],
  ['Fried Rice', 11], ['Egusi Soup', 14], ['Ofada Rice', 13], ['Moi Moi', 3.5],
];
const MORE = [
  ['T-Shirt', 18], ['Jeans', 45], ['Jacket', 89], ['Sneakers', 120], ['Hat', 15], ['Scarf', 12],
  ['Socks', 6], ['Belt', 22], ['Suya', 6], ['Puff Puff', 2], ['Zobo', 2.5], ['Chapman', 4],
];

/** Storefront link: the store as compact JSON, LZ-compressed into URL-safe ASCII in the #s= fragment. */
function storefrontUrl(items) {
  const store = { v: 1, n: 'Mama Put Kitchen', c: 'USD', p: '+12025550123', i: items };
  return VIEWER + LZString.compressToEncodedURIComponent(JSON.stringify(store));
}

/** A full 1,600-character multi-QR packet (the single-QR budget), filled with deterministic URL-safe text. */
function budgetPacket() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$';
  let seed = 20261201;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
  const header = 'SS1:1/2:';
  const checksum = '0123456789abcdef';
  let body = '';
  while (header.length + body.length + checksum.length < 1600) body += alphabet[next() % alphabet.length];
  return header + body + checksum;
}

const PAYLOADS = [
  { id: 'store-8', label: 'Storefront, 8 items (food stall demo)', text: storefrontUrl(FOOD_STALL) },
  { id: 'store-20', label: 'Storefront, 20 items (largest single-QR catalogue in SnapShop)', text: storefrontUrl([...FOOD_STALL, ...MORE]) },
  { id: 'budget-1600', label: '1,600-character SS1 packet (single-QR budget ceiling)', text: budgetPacket() },
];

// ============================================================================
// Status cards
// ============================================================================

const CARDS = [
  { id: '608x1080', width: 608, height: 1080, note: 'Paperbone Status card (invariants: 9:16, max 1,080 px)' },
  { id: '1080x1920', width: 1080, height: 1920, note: 'Full-HD 9:16, the common Status size' },
];

/** QR width as a share of the card width, quiet zone included. */
const QR_SHARES = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const EC_LEVELS = ['L', 'M', 'Q', 'H'];
const QUIET_ZONE = 4; // modules, as the QR spec requires

function escapeXml(s) {
  return s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);
}

/**
 * The Status card: dark emerald background with the shop name, a decorative border around a
 * white QR panel, and a call to action. The QR is drawn with whole-pixel modules, centred.
 */
async function renderCard(card, payload, ec, share) {
  let qr;
  try {
    qr = QRCode.create(payload.text, { errorCorrectionLevel: ec });
  } catch {
    return { tooBig: true }; // past the 2,953-byte limit of a version 40 symbol at this level
  }
  const modules = qr.modules.size + QUIET_ZONE * 2;
  const modulePx = Math.floor((card.width * share) / modules);
  if (modulePx < 1) return null;
  const qrPx = modulePx * modules;

  const qrPng = await QRCode.toBuffer(payload.text, {
    errorCorrectionLevel: ec, margin: QUIET_ZONE, scale: modulePx, color: { dark: '#000000', light: '#ffffff' },
  });

  const { width: W, height: H } = card;
  const x = Math.round((W - qrPx) / 2);
  const y = Math.round(H * 0.52 - qrPx / 2);
  const border = Math.max(6, Math.round(W * 0.018));
  const u = W / 608; // text scale
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#064e3b"/><stop offset="1" stop-color="#0b1411"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#bg)"/>
      <text x="${W / 2}" y="${H * 0.12}" font-family="Arial, sans-serif" font-size="${44 * u}" font-weight="700" fill="#eef5f1" text-anchor="middle">${escapeXml('Mama Put Kitchen')}</text>
      <text x="${W / 2}" y="${H * 0.12 + 46 * u}" font-family="Arial, sans-serif" font-size="${24 * u}" fill="#a7f3d0" text-anchor="middle">Jollof · Egusi · Moi Moi</text>
      <rect x="${x - border * 2}" y="${y - border * 2}" width="${qrPx + border * 4}" height="${qrPx + border * 4}" rx="${border * 2}" fill="none" stroke="#fcd34d" stroke-width="${border}" stroke-dasharray="${border * 3} ${border * 1.5}"/>
      <text x="${W / 2}" y="${Math.min(H * 0.95, y + qrPx + border * 3 + 52 * u)}" font-family="Arial, sans-serif" font-size="${30 * u}" font-weight="700" fill="#fcd34d" text-anchor="middle">Scan to order on WhatsApp</text>
    </svg>`;

  const image = await sharp(Buffer.from(svg))
    .composite([{ input: qrPng, left: x, top: y }])
    .png()
    .toBuffer();
  return { image, version: qr.version, modules: qr.modules.size, modulePx, qrPx };
}

// ============================================================================
// Channels: what happens to the card between the shop's phone and a scanner
// ============================================================================

/**
 * WhatsApp standard-quality upload, per published measurements of returned files: the long edge
 * is capped at 1,600 px and the image is re-encoded as baseline JPEG with 4:2:0 chroma.
 * WhatsApp's luma table is not a scaled Annex K table. Its average step is near Annex K
 * quality 65, but its high-frequency steps (up to 167) are as coarse as Annex K quality 30.
 * Both are run, as a pair of bounds; a configuration must survive both.
 */
async function whatsapp(buf, quality) {
  const meta = await sharp(buf).metadata();
  let img = sharp(buf);
  if (Math.max(meta.width, meta.height) > 1600) {
    img = img.resize({ width: 1600, height: 1600, fit: 'inside', kernel: 'lanczos3' });
  }
  return img.flatten({ background: '#ffffff' }).jpeg({ quality, chromaSubsampling: '4:2:0', mozjpeg: false }).toBuffer();
}

/** The viewer screenshots the Status on a 720-px-wide phone (common budget Android) and opens it in a scanner. */
async function screenshot720(buf) {
  return sharp(buf).resize({ width: 720, kernel: 'lanczos3' }).png().toBuffer();
}

/**
 * Rough proxy for scanning the Status off one phone's screen with another phone's camera:
 * the screen is captured at 60 % scale, tilted 6 degrees, slightly out of focus, a little
 * washed out, and saved as a camera JPEG. Real screen moire and glare are not modelled.
 */
async function cameraProxy(buf) {
  const meta = await sharp(buf).metadata();
  return sharp(buf)
    .resize({ width: Math.round(meta.width * 0.6), kernel: 'lanczos3' })
    .rotate(6, { background: '#202020' })
    .blur(0.9)
    .linear(0.85, 20)
    .jpeg({ quality: 85 })
    .toBuffer();
}

const CHANNELS = [
  { id: 'original', label: 'Card as rendered (PNG), no compression', steps: [] },
  { id: 'wa-q65', label: 'WhatsApp Status upload, JPEG q65 (average-step bound)', steps: [b => whatsapp(b, 65)] },
  { id: 'wa-q30', label: 'WhatsApp Status upload, JPEG q30 (high-frequency bound)', steps: [b => whatsapp(b, 30)] },
  { id: 'wa-q65-shot', label: 'WhatsApp q65, then a screenshot on a 720-px-wide phone', steps: [b => whatsapp(b, 65), screenshot720] },
  { id: 'wa-q30-shot', label: 'WhatsApp q30, then a screenshot on a 720-px-wide phone', steps: [b => whatsapp(b, 30), screenshot720] },
  { id: 'reshare-3x', label: 'Status saved and re-posted twice more (three WhatsApp q65 passes), then a 720-px screenshot', steps: [b => whatsapp(b, 65), b => whatsapp(b, 65), b => whatsapp(b, 65), screenshot720] },
  { id: 'camera', label: 'WhatsApp q65, then scanned off the screen by a second phone camera (rough proxy)', steps: [b => whatsapp(b, 65), screenshot720, cameraProxy] },
];

/** Channels a configuration must pass to count as surviving WhatsApp Status. */
const REQUIRED = ['wa-q65', 'wa-q30', 'wa-q65-shot', 'wa-q30-shot', 'reshare-3x'];

// ============================================================================
// Decoding
// ============================================================================

async function decodeBoth(buf, expected) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);

  const js = jsQR(pixels, info.width, info.height, { inversionAttempts: 'dontInvert' });
  // tryHarder off: closer to a phone's live scanner, which does not search exhaustively.
  const zx = await readBarcodes(
    { data: pixels, width: info.width, height: info.height, colorSpace: 'srgb' },
    { formats: ['QRCode'], tryHarder: false, maxNumberOfSymbols: 1 },
  );
  return {
    width: info.width,
    jsqr: js?.data === expected,
    zxing: zx.some(r => r.isValid && r.text === expected),
  };
}

// ============================================================================
// Run
// ============================================================================

const wasm = fs.readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
await prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) }, fireImmediately: true });

const results = [];
for (const card of CARDS) {
  for (const payload of PAYLOADS) {
    for (const ec of EC_LEVELS) {
      for (const share of QR_SHARES) {
        const rendered = await renderCard(card, payload, ec, share);
        if (!rendered) continue;
        if (rendered.tooBig) {
          results.push({ card: card.id, payload: payload.id, ec, share, tooBig: true, survives: false, cameraProxy: false });
          continue;
        }
        const row = {
          card: card.id, payload: payload.id, ec, share,
          version: rendered.version, modules: rendered.modules, modulePx: rendered.modulePx, qrPx: rendered.qrPx,
          channels: {},
        };
        for (const ch of CHANNELS) {
          let buf = rendered.image;
          for (const step of ch.steps) buf = await step(buf);
          const d = await decodeBoth(buf, payload.text);
          const finalModulePx = +(rendered.modulePx * (d.width / card.width)).toFixed(2);
          row.channels[ch.id] = { jsqr: d.jsqr, zxing: d.zxing, bytes: buf.length, finalWidth: d.width, finalModulePx };
        }
        row.survives = REQUIRED.every(id => row.channels[id].jsqr && row.channels[id].zxing);
        row.cameraProxy = row.channels.camera.jsqr && row.channels.camera.zxing;
        results.push(row);
      }
    }
  }
}

// Sample images for the recommended configuration, so a reader can scan them with a real phone.
fs.mkdirSync(OUT_DIR, { recursive: true });
const sample = await renderCard(CARDS[0], PAYLOADS[0], 'M', 0.6);
fs.writeFileSync(path.join(OUT_DIR, 'store-8-M-608x1080.png'), sample.image);
fs.writeFileSync(path.join(OUT_DIR, 'store-8-M-608x1080-wa-q30.jpg'), await whatsapp(sample.image, 30));
fs.writeFileSync(path.join(OUT_DIR, 'store-8-M-608x1080-wa-q65.jpg'), await whatsapp(sample.image, 65));

// ============================================================================
// Margin sweep around the recommended setting: Paperbone card, EC level M, QR at 60 % of width.
// How far can JPEG quality and the viewer's screen width drop before the QR stops reading?
// ============================================================================

const SWEEP_QUALITIES = [5, 10, 15, 20, 25, 30, 40, 50, 65, 80];
const SWEEP_WIDTHS = [360, 412, 480, 540, 720];
const margin = [];
for (const payload of PAYLOADS.slice(0, 2)) {
  const rendered = await renderCard(CARDS[0], payload, 'M', 0.6);
  for (const quality of SWEEP_QUALITIES) {
    const wa = await whatsapp(rendered.image, quality);
    const direct = await decodeBoth(wa, payload.text);
    const widths = {};
    for (const width of SWEEP_WIDTHS) {
      const shot = await sharp(wa).resize({ width, kernel: 'lanczos3' }).png().toBuffer();
      const d = await decodeBoth(shot, payload.text);
      widths[width] = { jsqr: d.jsqr, zxing: d.zxing, modulePx: +(rendered.modulePx * width / CARDS[0].width).toFixed(2) };
    }
    margin.push({ payload: payload.id, quality, bytes: wa.length, direct: { jsqr: direct.jsqr, zxing: direct.zxing }, widths });
  }
}

/** Smallest QR share at which this and every larger share pass `test`; null when none does. */
function smallestShare(rows, test) {
  const sorted = [...rows].sort((a, b) => a.share - b.share);
  const hit = sorted.find((r, i) => sorted.slice(i).every(test));
  return hit ? { share: hit.share, modulePx: hit.modulePx, qrPx: hit.qrPx, version: hit.version } : null;
}

const summary = [];
for (const card of CARDS) {
  for (const payload of PAYLOADS) {
    for (const ec of EC_LEVELS) {
      const rows = results.filter(r => r.card === card.id && r.payload === payload.id && r.ec === ec);
      if (rows[0]?.tooBig) {
        summary.push({ card: card.id, payload: payload.id, ec, fits: false });
        continue;
      }
      summary.push({
        card: card.id, payload: payload.id, ec, fits: true, version: rows[0].version, modules: rows[0].modules,
        whatsapp: smallestShare(rows, r => r.survives),
        cameraZxing: smallestShare(rows, r => r.survives && r.channels.camera.zxing),
        cameraBoth: smallestShare(rows, r => r.survives && r.cameraProxy),
      });
    }
  }
}

const versions = Object.fromEntries(['qrcode', 'jsqr', 'zxing-wasm', 'sharp', 'lz-string'].map(name => [
  name, JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', name, 'package.json'), 'utf8')).version,
]));

const report = {
  generated: new Date().toISOString(),
  node: process.version,
  libraries: versions,
  payloads: PAYLOADS.map(p => ({ id: p.id, label: p.label, chars: p.text.length, preview: p.text.slice(0, 80) })),
  cards: CARDS,
  channels: CHANNELS.map(({ id, label }) => ({ id, label, required: REQUIRED.includes(id) })),
  qrShares: QR_SHARES,
  summary,
  margin: { card: CARDS[0].id, ec: 'M', share: 0.6, qualities: SWEEP_QUALITIES, widths: SWEEP_WIDTHS, rows: margin },
  results,
};
fs.writeFileSync(path.join(ROOT, 'evidence', 'whatsapp-status-test.json'), JSON.stringify(report, null, 2) + '\n');

// Console summary.
const pct = x => (x ? `${Math.round(x.share * 100)}% (${x.modulePx} px/module)` : 'none');
for (const s of summary) {
  console.log(`${s.card.padEnd(9)} ${s.payload.padEnd(11)} ${s.ec} ` + (s.fits
    ? `v${s.version}: WhatsApp ${pct(s.whatsapp)} | camera ZXing ${pct(s.cameraZxing)} | camera both ${pct(s.cameraBoth)}`
    : 'does not fit in a QR code'));
}
for (const m of margin) {
  const w = SWEEP_WIDTHS.map(x => `${x}:${m.widths[x].jsqr ? 'j' : '-'}${m.widths[x].zxing ? 'z' : '-'}`).join(' ');
  console.log(`margin ${m.payload} q${m.quality} ${m.bytes}B direct ${m.direct.jsqr ? 'j' : '-'}${m.direct.zxing ? 'z' : '-'} ${w}`);
}