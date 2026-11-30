import { afterEach } from 'vitest';
import { webcrypto } from 'node:crypto';

// Reset the document between tests. @testing-library/dom has no `cleanup`
// export (that belongs to the framework-specific packages), so do it directly.
afterEach(() => {
  document.body.innerHTML = '';
});

// jsdom ships window.crypto.getRandomValues but not subtle, so the real
// WebCrypto implementation from Node is installed instead of a stub. The HMAC
// module needs a working subtle.sign to produce correct tags.
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', {
    value: webcrypto,
    configurable: true,
    writable: true
  });
}
