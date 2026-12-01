interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * TTL cache abstraction matching ARCHITECTURE.md Redis key conventions.
 * Uses in-memory storage when REDIS_URL is not configured.
 */
class MemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlSeconds: number): void {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  del(key: string): void {
    this.store.delete(key);
  }
}

export const cache = new MemoryCache();

export const cacheKeys = {
  aqiLatest: (locationId: number) => `aqi:latest:${locationId}`,
  aqiForecast: (locationId: number) => `aqi:forecast:${locationId}`,
  recommendation: (locationId: number, category: string, sensitivity: string) =>
    `reco:${locationId}:${category}:${sensitivity}`,
};
