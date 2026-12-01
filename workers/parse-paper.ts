/**
 * Paperbone Vision Router Worker
 *
 * Cloudflare Worker for Gemini-primary vision cascade with automatic failover.
 *
 * Tier 1: Gemini API, gemini-3.5-flash-lite, GEMINI_API_KEY
 * Tier 2: Gemini API, gemini-3.8-flash, GEMINI_API_KEY
 * Tier 3: Gemini API, gemini-3.5-flash-lite, GEMINI_API_KEY_2 (a separate key with its own quota)
 * Tier 4: Local manual Tap-to-Fix (this worker returns 503)
 *
 * The prompt and response shape match scripts/eval-vision.mjs (eval version event-times-v1):
 * item names and prices for price lists, menus and receipts; title, date, start and end time,
 * time zone and venue for flyers.
 * Keep the two in sync so the eval measures what this worker returns.
 */

export interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_2?: string;
}

const GEMINI_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';

/** One Gemini call in the cascade: which model, and which secret holds its key. */
interface GeminiTier {
  model: string;
  keyName: 'GEMINI_API_KEY' | 'GEMINI_API_KEY_2';
}

/** Tried in order; the first valid reply wins. When all fail the worker returns 503 (Tap-to-Fix). */
export const TIERS: readonly GeminiTier[] = [
  { model: GEMINI_PRIMARY_MODEL, keyName: 'GEMINI_API_KEY' },
  { model: GEMINI_FALLBACK_MODEL, keyName: 'GEMINI_API_KEY' },
  { model: GEMINI_PRIMARY_MODEL, keyName: 'GEMINI_API_KEY_2' },
];

const TYPES = ['price-list', 'event-flyer'] as const;
type PaperType = (typeof TYPES)[number];

export interface VisionItem {
  name: string;
  /** Major currency units, or null when the model gave no unambiguous number. */
  price: number | null;
}

export interface VisionEvent {
  title: string | null;
  /** Date or date range as printed, e.g. "15 Oct - 14 Dec 2026". */
  date: string | null;
  /** Start and end time as printed, e.g. "14H", "7pm". */
  startTime: string | null;
  endTime: string | null;
  /** IANA time zone of the venue, e.g. "Europe/Brussels"; null when unknown or not a real zone. */
  timezone: string | null;
  venue: string | null;
}

export interface VisionResponse {
  type: PaperType;
  confidence: number;
  currency: string | null;
  items: VisionItem[];
  event: VisionEvent | null;
  metadata: { timestamp: number; provider: 'gemini'; model: string };
}

type Parsed = Omit<VisionResponse, 'metadata'>;
type Metadata = VisionResponse['metadata'];
type TierResult<T> = { success: true; data: T & { metadata: Metadata } } | { success: false };

/** One medicine as printed on a prescription. Every field is the printed text, or null when unreadable. */
export interface PrescriptionMedication {
  name: string;
  /** e.g. "500 mg" */
  strength: string | null;
  /** Amount per dose, e.g. "1 capsule", "2 tablets", "5 ml". */
  dose: string | null;
  /** How often, as printed, e.g. "TDS", "three times a day", "every 6 hours when required". */
  frequency: string | null;
  /** Other directions, e.g. "after food", "before breakfast". */
  instructions: string | null;
  /** e.g. "7 days", "x 2 weeks". */
  duration: string | null;
}

export interface PrescriptionResponse {
  type: 'prescription';
  confidence: number;
  medications: PrescriptionMedication[];
  metadata: Metadata;
}

/** What the caller asked the worker to read: a price list or flyer (default), or a prescription. */
type Kind = 'paper' | 'prescription';

// Same text as PROMPT in scripts/eval-vision.mjs.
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

