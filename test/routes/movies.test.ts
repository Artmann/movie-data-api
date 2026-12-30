import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { createMockEnv } from "../helpers/env";
import { mockTmdbFetch, pathIs, pathStarts } from "../helpers/fetch-mock";
import { matrixDetails, matrixSearch, movieGenres } from "../helpers/tmdb-fixtures";

const searchRoutes = [
  { match: pathIs("/3/search/movie"), body: matrixSearch },
  { match: pathIs("/3/genre/movie/list"), body: movieGenres },
];

const matrixResults = [
  {
    id: "603",
    imdbId: null,
    title: "The Matrix",
    year: 1999,
    overview: "A computer hacker...",
    runtime: null,
    genres: ["Action", "Science Fiction"],
    rating: 8.2,
    posterUrl: "https://image.tmdb.org/t/p/w500/matrix-poster.jpg",
    backdropUrl: "https://image.tmdb.org/t/p/w1280/matrix-backdrop.jpg",
    trailerUrl: null,
  },
  {
    id: "604",
    imdbId: null,
    title: "The Matrix Reloaded",
    year: 2003,
    overview: "Neo returns...",
    runtime: null,
    genres: ["Action"],
    rating: 7.2,
    posterUrl: "https://image.tmdb.org/t/p/w500/reloaded.jpg",
    backdropUrl: null,
    trailerUrl: null,
  },
];

const matrixMovie = {
  id: "603",
  imdbId: "tt0133093",
  title: "The Matrix",
  year: 1999,
  overview: "A computer hacker learns about the true nature of reality.",
  runtime: 136,
  genres: ["Action", "Science Fiction"],
  rating: 8.2,
  posterUrl: "https://image.tmdb.org/t/p/w500/matrix-poster.jpg",
  backdropUrl: "https://image.tmdb.org/t/p/w1280/matrix-backdrop.jpg",
  trailerUrl: "https://www.youtube.com/watch?v=vKQi3bBA1y8",
};

