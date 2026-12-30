
// GET cache: same data 20s tak dobara network par nahi jata — page switch
// turant render hota hai. Koi bhi mutation (POST/PUT/DELETE) cache saaf kar deta hai.
const getCache = new Map<string, { at: number; body: string; status: number }>();
const inFlight = new Map<string, Promise<Response>>();
const CACHE_MS = 20_000;

/** Upload/reset/cost-change ke baad bulao taaki refresh fresh data laye. */
export function clearApiFetchCache() {
  getCache.clear();
}

export async function apiFetch(
  url: string,
  options: RequestInit = {}
) {
  const accountId =
    typeof window !== "undefined"
      ? sessionStorage.getItem("active_account")
      : null;

  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };

  // Only default to JSON if body is not FormData
  // When body is FormData, we MUST NOT set Content-Type manually
  // so that the browser can set it with the correct multipart boundary.
  if (!(options.body instanceof FormData)) {
    if (!headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
  } else {
    // If it is FormData, ensure no manual Content-Type header exists
    delete headers["Content-Type"];
  }

  if (accountId && !headers["x-account-id"]) {
    headers["x-account-id"] = accountId;
  }

  const method = (options.method || "GET").toUpperCase();
  if (method !== "GET") getCache.clear();

  if (method === "GET" && typeof window !== "undefined") {
    const key = `${headers["x-account-id"] || accountId || ""}|${url}`;
    const hit = getCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      return new Response(hit.body, { status: hit.status, headers: { "Content-Type": "application/json" } });
    }
    const pending = inFlight.get(key);
    if (pending) return pending.then((r) => r.clone());
    const req = fetch(url, { ...options, headers }).then(async (res) => {
      if (res.ok) {
        const body = await res.clone().text();
        getCache.set(key, { at: Date.now(), body, status: res.status });
      }
      return res;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, req);
    return req.then((r) => r.clone());
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  return response;
}
