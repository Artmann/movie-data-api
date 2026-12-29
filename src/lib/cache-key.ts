import type { MediaKind, TmdbList } from "../types/tmdb";

// Bump when the shape of a cached value changes.
const VERSION = "v2";

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}

export const cacheKeys = {
  genres: (kind: MediaKind) => `${VERSION}:${kind}:genres`,
  movieDetails: (id: string) => `${VERSION}:movie:details:${id}`,
  movieList: (list: TmdbList, page: number) => `${VERSION}:movie:list:${list}:${page}`,
  movieSearch: (title: string, year: number | null | undefined) =>
    `${VERSION}:movie:search:${normalizeTitle(title)}:${year ?? ""}`,
  showDetails: (id: string) => `${VERSION}:show:details:${id}`,
  showList: (list: TmdbList, page: number) => `${VERSION}:show:list:${list}:${page}`,
  showSearch: (title: string, year: number | null | undefined) =>
    `${VERSION}:show:search:${normalizeTitle(title)}:${year ?? ""}`,
  season: (showId: string, seasonNumber: number) =>
    `${VERSION}:show:${showId}:season:${seasonNumber}`,
} as const;
