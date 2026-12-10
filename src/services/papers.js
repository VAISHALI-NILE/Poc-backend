const cheerio = require("cheerio");
const { calculatePaperScore } = require("../scoring");
const { ApiError, fromUpstream } = require("../lib/errors");
const { clean, safeUrl } = require("../lib/text");

const PAGE_SIZE = 10;
const MAX_PAGE = 10;

/** Parse a Google Scholar results page. Exported for tests. */
function parseScholarHtml(html) {
  if (/gs_captcha|unusual traffic|not a robot/i.test(html)) {
    throw new ApiError(503, "UPSTREAM_BLOCKED", "Google Scholar blocked the request.");
  }
  const $ = cheerio.load(html);
  const papers = [];
  $(".gs_ri").each((_, elem) => {
    const titleElement = $(elem).find(".gs_rt a").first();
    const title = clean(titleElement.text() || $(elem).find(".gs_rt").text());
    if (!title) return;
    const byline = clean($(elem).find(".gs_a").text());
    const citedMatch = $(elem).find(".gs_fl").text().match(/Cited by (\d+)/i);
    const yearMatch = byline.match(/\b(19|20)\d{2}\b/);
    const paper = {
      title,
      url: safeUrl(titleElement.attr("href") || ""),
      summary: clean($(elem).find(".gs_rs").text()),
      authors: clean(byline.split(" - ")[0] || ""),
      venue: clean(byline.split(" - ")[1] || ""),
      citations: citedMatch ? parseInt(citedMatch[1], 10) : 0,
      date: yearMatch ? yearMatch[0] : null,
      provider: "Google Scholar",
    };
    paper.score = calculatePaperScore(paper);
    papers.push(paper);
  });
  return papers;
}

/** Rebuild an abstract from OpenAlex's inverted index format. */
function abstractFromIndex(index) {
  if (!index || typeof index !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of positions) words[position] = word;
  }
  const text = words.filter(Boolean).join(" ");
  return text.length > 400 ? `${text.slice(0, 397).trimEnd()}…` : text;
}

function mapOpenAlexWork(work) {
  const authors = (work.authorships || [])
    .slice(0, 3)
    .map((a) => a.author?.display_name)
    .filter(Boolean);
  const more = (work.authorships || []).length > 3 ? " et al." : "";
  const paper = {
    title: clean(work.display_name || work.title),
    url: safeUrl(
      work.primary_location?.landing_page_url || work.doi || work.id || ""
    ),
    summary: clean(abstractFromIndex(work.abstract_inverted_index)),
    authors: authors.join(", ") + more,
    venue: clean(work.primary_location?.source?.display_name || ""),
    citations: work.cited_by_count || 0,
    date: work.publication_year ? String(work.publication_year) : null,
    provider: "OpenAlex",
  };
  paper.score = calculatePaperScore(paper);
  return paper;
}

function createPapersService({ http, provider = "auto", email = "" }) {
  const scholar = async (query, page) => {
    const response = await http.get("https://scholar.google.com/scholar", {
      params: { q: query, hl: "en", start: (page - 1) * PAGE_SIZE },
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      responseType: "text",
    });
    return parseScholarHtml(String(response.data || ""));
  };

  const openAlex = async (query, page) => {
    const response = await http.get("https://api.openalex.org/works", {
      params: {
        search: query,
        page,
        "per-page": PAGE_SIZE,
        ...(email ? { mailto: email } : {}),
      },
    });
    return (response.data?.results || []).map(mapOpenAlexWork).filter((p) => p.title && p.url);
  };

  return async function searchPapers(query, page = 1) {
    let papers;
    try {
      if (provider === "openalex") {
        papers = await openAlex(query, page);
      } else if (provider === "scholar") {
        papers = await scholar(query, page);
      } else {
        try {
          papers = await scholar(query, page);
          if (papers.length === 0) throw new Error("Scholar returned no parsable results");
        } catch (scholarError) {
          // Scholar frequently blocks cloud servers; OpenAlex is free and keyless.
          papers = await openAlex(query, page);
        }
      }
    } catch (error) {
      throw fromUpstream(error, "Academic papers");
    }

    papers.sort((a, b) => b.score - a.score);
    const nextPage = papers.length >= PAGE_SIZE && page < MAX_PAGE ? page + 1 : null;
    return { papers, nextPage };
  };
}

module.exports = {
  createPapersService,
  parseScholarHtml,
  abstractFromIndex,
  mapOpenAlexWork,
  MAX_PAGE,
};
