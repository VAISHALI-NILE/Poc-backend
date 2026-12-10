const test = require("node:test");
const assert = require("node:assert/strict");
const { parseScholarHtml, abstractFromIndex } = require("../src/services/papers");
const { calculatePaperScore, isReputable } = require("../src/scoring");
const { decodeEntities, safeUrl } = require("../src/lib/text");

test("parseScholarHtml extracts title, citations, year and authors", () => {
  const html = `
    <div class="gs_ri">
      <h3 class="gs_rt"><a href="https://example.org/paper">Attention Is All You Need</a></h3>
      <div class="gs_a">A Vaswani, N Shazeer - Advances in neural information processing, 2017 - proceedings.neurips.cc</div>
      <div class="gs_rs">The dominant sequence transduction models…</div>
      <div class="gs_fl">Save Cite Cited by 120000 Related articles All 60 versions</div>
    </div>`;
  const [paper] = parseScholarHtml(html);
  assert.equal(paper.title, "Attention Is All You Need");
  assert.equal(paper.citations, 120000);
  assert.equal(paper.date, "2017");
  assert.equal(paper.authors, "A Vaswani, N Shazeer");
  assert.equal(paper.url, "https://example.org/paper");
});

test("parseScholarHtml detects captcha pages", () => {
  assert.throws(() => parseScholarHtml('<div id="gs_captcha_ccl"></div>'), /blocked/);
});

test("abstractFromIndex rebuilds text in order", () => {
  assert.equal(abstractFromIndex({ world: [1], hello: [0], again: [2] }), "hello world again");
  assert.equal(abstractFromIndex(null), "");
});

test("scoring helpers", () => {
  assert.equal(calculatePaperScore({ citations: 50, date: "2020" }, new Date("2025-01-01")), 45);
  assert.ok(isReputable("cs.stanford.edu"));
  assert.ok(isReputable("en.wikipedia.org"));
  assert.ok(!isReputable("notwikipedia.org.evil.com"));
});

test("text helpers decode entities and reject unsafe URLs", () => {
  assert.equal(decodeEntities("Tom &amp; Jerry&#39;s &quot;show&quot;"), `Tom & Jerry's "show"`);
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("https://ok.com/x"), "https://ok.com/x");
});
