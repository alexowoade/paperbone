/**
 * Vision router client: sends one photo to the Paperbone worker (workers/parse-paper.ts)
 * and returns its checked JSON reply.
 *
 * The same file lives in apps/snapshop and apps/snapflyer; keep the two in sync.
 */

export const VISION_ENDPOINT = 'https://paperbone-parse-paper.alexowoade.workers.dev';

/** Longest image edge sent to the worker, the same as scripts/eval-vision.mjs. */
const MAX_EDGE_PX = 2000;
/** Upload budget for mobile networks (invariants: images under 400KB). */
const MAX_UPLOAD_BYTES = 400 * 1024;
/** The worker may try three Gemini tiers in turn before it answers. */
const REQUEST_TIMEOUT_MS = 120_000;

export interface VisionItem {
  name: string;
  price: number | null;
}

export interface VisionEvent {
  title: string | null;
  /** Date or date range as printed, e.g. "15 Oct - 14 Dec 2026". */
  date: string | null;
  /** Start and end time as printed, e.g. "14H", "7pm". */
  startTime: string | null;
  endTime: string | null;
  /** IANA time zone of the venue, e.g. "Europe/Brussels". */
  timezone: string | null;
  venue: string | null;
}

export interface VisionResponse {
  type: 'price-list' | 'event-flyer';
  confidence: number;
  currency: string | null;
  items: VisionItem[];
  event: VisionEvent | null;
  metadata: { timestamp: number; provider: string; model: string };
}

/** A failure the UI can show as is. */
export class VisionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VisionError';
  }
}

/** Re-encode the photo as a JPEG that fits the edge and byte budgets, then ask the worker to read it. */
export async function readPhoto(file: File): Promise<VisionResponse> {
  const image = await prepareImage(file);

  const form = new FormData();
  form.append('image', image, 'photo.jpg');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(VISION_ENDPOINT, { method: 'POST', body: form, signal: controller.signal });
  } catch (error) {
    throw new VisionError(
      controller.signal.aborted
        ? 'The vision service took too long to answer.'
        : 'Could not reach the vision service. Check your connection.',
    );
  } finally {
    clearTimeout(timer);
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Handled below: a non-JSON body is treated as an error.
  }
  if (!response.ok) {
    const message = body && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : `Vision service error (${response.status}).`;
    throw new VisionError(message);
  }
  const parsed = parseVisionResponse(body);
  if (!parsed) throw new VisionError('The vision service sent a reply this app could not read.');
  return parsed;
}

/** Checks the worker's reply against the response shape; null when it does not match. */
export function parseVisionResponse(body: unknown): VisionResponse | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  if (o.type !== 'price-list' && o.type !== 'event-flyer') return null;
  if (typeof o.confidence !== 'number' || !Number.isFinite(o.confidence)) return null;
  if (!Array.isArray(o.items)) return null;

  const items: VisionItem[] = o.items
    .filter((i): i is { name: string; price?: unknown } =>
      Boolean(i) && typeof i === 'object' && typeof (i as { name?: unknown }).name === 'string')
    .map(i => ({
      name: i.name.trim(),
      price: typeof i.price === 'number' && Number.isFinite(i.price) && i.price >= 0 ? i.price : null,
    }))
    .filter(i => i.name.length > 0);

  const ev = o.event && typeof o.event === 'object' ? (o.event as Record<string, unknown>) : null;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  // Only a time zone this browser knows; anything else is dropped rather than guessed.
  const zone = (v: unknown) => {
    const z = text(v);
    if (!z) return null;
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: z }).resolvedOptions().timeZone;
    } catch {
      return null;
    }
  };
  const meta = o.metadata && typeof o.metadata === 'object' ? (o.metadata as Record<string, unknown>) : {};

  return {
    type: o.type,
    confidence: Math.min(1, Math.max(0, o.confidence)),
    currency: typeof o.currency === 'string' && /^[A-Za-z]{3}$/.test(o.currency) ? o.currency.toUpperCase() : null,
    items,
    event: ev
      ? {
          title: text(ev.title),
          date: text(ev.date),
          startTime: text(ev.startTime),
          endTime: text(ev.endTime),
          timezone: zone(ev.timezone),
          venue: text(ev.venue),
        }
      : null,
    metadata: {
      timestamp: typeof meta.timestamp === 'number' ? meta.timestamp : Date.now(),
      provider: typeof meta.provider === 'string' ? meta.provider : 'unknown',
      model: typeof meta.model === 'string' ? meta.model : 'unknown',
    },
  };
}

/**
 * Decode the photo, fit it inside MAX_EDGE_PX on a white background and encode as JPEG,
 * lowering quality and then size until it is under MAX_UPLOAD_BYTES.
 */
async function prepareImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new VisionError('This file could not be opened as an image.');
  }

  try {
    let edge = Math.min(MAX_EDGE_PX, Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 4; attempt++) {
      const scale = edge / Math.max(bitmap.width, bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new VisionError('This browser cannot prepare the photo for upload.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.85, 0.7, 0.55]) {
        const blob = await canvasToJpeg(canvas, quality);
        if (blob.size <= MAX_UPLOAD_BYTES) return blob;
      }
      edge = Math.round(edge * 0.75);
    }
    throw new VisionError('The photo is too detailed to send. Try a closer, simpler shot.');
  } finally {
    bitmap.close();
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new VisionError('This browser cannot prepare the photo for upload.'))),
      'image/jpeg',
      quality,
    );
  });
}