describe("GET /movies/search", () => {
  it("returns transformed results with genre names", async () => {
    mockTmdbFetch(searchRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/search?title=matrix&year=1999"), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(res.headers.get("x-cache")).toBe("MISS");
    expect(await res.json()).toEqual({ results: matrixResults });
  });

  it("looks up the genre list once across different searches", async () => {
    const fetchMock = mockTmdbFetch(searchRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request("http://x/movies/search?title=matrix"), env);
    const res = await app.fetch(new Request("http://x/movies/search?title=reloaded"), env);

    expect(await res.json()).toEqual({ results: matrixResults });
    expect(fetchMock.mock.calls.map((call) => new URL(String(call[0])).pathname)).toEqual([
      "/3/search/movie",
      "/3/genre/movie/list",
      "/3/search/movie",
    ]);
  });

  it.each([
    404, 500,
  ])("returns results without genres and does not cache them when the genre list is %i", async (status) => {
    mockTmdbFetch([
      { match: pathIs("/3/search/movie"), body: matrixSearch },
      { match: pathIs("/3/genre/movie/list"), body: {}, status },
    ]);

    const app = createApp();
    const { env, store } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/search?title=matrix"), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      results: matrixResults.map((movie) => ({ ...movie, genres: [] })),
    });
    expect(store.size).toBe(0);
    expect(console.error).toHaveBeenCalledWith("movie genre lookup failed:", expect.any(Error));
  });

  it("returns empty results on no match", async () => {
    mockTmdbFetch([{ match: pathIs("/3/search/movie"), body: { results: [] } }]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/search?title=xyzxyz"), env);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ results: [] });
  });

  it("returns 400 when title is missing", async () => {
    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/search"), env);

    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const body = (await res.json()) as { error: { message: string; details: unknown } };
    expect(body.error.message).toBe("Validation error");
    expect(body.error.details).toBeDefined();
  });

  it("returns 400 when title is empty", async () => {
    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/search?title="), env);

    expect(res.status).toBe(400);
  });

  it("caches search results across calls", async () => {
    const fetchMock = mockTmdbFetch(searchRoutes);

    const app = createApp();
    const { env } = createMockEnv();

    const first = await app.fetch(new Request("http://x/movies/search?title=matrix"), env);
    expect(first.headers.get("x-cache")).toBe("MISS");
    await first.json();

    const second = await app.fetch(new Request("http://x/movies/search?title=matrix"), env);
    expect(second.headers.get("x-cache")).toBe("HIT");
    await second.json();

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not cache empty results", async () => {
    const fetchMock = mockTmdbFetch([{ match: pathIs("/3/search/movie"), body: { results: [] } }]);

    const app = createApp();
    const { env, store } = createMockEnv();

    await app.fetch(new Request("http://x/movies/search?title=xyzxyz"), env);

    expect(store.size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe.each([
  { list: "popular", tmdbPath: "/3/discover/movie" },
  { list: "trending", tmdbPath: "/3/trending/movie/week" },
])("GET /movies/$list", ({ list, tmdbPath }) => {
  const listRoutes = [
    { match: pathIs(tmdbPath), body: matrixSearch },
    { match: pathIs("/3/genre/movie/list"), body: movieGenres },
  ];

  it("returns transformed results with genre names", async () => {
    const fetchMock = mockTmdbFetch(listRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/movies/${list}`), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(res.headers.get("x-cache")).toBe("MISS");
    expect(await res.json()).toEqual({ results: matrixResults });
    expect(new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams.get("page")).toBe("1");
  });

  it("passes the page on to TMDB and caches each page separately", async () => {
    const fetchMock = mockTmdbFetch(listRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request(`http://x/movies/${list}`), env);
    const second = await app.fetch(new Request(`http://x/movies/${list}?page=2`), env);
    const third = await app.fetch(new Request(`http://x/movies/${list}?page=2`), env);

    expect(second.headers.get("x-cache")).toBe("MISS");
    expect(third.headers.get("x-cache")).toBe("HIT");
    expect(third.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(await third.json()).toEqual({ results: matrixResults });
    expect(
      fetchMock.mock.calls
        .map((call) => new URL(String(call[0])))
        .filter((url) => url.pathname === tmdbPath)
        .map((url) => url.searchParams.get("page")),
    ).toEqual(["1", "2"]);
  });

  it("refreshes a cached list after an hour", async () => {
    mockTmdbFetch(listRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request(`http://x/movies/${list}`), env);

    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61 * 60 * 1000);
    const res = await app.fetch(new Request(`http://x/movies/${list}`), env);

    expect(res.headers.get("x-cache")).toBe("MISS");
  });

  it("tells clients not to cache results without genres", async () => {
    mockTmdbFetch([{ match: pathIs(tmdbPath), body: matrixSearch }]);

    const app = createApp();
    const { env, store } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/movies/${list}`), env);

    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      results: matrixResults.map((movie) => ({ ...movie, genres: [] })),
    });
    expect(store.size).toBe(0);
  });

  it("returns 502 and caches nothing when TMDB answers 404", async () => {
    mockTmdbFetch([]);

    const app = createApp();
    const { env, store } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/movies/${list}`), env);

    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: { message: "TMDB returned 404" } });
    expect(store.size).toBe(0);
  });

  it("serves the stale list when TMDB answers 404", async () => {
    mockTmdbFetch(listRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request(`http://x/movies/${list}`), env);

    vi.unstubAllGlobals();
    mockTmdbFetch([]);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * 60 * 60 * 1000);
    const res = await app.fetch(new Request(`http://x/movies/${list}`), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("x-cache")).toBe("STALE");
    expect(await res.json()).toEqual({ results: matrixResults });
  });

  it.each(["0", "501", "1.5", "abc"])("returns 400 when page is %s", async (page) => {
    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/movies/${list}?page=${page}`), env);

    expect(res.status).toBe(400);
  });
});

describe("GET /movies/popular", () => {
  it("asks for the most voted movies released six months to three years ago", async () => {
    const fetchMock = mockTmdbFetch([{ match: pathIs("/3/discover/movie"), body: matrixSearch }]);
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 7, 31));

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request("http://x/movies/popular"), env);

    const { api_key: _apiKey, ...query } = Object.fromEntries(
      new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams,
    );
    expect(query).toEqual({
      "primary_release_date.gte": "2023-08-01",
      "primary_release_date.lte": "2026-02-01",
      page: "1",
      sort_by: "vote_count.desc",
    });
  });
});

describe("GET /movies/{id}", () => {
  it("returns transformed movie details", async () => {
    mockTmdbFetch([{ match: pathIs("/3/movie/603"), body: matrixDetails }]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/603"), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=604800");
    expect(res.headers.get("x-cache")).toBe("MISS");

    expect(await res.json()).toEqual(matrixMovie);
  });

  it.each(["", null, undefined])("returns a null imdbId when TMDB sends %j", async (imdbId) => {
    mockTmdbFetch([{ match: pathIs("/3/movie/603"), body: { ...matrixDetails, imdb_id: imdbId } }]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/603"), env);

    expect(await res.json()).toEqual({ ...matrixMovie, imdbId: null });
  });

  it("requests TMDB with videos appended", async () => {
    const fetchMock = mockTmdbFetch([{ match: pathIs("/3/movie/603"), body: matrixDetails }]);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request("http://x/movies/603"), env);

    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toContain("append_to_response=videos");
  });

  it("returns 404 on unknown id", async () => {
    mockTmdbFetch([]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/999999"), env);

    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("999999");
  });

  it("returns 502 on TMDB failure with no cache", async () => {
    mockTmdbFetch([{ match: pathStarts("/3/movie/"), body: { status: "err" }, status: 500 }]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/movies/603"), env);

    expect(res.status).toBe(502);
  });

  it("serves stale cache on TMDB failure", async () => {
    const app = createApp();
    const { env } = createMockEnv();

    // Warm the cache
    mockTmdbFetch([{ match: pathIs("/3/movie/603"), body: matrixDetails }]);
    await app.fetch(new Request("http://x/movies/603"), env);

    // Now simulate TMDB failure and verify stale serve
    vi.unstubAllGlobals();
    mockTmdbFetch([{ match: pathStarts("/3/movie/"), body: { err: true }, status: 500 }]);

    // Fast-forward past TTL by overriding Date.now temporarily
    const realNow = Date.now;
    const fakeNow = realNow() + 8 * 24 * 60 * 60 * 1000; // 8 days later
    vi.spyOn(Date, "now").mockReturnValue(fakeNow);

    const res = await app.fetch(new Request("http://x/movies/603"), env);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-cache")).toBe("STALE");
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.id).toBe("603");
  });

  it("caches movie details across calls", async () => {
    const fetchMock = mockTmdbFetch([{ match: pathIs("/3/movie/603"), body: matrixDetails }]);

    const app = createApp();
    const { env } = createMockEnv();

    const first = await app.fetch(new Request("http://x/movies/603"), env);
    expect(first.headers.get("x-cache")).toBe("MISS");
    await first.json();

    const second = await app.fetch(new Request("http://x/movies/603"), env);
    expect(second.headers.get("x-cache")).toBe("HIT");
    await second.json();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
