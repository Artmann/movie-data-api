import type { TmdbGenre } from "../types/tmdb";

export function genreNames(genres: TmdbGenre[] | undefined): string[] {
  return (genres ?? []).map((g) => g.name);
}

// Ids missing from the lookup are dropped.
export function genreNamesFromIds(ids: number[] | undefined, names: Map<number, string>): string[] {
  return (ids ?? []).flatMap((id) => names.get(id) ?? []);
}
