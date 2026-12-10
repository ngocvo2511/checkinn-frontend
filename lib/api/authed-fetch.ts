import { responseError, transportError } from './request-error.ts';
import { AUTH_CHANGED, applyRefresh, browserStorage, clearSession, readExpiry, readToken } from '../auth/token-store.ts';
import type { AuthStorage } from '../auth/session.ts';

export const REFRESH_LEAD_MS = 60_000;
const MIN_REFRESH_DELAY_MS = 5_000;
const LOCK_NAME = 'checkinn-refresh';
const CHANNEL_NAME = 'checkinn-refresh';
const WAIT_FOR_PEER_MS = 10_000;

type LockManagerLike = { request<T>(name: string, callback: () => Promise<T>): Promise<T> };
type ChannelLike = { postMessage(message: unknown): void; addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void; removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void };

export interface SessionClientDeps {
  storage: AuthStorage;
  fetchImpl: typeof fetch;
  apiRoot: string;
  locks?: LockManagerLike | null;
  channel?: ChannelLike | null;
  notifyAuthChanged?: () => void;
  now?: () => number;
}

function withBearer(headers: HeadersInit | undefined, token: string): HeadersInit {
  const bearer = `Bearer ${token}`;
  if (headers instanceof Headers) { const copy = new Headers(headers); copy.set('Authorization', bearer); return copy; }
  if (Array.isArray(headers)) return [...headers.filter(([name]) => name.toLowerCase() !== 'authorization'), ['Authorization', bearer]];
  return { ...headers, Authorization: bearer };
}

export function createSessionClient(deps: SessionClientDeps) {
  const { storage, fetchImpl, apiRoot, locks = null, channel = null } = deps;
  const now = deps.now ?? Date.now;
  const notifyAuthChanged = deps.notifyAuthChanged ?? (() => {});
  let inflight: Promise<string | null> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let generation = 0;

  async function callRefresh(stale: string | null): Promise<string | null> {
    const started = generation;
    let response: Response;
    try {
      response = await fetchImpl(`${apiRoot}/api/auth/refresh`, { method: 'POST', credentials: 'include', signal: AbortSignal.timeout(15000) });
    } catch (error) {
      throw transportError(error);
    }
    if (response.ok) {
      const body = await response.json().catch(() => null);
      // A logout during the request must not be undone by its late reply.
      if (started !== generation) return null;
      const token = applyRefresh(storage, body, now());
      if (!token) throw await responseError(new Response(null, { status: 502 }));
      notifyAuthChanged();
      channel?.postMessage('refreshed');
      return token;
    }
    if (response.status === 401) {
      if (started !== generation) return null;
      // A login in this tab may have replaced the stale token while the refresh was in flight.
      const current = readToken(storage);
      if (current && current !== stale) return current;
      clearSession(storage);
      notifyAuthChanged();
      return null;
    }
    throw await responseError(response);
  }

  // Without Web Locks, tabs coordinate over BroadcastChannel: wait briefly for a peer that announced it is refreshing.
  async function withoutLocks(run: () => Promise<string | null>, stale: string | null): Promise<string | null> {
    if (!channel) return run();
    let peerActive = false;
    const waitForPeer = new Promise<void>(resolve => {
      let timeout: ReturnType<typeof setTimeout>;
      const finish = () => { clearTimeout(timeout); channel.removeEventListener('message', listener); resolve(); };
      const listener = (event: { data: unknown }) => {
        if (event.data === 'refreshed') return finish();
        if (event.data === 'refreshing') { peerActive = true; clearTimeout(timeout); timeout = setTimeout(finish, WAIT_FOR_PEER_MS); }
      };
      channel.addEventListener('message', listener);
      timeout = setTimeout(finish, 50);
    });
    await waitForPeer;
    const current = readToken(storage);
    if (peerActive && current && current !== stale) return current;
    channel.postMessage('refreshing');
    return run();
  }

  async function serialized(stale: string | null): Promise<string | null> {
    const run = async () => {
      const current = readToken(storage);
      if (current && current !== stale) return current;
      return callRefresh(stale);
    };
    return locks ? locks.request(LOCK_NAME, run) : withoutLocks(run, stale);
  }

  /** Resolves to the new token, or null when the server ended the session. Rejects with the refresh error on 5xx, leaving the stored session intact. */
  function refreshOnce(stale: string | null = readToken(storage)): Promise<string | null> {
    if (inflight) return inflight;
    inflight = serialized(stale).finally(() => { inflight = null; });
    return inflight;
  }

  async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const send = (token: string | null) => {
      if (!token) return fetchImpl(url, init);
      return fetchImpl(url, { ...init, headers: withBearer(init.headers, token) });
    };
    // The stored token wins over one a caller captured earlier, which may predate a refresh.
    const token = readToken(storage);
    const first = await send(token);
    if (first.status !== 401 || !token) return first;
    const renewed = await refreshOnce(token);
    return renewed ? send(renewed) : first;
  }

  /** Public reads pass through untouched; only requests that already carry a bearer get the refresh-and-retry treatment. */
  function request(url: string, init: RequestInit = {}): Promise<Response> {
    return new Headers(init.headers).has('Authorization') ? authedFetch(url, init) : fetchImpl(url, init);
  }

  function needsRefresh(): boolean {
    const token = readToken(storage);
    if (!token) return true;
    const expiry = readExpiry(storage);
    return expiry !== null && expiry - now() <= REFRESH_LEAD_MS;
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = null;
    const expiry = readExpiry(storage);
    if (!readToken(storage) || expiry === null) return;
    // Short-lived tokens (e.g. a 1-minute TTL) would otherwise be "already due" and refresh in a tight loop.
    const remaining = expiry - now();
    const lead = Math.min(REFRESH_LEAD_MS, remaining / 2);
    const delay = Math.max(MIN_REFRESH_DELAY_MS, remaining - lead);
    timer = setTimeout(() => { void tick(); }, Math.min(delay, 2_147_000_000));
  }

  async function tick() {
    const started = generation;
    try { await refreshOnce(); } catch { /* the next 401 or timer retries; a 5xx must not sign the user out */ }
    if (started === generation) schedule();
  }

  /** Refreshes on load when the token is missing or about to expire, then keeps a timer 60 s before expiry. */
  async function start() {
    if (needsRefresh()) await tick(); else schedule();
  }

  function stop() {
    generation++;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  return { authedFetch, request, refreshOnce, needsRefresh, schedule, start, stop };
}

