import "server-only";

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_LIMIT = 100;
const CACHE_KEY = Symbol.for("console.externalTradeApiCache");

function getCacheState() {
  if (!globalThis[CACHE_KEY]) {
    globalThis[CACHE_KEY] = { responses: new Map(), inFlight: new Map() };
  }
  return globalThis[CACHE_KEY];
}

function responseFrom(entry) {
  return new Response(entry.body, {
    status: entry.status,
    statusText: entry.statusText,
    headers: entry.contentType ? { "Content-Type": entry.contentType } : undefined,
  });
}

export async function fetchExternalTradeApi(endpoint, payload) {
  const state = getCacheState();
  const key = `${endpoint}:${JSON.stringify(payload ?? null)}`;
  const now = Date.now();

  for (const [cachedKey, entry] of state.responses) {
    if (now - entry.savedAt >= CACHE_TTL_MS) state.responses.delete(cachedKey);
  }

  const cached = state.responses.get(key);
  if (cached) return responseFrom(cached);

  const pending = state.inFlight.get(key);
  if (pending) return responseFrom(await pending);

  const request = fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  })
    .then(async (response) => {
      const entry = {
        body: await response.text(),
        status: response.status,
        statusText: response.statusText,
        contentType: response.headers.get("content-type"),
        savedAt: Date.now(),
      };

      if (response.ok) {
        state.responses.set(key, entry);
        while (state.responses.size > CACHE_LIMIT) {
          state.responses.delete(state.responses.keys().next().value);
        }
      }
      return entry;
    })
    .finally(() => state.inFlight.delete(key));

  state.inFlight.set(key, request);
  return responseFrom(await request);
}
