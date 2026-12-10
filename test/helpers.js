const { createApp } = require("../src/app");
const { loadConfig } = require("../src/config");

/**
 * Start the app on a random port with a fake HTTP client. `routes` maps a URL
 * prefix to a function (params, options) => data | throws.
 */
async function startServer(routes, env = {}) {
  const calls = [];
  const http = {
    async get(url, options = {}) {
      calls.push({ url, params: options.params || {} });
      const match = Object.keys(routes).find((prefix) => url.startsWith(prefix));
      if (!match) throw Object.assign(new Error(`Unexpected URL ${url}`), { code: "ENOTFOUND" });
      return { data: await routes[match](options.params || {}, options) };
    },
  };
  const config = loadConfig({
    YOUTUBE_API_KEY: "yt-key",
    GOOGLE_CUSTOM_SEARCH_API_KEY: "g-key",
    GOOGLE_CUSTOM_SEARCH_CX: "cx",
    ...env,
  });
  const app = createApp({ config, http });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path) => {
    const res = await fetch(base + path);
    return { status: res.status, headers: res.headers, body: await res.json() };
  };
  return { get, calls, close: () => new Promise((r) => server.close(r)) };
}

const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });

module.exports = { startServer, httpError };
