const { ApiError } = require("./errors");

const MAX_QUERY_LENGTH = 200;

function parseQuery(raw) {
  const q = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!q) {
    throw new ApiError(400, "INVALID_QUERY", "Please provide a search term.");
  }
  if (q.length > MAX_QUERY_LENGTH) {
    throw new ApiError(
      400,
      "INVALID_QUERY",
      `Search terms must be ${MAX_QUERY_LENGTH} characters or fewer.`
    );
  }
  return q;
}

function parseIntParam(raw, { name, min, max, fallback }) {
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ApiError(
      400,
      "INVALID_PARAMETER",
      `"${name}" must be a whole number between ${min} and ${max}.`
    );
  }
  return value;
}

function parsePageToken(raw) {
  if (raw === undefined || raw === "") return "";
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(raw)) {
    throw new ApiError(400, "INVALID_PARAMETER", '"pageToken" is not valid.');
  }
  return raw;
}

module.exports = { parseQuery, parseIntParam, parsePageToken, MAX_QUERY_LENGTH };
