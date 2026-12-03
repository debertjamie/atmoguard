import Redis from "ioredis";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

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

const memoryFallback = new MemoryCache();
let redisClient: Redis | null = null;

function getRedisClient(): Redis | null {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;
  if (redisClient) return redisClient;

  redisClient = new Redis(redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2_000,
  });
  redisClient.on("error", (err: Error) => {
    console.warn("[redis]", err.message);
  });
  return redisClient;
}

export const cache = {
  async get<T>(key: string): Promise<T | null> {
    const client = getRedisClient();
    if (client) {
      try {
        const raw = await client.get(key);
        return raw === null ? null : (JSON.parse(raw) as T);
      } catch {
        // Fall through to memory cache only when Redis errors
      }
    }
    return memoryFallback.get<T>(key);
  },

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const client = getRedisClient();
    if (client) {
      try {
        await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
        return;
      } catch {
        // Fall through to memory cache only when Redis errors
      }
    }
    memoryFallback.set(key, value, ttlSeconds);
  },

  async del(key: string): Promise<void> {
    memoryFallback.del(key);
    const client = getRedisClient();
    if (client) {
      try {
        await client.del(key);
      } catch {
        // ignore
      }
    }
  },

  async ping(): Promise<boolean> {
    const client = getRedisClient();
    if (!client) return true;
    try {
      const pong = await client.ping();
      return pong === "PONG";
    } catch {
      return false;
    }
  },

  async close(): Promise<void> {
    if (redisClient) {
      await redisClient.quit().catch(() => undefined);
      redisClient = null;
    }
  },
};

export const cacheKeys = {
  aqiLatest: (locationId: number) => `aqi:latest:${locationId}`,
  aqiForecast: (locationId: number) => `aqi:forecast:${locationId}`,
  recommendation: (locationId: number, category: string, sensitivity: string) =>
    `reco:${locationId}:${category}:${sensitivity}`,
};
