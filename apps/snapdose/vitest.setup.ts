import { vi, afterEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { installStorage, installWebCrypto } from '../../test/browser-globals.js';

// Zero-backend code reads and writes localStorage, so tests get a real
// in-memory Storage built from vi.fn() spies: assertable, and it actually
// stores values rather than returning undefined.
installStorage('localStorage');

// jsdom exposes getRandomValues but not subtle, which the HMAC price-lock
// path needs, so install Node's real WebCrypto.
installWebCrypto(webcrypto as unknown as Crypto);

afterEach(() => {
  globalThis.localStorage.clear();
  vi.clearAllMocks();
});
