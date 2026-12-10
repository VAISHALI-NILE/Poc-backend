const { calculateArticleScore } = require("../scoring");
const { notConfigured, fromUpstream } = require("../lib/errors");
const { clean, safeUrl } = require("../lib/text");

// Google Custom Search returns at most 100 results (start + 10 <= 101).
const MAX_START = 91;

const nextStart = (data, startIndex) => {
  const next = data?.queries?.nextPage?.[0]?.startIndex;
  if (next && next <= MAX_START) return next;
  // Older behaviour: assume 10 per page when the API omits paging metadata.
  if (!data?.queries && (data?.items || []).length === 10 && startIndex + 10 <= MAX_START) {
    return startIndex + 10;
  }
  return null;
};

const thumbnailFor = (item) =>
  safeUrl(item.pagemap?.cse_image?.[0]?.src || item.pagemap?.cse_thumbnail?.[0]?.src || "");

function createGoogleSearch({ http, apiKey, cx }) {
  const request = async (query, startIndex, source) => {
    if (!apiKey || !cx) throw notConfigured(source);
    try {
      const response = await http.get("https://www.googleapis.com/customsearch/v1", {
        params: { q: query, key: apiKey, cx, start: startIndex },
      });
      return response.data || {};
    } catch (error) {
      throw fromUpstream(error, source);
    }
  };

  async function searchArticles(query, startIndex = 1) {
    const data = await request(query, startIndex, "Articles");
    const articles = (data.items || [])
      .map((item) => {
        const article = {
          title: clean(item.title),
          url: safeUrl(item.link),
          snippet: clean(item.snippet),
          source: item.displayLink || "",
          thumbnail: thumbnailFor(item),
        };
        article.score = calculateArticleScore(article);
        return article;
      })
      .filter((article) => article.url)
      .sort((a, b) => b.score - a.score);

    return { articles, nextStartIndex: nextStart(data, startIndex) };
  }

  async function searchBlogs(query, startIndex = 1) {
    const data = await request(`${query} blog`, startIndex, "Blogs");
    const blogs = (data.items || [])
      .filter((item) => /blog|post/i.test(item.link || ""))
      .map((item) => ({
        title: clean(item.title),
        url: safeUrl(item.link),
        snippet: clean(item.snippet),
        source: item.displayLink || "",
        imageUrl: thumbnailFor(item),
      }))
      .filter((blog) => blog.url);

    return { blogs, nextStartIndex: nextStart(data, startIndex) };
  }

  return { searchArticles, searchBlogs };
}

module.exports = { createGoogleSearch, MAX_START };
