const express = require("express");
const cors = require("cors");
const axios = require("axios");

const { loadConfig } = require("./config");
const { ApiError } = require("./lib/errors");
const { TtlCache } = require("./lib/cache");
const { rateLimit } = require("./lib/rateLimit");
const { parseQuery, parseIntParam, parsePageToken } = require("./lib/validation");
const { createYoutubeService } = require("./services/youtube");
const { createGoogleSearch, MAX_START } = require("./services/googleSearch");
const { createPapersService, MAX_PAGE } = require("./services/papers");

/**
 * Build the Express app. `http` can be swapped for a stub in tests so no real
 * network request (or API quota) is used.
 */
function createApp({ config = loadConfig(), http } = {}) {
  const client =
    http ||
    axios.create({
      timeout: config.requestTimeoutMs,
      headers: { Accept: "application/json, text/html;q=0.9" },
    });

  const searchVideos = createYoutubeService({ http: client, apiKey: config.youtubeApiKey });
  const { searchArticles, searchBlogs } = createGoogleSearch({
    http: client,
    apiKey: config.googleApiKey,
    cx: config.googleCx,
  });
  const searchPapers = createPapersService({
    http: client,
    provider: config.papersProvider,
    email: config.openAlexEmail,
  });

  const cache = new TtlCache({ ttlMs: config.cacheTtlMs });
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });

  app.use(
    cors({
      origin:
        config.corsOrigins.length === 0
          ? true
          : (origin, callback) =>
              callback(null, !origin || config.corsOrigins.includes(origin)),
      methods: ["GET"],
    })
  );
  app.use(express.json({ limit: "10kb" }));

  app.get("/", (req, res) => {
    res.json({
      name: "Resource Search API",
      endpoints: ["/health", "/search", "/articles", "/papers", "/blogs"],
    });
  });

  // Reports which sources have credentials — never the credentials themselves.
  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      sources: {
        videos: Boolean(config.youtubeApiKey),
        articles: Boolean(config.googleApiKey && config.googleCx),
        papers: true,
        blogs: Boolean(config.googleApiKey && config.googleCx),
      },
    });
  });

  const searchLimiter = rateLimit({ limit: config.rateLimitPerMinute });

  /** Wrap a handler with validation errors, caching and JSON error output. */
  const cached = (name, handler) => async (req, res, next) => {
    try {
      const params = handler.parse(req.query);
      const key = `${name}:${JSON.stringify(params)}`;
      let body = cache.get(key);
      if (!body) {
        body = await handler.run(params);
        cache.set(key, body);
        res.setHeader("X-Cache", "MISS");
      } else {
        res.setHeader("X-Cache", "HIT");
      }
      res.setHeader("Cache-Control", "public, max-age=300");
      res.json(body);
    } catch (error) {
      next(error);
    }
  };

  app.get(
    "/search",
    searchLimiter,
    cached("videos", {
      parse: (q) => ({ q: parseQuery(q.q), pageToken: parsePageToken(q.pageToken) }),
      run: async ({ q, pageToken }) => {
        const { videos, nextPageToken } = await searchVideos(q, pageToken);
        return { youtube: videos, nextPageToken };
      },
    })
  );

  app.get(
    "/articles",
    searchLimiter,
    cached("articles", {
      parse: (q) => ({
        q: parseQuery(q.q),
        start: parseIntParam(q.start, { name: "start", min: 1, max: MAX_START, fallback: 1 }),
      }),
      run: ({ q, start }) => searchArticles(q, start),
    })
  );

  app.get(
    "/papers",
    searchLimiter,
    cached("papers", {
      parse: (q) => ({
        q: parseQuery(q.q),
        page: parseIntParam(q.page, { name: "page", min: 1, max: MAX_PAGE, fallback: 1 }),
      }),
      run: ({ q, page }) => searchPapers(q, page),
    })
  );

  app.get(
    "/blogs",
    searchLimiter,
    cached("blogs", {
      parse: (q) => ({
        q: parseQuery(q.q),
        start: parseIntParam(q.start, { name: "start", min: 1, max: MAX_START, fallback: 1 }),
      }),
      run: ({ q, start }) => searchBlogs(q, start),
    })
  );

  app.use((req, res) => {
    res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error instanceof ApiError) {
      if (error.status >= 500) console.warn(`[${error.code}] ${req.path}: ${error.message}`);
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    console.error(`Unexpected error on ${req.path}:`, error.message);
    return res.status(500).json({ error: "Something went wrong.", code: "INTERNAL_ERROR" });
  });

  return app;
}

module.exports = { createApp };
