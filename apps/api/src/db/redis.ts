import { Redis } from 'ioredis';

export interface Cache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, handler: (message: string) => void): Promise<() => void>;
  quit(): Promise<void>;
}

class MemoryCache implements Cache {
  private values = new Map<string, { value: string; expiresAt?: number }>();
  private subscribers = new Map<string, Set<(message: string) => void>>();

  async get(key: string) {
    const item = this.values.get(key);
    if (!item) return null;
    if (item.expiresAt && item.expiresAt < Date.now()) {
      this.values.delete(key);
      return null;
    }
    return item.value;
  }
  async set(key: string, value: string, ttlSeconds?: number) {
    this.values.set(key, { value, expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined });
  }
  async del(key: string) { this.values.delete(key); }
  async publish(channel: string, message: string) {
    for (const handler of this.subscribers.get(channel) ?? []) handler(message);
  }
  async subscribe(channel: string, handler: (message: string) => void) {
    let set = this.subscribers.get(channel);
    if (!set) { set = new Set(); this.subscribers.set(channel, set); }
    set.add(handler);
    return async () => { set!.delete(handler); };
  }
  async quit() { this.values.clear(); this.subscribers.clear(); }
}

export async function createCache(url: string, allowMemoryFallback: boolean): Promise<Cache> {
  const redis = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
  try {
    await redis.connect();
    await redis.ping();
    return {
      async get(k) { return redis.get(k); },
      async set(k, v, ttl) { if (ttl) await redis.set(k, v, 'EX', ttl); else await redis.set(k, v); },
      async del(k) { await redis.del(k); },
      async publish(c, m) { await redis.publish(c, m); },
      async subscribe(c, handler) {
        const sub = redis.duplicate();
        await sub.connect();
        await sub.subscribe(c);
        sub.on('message', (_channel: string, message: string) => handler(message));
        return async () => { await sub.unsubscribe(c); await sub.quit(); };
      },
      async quit() { await redis.quit(); },
    };
  } catch (err) {
    redis.disconnect();
    if (!allowMemoryFallback) throw err;
    console.warn('[TÜRK STÜDİO] Redis unavailable; using in-memory cache (development only, no cross-process pub/sub).');
    return new MemoryCache();
  }
}
