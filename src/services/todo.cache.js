const CACHE_TTL_MS = 30 * 1000
const cache = new Map()

function getCacheValue(key) {
  const entry = cache.get(key)

  if (!entry) {
    return null
  }

  if (entry.expiresAt < Date.now()) {
    cache.delete(key)
    return null
  }

  return entry.value
}

function setCacheValue(key, value, ttlMs = CACHE_TTL_MS) {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  })

  return value
}

function invalidateTodoCache() {
  cache.clear()
}

module.exports = {
  getCacheValue,
  invalidateTodoCache,
  setCacheValue,
}
