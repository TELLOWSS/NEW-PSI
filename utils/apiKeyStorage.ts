export type ApiKeyStorageMode = 'local' | 'session';

export const PSI_API_KEY_STORAGE_MODE_KEY = 'psi_api_key_storage_mode';
const FREE_API_KEY_NAME = 'freeApiKey';
const PAID_API_KEY_NAME = 'paidApiKey';

const keyNameFor = (kind: 'free' | 'paid'): string =>
  kind === 'free' ? FREE_API_KEY_NAME : PAID_API_KEY_NAME;

const getSafeLocalStorage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

const getSafeSessionStorage = (): Storage | null => {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
};

export const getApiKeyStorageMode = (): ApiKeyStorageMode => {
  const ls = getSafeLocalStorage();
  try {
    return ls?.getItem(PSI_API_KEY_STORAGE_MODE_KEY) === 'session' ? 'session' : 'local';
  } catch {
    return 'local';
  }
};

export const getStoredBrowserApiKey = (kind: 'free' | 'paid'): string => {
  const keyName = keyNameFor(kind);
  const ss = getSafeSessionStorage();
  const ls = getSafeLocalStorage();

  try {
    const fromSession = String(ss?.getItem(keyName) || '').trim();
    if (fromSession) return fromSession;
  } catch {
    // ignore storage errors
  }

  try {
    return String(ls?.getItem(keyName) || '').trim();
  } catch {
    return '';
  }
};

export const setStoredBrowserApiKey = (
  kind: 'free' | 'paid',
  value: string,
  mode: ApiKeyStorageMode = getApiKeyStorageMode(),
): void => {
  const keyName = keyNameFor(kind);
  const ss = getSafeSessionStorage();
  const ls = getSafeLocalStorage();
  const primary = mode === 'session' ? ss : ls;
  const secondary = mode === 'session' ? ls : ss;

  try {
    if (value) primary?.setItem(keyName, value);
    else primary?.removeItem(keyName);
  } catch {
    // ignore storage errors
  }

  try {
    secondary?.removeItem(keyName);
  } catch {
    // ignore storage errors
  }
};

export const setApiKeyStorageMode = (mode: ApiKeyStorageMode): void => {
  const freeVal = getStoredBrowserApiKey('free');
  const paidVal = getStoredBrowserApiKey('paid');
  const ls = getSafeLocalStorage();

  try {
    ls?.setItem(PSI_API_KEY_STORAGE_MODE_KEY, mode);
  } catch {
    // ignore storage errors
  }

  setStoredBrowserApiKey('free', freeVal, mode);
  setStoredBrowserApiKey('paid', paidVal, mode);
};

export const clearAllStoredBrowserApiKeys = (): void => {
  const ss = getSafeSessionStorage();
  const ls = getSafeLocalStorage();

  for (const keyName of [FREE_API_KEY_NAME, PAID_API_KEY_NAME]) {
    try {
      ss?.removeItem(keyName);
    } catch {
      // ignore storage errors
    }
    try {
      ls?.removeItem(keyName);
    } catch {
      // ignore storage errors
    }
  }
};
