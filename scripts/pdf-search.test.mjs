// node --test scripts/
// Searching the text of a PDF (src/lib/pdfSearch.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pageText, plainQuery, findOnPage, partCorners } from "../src/lib/pdfSearch.ts";

/** Items of a page: every string is a line of its own, `[...]` holds several pieces of one line. */
const page = (...lines) =>
  pageText(
    lines.flatMap((l, n) => {
      const pieces = [l].flat();
      return pieces.map((str, i) => ({ str, transform: [10, 0, 0, 10, 50, 700 - 14 * n], width: str.length * 5, height: 10, hasEOL: i === pieces.length - 1 }));
    }),
  );
const find = (p, q) => findOnPage(p, plainQuery(q)).map((parts) => parts.map((x) => p.items[x.item].str.slice(x.from, x.to)).join("|"));

test("any case, ligatures, accents and math letters", () => {
  const p = page("The ﬁrst Feedback loop", "naïve 𝑥𝑦 gain");
  assert.deepEqual(find(p, "first"), ["ﬁrst"]);
  assert.deepEqual(find(p, "feedback LOOP"), ["Feedback loop"]);
  assert.deepEqual(find(p, "naive"), ["naïve"]);
  assert.deepEqual(find(p, "xy"), ["𝑥𝑦"]);
});

test("across lines and pieces, and words broken at the end of a line", () => {
  const p = page("negative", ["feed", "back is a regu-"], "lation of well-", "known systems");
  assert.deepEqual(find(p, "negative feedback"), ["negative|feed|back"]);
  assert.deepEqual(find(p, "regulation"), ["regu-|lation".replace("-", "")]);
  assert.deepEqual(find(p, "well-known"), ["well|known"]);
  assert.deepEqual(find(p, "wellknown"), ["well|known"]);
  assert.deepEqual(find(p, "  is   a "), ["is a"]);
});

test("every place once; nothing for an empty query", () => {
  const p = page("gain, gain and GAIN");
  assert.equal(find(p, "gain").length, 3);
  assert.equal(findOnPage(p, "gain", 2).length, 2);
  assert.deepEqual(find(p, "  "), []);
  assert.deepEqual(find(p, "loss"), []);
  assert.deepEqual(find(page("aaaa"), "aa"), ["aa", "aa"]);
});

test("where it is on the page, also in turned text", () => {
  const even = (item, at) => at / item.str.length;
  const [a, b, c] = partCorners({ str: "abcd", transform: [10, 0, 0, 10, 50, 700], width: 40, height: 10, hasEOL: true }, 1, 3, even);
  assert.deepEqual([a, b, c].map((p) => p.map((n) => Math.round(n * 10) / 10)), [[60, 697.8], [80, 697.8], [80, 708.5]]);
  // An axis label, reading upwards.
  const [s, e] = partCorners({ str: "abcd", transform: [0, 10, -10, 0, 50, 100], width: 40, height: 10, hasEOL: true }, 0, 4, even);
  assert.deepEqual([s, e].map((p) => p.map(Math.round)), [[52, 100], [52, 140]]);
});
