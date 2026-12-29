import { genreNames, genreNamesFromIds } from "../lib/genre-names";
import { buildImageUrl } from "../lib/image-url";
import { parseYear } from "../lib/year";
import type { Movie } from "../types/api";
import type { TmdbMovieDetails, TmdbMovieSearchItem } from "../types/tmdb";
import { pickTrailerUrl } from "./trailer";

export function transformMovieDetails(tmdb: TmdbMovieDetails): Movie {
  return {
    id: String(tmdb.id),
    imdbId: tmdb.imdb_id || null,
    title: tmdb.title,
    year: parseYear(tmdb.release_date),
    overview: tmdb.overview ?? "",
    runtime: tmdb.runtime ?? null,
    genres: genreNames(tmdb.genres),
    rating: tmdb.vote_average ?? null,
    posterUrl: buildImageUrl(tmdb.poster_path, "poster"),
    backdropUrl: buildImageUrl(tmdb.backdrop_path, "backdrop"),
    trailerUrl: pickTrailerUrl(tmdb.videos),
  };
}

export function transformMovieSearchItem(
  tmdb: TmdbMovieSearchItem,
  genres: Map<number, string>,
): Movie {
  return {
    id: String(tmdb.id),
    imdbId: null,
    title: tmdb.title,
    year: parseYear(tmdb.release_date),
    overview: tmdb.overview ?? "",
    runtime: null,
    genres: genreNamesFromIds(tmdb.genre_ids, genres),
    rating: tmdb.vote_average ?? null,
    posterUrl: buildImageUrl(tmdb.poster_path, "poster"),
    backdropUrl: buildImageUrl(tmdb.backdrop_path, "backdrop"),
    trailerUrl: null,
  };
}
