/**
 * Draws the SAMPLE prescription used in the SnapDose demo: public/sample-prescription.jpg.
 *
 * Everything on it is fictional: the clinic, the prescriber, the patient and the registration
 * number. It is marked SAMPLE and "not a real prescription" on its face, so it can never be
 * mistaken for, or used as, a real patient's document. The medicines are common ones at usual
 * adult doses, chosen to exercise the schedule: TDS, as needed with a daily maximum, OD before
 * breakfast, and nocte.
 *
 * Usage: npm run sample -w apps/snapdose   (needs sharp, a root dev dependency)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sample-prescription.jpg');

const W = 1240;
const H = 1754; // A5-ish portrait at 150 dpi
const INK = '#1b2a41';
const MUTED = '#5b6b80';
const RED = '#b42318';

const lines = [
  ['1.', 'Amoxicillin 500 mg capsules', 'Take 1 capsule TDS after food', 'for 7 days', 'Qty: 21'],
  ['2.', 'Paracetamol 500 mg tablets', 'Take 2 tablets every 6 hours when required for pain', 'Max 8 tablets in 24 hours', 'Qty: 32'],
  ['3.', 'Omeprazole 20 mg capsules', 'Take 1 capsule OD before breakfast', 'for 14 days', 'Qty: 14'],
  ['4.', 'Cetirizine 10 mg tablets', 'Take 1 tablet nocte', 'for 5 days', 'Qty: 5'],
];

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
let y = 760;
const rx = lines.map(([n, drug, how, extra, qty]) => {
  const block = `
    <text x="120" y="${y}" font-size="38" font-weight="700" fill="${INK}">${n}</text>
    <text x="180" y="${y}" font-size="38" font-weight="700" fill="${INK}">${esc(drug)}</text>
    <text x="1120" y="${y}" font-size="30" fill="${MUTED}" text-anchor="end">${qty}</text>
    <text x="180" y="${y + 50}" font-size="32" fill="${INK}">${esc(how)}</text>
    <text x="180" y="${y + 96}" font-size="32" fill="${INK}">${esc(extra)}</text>`;
  y += 190;
  return block;
}).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">
  <rect width="${W}" height="${H}" fill="#fbfaf7"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="${INK}" stroke-width="3"/>

  <rect x="40" y="40" width="${W - 80}" height="86" fill="${RED}"/>
  <text x="${W / 2}" y="98" font-size="36" font-weight="700" fill="#ffffff" text-anchor="middle" letter-spacing="2">SAMPLE · NOT A REAL PRESCRIPTION · DEMO ONLY</text>

  <text x="120" y="215" font-size="46" font-weight="700" fill="${INK}">Paperbone Demo Clinic</text>
  <text x="120" y="262" font-size="28" fill="${MUTED}">12 Example Street, Sampletown · Tel 000 000 0000</text>
  <text x="1120" y="215" font-size="28" fill="${MUTED}" text-anchor="end">Dr A. Example, MBBS</text>
  <text x="1120" y="255" font-size="28" fill="${MUTED}" text-anchor="end">Reg. No. SAMPLE-0000</text>

  <line x1="120" y1="310" x2="1120" y2="310" stroke="${INK}" stroke-width="2"/>
  <text x="120" y="380" font-size="32" fill="${INK}">Patient: Sample Patient (fictional)</text>
  <text x="120" y="430" font-size="32" fill="${INK}">Age: 34    Weight: 70 kg</text>
  <text x="1120" y="380" font-size="32" fill="${INK}" text-anchor="end">Date: 2 Dec 2026</text>
  <line x1="120" y1="480" x2="1120" y2="480" stroke="${INK}" stroke-width="2"/>

  <text x="120" y="640" font-size="110" font-weight="700" font-style="italic" fill="${INK}">Rx</text>
  ${rx}

  <line x1="720" y1="1560" x2="1120" y2="1560" stroke="${INK}" stroke-width="2"/>
  <text x="920" y="1600" font-size="26" fill="${MUTED}" text-anchor="middle">Signature (sample)</text>
  <text x="120" y="1660" font-size="24" fill="${RED}">For software demonstration only. Do not dispense. Do not follow these directions.</text>

  <text x="${W / 2}" y="${H / 2 + 140}" font-size="200" font-weight="700" fill="${RED}" fill-opacity="0.07" text-anchor="middle" transform="rotate(-30 ${W / 2} ${H / 2})">SAMPLE</text>
</svg>`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const info = await sharp(Buffer.from(svg)).jpeg({ quality: 86, chromaSubsampling: '4:2:0' }).toFile(OUT);
console.log(`Wrote ${path.relative(process.cwd(), OUT)}: ${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB`);
