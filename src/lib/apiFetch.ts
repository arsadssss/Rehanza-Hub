// Short-lived, in-memory GET cache only. Never persist private CRM data
// or use a shared/server cache. Mutations invalidate both cached and pending reads.
const getCache = new Map<string, { at: number; body: string; status: number; headers: Headers }>();
const inFlight = new Map<string, Promise<Response>>();
const CACHE_MS = 20_000;
const MAX_ENTRIES = 80;
const MAX_BODY_CHARS = 512_000;
let generation = 0;

export function clearApiFetchCache() {
  generation++;
  getCache.clear();
  inFlight.clear();
}

export async function apiFetch(url: string, options: RequestInit = {}) {
  const accountId = typeof window !== 'undefined'
    ? sessionStorage.getItem('active_account')
    : null;
  const headers = new Headers(options.headers);
  if (options.body instanceof FormData) {
    headers.delete('Content-Type');
  } else if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accountId && !headers.has('x-account-id')) headers.set('x-account-id', accountId);

  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    clearApiFetchCache();
    try {
      return await fetch(url, { ...options, headers });
    } finally {
      // A GET begun during a mutation must not leave a stale cache entry.
      clearApiFetchCache();
    }
  }

  // Explicit refresh/signal or custom credentials must use a normal request.
  // No public or cross-account cache; the key includes the complete headers.
  const cacheable = typeof window !== 'undefined' && url.startsWith('/api/')
    && !options.signal && !options.cache && !options.credentials
    && !headers.has('authorization');
  if (!cacheable) {
    if (options.cache === 'no-store' || options.cache === 'reload') clearApiFetchCache();
    return fetch(url, { ...options, headers });
  }

  const key = JSON.stringify([url, Array.from(headers.entries()).sort()]);
  const hit = getCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return new Response(hit.body, { status: hit.status, headers: hit.headers });
  }
  if (hit) getCache.delete(key);
  const pending = inFlight.get(key);
  if (pending) return pending.then(r => r.clone());

  const startedGeneration = generation;
  const req = fetch(url, { ...options, headers });
  inFlight.set(key, req);
  // Deliver a clone to callers as soon as the response is ready; buffering a
  // copy for the short cache may run in parallel and cannot block rendering.
  void req.then(async res => {
    if (!res.ok || res.status === 204 || startedGeneration !== generation
      || !res.headers.get('content-type')?.includes('application/json')) return;
    const body = await res.clone().text();
    if (startedGeneration !== generation || body.length > MAX_BODY_CHARS) return;
    while (getCache.size >= MAX_ENTRIES) {
      const oldest = getCache.keys().next().value;
      if (oldest === undefined) break;
      getCache.delete(oldest);
    }
    getCache.set(key, { at: Date.now(), body, status: res.status, headers: new Headers(res.headers) });
  }).catch(() => {}).finally(() => {
    if (inFlight.get(key) === req) inFlight.delete(key);
  });
  return req.then(r => r.clone());
}