// Used by SnapDose (kind=prescription). Not covered by scripts/eval-vision.mjs yet.
const PRESCRIPTION_PROMPT = `You are transcribing a photo of a printed medical prescription.
Return only a JSON object with exactly these keys:
{
  "type": "prescription",
  "confidence": number from 0 to 1, how sure you are that every medicine and dose is read correctly,
  "medications": [{"name": medicine name as printed, without the strength or form, e.g. "Amoxicillin", "strength": strength as printed, e.g. "500 mg", or null, "dose": amount per dose as printed, e.g. "1 capsule", or null, "frequency": how often as printed, e.g. "TDS" or "every 6 hours when required", or null, "instructions": other directions as printed, e.g. "after food", or null, "duration": duration as printed, e.g. "7 days", or null}]
}
Copy the text exactly as printed. Do not expand abbreviations, change doses, or add medicines that are not printed.
If the prescription says "when required", "as needed", "PRN" or similar, include those words in frequency.
Use null for anything you cannot read clearly. Do not guess.
Do not return the names, addresses, dates of birth or ID numbers of the patient or the prescriber.
If the photo is not a prescription, return "medications": [].`;
/**
 * Browser origins allowed to call this worker: the studio and viewer Pages sites of SnapShop and SnapFlyer,
 * the SnapDose studio, and the SnapDose local dev server.
 * Requests without an Origin header (curl, scripts/eval-vision.mjs) are not browser calls and pass.
 */
export const ALLOWED_ORIGINS: readonly string[] = [
  'https://snapshop-studio.pages.dev',
  'https://snapshop-view.pages.dev',
  'https://snapflyer-studio.pages.dev',
  'https://snapflyer-view.pages.dev',
  'https://snapdose-studio.pages.dev',
  // The SnapDose local dev server (apps/snapdose, port 3003). The SnapDose viewer never calls the worker.
  'http://localhost:3003',
  'http://127.0.0.1:3003',
];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    if (origin !== null && !ALLOWED_ORIGINS.includes(origin)) {
      // CORS alone would still run the request and spend vision quota; refuse other sites outright.
      return new Response('Origin not allowed', { status: 403, headers: { Vary: 'Origin' } });
    }
    const response = await route(request, env);
    return withCors(response, origin);
  },
};

async function route(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
      },
    });
  }
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST, OPTIONS' } });
  }
  return parsePaper(request, env);
}

/** Adds CORS headers for an allowed origin; every response varies by Origin. */
function withCors(response: Response, origin: string | null): Response {
  const headers = new Headers(response.headers);
  headers.append('Vary', 'Origin');
  if (origin !== null) headers.set('Access-Control-Allow-Origin', origin);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function parsePaper(request: Request, env: Env): Promise<Response> {
  try {
    const formData = await request.formData();
    const image = formData.get('image');
    if (!image || typeof image === 'string') {
      return jsonError(400, 'Missing image field');
    }
    const kind = parseKind(formData.get('kind'));
    if (kind === undefined) {
      return jsonError(400, 'kind must be "paper" or "prescription"');
    }
    const stripCount = parseStripCount(formData.get('strips'));
    if (stripCount === undefined) {
      return jsonError(400, 'strips must be a JSON array');
    }

    const base64 = await imageToBase64(image);
    const mimeType = image.type || 'image/jpeg';

    for (const tier of TIERS) {
      const result = kind === 'prescription'
        ? await tryGemini(base64, mimeType, PRESCRIPTION_PROMPT, env, tier, parsePrescriptionJson)
        : await tryGemini(base64, mimeType, buildPrompt(stripCount), env, tier, parseModelJson);
      if (result.success) return jsonSuccess(result.data);
    }

    return jsonError(503, 'All vision providers unavailable. Use local Tap-to-Fix.');
  } catch (error) {
    console.error('Vision router error:', error);
    return jsonError(500, 'Internal server error');
  }
}

/** The optional `kind` field: "paper" when absent, undefined when it is anything else unknown. */
function parseKind(value: FormDataEntryValue | null): Kind | undefined {
  if (value === null || value === 'paper') return 'paper';
  return value === 'prescription' ? 'prescription' : undefined;
}

/** Number of strips from the optional `strips` JSON array; 0 when absent, undefined when malformed. */
function parseStripCount(value: FormDataEntryValue | null): number | undefined {
  if (value === null) return 0;
  if (typeof value !== 'string') return undefined;
  try {
    const strips: unknown = JSON.parse(value);
    return Array.isArray(strips) ? strips.length : undefined;
  } catch {
    return undefined;
  }
}

function buildPrompt(stripCount: number): string {
  if (stripCount > 1) {
    return `This photo shows one tall sheet split into ${stripCount} overlapping strips. List each item only once.\n${PROMPT}`;
  }
  return PROMPT;
}

/**
 * Try a Gemini vision model. Fails on a missing key, any non-2xx response, a network error,
 * or a reply that is not valid JSON in the expected shape.
 */
async function tryGemini<T>(
  base64: string,
  mimeType: string,
  prompt: string,
  env: Env,
  tier: GeminiTier,
  parse: (content: unknown) => T | null,
): Promise<TierResult<T>> {
  const { model, keyName } = tier;
  try {
    const apiKey = env[keyName];
    if (!apiKey) throw new Error(`${keyName} not set`);

    // The key goes in a header, not the URL, so it stays out of request logs.
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64 } }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      },
    );
    if (!response.ok) throw new Error(`Gemini API error: ${response.status}`);

    const data = (await response.json()) as GeminiReply;
    // Skip thinking parts; only the answer text is JSON.
    const content = (data.candidates?.[0]?.content?.parts ?? [])
      .filter(p => !p.thought && typeof p.text === 'string')
      .map(p => p.text)
      .join('');
    const parsed = parse(content);
    if (!parsed) throw new Error('returned invalid JSON');

    return { success: true, data: { ...parsed, metadata: { timestamp: Date.now(), provider: 'gemini', model } } };
  } catch (error) {
    console.log(`Gemini ${model} (${keyName}) failed: ${errorMessage(error)}`);
    return { success: false };
  }
}

