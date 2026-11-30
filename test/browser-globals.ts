/**
 * Shared browser globals for the test environments.
 *
 * jsdom does not provide Web Storage under every Node version (Node 26 ships
 * its own experimental `localStorage` that is inert without
 * --localstorage-file, and it shadows jsdom's), and jsdom never provides
 * crypto.subtle. Rather than depend on which implementation wins, the test
 * setups install known-good ones here.
 */

import { vi } from 'vitest';

/**
 * Build an in-memory Storage whose methods are vi.fn() spies.
 *
 * Spies keep call assertions available; the backing Map keeps the behaviour
 * real, so code under test can round-trip values.
 */
export function createMemoryStorage(): Storage {
  const data = new Map<string, string>();

  return {
    get length() {
      return data.size;
    },
    key: vi.fn((index: number) => Array.from(data.keys())[index] ?? null),
    getItem: vi.fn((key: string) => (data.has(key) ? data.get(key)! : null)),
    setItem: vi.fn((key: string, value: string) => {
      data.set(String(key), String(value));
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(String(key));
    }),
    clear: vi.fn(() => {
      data.clear();
    })
  } as Storage;
}

/** Install a fresh memory Storage on globalThis (and window, if distinct). */
export function installStorage(name: 'localStorage' | 'sessionStorage'): Storage {
  const storage = createMemoryStorage();
  defineGlobal(name, storage);
  return storage;
}

/** Install a WebCrypto implementation when the environment lacks subtle. */
export function installWebCrypto(implementation: Crypto): void {
  if (globalThis.crypto?.subtle) return;
  defineGlobal('crypto', implementation);
}

/**
 * Define a global, tolerating hosts where the existing property is a
 * non-configurable getter.
 */
function defineGlobal(name: string, value: unknown): void {
  const targets: object[] = [globalThis];
  if (typeof window !== 'undefined' && (window as unknown) !== globalThis) {
    targets.push(window);
  }

  for (const target of targets) {
    try {
      Object.defineProperty(target, name, {
        value,
        configurable: true,
        writable: true
      });
    } catch {
      // Fall back to plain assignment if the property resists redefinition
      try {
        (target as Record<string, unknown>)[name] = value;
      } catch {
        // Nothing more to try; the setup's own assertions will surface it
      }
    }
  }
}
