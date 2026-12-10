import { authUser, readAuth, storeAuth, clearAuth, type AuthStorage, type AuthUser } from './session.ts';

export const AUTH_CHANGED = 'checkinn:auth-changed';
const EXPIRES_KEY = 'token-expires-at';

export function jwtExpiryMs(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function readToken(storage: AuthStorage): string | null {
  const token = storage.getItem('token');
  return token && token !== 'undefined' && token !== 'null' ? token : null;
}

/** Prefers the server-declared lifetime; falls back to the JWT `exp` claim. */
export function readExpiry(storage: AuthStorage): number | null {
  const stored = Number(storage.getItem(EXPIRES_KEY));
  if (Number.isFinite(stored) && stored > 0) return stored;
  const token = readToken(storage);
  return token ? jwtExpiryMs(token) : null;
}

export function writeSession(storage: AuthStorage, user: AuthUser, expiresInSeconds?: number, now = Date.now()) {
  storeAuth(storage, user);
  if (typeof expiresInSeconds === 'number' && expiresInSeconds > 0) {
    storage.setItem(EXPIRES_KEY, String(now + expiresInSeconds * 1000));
  } else {
    storage.removeItem(EXPIRES_KEY);
  }
}

const LEGACY_KEYS = ['authToken', 'accessToken', 'userId'];

/** Drops keys written by earlier auth paths so a browser holding only those ends signed out. */
export function clearLegacyKeys(storage: AuthStorage, session?: AuthStorage) {
  for (const key of LEGACY_KEYS) storage.removeItem(key);
  for (const key of ['token', 'accessToken', 'authToken']) session?.removeItem(key);
}

export function clearSession(storage: AuthStorage) {
  clearAuth(storage);
  storage.removeItem(EXPIRES_KEY);
}

/** Swaps in a refreshed token while keeping local profile fields such as the avatar. */
export function applyRefresh(storage: AuthStorage, data: unknown, now = Date.now()): string | null {
  const incoming = authUser(data);
  if (!incoming) return null;
  const current = readAuth(storage);
  const expiresIn = (data as { expiresIn?: unknown }).expiresIn;
  writeSession(storage, { ...incoming, avatar: incoming.avatar ?? current?.avatar }, typeof expiresIn === 'number' ? expiresIn : undefined, now);
  return incoming.token;
}

export function browserStorage(): AuthStorage | null {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function getAccessToken(): string | null {
  const storage = browserStorage();
  return storage ? readToken(storage) : null;
}
