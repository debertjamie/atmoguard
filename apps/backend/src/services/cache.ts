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

const memory = new MemoryCache();
let redis: Redis | null = null;

function redisClient(): Redis | null {
  if (!process.env.REDIS_URL) return null;
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 2_000 });
    redis.on("error", (err: Error) => console.warn("[redis]", err.message));
  }
  return redis;
}

/**
 * Cache TTL dengan kunci sesuai ARCHITECTURE.md. Memakai Redis bila REDIS_URL diisi,
 * dan memori bila tidak ada atau Redis sedang gagal, supaya API tetap menjawab.
 */
export const cache = {
  async get<T>(key: string): Promise<T | null> {
    const client = redisClient();
    if (client) {
      try {
        const raw = await client.get(key);
        return raw === null ? null : (JSON.parse(raw) as T);
      } catch {
        // Jatuh ke memori.
      }
    }
    return memory.get<T>(key);
  },

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const client = redisClient();
    if (client) {
      try {
        await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
        return;
      } catch {
        // Jatuh ke memori.
      }
    }
    memory.set(key, value, ttlSeconds);
  },

  async del(key: string): Promise<void> {
    memory.del(key);
    try {
      await redisClient()?.del(key);
    } catch {
      // Kunci di Redis tetap kedaluwarsa sendiri lewat TTL.
    }
  },

  /** `true` bila Redis menjawab, atau bila REDIS_URL kosong (memakai memori). */
  async ping(): Promise<boolean> {
    const client = redisClient();
    if (!client) return true;
    try {
      return (await client.ping()) === "PONG";
    } catch {
      return false;
    }
  },
};

export const cacheKeys = {
  aqiLatest: (locationId: number) => `aqi:latest:${locationId}`,
  aqiForecast: (locationId: number) => `aqi:forecast:${locationId}`,
  recommendation: (locationId: number, category: string, sensitivity: string) =>
    `reco:${locationId}:${category}:${sensitivity}`,
};
