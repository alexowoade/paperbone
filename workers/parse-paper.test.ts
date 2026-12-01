import { describe, it, expect, vi, afterEach } from 'vitest';
import worker, { TIERS, type Env } from './parse-paper.js';

const ENV: Env = { GEMINI_API_KEY: 'key-one', GEMINI_API_KEY_2: 'key-two' };

const GOOD_REPLY = {
  candidates: [{
    content: {
      parts: [{
        text: JSON.stringify({
          type: 'price-list',
          confidence: 0.9,
          currency: 'USD',
          items: [{ name: 'Rice', price: 12.5 }],
          event: null,
        }),
      }],
    },
  }],
};

function photoRequest(): Request {
  const form = new FormData();
  form.append('image', new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), 'photo.jpg');
  return new Request('https://worker.test/', { method: 'POST', body: form });
}

/** Stubs fetch with one reply per call, in order, and records which model and key each call used. */
function stubGemini(...replies: Array<Response | Error>) {
  const calls: Array<{ url: string; model: string; key: string | null }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const model = decodeURIComponent(url.match(/models\/([^:]+):/)?.[1] ?? '');
    calls.push({ url, model, key: new Headers(init?.headers).get('x-goog-api-key') });
    const next = replies.shift();
    if (!next) throw new Error('unexpected extra fetch');
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const ok = () => new Response(JSON.stringify(GOOD_REPLY), { status: 200 });
const status = (code: number) => new Response('{}', { status: code });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('vision cascade', () => {
  it('lists Gemini 3.5 (key 1), Gemini 3.8 (key 1), then Gemini 3.5 (key 2)', () => {
    expect(TIERS).toEqual([
      { model: 'gemini-3.5-flash-lite', keyName: 'GEMINI_API_KEY' },
      { model: 'gemini-3.8-flash', keyName: 'GEMINI_API_KEY' },
      { model: 'gemini-3.5-flash-lite', keyName: 'GEMINI_API_KEY_2' },
    ]);
  });

  it('answers from the primary tier with the first key when it succeeds', async () => {
    const calls = stubGemini(ok());
    const res = await worker.fetch(photoRequest(), ENV);
    expect(res.status).toBe(200);
    expect(calls).toEqual([expect.objectContaining({ model: 'gemini-3.5-flash-lite', key: 'key-one' })]);
    const body = await res.json();
    expect(body.metadata).toMatchObject({ provider: 'gemini', model: 'gemini-3.5-flash-lite' });
    expect(body.items).toEqual([{ name: 'Rice', price: 12.5 }]);
  });

  it('passes flyer times through and keeps only a real IANA time zone', async () => {
    const flyerReply = (timezone: unknown) => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        type: 'event-flyer', confidence: 0.9, currency: null, items: [],
        event: { title: 'Atelier', date: '15 Oct - 14 Dec 2026', startTime: '14H', endTime: '17H', timezone, venue: 'Atelier, Brussels' },
      }) }] } }],
    }));
    stubGemini(flyerReply('Europe/Brussels'));
    const good = await (await worker.fetch(photoRequest(), ENV)).json();
    expect(good.event).toEqual({
      title: 'Atelier', date: '15 Oct - 14 Dec 2026', startTime: '14H', endTime: '17H', timezone: 'Europe/Brussels', venue: 'Atelier, Brussels',
    });

    for (const bad of ['Brussels time', 'Mars/Olympus_Mons', 'CET+1', 42]) {
      vi.unstubAllGlobals();
      stubGemini(flyerReply(bad));
      const body = await (await worker.fetch(photoRequest(), ENV)).json();
      expect(body.event.timezone, String(bad)).toBeNull();
    }
  });

  it('falls back to Gemini 3.5 on the second key when both first-key tiers fail', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const calls = stubGemini(status(429), status(500), ok());
    const res = await worker.fetch(photoRequest(), ENV);
    expect(res.status).toBe(200);
    expect(calls.map(c => [c.model, c.key])).toEqual([
      ['gemini-3.5-flash-lite', 'key-one'],
      ['gemini-3.8-flash', 'key-one'],
      ['gemini-3.5-flash-lite', 'key-two'],
    ]);
    expect(calls.every(c => c.url.startsWith('https://generativelanguage.googleapis.com/'))).toBe(true);
  });

  it('treats a non-JSON reply and a network error as failures and moves on', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const notJson = { candidates: [{ content: { parts: [{ text: 'sorry, cannot read this' }] } }] };
    const calls = stubGemini(new Response(JSON.stringify(notJson)), new TypeError('network down'), ok());
    const res = await worker.fetch(photoRequest(), ENV);
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(3);
  });

  it('returns 503 for Tap-to-Fix when all three tiers fail', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    stubGemini(status(429), status(404), status(429));
    const res = await worker.fetch(photoRequest(), ENV);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/Tap-to-Fix/);
    // Each failover is logged with the model and the secret name, never the key itself.
    const lines = log.mock.calls.map(c => String(c[0]));
    expect(lines).toEqual([
      'Gemini gemini-3.5-flash-lite (GEMINI_API_KEY) failed: Gemini API error: 429',
      'Gemini gemini-3.8-flash (GEMINI_API_KEY) failed: Gemini API error: 404',
      'Gemini gemini-3.5-flash-lite (GEMINI_API_KEY_2) failed: Gemini API error: 429',
    ]);
    expect(lines.join('\n')).not.toMatch(/key-one|key-two/);
  });

  it('skips the second-key tier when GEMINI_API_KEY_2 is not set', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const calls = stubGemini(status(429), status(429));
    const res = await worker.fetch(photoRequest(), { GEMINI_API_KEY: 'key-one' });
    expect(res.status).toBe(503);
    expect(calls).toHaveLength(2);
  });

  it('uses the second key alone when GEMINI_API_KEY is not set', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const calls = stubGemini(ok());
    const res = await worker.fetch(photoRequest(), { GEMINI_API_KEY_2: 'key-two' });
    expect(res.status).toBe(200);
    expect(calls).toEqual([expect.objectContaining({ model: 'gemini-3.5-flash-lite', key: 'key-two' })]);
  });
});

