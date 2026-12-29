import { UpstreamError } from "../errors/api-error";
import { cacheKeys } from "../lib/cache-key";
import { transformMovieDetails, transformMovieSearchItem } from "../transformers/movie";
import { transformSeasonDetails } from "../transformers/season";
import { transformShowDetails, transformShowSearchItem } from "../transformers/show";
import type { Movie, Season, Show } from "../types/api";
import type { MediaKind, TmdbList } from "../types/tmdb";
import { type CacheResult, fetchWithCache, getCacheStub, MAX_STALE_MS, TTL } from "./cache";
import * as tmdb from "./tmdb";

interface SearchResults<T> {
  items: T[];
  // False when part of the data could not be loaded, so the results are not worth caching.
  isComplete: boolean;
}

export type SearchCacheResult<T> = CacheResult<T[]> & Pick<SearchResults<T>, "isComplete">;

async function fetchSearchWithCache<T>(
  env: Env,
  key: string,
  ttlSeconds: number,
  loader: () => Promise<SearchResults<T>>,
): Promise<SearchCacheResult<T>> {
  const cache = getCacheStub(env);
  const now = Date.now();
  const cached = await cache.get(key);

  if (cached && cached.expiresAt > now) {
    return { value: JSON.parse(cached.value) as T[], cacheStatus: "HIT", isComplete: true };
  }

  try {
    const { items, isComplete } = await loader();
    if (items.length > 0 && isComplete) {
      await cache.put(key, JSON.stringify(items), ttlSeconds);
    }
    return { value: items, cacheStatus: "MISS", isComplete };
  } catch (err) {
    if (err instanceof UpstreamError && cached && now - cached.fetchedAt < MAX_STALE_MS) {
      return { value: JSON.parse(cached.value) as T[], cacheStatus: "STALE", isComplete: true };
    }
    throw err;
  }
}

async function withGenreNames<Raw, Item>(
  env: Env,
  kind: MediaKind,
  results: Raw[],
  transform: (raw: Raw, genreNames: Map<number, string>) => Item,
): Promise<SearchResults<Item>> {
  let genreNames = new Map<number, string>();
  let isComplete = true;

  if (results.length > 0) {
    try {
      genreNames = await tmdb.fetchGenreNames(env, kind);
    } catch (err) {
      // Genres are a nice-to-have, so the results are still returned without them.
      console.error(`${kind} genre lookup failed:`, err);
      isComplete = false;
    }
  }

  return { items: results.map((raw) => transform(raw, genreNames)), isComplete };
}

export function fetchMovieDetails(env: Env, id: string): Promise<CacheResult<Movie | null>> {
  return fetchWithCache(env, cacheKeys.movieDetails(id), TTL.details, async () => {
    const raw = await tmdb.getMovie(env.TMDB_API_KEY, id);
    return raw ? transformMovieDetails(raw) : null;
  });
}

export function searchMovies(
  env: Env,
  title: string,
  year: number | undefined,
): Promise<SearchCacheResult<Movie>> {
  return fetchSearchWithCache(env, cacheKeys.movieSearch(title, year), TTL.search, async () => {
    const raw = await tmdb.searchMovies(env.TMDB_API_KEY, title, year);
    return withGenreNames(env, "movie", raw.results, transformMovieSearchItem);
  });
}

export function listMovies(
  env: Env,
  list: TmdbList,
  page: number,
): Promise<SearchCacheResult<Movie>> {
  return fetchSearchWithCache(env, cacheKeys.movieList(list, page), TTL.list, async () => {
    const raw = await tmdb.listMovies(env.TMDB_API_KEY, list, page);
    return withGenreNames(env, "movie", raw.results, transformMovieSearchItem);
  });
}

export function fetchShowDetails(env: Env, id: string): Promise<CacheResult<Show | null>> {
  return fetchWithCache(env, cacheKeys.showDetails(id), TTL.details, async () => {
    const raw = await tmdb.getShow(env.TMDB_API_KEY, id);
    return raw ? transformShowDetails(raw) : null;
  });
}

export function searchShows(
  env: Env,
  title: string,
  year: number | undefined,
): Promise<SearchCacheResult<Show>> {
  return fetchSearchWithCache(env, cacheKeys.showSearch(title, year), TTL.search, async () => {
    const raw = await tmdb.searchShows(env.TMDB_API_KEY, title, year);
    return withGenreNames(env, "tv", raw.results, transformShowSearchItem);
  });
}

export function listShows(
  env: Env,
  list: TmdbList,
  page: number,
): Promise<SearchCacheResult<Show>> {
  return fetchSearchWithCache(env, cacheKeys.showList(list, page), TTL.list, async () => {
    const raw = await tmdb.listShows(env.TMDB_API_KEY, list, page);
    return withGenreNames(env, "tv", raw.results, transformShowSearchItem);
  });
}

export function fetchSeasonDetails(
  env: Env,
  showId: string,
  seasonNumber: number,
): Promise<CacheResult<Season | null>> {
  return fetchWithCache(env, cacheKeys.season(showId, seasonNumber), TTL.details, async () => {
    const raw = await tmdb.getSeason(env.TMDB_API_KEY, showId, seasonNumber);
    return raw ? transformSeasonDetails(raw) : null;
  });
}
