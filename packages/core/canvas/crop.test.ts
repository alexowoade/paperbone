/**
 * Image Loading Tests
 *
 * loadImage feeds cropping, strip splitting and colour extraction, so a load
 * that never settles stalls all three. jsdom never fires load or error for
 * images, so a fake decoder stands in: it settles each image the way a
 * browser would, based on the URL it is given.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { loadImage, cropRegion, cropMultiple } from './crop.js';
import { splitIntoStrips } from './slice.js';
import { extractDominantColors } from '../theme/extract.js';

const GOOD = 'data:image/png;base64,good';        // decodes to 40x160
const BAD = 'data:image/jpeg;base64,bm90IGFuIGltYWdl'; // "not an image"
const NO_SIZE = 'data:image/svg+xml,nosize';       // loads, no intrinsic size

/** Fail a test that waits longer than this, rather than at vitest's 5s. */
const HANG_LIMIT_MS = 1000;

function settleWithin<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`still pending after ${HANG_LIMIT_MS} ms`)), HANG_LIMIT_MS)
    )
  ]);
}

function setState(img: HTMLImageElement, state: { complete: boolean; width: number; height: number }) {
  for (const [key, value] of [
    ['complete', state.complete],
    ['naturalWidth', state.width],
    ['naturalHeight', state.height],
    ['width', state.width],
    ['height', state.height]
  ] as const) {
    Object.defineProperty(img, key, { value, configurable: true });
  }
}

const srcDescriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
const getContextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!;
const toBlobDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob')!;
const toDataURLDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toDataURL')!;

let drawImage: ReturnType<typeof vi.fn>;

beforeEach(() => {
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    get(this: HTMLImageElement & { _fakeSrc?: string }) {
      return this._fakeSrc ?? '';
    },
    set(this: HTMLImageElement & { _fakeSrc?: string }, value: string) {
      this._fakeSrc = value;
      setState(this, { complete: false, width: 0, height: 0 });

      setTimeout(() => {
        if (value === GOOD) {
          setState(this, { complete: true, width: 40, height: 160 });
          this.dispatchEvent(new Event('load'));
        } else if (value === NO_SIZE) {
          setState(this, { complete: true, width: 0, height: 0 });
          this.dispatchEvent(new Event('load'));
        } else {
          setState(this, { complete: true, width: 0, height: 0 });
          this.dispatchEvent(new Event('error'));
        }
      }, 5);
    }
  });

  // A minimal 2D context so cropping reaches the image instead of failing on
  // jsdom's missing canvas support
  drawImage = vi.fn();
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ({
      drawImage,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) })
    })
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value(cb: (b: Blob | null) => void, type?: string) {
      setTimeout(() => cb(new Blob(['jpeg'], { type })), 0);
    }
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
    configurable: true,
    value: () => GOOD
  });
});

afterEach(() => {
  Object.defineProperty(HTMLImageElement.prototype, 'src', srcDescriptor);
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', getContextDescriptor);
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', toBlobDescriptor);
  Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', toDataURLDescriptor);
});

/** An element whose load is already over, good or bad, before we see it. */
async function finishedImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  const done = new Promise(r => {
    img.addEventListener('load', r);
    img.addEventListener('error', r);
  });
  img.src = src;
  await done;
  return img;
}

