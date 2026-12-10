/** An error that carries an HTTP status and a stable machine-readable code. */
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const notConfigured = (source) =>
  new ApiError(
    503,
    "SOURCE_NOT_CONFIGURED",
    `${source} search is not configured on the server.`
  );

/**
 * Translate an upstream (Google, YouTube, Scholar…) failure into an ApiError
 * without leaking API keys or raw upstream payloads to the client.
 */
function fromUpstream(error, source) {
  if (error instanceof ApiError) return error;
  const status = error?.response?.status;
  if (status === 429 || status === 403) {
    return new ApiError(
      503,
      "UPSTREAM_QUOTA",
      `${source} is temporarily unavailable (quota or rate limit reached).`
    );
  }
  if (error?.code === "ECONNABORTED" || error?.code === "ETIMEDOUT") {
    return new ApiError(504, "UPSTREAM_TIMEOUT", `${source} took too long to respond.`);
  }
  return new ApiError(502, "UPSTREAM_ERROR", `Could not fetch ${source.toLowerCase()}.`);
}

module.exports = { ApiError, notConfigured, fromUpstream };
