/**
 * Central configuration. All values come from environment variables so that
 * secrets never live in source control. See README.md for the full list.
 */
const parseList = (value) =>
  (value || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

const toInt = (value, fallback) => {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

function loadConfig(env = process.env) {
  return {
    port: toInt(env.PORT, 3000),
    youtubeApiKey: env.YOUTUBE_API_KEY || "",
    googleApiKey: env.GOOGLE_CUSTOM_SEARCH_API_KEY || "",
    googleCx: env.GOOGLE_CUSTOM_SEARCH_CX || "",
    // "auto" tries Google Scholar first and falls back to OpenAlex when Scholar
    // blocks the request. "scholar" or "openalex" force a single provider.
    papersProvider: (env.PAPERS_PROVIDER || "auto").toLowerCase(),
    openAlexEmail: env.OPENALEX_EMAIL || "",
    // Empty list = allow every origin (the original behaviour).
    corsOrigins: parseList(env.CORS_ORIGINS),
    cacheTtlMs: toInt(env.CACHE_TTL_SECONDS, 600) * 1000,
    rateLimitPerMinute: toInt(env.RATE_LIMIT_PER_MINUTE, 60),
    requestTimeoutMs: toInt(env.UPSTREAM_TIMEOUT_MS, 10000),
  };
}

module.exports = { loadConfig };
