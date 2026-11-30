import { expect, afterEach } from 'vitest';
import { cleanup } from '@testing-library/dom';

// Clean up DOM after each test
afterEach(() => {
  cleanup();
});

// Mock window.crypto if not available
if (!window.crypto) {
  window.crypto = {
    getRandomValues: function<T extends Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array | Int32Array | BigUint64Array | BigInt64Array>(array: T): T {
      for (let i = 0; i < array.length; i++) {
        array[i] = Math.floor(Math.random() * 256);
      }
      return array;
    },
    subtle: {
      importKey: async () => ({} as CryptoKey),
      exportKey: async () => new ArrayBuffer(0),
      generateKey: async () => ({ privateKey: {} as CryptoKey, publicKey: {} as CryptoKey }),
      sign: async () => new ArrayBuffer(0),
      verify: async () => true,
      digest: async () => new ArrayBuffer(0)
    }
  } as Crypto;
}
