const test = require("node:test");
const assert = require("node:assert/strict");
const { startServer, httpError } = require("./helpers");

const ytSearch = {
  nextPageToken: "NEXT_TOKEN",
  items: [
    { id: { videoId: "a" }, snippet: { title: "Intro &#39;A&#39;", channelTitle: "Chan", thumbnails: { medium: { url: "https://i/a.jpg" } } } },
    { id: { channelId: "skip-me" }, snippet: { title: "A channel" } },
    { id: { videoId: "b" }, snippet: { title: "Deep dive B", channelTitle: "Chan" } },
  ],
};
// Deliberately returned in a different order than the search results.
const ytStats = {
  items: [
    { id: "b", statistics: { viewCount: "5000", likeCount: "100" }, contentDetails: { duration: "PT12M3S" } },
    { id: "a", statistics: { viewCount: "10", likeCount: "1" }, contentDetails: { duration: "PT1M" } },
  ],
};

test("GET /search joins statistics by id, ranks, decodes titles and exposes nextPageToken", async (t) => {
  const server = await startServer({
    "https://www.googleapis.com/youtube/v3/search": () => ytSearch,
    "https://www.googleapis.com/youtube/v3/videos": () => ytStats,
  });
  t.after(server.close);

  const { status, body } = await server.get("/search?q=react%20hooks");
  assert.equal(status, 200);
  assert.equal(body.nextPageToken, "NEXT_TOKEN");
  assert.deepEqual(body.youtube.map((v) => v.id), ["b", "a"]);
  assert.equal(body.youtube[0].views, 5000);
  assert.equal(body.youtube[0].duration, "PT12M3S");
  assert.equal(body.youtube[1].title, "Intro 'A'");
  assert.equal(server.calls[0].params.type, "video");
});

test("GET /search forwards the page token and caches identical requests", async (t) => {
  const server = await startServer({
    "https://www.googleapis.com/youtube/v3/search": () => ytSearch,
    "https://www.googleapis.com/youtube/v3/videos": () => ytStats,
  });
  t.after(server.close);

  const first = await server.get("/search?q=react&pageToken=NEXT_TOKEN");
  const second = await server.get("/search?q=react&pageToken=NEXT_TOKEN");
  assert.equal(first.headers.get("x-cache"), "MISS");
  assert.equal(second.headers.get("x-cache"), "HIT");
  assert.equal(server.calls.length, 2, "second request should be served from cache");
  assert.equal(server.calls[0].params.pageToken, "NEXT_TOKEN");
});

test("validation rejects empty, overly long and malformed input", async (t) => {
  const server = await startServer({});
  t.after(server.close);

  for (const path of [
    "/search?q=",
    "/search?q=%20%20",
    `/articles?q=${"x".repeat(201)}`,
    "/articles?q=ok&start=0",
    "/blogs?q=ok&start=abc",
    "/papers?q=ok&page=99",
    "/search?q=ok&pageToken=bad%20token",
  ]) {
    const { status, body } = await server.get(path);
    assert.equal(status, 400, path);
    assert.match(body.code, /INVALID_/);
    assert.equal(typeof body.error, "string");
  }
  assert.equal(server.calls.length, 0);
});

test("missing credentials return a clear 503 instead of crashing", async (t) => {
  const server = await startServer({}, { YOUTUBE_API_KEY: "", GOOGLE_CUSTOM_SEARCH_API_KEY: "" });
  t.after(server.close);

  for (const path of ["/search?q=a", "/articles?q=a", "/blogs?q=a"]) {
    const { status, body } = await server.get(path);
    assert.equal(status, 503);
    assert.equal(body.code, "SOURCE_NOT_CONFIGURED");
  }
  const health = await server.get("/health");
  assert.deepEqual(health.body.sources, { videos: false, articles: false, papers: true, blogs: false });
  assert.ok(!JSON.stringify(health.body).includes("key"));
});

