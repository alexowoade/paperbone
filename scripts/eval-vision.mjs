/**
 * Paperbone Vision Evaluation Runner
 *
 * Sends each labelled image in eval-images/ to Gemini Flash-Lite (primary) and, if it fails,
 * to Gemini Flash (fallback), then scores the answer against eval-images/labels.json.
 *
 * Usage:
 *   node scripts/eval-vision.mjs --check            Validate labels and decode every image. No API calls.
 *   node scripts/eval-vision.mjs                    Run the eval. Needs GEMINI_API_KEY.
 *   node scripts/eval-vision.mjs --only <file> ...  Run on the named image files only.
 *   node scripts/eval-vision.mjs --agentrouter --only <file> ...  Score AgentRouter alone (needs AGENTROUTER_API_KEY). Writes no report.
 *
 * Environment:
 *   GEMINI_API_KEY                 Required for a run. Used for both models.
 *   GEMINI_MODEL                   Primary. Default gemini-3.5-flash-lite
 *   GEMINI_FALLBACK_MODEL          Fallback. Default gemini-3.8-flash
 *   REQUEST_TIMEOUT_MS             Default 60000
 *   MIN_INTERVAL_MS                Default 61000 (spacing between images)
 *
 * Writes evidence/vision-eval.md and evidence/vision-eval.json.
 * Exit code: 0 = PASS, 1 = FAIL or invalid labels, 2 = GEMINI_API_KEY not set.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGES_DIR = path.join(ROOT, 'eval-images');
const MANIFEST_PATH = path.join(IMAGES_DIR, 'manifest.json');
const LABELS_PATH = path.join(IMAGES_DIR, 'labels.json');
const REPORT_MD = path.join(ROOT, 'evidence', 'vision-eval.md');
const REPORT_JSON = path.join(ROOT, 'evidence', 'vision-eval.json');

const CONFIG = {
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.8-flash',
  timeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 60_000),
  minIntervalMs: Number(process.env.MIN_INTERVAL_MS || 61_000),
  maxEdgePx: 2000,
  // Keeps each request well under Gemini's 20 MB inline-data limit; base64 adds about a third.
  maxImageBytes: 3_000_000,
};

export const PASS_CRITERIA = {
  minImages: 9, // the genuine photos of physical sheets in eval-images/ (mockups and likely AI images excluded)
  minProviderSuccessRate: 0.85, // with 9 images, one unanswered image (88.9%) still passes
  minTypeAccuracy: 0.85, // with 9 images, one wrong type (88.9%) still passes
  minItemPrecision: 0.85,
  minItemRecall: 0.7, // losing the largest image (43, 37 of 135 items) leaves 72.6%
  maxPriceEditRate: 0.1,
};

const NAME_MATCH_THRESHOLD = 0.7; // bigram Dice similarity for item names
const FIELD_MATCH_THRESHOLD = 0.6; // bigram Dice similarity for flyer fields
const PRICE_EPSILON = 0.005;
const TYPES = ['price-list', 'event-flyer'];

const PROMPT = `You are reading a photo of a printed price list, menu, receipt or event flyer.
Return only a JSON object with exactly these keys:
{
  "type": "price-list" or "event-flyer",
  "confidence": number from 0 to 1, how sure you are that the items and prices are read correctly,
  "currency": ISO 4217 code shown or implied by a currency symbol, or null,
  "items": [{"name": item name as printed, "price": number in major units, e.g. 3.50 -> 3.5, ¥1,200 -> 1200, 2.500,00 -> 2500}],
  "event": {"title": string, "date": date or date range as printed, e.g. "15 Oct - 14 Dec 2026", or null, "startTime": start time as printed, e.g. "14H" or "7pm", or null, "endTime": end time as printed or null, "timezone": IANA time zone of the venue's city, e.g. "Europe/Brussels", or null when the place is not known, "venue": venue as printed or null} or null
}
For a price list, menu or receipt, give only item names and prices in items, and event is null.
For an event flyer, give only title, date, start and end time, time zone and venue in event, and items is [].
Skip headings, descriptions and items without a price. For an item with several sizes, use the first price.`;

// Recorded in the report. Results are not comparable with runs from before this change.
export const EVAL_VERSION = {
  id: 'event-times-v1',
  note: 'New eval: prompt and output shape changed. Flyers now also return startTime, endTime and an IANA timezone, and the date may be a range. Item scoring, flyer scoring (title, date, venue) and pass thresholds are unchanged; times and time zones are not labelled, so they are not scored.',
};

// ---------------------------------------------------------------------------
// Labels

/** Returns a list of problems with labels.json; empty when valid. */
export function validateLabels(labels, manifest, imagesDir = IMAGES_DIR) {
  const errors = [];
  const okFiles = new Set(manifest.filter(m => m.status === 'ok').map(m => m.file));
  const images = Array.isArray(labels?.images) ? labels.images : null;
  if (!images) return ['labels.json has no "images" array'];
  const seen = new Set();
  for (const [n, l] of images.entries()) {
    const where = `labels.images[${n}] (${l?.file ?? 'no file'})`;
    if (typeof l?.file !== 'string') { errors.push(`${where}: file is missing`); continue; }
    if (seen.has(l.file)) errors.push(`${where}: file is listed twice`);
    seen.add(l.file);
    if (!okFiles.has(l.file)) errors.push(`${where}: not a downloaded file in manifest.json`);
    else if (!fs.existsSync(path.join(imagesDir, l.file))) errors.push(`${where}: image file is missing from eval-images/`);
    if (!['draft', 'reviewed'].includes(l.status)) errors.push(`${where}: status must be "draft" or "reviewed"`);
    if (typeof l.include !== 'boolean') errors.push(`${where}: include must be true or false`);
    if (!TYPES.includes(l.type)) errors.push(`${where}: type must be one of ${TYPES.join(', ')}`);
    if (l.duplicateOf && !okFiles.has(l.duplicateOf)) errors.push(`${where}: duplicateOf points to an unknown file`);
    if (l.duplicateOf && l.include) errors.push(`${where}: a duplicate must have include: false`);
    if (l.currency !== null && !/^[A-Z]{3}$/.test(l.currency ?? '')) errors.push(`${where}: currency must be an ISO 4217 code or null`);
    if (!Array.isArray(l.items)) errors.push(`${where}: items must be an array`);
    else for (const [k, item] of l.items.entries()) {
      if (typeof item?.name !== 'string' || !item.name.trim()) errors.push(`${where}: items[${k}].name is empty`);
      if (!Number.isFinite(item?.price)) errors.push(`${where}: items[${k}].price must be a number`);
    }
    if (typeof l.itemsComplete !== 'boolean') errors.push(`${where}: itemsComplete must be true or false`);
    if (l.include && l.type === 'price-list' && !l.items?.length) errors.push(`${where}: an included price list needs at least one item`);
    if (l.include && l.type === 'event-flyer' && !(l.event?.title || l.event?.date || l.event?.venue)) {
      errors.push(`${where}: an included event flyer needs event.title, event.date or event.venue`);
    }
  }
  for (const file of okFiles) if (!seen.has(file)) errors.push(`${file}: downloaded but has no label`);
  return errors;
}

