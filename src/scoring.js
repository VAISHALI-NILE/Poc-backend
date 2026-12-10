/**
 * Ranking heuristics carried over from the original POC.
 * Each source is ranked independently and the client shows the highest score first.
 */

// Popularity-weighted score: views dominate, likes and engagement break ties.
const calculateYoutubeScore = (video) => {
  const views = video.views || 0;
  const likes = video.likes || 0;
  const engagementRate = views > 0 ? likes / views : 0;
  return views * 0.5 + likes * 0.3 + engagementRate * 100 * 0.2;
};

// The original placeholder ("reputable-site.com") never matched anything; this
// list makes the domain bonus meaningful without changing the formula.
const REPUTABLE_DOMAINS = [
  ".edu",
  ".gov",
  ".ac.uk",
  "wikipedia.org",
  "developer.mozilla.org",
  "nature.com",
  "sciencedirect.com",
  "ieee.org",
  "acm.org",
  "arxiv.org",
  "nih.gov",
  "britannica.com",
  "freecodecamp.org",
  "geeksforgeeks.org",
  "w3schools.com",
];

const isReputable = (source = "") => {
  const host = source.toLowerCase();
  return REPUTABLE_DOMAINS.some((domain) =>
    domain.startsWith(".") ? host.endsWith(domain) : host === domain || host.endsWith(`.${domain}`)
  );
};

const calculateArticleScore = (article) => {
  const relevanceScore = (article.snippet || "").length;
  const domainScore = isReputable(article.source) ? 1 : 0;
  return relevanceScore + domainScore * 10;
};

// Citations minus age in years.
const calculatePaperScore = (paper, now = new Date()) => {
  const citations = paper.citations || 0;
  const year = parseInt(paper.date, 10);
  const recency = Number.isFinite(year) ? now.getFullYear() - year : 0;
  return citations - recency;
};

module.exports = {
  calculateYoutubeScore,
  calculateArticleScore,
  calculatePaperScore,
  isReputable,
};