describe('loadImage', () => {
  it('resolves a URL that decodes', async () => {
    const img = await settleWithin(loadImage(GOOD));
    expect(img.naturalWidth).toBe(40);
    expect(img.naturalHeight).toBe(160);
  });

  it('rejects a URL that fails to decode instead of hanging', async () => {
    await expect(settleWithin(loadImage(BAD))).rejects.toThrow(/could not be fetched or decoded/);
  });

  it('rejects an empty source without touching the network', async () => {
    await expect(settleWithin(loadImage(''))).rejects.toThrow(/empty source/);
    await expect(settleWithin(loadImage('   '))).rejects.toThrow(/empty source/);
  });

  it('rejects an image that loads but has no pixels', async () => {
    await expect(settleWithin(loadImage(NO_SIZE))).rejects.toThrow(/no pixels/);
  });

  it('waits for an element that is still loading', async () => {
    const img = new Image();
    img.src = GOOD;
    await expect(settleWithin(loadImage(img))).resolves.toBe(img);
  });

  it('rejects an element that is still loading and then fails', async () => {
    const img = new Image();
    img.src = BAD;
    await expect(settleWithin(loadImage(img))).rejects.toThrow(/could not be fetched or decoded/);
  });

  it('resolves an element that already loaded without waiting for events', async () => {
    const img = await finishedImage(GOOD);
    await expect(settleWithin(loadImage(img))).resolves.toBe(img);
  });

  it('rejects an element that already failed, which will never fire again', async () => {
    // The hang this fix exists for: a broken element reports complete and
    // stays silent, so waiting for an event waited forever
    const img = await finishedImage(BAD);
    await expect(settleWithin(loadImage(img))).rejects.toThrow(/no pixels/);
  });

  it('rejects an element with no source at all', async () => {
    await expect(settleWithin(loadImage(new Image()))).rejects.toThrow(/no pixels/);
  });

  it("leaves the caller's own onload and onerror handlers in place", async () => {
    const img = new Image();
    const onload = vi.fn();
    const onerror = vi.fn();
    img.onload = onload;
    img.onerror = onerror;
    img.src = GOOD;

    await settleWithin(loadImage(img));

    expect(img.onload).toBe(onload);
    expect(img.onerror).toBe(onerror);
    expect(onload).toHaveBeenCalledTimes(1);
  });

  it('loads a canvas through its pixels', async () => {
    const img = await settleWithin(loadImage(document.createElement('canvas')));
    expect(img.naturalWidth).toBe(40);
  });

  it('rejects a canvas that cannot be read back', async () => {
    const tainted = document.createElement('canvas');
    Object.defineProperty(tainted, 'toDataURL', {
      value: () => {
        throw new DOMException('Tainted canvases may not be exported.', 'SecurityError');
      }
    });
    await expect(settleWithin(loadImage(tainted))).rejects.toThrow(/Failed to read canvas pixels \(SecurityError\)/);
  });

  it('does not echo the source in its error message', async () => {
    const secret = 'data:image/png;base64,bad#k=c2VjcmV0';
    const error = await settleWithin(loadImage(secret)).catch(e => e as Error);
    expect(error.message).not.toContain('c2VjcmV0');
  });
});

describe('callers fail cleanly on a bad file', () => {
  const box = { ymin: 0, xmin: 0, ymax: 0.5, xmax: 1 };

  it('cropRegion crops a good image', async () => {
    const blob = await settleWithin(cropRegion(GOOD, box));
    expect(blob.type).toBe('image/jpeg');
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 40, 80, 0, 0, 40, 80);
  });

  it('cropRegion rejects a bad file', async () => {
    await expect(settleWithin(cropRegion(BAD, box))).rejects.toThrow(/Failed to load image/);
  });

  it('cropMultiple rejects a bad file', async () => {
    await expect(settleWithin(cropMultiple(BAD, [box, box]))).rejects.toThrow(/Failed to load image/);
  });

  it('splitIntoStrips splits a good tall image', async () => {
    // 40x160 is 4:1, which needs two strips under the 2.2:1 limit
    const strips = await settleWithin(splitIntoStrips(GOOD));
    expect(strips).toHaveLength(2);
  });

  it('splitIntoStrips rejects a bad file', async () => {
    await expect(settleWithin(splitIntoStrips(BAD))).rejects.toThrow(/Failed to load image/);
  });

  it('splitIntoStrips rejects an element that already failed', async () => {
    const img = await finishedImage(BAD);
    await expect(settleWithin(splitIntoStrips(img))).rejects.toThrow(/Failed to load image/);
  });

  it('extractDominantColors rejects a bad file and an already-failed element', async () => {
    await expect(settleWithin(extractDominantColors(BAD))).rejects.toThrow(/Failed to load image/);
    const img = await finishedImage(BAD);
    await expect(settleWithin(extractDominantColors(img))).rejects.toThrow(/Failed to load image/);
  });
});