const API_ROOT = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';
let singleton: ReturnType<typeof createSessionClient> | null = null;
let started = false;

// Resolved per call: server renders and Node tests have no localStorage, so requests there carry only caller-supplied headers.
const liveStorage: AuthStorage = {
  getItem: key => browserStorage()?.getItem(key) ?? null,
  setItem: (key, value) => browserStorage()?.setItem(key, value),
  removeItem: key => browserStorage()?.removeItem(key),
};

function openChannel(): ChannelLike | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const channel = new BroadcastChannel(CHANNEL_NAME);
  // An open channel would keep a non-browser process (tests, SSR tooling) alive.
  (channel as unknown as { unref?: () => void }).unref?.();
  return channel as unknown as ChannelLike;
}

function client() {
  if (!singleton) {
    const hasWindow = typeof window !== 'undefined';
    singleton = createSessionClient({
      storage: liveStorage,
      fetchImpl: (input, init) => globalThis.fetch(input, init),
      apiRoot: API_ROOT,
      locks: hasWindow && 'locks' in navigator ? (navigator.locks as unknown as LockManagerLike) : null,
      channel: hasWindow && !('locks' in navigator) ? openChannel() : null,
      notifyAuthChanged: () => window.dispatchEvent(new Event(AUTH_CHANGED)),
    });
  }
  return singleton;
}

export const authedFetch = (url: string, init?: RequestInit) => client().authedFetch(url, init);
export const fetchWithRefresh = (url: string, init?: RequestInit) => client().request(url, init);
export async function authedRequest(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  try { return await authedFetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) }); } catch (error) { throw transportError(error); }
}
export const refreshOnce = (stale?: string | null) => client().refreshOnce(stale);
export function startSessionRefresh() {
  if (started) return;
  started = true;
  void client().start();
}
export const stopSessionRefresh = () => client().stop();
/** Re-arms the timer after a login or refresh in this tab. */
export const rescheduleSessionRefresh = () => client().schedule();
