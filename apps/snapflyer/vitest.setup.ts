import { vi, afterEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { installStorage, installWebCrypto } from '../../test/browser-globals.js';

// Gate mode keeps check-in tags in sessionStorage and RSVPs in localStorage,
// so tests get real in-memory Storage built from vi.fn() spies: assertable,
// and it actually stores values rather than returning undefined.
installStorage('localStorage');
installStorage('sessionStorage');

// jsdom exposes getRandomValues but not subtle, which the check-in tag path
// needs, so install Node's real WebCrypto.
installWebCrypto(webcrypto as unknown as Crypto);

// Gate mode calls navigator.vibrate, which jsdom does not implement.
if (!('vibrate' in navigator)) {
  Object.defineProperty(navigator, 'vibrate', {
    value: vi.fn(() => true),
    configurable: true,
    writable: true
  });
}

afterEach(() => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  vi.clearAllMocks();
});
