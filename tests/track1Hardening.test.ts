import { describe, expect, it, afterEach } from 'vitest';
import {
  clearAllStoredBrowserApiKeys,
  getApiKeyStorageMode,
  getStoredBrowserApiKey,
  setApiKeyStorageMode,
  setStoredBrowserApiKey,
} from '../utils/apiKeyStorage';
import { ensureFileSaver, ensureJsZip } from '../utils/externalScripts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Track 1 hardening: apiKeyStorage & offline export helpers', () => {
  const prevLocal = (globalThis as { localStorage?: unknown }).localStorage;
  const prevSession = (globalThis as { sessionStorage?: unknown }).sessionStorage;
  const prevWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: prevLocal, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: prevSession, configurable: true });
    Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
  });

  it('migrates browser auxiliary API keys between local and session storage and clears both', () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: ss, configurable: true });

    expect(getApiKeyStorageMode()).toBe('local');
    setStoredBrowserApiKey('free', 'test-free-key');
    setStoredBrowserApiKey('paid', 'test-paid-key');
    expect(ls.getItem('freeApiKey')).toBe('test-free-key');
    expect(ss.getItem('freeApiKey')).toBeNull();
    expect(getStoredBrowserApiKey('free')).toBe('test-free-key');

    setApiKeyStorageMode('session');
    expect(getApiKeyStorageMode()).toBe('session');
    expect(ss.getItem('freeApiKey')).toBe('test-free-key');
    expect(ss.getItem('paidApiKey')).toBe('test-paid-key');
    expect(ls.getItem('freeApiKey')).toBeNull();
    expect(ls.getItem('paidApiKey')).toBeNull();

    // Session storage takes read priority when both exist
    ls.setItem('freeApiKey', 'stale-local-key');
    expect(getStoredBrowserApiKey('free')).toBe('test-free-key');

    clearAllStoredBrowserApiKeys();
    expect(getStoredBrowserApiKey('free')).toBe('');
    expect(getStoredBrowserApiKey('paid')).toBe('');
    expect(ls.getItem('freeApiKey')).toBeNull();
    expect(ss.getItem('freeApiKey')).toBeNull();
  });

  it('provides offline-bundled ensureJsZip and ensureFileSaver without injecting CDN script tags', async () => {
    const mockHead = {
      appendChild() {
        throw new Error('CDN script injection must not happen for offline-bundled JSZip/FileSaver');
      },
    };
    const mockWindow = { document: { head: mockHead, querySelector: () => null } };
    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true });

    const JSZip = await ensureJsZip();
    expect(typeof JSZip).toBe('function');

    const saveAs = await ensureFileSaver();
    expect(typeof saveAs).toBe('function');
  });
});
