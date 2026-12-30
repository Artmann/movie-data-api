import { createRoute } from "@hono/zod-openapi";
import { NotFoundError } from "../errors/api-error";
import { createRouter } from "../lib/create-router";
import { ErrorSchema } from "../schemas/error.schema";
import {
  IdParamSchema,
  ListQuerySchema,
  MovieSchema,
  MovieSearchResponseSchema,
  SearchQuerySchema,
} from "../schemas/movie.schema";
import * as metadata from "../services/metadata";
import type { TmdbList } from "../types/tmdb";

const DETAILS_CACHE = "public, max-age=604800";
const LIST_CACHE = "public, max-age=3600";
const SEARCH_CACHE = "public, max-age=86400";
// For results with missing data, so that clients ask again.
const DEGRADED_CACHE = "no-store";

const searchRoute = createRoute({
  method: "get",
  path: "/search",
  tags: ["movies"],
  summary: "Search movies by title",
  request: { query: SearchQuerySchema },
  responses: {
    200: {
      description: "Ranked movie results (empty array on no match)",
      content: { "application/json": { schema: MovieSearchResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: ErrorSchema } },
    },
    502: {
      description: "Upstream error",
      content: { "application/json": { schema: ErrorSchema } },
    },
  },
});

function createListRoute(list: TmdbList, summary: string) {
  return createRoute({
    method: "get",
    path: `/${list}`,
    tags: ["movies"],
    summary,
    request: { query: ListQuerySchema },
    responses: {
      200: {
        description: "One page of movie results",
        content: { "application/json": { schema: MovieSearchResponseSchema } },
      },
      400: {
        description: "Validation error",
        content: { "application/json": { schema: ErrorSchema } },
      },
      502: {
        description: "Upstream error",
        content: { "application/json": { schema: ErrorSchema } },
      },
    },
  });
}

const detailsRoute = createRoute({
  method: "get",
  path: "/{id}",
  tags: ["movies"],
  summary: "Get movie details",
  request: { params: IdParamSchema },
  responses: {
    200: {
      description: "Movie details including trailer URL",
      content: { "application/json": { schema: MovieSchema } },
    },
    404: {
      description: "Movie not found",
      content: { "application/json": { schema: ErrorSchema } },
    },
    502: {
      description: "Upstream error",
      content: { "application/json": { schema: ErrorSchema } },
    },
  },
});

const movies = createRouter();

movies.openapi(searchRoute, async (c) => {
  const { title, year } = c.req.valid("query");
  const { value, cacheStatus, isComplete } = await metadata.searchMovies(c.env, title, year);
  c.header("Cache-Control", isComplete ? SEARCH_CACHE : DEGRADED_CACHE);
  c.header("X-Cache", cacheStatus);
  return c.json({ results: value }, 200);
});

// The list routes must be registered before "/{id}", which would otherwise match them.
for (const [list, summary] of [
  ["popular", "List the movies of the last three years with the most votes"],
  ["trending", "List movies trending this week"],
] as const) {
  movies.openapi(createListRoute(list, summary), async (c) => {
    const { page } = c.req.valid("query");
    const { value, cacheStatus, isComplete } = await metadata.listMovies(c.env, list, page);
    c.header("Cache-Control", isComplete ? LIST_CACHE : DEGRADED_CACHE);
    c.header("X-Cache", cacheStatus);
    return c.json({ results: value }, 200);
  });
}

movies.openapi(detailsRoute, async (c) => {
  const { id } = c.req.valid("param");
  const { value, cacheStatus } = await metadata.fetchMovieDetails(c.env, id);
  if (!value) throw new NotFoundError(`Movie ${id} not found`);
  c.header("Cache-Control", DETAILS_CACHE);
  c.header("X-Cache", cacheStatus);
  return c.json(value, 200);
});

export default movies;