interface GeminiReply {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
}

/**
 * Strips reasoning tags and code fences from a model reply and parses it as a JSON object.
 */
function modelObject(content: unknown): Record<string, unknown> | null {
  if (typeof content !== 'string' || !content.trim()) return null;
  const cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .trim()
    .replace(/^```(?:json)?\s*/, '')
    .replace(/\s*```$/, '');
  try {
    const obj: unknown = JSON.parse(cleaned);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? (obj as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Checks a prescription reply. Medicines without a name are dropped; every other field is the
 * printed text or null. Returns null when the reply is not in the prescription shape.
 */
export function parsePrescriptionJson(content: unknown): Omit<PrescriptionResponse, 'metadata'> | null {
  const o = modelObject(content);
  if (!o || o.type !== 'prescription') return null;
  const confidence = Number(o.confidence);
  if (o.confidence === null || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) return null;
  const meds = o.medications ?? [];
  if (!Array.isArray(meds)) return null;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);
  return {
    type: 'prescription',
    confidence,
    medications: meds
      .filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === 'object' && text((m as Record<string, unknown>).name) !== null)
      .slice(0, 30)
      .map(m => ({
        name: text(m.name)!,
        strength: text(m.strength),
        dose: text(m.dose),
        frequency: text(m.frequency),
        instructions: text(m.instructions),
        duration: text(m.duration),
      })),
  };
}

/**
 * Parses the model's reply and checks it against the response shape, using the same rules as
 * parseModelJson and normalizeResponse in scripts/eval-vision.mjs. Returns null when invalid.
 */
export function parseModelJson(content: unknown): Parsed | null {
  const o = modelObject(content);
  if (!o) return null;

  if (!TYPES.includes(o.type as PaperType)) return null;
  const confidence = Number(o.confidence);
  if (o.confidence === null || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) return null;
  const items = o.items ?? [];
  if (!Array.isArray(items)) return null;

  const ev = o.event && typeof o.event === 'object' ? (o.event as Record<string, unknown>) : null;
  return {
    type: o.type as PaperType,
    confidence,
    currency: typeof o.currency === 'string' && o.currency.trim() ? o.currency.trim().toUpperCase() : null,
    items: items
      .filter((i): i is { name: string; price?: unknown } => Boolean(i) && typeof i.name === 'string')
      .map(i => ({ name: i.name, price: toPrice(i.price) })),
    event: ev
      ? {
          title: optionalString(ev.title),
          date: optionalString(ev.date),
          startTime: optionalString(ev.startTime),
          endTime: optionalString(ev.endTime),
          timezone: ianaZone(ev.timezone),
          venue: optionalString(ev.venue),
        }
      : null,
  };
}

/**
 * The prompt asks for numbers. Accept only unambiguous strings such as "3.50" or "1,200";
 * anything like "2,50" is treated as missing rather than guessed.
 */
function toPrice(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const s = value.replace(/[^\d.,]/g, '');
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''));
  return null;
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

/** The model's time zone when it is a real IANA zone (checked with Intl), otherwise null. */
function ianaZone(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(value.trim())) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function imageToBase64(image: Blob): Promise<string> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), { status, headers: { 'Content-Type': 'application/json' } });
}

function jsonSuccess(data: object): Response {
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
}