function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// ---------------------------------------------------------------------------
// Images

/** Decodes any format sharp supports (JPEG, PNG, WebP, AVIF/HEIF, GIF) and re-encodes as JPEG. */
export async function prepareImage(filePath) {
  const meta = await sharp(filePath).metadata();
  let quality = 85;
  let buf;
  do {
    buf = await sharp(filePath)
      .rotate()
      .resize({ width: CONFIG.maxEdgePx, height: CONFIG.maxEdgePx, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    quality -= 15;
  } while (buf.length > CONFIG.maxImageBytes && quality >= 40);
  if (buf.length > CONFIG.maxImageBytes) throw new Error(`${path.basename(filePath)} is still ${buf.length} bytes after re-encoding`);
  return { base64: buf.toString('base64'), bytes: buf.length, sourceFormat: meta.format, width: meta.width, height: meta.height };
}

// ---------------------------------------------------------------------------
// Providers

class ProviderError extends Error {
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

function summarizeErrorBody(raw) {
  try {
    const json = JSON.parse(raw);
    return String(json.error?.message ?? raw).slice(0, 200);
  } catch {
    return raw.slice(0, 200);
  }
}

async function postJson(url, headers, body) {
  let res;
  let raw;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CONFIG.timeoutMs),
    });
    raw = await res.text();
  } catch (e) {
    if (e.name === 'TimeoutError') throw new ProviderError('timeout', `no response after ${CONFIG.timeoutMs} ms`);
    throw new ProviderError('network', e.cause?.code || e.message);
  }
  if (!res.ok) {
    const reason = res.status >= 500 ? 'http-5xx' : `http-${res.status}`;
    throw new ProviderError(reason, `HTTP ${res.status}: ${summarizeErrorBody(raw)}`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ProviderError('invalid-json', 'response body is not JSON');
  }
}

