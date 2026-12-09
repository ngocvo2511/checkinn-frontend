import { responseError, transportError } from './request-error.ts';
import { AUTH_CHANGED, applyRefresh, clearSession, readExpiry, readToken } from '../auth/token-store.ts';
import type { AuthStorage } from '../auth/session.ts';

export const REFRESH_LEAD_MS = 60_000;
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
  notifySignedOut?: () => void;
  now?: () => number;
}

export function createSessionClient(deps: SessionClientDeps) {
  const { storage, fetchImpl, apiRoot, locks = null, channel = null } = deps;
  const now = deps.now ?? Date.now;
  const notifySignedOut = deps.notifySignedOut ?? (() => {});
  let inflight: Promise<string | null> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function callRefresh(): Promise<string | null> {
    let response: Response;
    try {
      response = await fetchImpl(`${apiRoot}/api/auth/refresh`, { method: 'POST', credentials: 'include', signal: AbortSignal.timeout(15000) });
    } catch (error) {
      throw transportError(error);
    }
    if (response.ok) {
      const token = applyRefresh(storage, await response.json().catch(() => null), now());
      if (!token) throw await responseError(new Response(null, { status: 502 }));
      channel?.postMessage('refreshed');
      return token;
    }
    if (response.status === 401) {
      clearSession(storage);
      notifySignedOut();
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
      return callRefresh();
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
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return fetchImpl(url, { ...init, headers, credentials: init.credentials ?? 'include' });
    };
    const token = readToken(storage);
    const first = await send(token);
    if (first.status !== 401 || !token) return first;
    const renewed = await refreshOnce(token);
    return renewed ? send(renewed) : first;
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
    const delay = Math.max(0, expiry - now() - REFRESH_LEAD_MS);
    timer = setTimeout(() => { void tick(); }, Math.min(delay, 2_147_000_000));
  }

  async function tick() {
    try { await refreshOnce(); } catch { /* the next 401 or timer retries; a 5xx must not sign the user out */ }
    schedule();
  }

  /** Refreshes on load when the token is missing or about to expire, then keeps a timer 60 s before expiry. */
  async function start() {
    if (needsRefresh()) await tick(); else schedule();
  }

  function stop() { if (timer) clearTimeout(timer); timer = null; }

  return { authedFetch, refreshOnce, needsRefresh, schedule, start, stop };
}

const API_ROOT = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';
let singleton: ReturnType<typeof createSessionClient> | null = null;
let started = false;

function client() {
  if (!singleton) {
    const hasWindow = typeof window !== 'undefined';
    singleton = createSessionClient({
      storage: localStorage,
      fetchImpl: (input, init) => fetch(input, init),
      apiRoot: API_ROOT,
      locks: hasWindow && 'locks' in navigator ? (navigator.locks as unknown as LockManagerLike) : null,
      channel: hasWindow && typeof BroadcastChannel !== 'undefined' ? (new BroadcastChannel(CHANNEL_NAME) as unknown as ChannelLike) : null,
      notifySignedOut: () => window.dispatchEvent(new Event(AUTH_CHANGED)),
    });
  }
  return singleton;
}

export const authedFetch = (url: string, init?: RequestInit) => client().authedFetch(url, init);
export const refreshOnce = () => client().refreshOnce();
export function startSessionRefresh() {
  if (started) return;
  started = true;
  void client().start();
}
/** Re-arms the timer after a login or refresh in this tab. */
export const rescheduleSessionRefresh = () => client().schedule();