describe('prescription mode (kind=prescription)', () => {
  const rxReply = (body: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] }));
  function rxRequest(kind: string | null = 'prescription', origin?: string): Request {
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), 'rx.jpg');
    if (kind !== null) form.append('kind', kind);
    return new Request('https://worker.test/', { method: 'POST', body: form, headers: origin ? { Origin: origin } : {} });
  }
  let prompts: string[];
  function stubWithPrompt(...replies: Response[]) {
    prompts = [];
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      prompts.push(JSON.parse(String(init!.body)).contents[0].parts[0].text);
      const next = replies.shift();
      if (!next) throw new Error('unexpected extra fetch');
      return next;
    }));
  }

  it('sends the prescription prompt and returns the medicines as printed', async () => {
    stubWithPrompt(rxReply({
      type: 'prescription', confidence: 0.92,
      medications: [
        { name: ' Amoxicillin ', strength: '500 mg', dose: '1 capsule', frequency: 'TDS', instructions: 'after food', duration: '7 days' },
        { name: 'Paracetamol', strength: '500 mg', dose: '2 tablets', frequency: 'every 6 hours when required', instructions: '', duration: null },
        { strength: '10 mg' },
      ],
    }));
    const res = await worker.fetch(rxRequest(), ENV);
    expect(res.status).toBe(200);
    expect(prompts[0]).toContain('transcribing a photo of a printed medical prescription');
    expect(prompts[0]).toContain('Do not return the names, addresses, dates of birth or ID numbers of the patient or the prescriber.');
    const body = await res.json();
    expect(body.type).toBe('prescription');
    expect(body.medications).toEqual([
      { name: 'Amoxicillin', strength: '500 mg', dose: '1 capsule', frequency: 'TDS', instructions: 'after food', duration: '7 days' },
      { name: 'Paracetamol', strength: '500 mg', dose: '2 tablets', frequency: 'every 6 hours when required', instructions: null, duration: null },
    ]);
    expect(body.metadata).toMatchObject({ provider: 'gemini', model: 'gemini-3.5-flash-lite' });
    expect(body).not.toHaveProperty('items');
  });

  it('fails over when a tier answers in the price-list shape, and keeps the paper prompt by default', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    stubWithPrompt(ok(), rxReply({ type: 'prescription', confidence: 0.8, medications: [] }));
    const res = await worker.fetch(rxRequest(), ENV);
    expect((await res.json()).medications).toEqual([]);
    expect(prompts).toHaveLength(2);

    stubWithPrompt(ok());
    await worker.fetch(rxRequest(null), ENV);
    expect(prompts[0]).toContain('price list, menu, receipt or event flyer');
  });

  it('rejects an unknown kind', async () => {
    const res = await worker.fetch(rxRequest('xray'), ENV);
    expect(res.status).toBe(400);
  });

  it('allows the SnapDose studio and dev server origins, and still refuses other sites', async () => {
    stubWithPrompt(rxReply({ type: 'prescription', confidence: 0.9, medications: [] }), rxReply({ type: 'prescription', confidence: 0.9, medications: [] }));
    const studio = await worker.fetch(rxRequest('prescription', 'https://snapdose-studio.pages.dev'), ENV);
    expect(studio.status).toBe(200);
    expect(studio.headers.get('Access-Control-Allow-Origin')).toBe('https://snapdose-studio.pages.dev');
    const local = await worker.fetch(rxRequest('prescription', 'http://localhost:3003'), ENV);
    expect(local.status).toBe(200);
    expect(local.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:3003');
    // The viewer only shows a shared schedule; it has no reason to spend vision quota.
    expect((await worker.fetch(rxRequest('prescription', 'https://snapdose-view.pages.dev'), ENV)).status).toBe(403);
    expect((await worker.fetch(rxRequest('prescription', 'http://localhost:9999'), ENV)).status).toBe(403);
    expect((await worker.fetch(rxRequest('prescription', 'https://example.com'), ENV)).status).toBe(403);
  });
});