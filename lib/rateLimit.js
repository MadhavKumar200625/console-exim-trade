const STORE_KEY = Symbol.for("console.rateLimitStore");
const MAX_ENTRIES = 5000;

function getStore() {
  if (!globalThis[STORE_KEY]) globalThis[STORE_KEY] = new Map();
  return globalThis[STORE_KEY];
}

export function consumeRateLimit(key, limit, windowMs) {
  const store = getStore();
  const now = Date.now();
  let bucket = store.get(key);

  if (!bucket || bucket.expiresAt <= now) {
    bucket = { count: 0, expiresAt: now + windowMs };
    store.set(key, bucket);
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.expiresAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  if (store.size > MAX_ENTRIES) {
    for (const [entryKey, entry] of store) {
      if (entry.expiresAt <= now) store.delete(entryKey);
      if (store.size <= MAX_ENTRIES) break;
    }
    if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value);
  }

  return { allowed: true, retryAfterSeconds: 0 };
}
