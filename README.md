# Resource Search — API

Express API behind [Resource Search](https://poc-frontend-gilt.vercel.app/). For one query it returns ranked **YouTube videos, web articles, academic papers and blog posts**.

## Setup

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm start
```

The server listens on `http://localhost:3000`. Sources whose keys are missing answer `503 SOURCE_NOT_CONFIGURED`; the other sources keep working.

### Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `YOUTUBE_API_KEY` | For videos | — | YouTube Data API v3 key |
| `GOOGLE_CUSTOM_SEARCH_API_KEY` | For articles & blogs | — | Custom Search JSON API key |
| `GOOGLE_CUSTOM_SEARCH_CX` | For articles & blogs | — | Programmable Search Engine ID |
| `PORT` | No | `3000` | HTTP port |
| `PAPERS_PROVIDER` | No | `auto` | `auto` (Scholar, then OpenAlex), `scholar` or `openalex` |
| `OPENALEX_EMAIL` | No | — | Contact email for OpenAlex's polite pool |
| `CORS_ORIGINS` | No | *(all)* | Comma-separated allowed origins |
| `CACHE_TTL_SECONDS` | No | `600` | In-memory response cache lifetime |
| `RATE_LIMIT_PER_MINUTE` | No | `60` | Searches per IP per minute |
| `UPSTREAM_TIMEOUT_MS` | No | `10000` | Timeout for calls to providers |

Never commit `.env`; it is git-ignored.

## API

All search endpoints take `q` (1–200 characters) and return JSON.

| Endpoint | Paging param | Response |
| --- | --- | --- |
| `GET /search` | `pageToken` | `{ youtube: Video[], nextPageToken }` |
| `GET /articles` | `start` (1–91) | `{ articles: Article[], nextStartIndex }` |
| `GET /papers` | `page` (1–10) | `{ papers: Paper[], nextPage }` |
| `GET /blogs` | `start` (1–91) | `{ blogs: Blog[], nextStartIndex }` |
| `GET /health` | — | `{ status, sources: { videos, articles, papers, blogs } }` |

A paging field is `null` when there are no more results. Errors look like `{ "error": "Human readable message", "code": "SOURCE_NOT_CONFIGURED" }`. The codes are `INVALID_QUERY`, `INVALID_PARAMETER`, `SOURCE_NOT_CONFIGURED`, `UPSTREAM_QUOTA`, `UPSTREAM_TIMEOUT`, `UPSTREAM_BLOCKED`, `UPSTREAM_ERROR`, `RATE_LIMITED`, `NOT_FOUND` and `INTERNAL_ERROR`.

### Ranking

- **Videos:** `views × 0.5 + likes × 0.3 + engagement × 20`
- **Articles:** snippet length, plus 10 for trusted reference domains (`.edu`, `.gov`, Wikipedia, MDN, arXiv, …)
- **Papers:** citations minus age in years

## Project structure

```
app.js                 entry point (unchanged start command: node app.js)
src/app.js             Express app factory (injectable HTTP client for tests)
src/config.js          environment configuration
src/scoring.js         ranking heuristics
src/services/          youtube.js · googleSearch.js (articles, blogs) · papers.js (Scholar + OpenAlex)
src/lib/               validation · errors · cache · rateLimit · text helpers
test/                  node:test suite with stubbed upstream APIs
```

## Tests

```bash
npm test
```

The tests stub every upstream call, so no API keys or network access are needed.
