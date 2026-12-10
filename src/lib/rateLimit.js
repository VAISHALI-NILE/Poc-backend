/** Fixed-window per-IP rate limiter (no external dependency). */
function rateLimit({ limit = 60, windowMs = 60000 } = {}) {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || "unknown";
    let entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    if (hits.size > 5000) {
      for (const [ip, value] of hits) if (value.reset <= now) hits.delete(ip);
    }

    res.setHeader("RateLimit-Limit", String(limit));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, limit - entry.count)));
    if (entry.count > limit) {
      res.setHeader("Retry-After", String(Math.ceil((entry.reset - now) / 1000)));
      return res.status(429).json({
        error: "Too many searches in a short time. Please wait a moment and try again.",
        code: "RATE_LIMITED",
      });
    }
    return next();
  };
}

module.exports = { rateLimit };