test("GET /articles handles results, pagination metadata and empty responses", async (t) => {
  let empty = false;
  const server = await startServer({
    "https://www.googleapis.com/customsearch/v1": (params) =>
      empty
        ? { queries: {} }
        : {
            queries: { nextPage: [{ startIndex: params.start + 10 }] },
            items: [
              { title: "Short", link: "https://example.com/a", snippet: "x", displayLink: "example.com" },
              { title: "MDN", link: "https://developer.mozilla.org/x", snippet: "x", displayLink: "developer.mozilla.org" },
              { title: "Bad", link: "javascript:alert(1)", snippet: "x", displayLink: "evil" },
            ],
          },
  });
  t.after(server.close);

  const { status, body } = await server.get("/articles?q=css&start=11");
  assert.equal(status, 200);
  assert.equal(body.nextStartIndex, 21);
  assert.equal(body.articles.length, 2, "non-http links are dropped");
  assert.equal(body.articles[0].title, "MDN", "reputable domains get a bonus");

  empty = true;
  const none = await server.get("/articles?q=nothing");
  assert.equal(none.status, 200);
  assert.deepEqual(none.body, { articles: [], nextStartIndex: null });
});

test("GET /blogs keeps blog-like links only and searches with the blog suffix", async (t) => {
  const server = await startServer({
    "https://www.googleapis.com/customsearch/v1": () => ({
      items: [
        { title: "A post", link: "https://dev.to/post/1", snippet: "s", displayLink: "dev.to" },
        { title: "Docs", link: "https://docs.example.com/page", snippet: "s", displayLink: "docs.example.com" },
        { title: "Blog", link: "https://example.blog/x", snippet: "s", displayLink: "example.blog", pagemap: { cse_image: [{ src: "https://img/x.png" }] } },
      ],
    }),
  });
  t.after(server.close);

  const { body } = await server.get("/blogs?q=graphql");
  assert.equal(server.calls[0].params.q, "graphql blog");
  assert.deepEqual(body.blogs.map((b) => b.title), ["A post", "Blog"]);
  assert.equal(body.blogs[1].imageUrl, "https://img/x.png");
});

test("upstream quota errors map to 503 without leaking details", async (t) => {
  const server = await startServer({
    "https://www.googleapis.com/customsearch/v1": () => {
      throw httpError(429);
    },
  });
  t.after(server.close);

  const { status, body } = await server.get("/articles?q=a");
  assert.equal(status, 503);
  assert.equal(body.code, "UPSTREAM_QUOTA");
  assert.ok(!body.error.includes("g-key"));
});

test("GET /papers falls back to OpenAlex when Scholar blocks the request", async (t) => {
  const server = await startServer({
    "https://scholar.google.com": () => "<html>Our systems have detected unusual traffic</html>",
    "https://api.openalex.org/works": (params) => ({
      results: Array.from({ length: 10 }, (_, i) => ({
        display_name: `Paper ${i}`,
        doi: `https://doi.org/10.1/${i}`,
        cited_by_count: i * 10,
        publication_year: 2020,
        authorships: [{ author: { display_name: "Ada Lovelace" } }],
        abstract_inverted_index: { Hello: [0], world: [1] },
        page: params.page,
      })),
    }),
  });
  t.after(server.close);

  const { status, body } = await server.get("/papers?q=neural%20networks&page=2");
  assert.equal(status, 200);
  assert.equal(body.papers.length, 10);
  assert.equal(body.papers[0].title, "Paper 9", "sorted by score");
  assert.equal(body.papers[0].provider, "OpenAlex");
  assert.equal(body.papers[0].summary, "Hello world");
  assert.equal(body.nextPage, 3);
  assert.equal(server.calls[0].params.start, 10, "scholar page offset");
});

test("rate limiting returns 429 after the configured number of searches", async (t) => {
  const server = await startServer(
    { "https://www.googleapis.com/customsearch/v1": () => ({ items: [] }) },
    { RATE_LIMIT_PER_MINUTE: "2" }
  );
  t.after(server.close);

  await server.get("/articles?q=a");
  await server.get("/articles?q=b");
  const third = await server.get("/articles?q=c");
  assert.equal(third.status, 429);
  assert.equal(third.body.code, "RATE_LIMITED");
});

test("unknown routes return JSON 404", async (t) => {
  const server = await startServer({});
  t.after(server.close);
  const { status, body } = await server.get("/nope");
  assert.equal(status, 404);
  assert.equal(body.code, "NOT_FOUND");
});