async function callGemini(image, model) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const data = await postJson(url, { 'x-goog-api-key': process.env.GEMINI_API_KEY }, {
    contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: image.base64 } }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json' },
  });
  const candidate = data.candidates?.[0];
  const content = (candidate?.content?.parts ?? [])
    .filter(p => !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('');
  if (!content) {
    const why = candidate?.finishReason ?? data.promptFeedback?.blockReason ?? 'unknown';
    throw new ProviderError('empty-response', `no text in response (${why})`);
  }
  return { parsed: parseModelJson(content), tokens: data.usageMetadata?.totalTokenCount ?? null };
}

const AGENTROUTER_BASE_URL = process.env.AGENTROUTER_BASE_URL || 'https://agentrouter.org/v1';
const AGENTROUTER_MODEL = process.env.AGENTROUTER_MODEL || 'gpt-6.2-astra';

/** OpenAI-compatible chat completions with an image_url data URI. Key comes from AGENTROUTER_API_KEY. */
async function callAgentRouter(image, model = AGENTROUTER_MODEL) {
  const data = await postJson(`${AGENTROUTER_BASE_URL}/chat/completions`, { Authorization: `Bearer ${process.env.AGENTROUTER_API_KEY}` }, {
    model,
    temperature: 0,
    messages: [{ role: 'user', content: [
      { type: 'text', text: PROMPT },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.base64}` } },
    ] }],
  });
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new ProviderError('empty-response', `no text in response (${data.choices?.[0]?.finish_reason ?? 'unknown'})`);
  }
  return { parsed: parseModelJson(content), tokens: data.usage?.total_tokens ?? null };
}
/** Parses the model's message text and checks it against the vision response format. */
export function parseModelJson(content) {
  if (typeof content !== 'string' || !content.trim()) throw new ProviderError('invalid-json', 'empty message content');
  const cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .trim()
    .replace(/^```(?:json)?\s*/, '')
    .replace(/\s*```$/, '');
  let obj;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    throw new ProviderError('invalid-json', 'message content is not valid JSON');
  }
  return normalizeResponse(obj);
}

function toPrice(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  // The prompt asks for numbers. Accept only unambiguous strings such as "3.50" or "1,200";
  // anything like "2,50" is treated as missing rather than guessed.
  const s = value.replace(/[^\d.,]/g, '');
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''));
  return null;
}

const optionalString = v => (typeof v === 'string' && v.trim() ? v : null);

export function normalizeResponse(obj) {
  const invalid = msg => { throw new ProviderError('invalid-schema', msg); };
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) invalid('top level is not an object');
  if (!TYPES.includes(obj.type)) invalid(`type is ${JSON.stringify(obj.type)}`);
  const confidence = Number(obj.confidence);
  if (obj.confidence === null || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) invalid('confidence is not a number from 0 to 1');
  // The prompt no longer asks for text, to save output tokens; it is returned as "" when absent.
  const text = obj.text ?? '';
  if (typeof text !== 'string') invalid('text is not a string');
  const items = obj.items ?? [];
  if (!Array.isArray(items)) invalid('items is not an array');
  const rawBoxes = obj.boundingBoxes ?? [];
  if (!Array.isArray(rawBoxes) || !rawBoxes.every(b => Array.isArray(b) && b.length === 4 && b.every(v => Number.isFinite(v)))) {
    invalid('boundingBoxes is not an array of [ymin, xmin, ymax, xmax]');
  }
  // Gemini tends to answer in its native 0-1000 box scale even when asked for 0-1.
  let boxes = rawBoxes;
  const values = rawBoxes.flat();
  const boxesRescaled = values.some(v => v > 1) && values.every(v => v >= 0 && v <= 1000);
  if (boxesRescaled) boxes = rawBoxes.map(b => b.map(v => v / 1000));
  if (boxes.flat().some(v => v < 0 || v > 1)) invalid('boundingBoxes has values outside 0 to 1');
  const event = obj.event && typeof obj.event === 'object'
    ? {
        title: optionalString(obj.event.title),
        date: optionalString(obj.event.date),
        startTime: optionalString(obj.event.startTime),
        endTime: optionalString(obj.event.endTime),
        timezone: optionalString(obj.event.timezone),
        venue: optionalString(obj.event.venue),
      }
    : null;
  return {
    type: obj.type,
    confidence,
    text,
    currency: typeof obj.currency === 'string' && obj.currency.trim() ? obj.currency.trim().toUpperCase() : null,
    items: items.filter(i => i && typeof i.name === 'string').map(i => ({ name: i.name, price: toPrice(i.price) })),
    boundingBoxes: boxes,
    boxesRescaled,
    event,
  };
}

const elapsed = t0 => Math.round(performance.now() - t0);

/**
 * Gemini Flash-Lite first, Gemini Flash on any primary failure. Returns a null response when
 * neither answers (manual Tap-to-Fix floor). `tier` is "primary", "fallback" or null.
 */
export async function runCascade(image) {
  const tiers = [
    { tier: 'primary', model: CONFIG.geminiModel },
    { tier: 'fallback', model: CONFIG.geminiFallbackModel },
  ];
  const provider = 'gemini';
  const attempts = [];
  const start = performance.now();
  for (const { tier, model } of tiers) {
    const t0 = performance.now();
    try {
      const { parsed, tokens } = await callGemini(image, model);
      attempts.push({ tier, provider, model, ok: true, ms: elapsed(t0), tokens });
      return { response: { ...parsed, metadata: { timestamp: Date.now(), provider, model } }, tier, attempts, totalMs: elapsed(start) };
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      attempts.push({ tier, provider, model, ok: false, ms: elapsed(t0), reason: e.reason, message: e.message });
      const next = tier === 'primary' ? `, failing over to ${CONFIG.geminiFallbackModel}` : ', falling back to manual Tap-to-Fix';
      console.log(`    ${model} failed (${e.reason}: ${e.message})${next}`);
    }
  }
  return { response: null, tier: null, attempts, totalMs: elapsed(start) };
}

// ---------------------------------------------------------------------------
// Scoring

export function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function bigrams(s) {
  const chars = [...s.replace(/ /g, '')];
  const grams = new Map();
  for (let i = 0; i < chars.length - 1; i++) {
    const g = chars[i] + chars[i + 1];
    grams.set(g, (grams.get(g) ?? 0) + 1);
  }
  return grams;
}

/** Dice coefficient over character bigrams of normalized text, 0 to 1. */
export function similarity(a, b) {
  const x = normalizeText(a);
  const y = normalizeText(b);
  if (!x || !y) return 0;
  if (x.replace(/ /g, '') === y.replace(/ /g, '')) return 1;
  const gx = bigrams(x);
  const gy = bigrams(y);
  let overlap = 0;
  let total = 0;
  for (const [g, n] of gx) { overlap += Math.min(n, gy.get(g) ?? 0); total += n; }
  for (const n of gy.values()) total += n;
  return total ? (2 * overlap) / total : 0;
}

export const pricesEqual = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < PRICE_EPSILON;

/** One-to-one greedy matching of predicted to labelled items by name similarity. */
export function matchItems(predicted, labelled) {
  const candidates = [];
  predicted.forEach((p, i) => labelled.forEach((l, j) => {
    const score = similarity(p.name, l.name);
    if (score >= NAME_MATCH_THRESHOLD) candidates.push({ i, j, score });
  }));
  candidates.sort((a, b) => b.score - a.score);
  const usedP = new Set();
  const usedL = new Set();
  const pairs = [];
  for (const c of candidates) {
    if (usedP.has(c.i) || usedL.has(c.j)) continue;
    usedP.add(c.i);
    usedL.add(c.j);
    pairs.push(c);
  }
  return pairs;
}

/**
 * Item counts for one image. When the label is incomplete (itemsComplete: false), predicted
 * items with no labelled match are not counted against precision, because they may be real.
 */
export function scoreItems(predicted, label) {
  const pairs = matchItems(predicted, label.items);
  const priceErrors = [];
  let correct = 0;
  for (const { i, j } of pairs) {
    if (pricesEqual(predicted[i].price, label.items[j].price)) correct++;
    else priceErrors.push({ name: label.items[j].name, expected: label.items[j].price, got: predicted[i].price });
  }
  const matchedLabels = new Set(pairs.map(p => p.j));
  const matchedPreds = new Set(pairs.map(p => p.i));
  return {
    labelled: label.items.length,
    predicted: predicted.length,
    predictedCounted: label.itemsComplete ? predicted.length : pairs.length,
    nameMatched: pairs.length,
    correct,
    priceErrors,
    missed: label.items.filter((_, j) => !matchedLabels.has(j)).map(l => l.name),
    extra: predicted.filter((_, i) => !matchedPreds.has(i)).map(p => p.name),
  };
}

export function scoreEvent(predicted, expected) {
  const fields = ['title', 'date', 'venue'].filter(f => expected?.[f]);
  const results = fields.map(f => {
    const got = predicted?.[f] ?? null;
    const a = normalizeText(got);
    const b = normalizeText(expected[f]);
    const ok = Boolean(a && b && (a.includes(b) || b.includes(a) || similarity(a, b) >= FIELD_MATCH_THRESHOLD));
    return { field: f, expected: expected[f], got, ok };
  });
  return { fields: results.length, correct: results.filter(r => r.ok).length, results };
}

function scoreImage(label, response) {
  const items = scoreItems(response?.items ?? [], label);
  return {
    typeCorrect: response?.type === label.type,
    currencyCorrect: label.currency ? response?.currency === label.currency : null,
    items,
    event: label.type === 'event-flyer' ? scoreEvent(response?.event, label.event) : null,
  };
}

// ---------------------------------------------------------------------------
// Aggregation and report

const ratio = (a, b) => (b ? a / b : null);
const pct = v => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const ms = v => (v === null ? 'n/a' : `${Math.round(v)} ms`);
const cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

function sumItems(rows) {
  const s = { labelled: 0, predictedCounted: 0, nameMatched: 0, correct: 0 };
  for (const r of rows) for (const k of Object.keys(s)) s[k] += r.score.items[k];
  return {
    ...s,
    precision: ratio(s.correct, s.predictedCounted),
    recall: ratio(s.correct, s.labelled),
    priceEditRate: ratio(s.nameMatched - s.correct, s.nameMatched),
  };
}

export function summarize(rows, labels) {
  const answered = rows.filter(r => r.response);
  const byPrimary = rows.filter(r => r.tier === 'primary');
  const byFallback = rows.filter(r => r.tier === 'fallback');
  const failuresByTier = tier => {
    const counts = {};
    for (const r of rows) {
      const a = r.attempts.find(x => x.tier === tier && !x.ok);
      if (a) counts[a.reason] = (counts[a.reason] ?? 0) + 1;
    }
    return counts;
  };
  const failoverReasons = failuresByTier('primary');
  const fallbackFailures = failuresByTier('fallback');
  const priceRows = rows.filter(r => r.label.type === 'price-list');
  const flyerRows = rows.filter(r => r.label.type === 'event-flyer');
  const currencyRows = rows.filter(r => r.score.currencyCorrect !== null);
  const eventFields = flyerRows.reduce((a, r) => a + r.score.event.fields, 0);
  const eventCorrect = flyerRows.reduce((a, r) => a + r.score.event.correct, 0);
  const tokens = tier => rows.flatMap(r => r.attempts).filter(a => a.tier === tier && a.tokens).reduce((a, x) => a + x.tokens, 0);
  const draftCount = rows.filter(r => r.label.status !== 'reviewed').length;

  const stats = {
    images: rows.length,
    priceLists: priceRows.length,
    eventFlyers: flyerRows.length,
    draftLabels: draftCount,
    excludedLabels: labels.images.filter(l => !l.include).length,
    answeredByPrimary: byPrimary.length,
    answeredByFallback: byFallback.length,
    unanswered: rows.length - answered.length,
    providerSuccessRate: ratio(answered.length, rows.length),
    failoverReasons,
    fallbackFailures,
    latency: {
      primaryMedian: percentile(byPrimary.map(r => r.totalMs), 50),
      primaryP95: percentile(byPrimary.map(r => r.totalMs), 95),
      failoverMedian: percentile(byFallback.map(r => r.totalMs), 50),
      failoverP95: percentile(byFallback.map(r => r.totalMs), 95),
      allMedian: percentile(rows.map(r => r.totalMs), 50),
      allP95: percentile(rows.map(r => r.totalMs), 95),
    },
    tokens: { primary: tokens('primary'), fallback: tokens('fallback') },
    typeAccuracy: ratio(rows.filter(r => r.score.typeCorrect).length, rows.length),
    currencyAccuracy: ratio(currencyRows.filter(r => r.score.currencyCorrect).length, currencyRows.length),
    items: sumItems(priceRows),
    eventFieldAccuracy: ratio(eventCorrect, eventFields),
    avgConfidence: ratio(answered.reduce((a, r) => a + r.response.confidence, 0), answered.length),
  };

  const C = PASS_CRITERIA;
  const atLeast = (v, min) => v !== null && v >= min;
  const checks = [
    { name: 'Labelled images evaluated', threshold: `≥ ${C.minImages}`, value: String(stats.images), pass: stats.images >= C.minImages },
    { name: 'Labels reviewed (not draft)', threshold: 'all', value: `${stats.images - draftCount} of ${stats.images}`, pass: draftCount === 0 },
    { name: 'Answered by primary or fallback', threshold: `≥ ${pct(C.minProviderSuccessRate)}`, value: pct(stats.providerSuccessRate), pass: atLeast(stats.providerSuccessRate, C.minProviderSuccessRate) },
    { name: 'Type accuracy', threshold: `≥ ${pct(C.minTypeAccuracy)}`, value: pct(stats.typeAccuracy), pass: atLeast(stats.typeAccuracy, C.minTypeAccuracy) },
    { name: 'Item precision', threshold: `≥ ${pct(C.minItemPrecision)}`, value: pct(stats.items.precision), pass: atLeast(stats.items.precision, C.minItemPrecision) },
    { name: 'Item recall', threshold: `≥ ${pct(C.minItemRecall)}`, value: pct(stats.items.recall), pass: atLeast(stats.items.recall, C.minItemRecall) },
    { name: 'Price-edit rate', threshold: `≤ ${pct(C.maxPriceEditRate)}`, value: pct(stats.items.priceEditRate), pass: stats.items.priceEditRate !== null && stats.items.priceEditRate <= C.maxPriceEditRate },
  ];
  return { stats, checks, verdict: checks.every(c => c.pass) ? 'PASS' : 'FAIL' };
}

function renderReport({ stats, checks, verdict }, rows, startedAt) {
  const L = [];
  L.push('# Paperbone Vision Evaluation Report', '');
  L.push(`Generated: ${startedAt}`, '');
  L.push(`**Verdict: ${verdict}**`, '');
  L.push(`- Eval version: \`${EVAL_VERSION.id}\`. ${EVAL_VERSION.note}`);
  L.push(`- Primary: Gemini \`${CONFIG.geminiModel}\`, JSON response type`);
  L.push(`- Fallback: Gemini \`${CONFIG.geminiFallbackModel}\`, JSON response type`);
  L.push(`- Images: ${stats.images} evaluated (${stats.priceLists} price lists, ${stats.eventFlyers} event flyers), re-encoded to JPEG with a ${CONFIG.maxEdgePx}px maximum edge`);
  L.push(`- Labels: \`eval-images/labels.json\`, ${stats.draftLabels} of ${stats.images} still draft; ${stats.excludedLabels} downloaded images excluded (reasons in labels.json)`);
  L.push(`- Spacing: ${CONFIG.minIntervalMs} ms between images, ${CONFIG.timeoutMs} ms request timeout`, '');

  L.push('## Pass criteria', '', '| Check | Threshold | Result | Status |', '| --- | --- | --- | --- |');
  for (const c of checks) L.push(`| ${c.name} | ${c.threshold} | ${c.value} | ${c.pass ? '✅ pass' : '❌ fail'} |`);
  L.push('');

  L.push('## Providers and failover', '', '| Outcome | Images |', '| --- | --- |');
  const P = CONFIG.geminiModel;
  const F = CONFIG.geminiFallbackModel;
  L.push(`| Answered by ${P} | ${stats.answeredByPrimary} |`);
  L.push(`| Answered by ${F} after ${P} failed | ${stats.answeredByFallback} |`);
  L.push(`| No model answered (manual Tap-to-Fix) | ${stats.unanswered} |`);
  L.push('');
  const reasons = Object.entries(stats.failoverReasons);
  if (reasons.length) {
    L.push(`| ${P} failover reason | Images |`, '| --- | --- |');
    for (const [r, n] of reasons) L.push(`| ${r} | ${n} |`);
    L.push('');
  }
  const fFail = Object.entries(stats.fallbackFailures);
  if (fFail.length) {
    L.push(`| ${F} failure reason | Images |`, '| --- | --- |');
    for (const [r, n] of fFail) L.push(`| ${r} | ${n} |`);
    L.push('');
  }
  L.push('| Latency (whole cascade per image) | Median | p95 |', '| --- | --- | --- |');
  L.push(`| Answered by ${P} | ${ms(stats.latency.primaryMedian)} | ${ms(stats.latency.primaryP95)} |`);
  L.push(`| Failover to ${F} (primary attempt + fallback) | ${ms(stats.latency.failoverMedian)} | ${ms(stats.latency.failoverP95)} |`);
  L.push(`| All images | ${ms(stats.latency.allMedian)} | ${ms(stats.latency.allP95)} |`, '');
  L.push(`Tokens used: ${P} ${stats.tokens.primary}, ${F} ${stats.tokens.fallback}.`, '');

  L.push('## Accuracy', '', '| Metric | Value | Basis |', '| --- | --- | --- |');
  L.push(`| Type accuracy | ${pct(stats.typeAccuracy)} | ${stats.images} images |`);
  L.push(`| Currency accuracy | ${pct(stats.currencyAccuracy)} | images whose label has a currency |`);
  L.push(`| Item precision | ${pct(stats.items.precision)} | ${stats.items.correct} correct of ${stats.items.predictedCounted} counted predictions |`);
  L.push(`| Item recall | ${pct(stats.items.recall)} | ${stats.items.correct} correct of ${stats.items.labelled} labelled items |`);
  L.push(`| Price-edit rate | ${pct(stats.items.priceEditRate)} | ${stats.items.nameMatched - stats.items.correct} wrong prices of ${stats.items.nameMatched} items found by name |`);
  L.push(`| Event field accuracy | ${pct(stats.eventFieldAccuracy)} | title, date and venue on ${stats.eventFlyers} flyers |`);
  L.push(`| Mean self-reported confidence | ${pct(stats.avgConfidence)} | answered images |`, '');
  L.push('An item is correct when its name matches a labelled item (bigram similarity ≥ 0.7) and its price is equal. Predictions on images with incomplete labels count against precision only when they match a labelled item.', '');

  L.push('## Per-image results', '');
  L.push('| Image | Type | Model | Primary failover reason | Latency | Type ok | Items correct / labelled | Wrong prices | Extra |');
  L.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of rows) {
    const primaryFail = r.attempts.find(a => a.tier === 'primary' && !a.ok);
    const it = r.score.items;
    const itemsCell = r.label.type === 'event-flyer'
      ? `${r.score.event.correct} / ${r.score.event.fields} fields`
      : `${it.correct} / ${it.labelled}${r.label.itemsComplete ? '' : ' (partial label)'}`;
    const provider = r.response?.metadata.model ?? 'none';
    L.push(`| ${cell(r.file)} | ${r.label.type} | ${provider} | ${cell(primaryFail?.reason ?? '')} | ${ms(r.totalMs)} | ${r.score.typeCorrect ? '✅' : '❌'} | ${itemsCell} | ${it.priceErrors.length} | ${r.label.itemsComplete ? it.extra.length : '-'} |`);
  }
  L.push('');

  const detailed = rows.filter(r => r.score.items.priceErrors.length || r.score.items.missed.length || r.score.event?.results.some(x => !x.ok) || !r.response);
  if (detailed.length) {
    L.push('## Mismatches', '', 'Use these to check the labels as well as the model.', '');
    for (const r of detailed) {
      L.push(`### ${r.file}`, '');
      if (!r.response) for (const a of r.attempts) L.push(`- ${a.model}: ${cell(a.reason)}: ${cell(a.message)}`);
      for (const e of r.score.items.priceErrors.slice(0, 15)) L.push(`- Wrong price: ${cell(e.name)}: expected ${e.expected}, got ${e.got ?? 'none'}`);
      if (r.score.items.missed.length) L.push(`- Missed (${r.score.items.missed.length}): ${r.score.items.missed.slice(0, 15).map(cell).join('; ')}`);
      if (r.label.itemsComplete && r.score.items.extra.length) L.push(`- Not in label (${r.score.items.extra.length}): ${r.score.items.extra.slice(0, 15).map(cell).join('; ')}`);
      for (const f of r.score.event?.results.filter(x => !x.ok) ?? []) L.push(`- Event ${f.field}: expected "${cell(f.expected)}", got "${cell(f.got ?? 'none')}"`);
      L.push('');
    }
  }
  return L.join('\n');
}

// ---------------------------------------------------------------------------
// Main

const sleep = t => new Promise(resolve => setTimeout(resolve, t));

function parseArgs(argv) {
  const args = { check: false, agentrouter: false, only: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--check') args.check = true;
    else if (argv[i] === '--agentrouter') args.agentrouter = true;
    else if (argv[i] === '--only') {
      while (argv[i + 1] && !argv[i + 1].startsWith('--')) args.only.push(argv[++i]);
    } else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifest = loadJson(MANIFEST_PATH);
  const labels = loadJson(LABELS_PATH);
  const errors = validateLabels(labels, manifest);
  if (errors.length) {
    console.error(`labels.json has ${errors.length} problem(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exitCode = 1;
    return;
  }

  let selected = labels.images.filter(l => l.include);
  if (args.only.length) {
    const unknown = args.only.filter(f => !labels.images.some(l => l.file === f));
    if (unknown.length) throw new Error(`Not in labels.json: ${unknown.join(', ')}`);
    selected = labels.images.filter(l => args.only.includes(l.file));
  }

  if (args.check) {
    for (const l of selected) {
      const img = await prepareImage(path.join(IMAGES_DIR, l.file));
      console.log(`  ok  ${l.file}  ${img.sourceFormat} ${img.width}x${img.height} -> ${img.bytes} bytes JPEG`);
    }
    const drafts = selected.filter(l => l.status !== 'reviewed').length;
    console.log(`\nLabels valid. ${selected.length} images selected (${drafts} draft), ${labels.images.length - selected.length} excluded.`);
    if (selected.length < PASS_CRITERIA.minImages) {
      console.log(`Note: ${selected.length} images is below the ${PASS_CRITERIA.minImages}-image pass threshold.`);
    }
    return;
  }

  if (args.agentrouter) {
    // Standalone AgentRouter run. No cascade, no report files, so evidence/ is not overwritten.
    if (!process.env.AGENTROUTER_API_KEY) {
      console.error('Not running: AGENTROUTER_API_KEY not set.');
      process.exitCode = 2;
      return;
    }
    console.log(`AgentRouter ${AGENTROUTER_MODEL} at ${AGENTROUTER_BASE_URL}: ${selected.length} image(s)`);
    for (const label of selected) {
      const image = await prepareImage(path.join(IMAGES_DIR, label.file));
      const t0 = performance.now();
      try {
        const { parsed, tokens } = await callAgentRouter(image);
        const s = scoreItems(parsed.items, label);
        console.log(`  ${label.file}: ${elapsed(t0)} ms, type ${parsed.type === label.type ? 'ok' : 'wrong'}, tokens ${tokens ?? 'n/a'}`);
        console.log(`  predicted ${s.predicted} items; found ${s.nameMatched} of ${s.labelled} labelled; ${s.correct} prices correct`);
        for (const e of s.priceErrors) console.log(`    wrong price: ${e.name}: expected ${e.expected}, got ${e.got ?? 'none'}`);
        if (s.missed.length) console.log(`    missed: ${s.missed.join('; ')}`);
        if (s.extra.length) console.log(`    not in label: ${s.extra.join('; ')}`);
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;
        console.log(`  ${label.file}: failed after ${elapsed(t0)} ms (${e.reason}: ${e.message})`);
        process.exitCode = 1;
      }
    }
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    console.error('Not running: GEMINI_API_KEY not set. Use --check to validate without API calls.');
    process.exitCode = 2;
    return;
  }
  const startedAt = new Date().toISOString();
  console.log(`Eval version ${EVAL_VERSION.id}: ${EVAL_VERSION.note}`);
  console.log(`Paperbone vision eval: ${selected.length} images, Gemini ${CONFIG.geminiModel} then ${CONFIG.geminiFallbackModel}`);
  const rows = [];
  let lastStart = 0;
  for (const [n, label] of selected.entries()) {
    const wait = lastStart + CONFIG.minIntervalMs - Date.now();
    if (n > 0 && wait > 0) await sleep(wait);
    lastStart = Date.now();
    const image = await prepareImage(path.join(IMAGES_DIR, label.file));
    const { response, tier, attempts, totalMs } = await runCascade(image);
    const score = scoreImage(label, response);
    rows.push({ file: label.file, label, tier, response, attempts, totalMs, score });
    const it = score.items;
    const summary = label.type === 'event-flyer' ? `${score.event.correct}/${score.event.fields} fields` : `${it.correct}/${it.labelled} items`;
    console.log(`  [${n + 1}/${selected.length}] ${label.file}: ${response?.metadata.model ?? 'no model answered'}, ${totalMs} ms, type ${score.typeCorrect ? 'ok' : 'wrong'}, ${summary}`);
  }

  const result = summarize(rows, labels);
  fs.mkdirSync(path.dirname(REPORT_MD), { recursive: true });
  fs.writeFileSync(REPORT_MD, renderReport(result, rows, startedAt) + '\n');
  fs.writeFileSync(REPORT_JSON, JSON.stringify({
    generated: startedAt,
    evalVersion: EVAL_VERSION,
    config: { ...CONFIG },
    passCriteria: PASS_CRITERIA,
    ...result,
    images: rows.map(({ label, ...r }) => r),
  }, null, 2) + '\n');

  console.log(`\nVerdict: ${result.verdict}`);
  for (const c of result.checks) console.log(`  ${c.pass ? 'pass' : 'FAIL'}  ${c.name}: ${c.value} (needs ${c.threshold})`);
  console.log(`Report saved to ${path.relative(ROOT, REPORT_MD)} and ${path.relative(ROOT, REPORT_JSON)}`);
  process.exitCode = result.verdict === 'PASS' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
}
