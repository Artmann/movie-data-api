import { UpstreamError } from "../errors/api-error";

export type CacheStatus = "HIT" | "MISS" | "STALE";

export interface CacheResult<T> {
  value: T;
  cacheStatus: CacheStatus;
}

const DAY_SECONDS = 24 * 60 * 60;
const WEEK_SECONDS = 7 * DAY_SECONDS;
export const MAX_STALE_MS = 30 * DAY_SECONDS * 1000;

export const TTL = {
  details: WEEK_SECONDS,
  search: DAY_SECONDS,
  list: 60 * 60,
} as const;

export function getCacheStub(env: Env) {
  const id = env.METADATA_CACHE.idFromName("global");
  return env.METADATA_CACHE.get(id);
}

export async function fetchWithCache<T>(
  env: Env,
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T | null>,
): Promise<CacheResult<T | null>> {
  const cache = getCacheStub(env);
  const now = Date.now();
  const cached = await cache.get(key);

  if (cached && cached.expiresAt > now) {
    return { value: JSON.parse(cached.value) as T, cacheStatus: "HIT" };
  }

  try {
    const fresh = await loader();
    if (fresh !== null) {
      await cache.put(key, JSON.stringify(fresh), ttlSeconds);
    }
    return { value: fresh, cacheStatus: "MISS" };
  } catch (err) {
    if (err instanceof UpstreamError && cached && now - cached.fetchedAt < MAX_STALE_MS) {
      return { value: JSON.parse(cached.value) as T, cacheStatus: "STALE" };
    }
    throw err;
  }
}
