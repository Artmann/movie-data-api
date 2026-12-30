import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { createMockEnv } from "../helpers/env";
import { mockTmdbFetch, pathIs, pathStarts } from "../helpers/fetch-mock";
import { gotDetails, gotSearch, gotSeason1, showGenres } from "../helpers/tmdb-fixtures";

const gotResult = {
  id: "1399",
  imdbId: null,
  title: "Game of Thrones",
  year: 2011,
  overview: "Seven noble families...",
  genres: ["Sci-Fi & Fantasy", "Drama"],
  rating: 8.4,
  posterUrl: "https://image.tmdb.org/t/p/w500/got.jpg",
  backdropUrl: "https://image.tmdb.org/t/p/w1280/got-bg.jpg",
  trailerUrl: null,
  numberOfSeasons: 0,
};

const gotShow = {
  ...gotResult,
  imdbId: "tt0903747",
  overview: "Seven noble families fight for control of Westeros.",
  trailerUrl: "https://www.youtube.com/watch?v=giYeaKsXnsI",
  numberOfSeasons: 8,
};

describe("GET /shows/search", () => {
  it("returns transformed show results", async () => {
    mockTmdbFetch([
      { match: pathIs("/3/search/tv"), body: gotSearch },
      { match: pathIs("/3/genre/tv/list"), body: showGenres },
    ]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/search?title=thrones"), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("x-cache")).toBe("MISS");
    expect(await res.json()).toEqual({ results: [gotResult] });
  });

  it("returns results without genres when the genre list fails", async () => {
    mockTmdbFetch([
      { match: pathIs("/3/search/tv"), body: gotSearch },
      { match: pathIs("/3/genre/tv/list"), body: {}, status: 500 },
    ]);

    const app = createApp();
    const { env, store } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/search?title=thrones"), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ results: [{ ...gotResult, genres: [] }] });
    expect(store.size).toBe(0);
  });

  it("returns 400 when title is missing", async () => {
    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/search"), env);

    expect(res.status).toBe(400);
  });
});

describe.each([
  { list: "popular", tmdbPath: "/3/discover/tv" },
  { list: "trending", tmdbPath: "/3/trending/tv/week" },
])("GET /shows/$list", ({ list, tmdbPath }) => {
  const listRoutes = [
    { match: pathIs(tmdbPath), body: gotSearch },
    { match: pathIs("/3/genre/tv/list"), body: showGenres },
  ];

  it("returns transformed results with genre names", async () => {
    const fetchMock = mockTmdbFetch(listRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/shows/${list}`), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(res.headers.get("x-cache")).toBe("MISS");
    expect(await res.json()).toEqual({ results: [gotResult] });
    expect(new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams.get("page")).toBe("1");
  });

  it("passes the page on to TMDB and caches each page separately", async () => {
    const fetchMock = mockTmdbFetch(listRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request(`http://x/shows/${list}`), env);
    const second = await app.fetch(new Request(`http://x/shows/${list}?page=2`), env);
    const third = await app.fetch(new Request(`http://x/shows/${list}?page=2`), env);

    expect(second.headers.get("x-cache")).toBe("MISS");
    expect(third.headers.get("x-cache")).toBe("HIT");
    expect(third.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(await third.json()).toEqual({ results: [gotResult] });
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
    await app.fetch(new Request(`http://x/shows/${list}`), env);

    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61 * 60 * 1000);
    const res = await app.fetch(new Request(`http://x/shows/${list}`), env);

    expect(res.headers.get("x-cache")).toBe("MISS");
  });

  it("tells clients not to cache results without genres", async () => {
    mockTmdbFetch([{ match: pathIs(tmdbPath), body: gotSearch }]);

    const app = createApp();
    const { env, store } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/shows/${list}`), env);

    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ results: [{ ...gotResult, genres: [] }] });
    expect(store.size).toBe(0);
  });

  it("returns 502 and caches nothing when TMDB answers 404", async () => {
    mockTmdbFetch([]);

    const app = createApp();
    const { env, store } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/shows/${list}`), env);

    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: { message: "TMDB returned 404" } });
    expect(store.size).toBe(0);
  });

  it("serves the stale list when TMDB answers 404", async () => {
    mockTmdbFetch(listRoutes);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request(`http://x/shows/${list}`), env);

    vi.unstubAllGlobals();
    mockTmdbFetch([]);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * 60 * 60 * 1000);
    const res = await app.fetch(new Request(`http://x/shows/${list}`), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("x-cache")).toBe("STALE");
    expect(await res.json()).toEqual({ results: [gotResult] });
  });

  it.each(["0", "501", "1.5", "abc"])("returns 400 when page is %s", async (page) => {
    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request(`http://x/shows/${list}?page=${page}`), env);

    expect(res.status).toBe(400);
  });
});

