import { installBaoApiBridge } from './baoHttpBridge';

type Listener = () => void;
const TOKEN_KEY = 'bao_studio_token';
let token = '';
try {
  const saved = typeof window !== 'undefined' ? window.localStorage?.getItem(TOKEN_KEY) : null;
  if (saved && saved.length <= 8192) token = saved;
  if (!token && typeof document !== 'undefined') {
    const m = document.cookie.match(/(?:^|;\s*)tv_token=([^;]+)/);
    if (m) { const c = decodeURIComponent(m[1]); if (c && c.length <= 8192) token = c; }
  }
} catch { /* Private-mode storage may throw; the parent postMessage path still works. */ }
const listeners = new Set<Listener>();

export function getBaoStudioToken(): string { return token; }

/** Set the Bao Studio tv_token from the direct login form on this origin.
 *  Persists to localStorage, establishes the tenant cookie, and notifies
 *  subscribers so the app shell can refresh projects/keys immediately. */
export function setBaoStudioToken(value: string): void {
  const next = typeof value === 'string' ? value.trim() : '';
  if (next === token) return;
  token = next;
  try {
    if (next) window.localStorage?.setItem(TOKEN_KEY, next);
    else window.localStorage?.removeItem(TOKEN_KEY);
  } catch { /* Storage is a convenience cache for standalone entry. */ }
  for (const listener of listeners) { try { listener(); } catch { /* Isolate subscribers from bootstrap. */ } }
  if (next) void establishCookie(next);
}
export function subscribeBaoStudioToken(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function baoAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return headers;
}

function allowedParentOrigin(origin: string): boolean {
  if (origin === 'https://ai.baobaooo.com') return true;
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch { return false; }
}

async function establishCookie(value: string): Promise<void> {
  try {
    await fetch('/api/bao-session', { method: 'POST', credentials: 'same-origin', headers: { Authorization: `Bearer ${value}` } });
  } catch { /* Session refresh is best-effort and must not interrupt app startup. */ }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof window.setInterval === 'function') {
  installBaoApiBridge(() => token, { apiPaths: ['/api/', '/generate/', '/llm', '/upload', '/export', '/agent-runs'] });
  if (token) void establishCookie(token);
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key !== TOKEN_KEY || typeof event.newValue !== 'string') return;
    token = event.newValue;
    for (const listener of listeners) { try { listener(); } catch { /* Isolate subscribers from bootstrap. */ } }
  });
  window.addEventListener('message', (event: MessageEvent) => {
    if (window.parent === window || event.source !== window.parent || !allowedParentOrigin(event.origin) || event.data?.type !== 'bao-studio-token' || typeof event.data.token !== 'string') return;
    if (!event.data.token || event.data.token === token) return;
    token = event.data.token;
    try { window.localStorage?.setItem(TOKEN_KEY, token); } catch { /* Storage is a convenience cache for standalone entry. */ }
    for (const listener of listeners) { try { listener(); } catch { /* Isolate subscribers from bootstrap. */ } }
    void establishCookie(token);
  });
  if (window.parent === window) {
    // Embedded entry runs in the Bao Studio shell and receives its token directly.
  } else {
  let attempts = 0;
  const request = () => {
    if (token || attempts >= 12) { window.clearInterval(timer); return; }
    attempts += 1;
    window.parent.postMessage({ type: 'bao-studio-token-request' }, targetOrigin);
  };
  let referrerOrigin = '';
  try { referrerOrigin = new URL(document.referrer).origin; } catch { /* No referrer in standalone mode. */ }
  const targetOrigin = allowedParentOrigin(referrerOrigin) ? referrerOrigin
    : allowedParentOrigin(window.location.origin) ? window.location.origin : 'https://ai.baobaooo.com';
  const timer = window.setInterval(request, 500);
  request();
  }
}
