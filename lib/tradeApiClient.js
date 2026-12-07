const CACHE_TTL = 5 * 60 * 1000;
const CACHE_LIMIT = 100;
const responseCache = new Map();
const inFlight = new Map();

function responseFrom(entry) {
  return new Response(entry.body, {
    status: entry.status,
    statusText: entry.statusText,
    headers: entry.headers,
  });
}

export function fetchTradeApi(endpoint, payload) {
  const key = `${endpoint}:${JSON.stringify(payload ?? null)}`;
  const now = Date.now();
  for (const [cachedKey, entry] of responseCache) {
    if (now - entry.savedAt >= CACHE_TTL) responseCache.delete(cachedKey);
  }
  const cached = responseCache.get(key);
  if (cached) return Promise.resolve(responseFrom(cached));
  if (inFlight.has(key)) return inFlight.get(key).then(responseFrom);

  const request = fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then(async (response) => {
    const entry = {
      body: await response.text(),
      status: response.status,
      statusText: response.statusText,
      headers: [...response.headers.entries()],
      savedAt: Date.now(),
    };
    if (response.ok) {
      responseCache.set(key, entry);
      while (responseCache.size > CACHE_LIMIT) responseCache.delete(responseCache.keys().next().value);
    }
    return entry;
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request.then(responseFrom);
}
