import type { MediaKind } from "../types/tmdb";

// Bump when the shape of a cached value changes.
const VERSION = "v2";

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}

export const cacheKeys = {
  genres: (kind: MediaKind) => `${VERSION}:${kind}:genres`,
  movieDetails: (id: string) => `${VERSION}:movie:details:${id}`,
  movieSearch: (title: string, year: number | null | undefined) =>
    `${VERSION}:movie:search:${normalizeTitle(title)}:${year ?? ""}`,
  showDetails: (id: string) => `${VERSION}:show:details:${id}`,
  showSearch: (title: string, year: number | null | undefined) =>
    `${VERSION}:show:search:${normalizeTitle(title)}:${year ?? ""}`,
  season: (showId: string, seasonNumber: number) =>
    `${VERSION}:show:${showId}:season:${seasonNumber}`,
} as const;