describe("GET /shows/popular", () => {
  it("asks for the most voted shows released six months to three years ago", async () => {
    const fetchMock = mockTmdbFetch([{ match: pathIs("/3/discover/tv"), body: gotSearch }]);
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 7, 31));

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request("http://x/shows/popular"), env);

    const { api_key: _apiKey, ...query } = Object.fromEntries(
      new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams,
    );
    expect(query).toEqual({
      "first_air_date.gte": "2023-08-01",
      "first_air_date.lte": "2026-02-01",
      page: "1",
      sort_by: "vote_count.desc",
      without_genres: "10763|10764|10766|10767",
    });
  });
});

describe("GET /shows/{id}", () => {
  it("returns transformed show details with trailer", async () => {
    mockTmdbFetch([{ match: pathIs("/3/tv/1399"), body: gotDetails }]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/1399"), env);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=604800");

    expect(await res.json()).toEqual(gotShow);
  });

  it("requests TMDB with videos and external ids appended", async () => {
    const fetchMock = mockTmdbFetch([{ match: pathIs("/3/tv/1399"), body: gotDetails }]);

    const app = createApp();
    const { env } = createMockEnv();
    await app.fetch(new Request("http://x/shows/1399"), env);

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.searchParams.get("append_to_response")).toBe("videos,external_ids");
  });

  it.each([
    { imdb_id: "" },
    { imdb_id: null },
    undefined,
  ])("returns a null imdbId when external ids are %j", async (externalIds) => {
    mockTmdbFetch([
      { match: pathIs("/3/tv/1399"), body: { ...gotDetails, external_ids: externalIds } },
    ]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/1399"), env);

    expect(await res.json()).toEqual({ ...gotShow, imdbId: null });
  });

  it("returns 404 on unknown id", async () => {
    mockTmdbFetch([]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/999999"), env);

    expect(res.status).toBe(404);
  });
});

describe("GET /shows/{id}/seasons/{seasonNumber}", () => {
  it("returns season with full episode list", async () => {
    mockTmdbFetch([{ match: pathIs("/3/tv/1399/season/1"), body: gotSeason1 }]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/1399/seasons/1"), env);

    expect(res.status).toBe(200);

    expect(await res.json()).toEqual({
      seasonNumber: 1,
      name: "Season 1",
      overview: "Trouble is brewing in the Seven Kingdoms.",
      posterUrl: "https://image.tmdb.org/t/p/w500/got-s1.jpg",
      episodes: [
        {
          episodeNumber: 1,
          airDate: "2008-01-20",
          title: "Winter Is Coming",
          overview: "Lord Ned Stark is troubled by disturbing reports.",
          runtime: 62,
          stillUrl: "https://image.tmdb.org/t/p/w300/ep1.jpg",
        },
        {
          episodeNumber: 2,
          airDate: null,
          title: "The Kingsroad",
          overview: "While Bran remains in a coma...",
          runtime: 56,
          stillUrl: "https://image.tmdb.org/t/p/w300/ep2.jpg",
        },
      ],
    });
  });

  it("returns 404 when season not found", async () => {
    mockTmdbFetch([{ match: pathStarts("/3/tv/1399/season/"), body: null, status: 404 }]);

    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/1399/seasons/99"), env);

    expect(res.status).toBe(404);
  });

  it("returns 400 when seasonNumber is not a number", async () => {
    const app = createApp();
    const { env } = createMockEnv();
    const res = await app.fetch(new Request("http://x/shows/1399/seasons/abc"), env);

    expect(res.status).toBe(400);
  });
});
