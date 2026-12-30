// node --test scripts/
// Finding places of a Markdown book's PDF in its source and back (src/lib/pdfSource.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceWords, pageWords, framePlaces, placeAt, isBefore, findWords, wordAt, SURE } from "../src/lib/pdfSource.ts";
import { markdownMathRanges } from "../src/lib/latex/mathRanges.ts";

const texts = (list) => list.map((w) => w.text);

test("words of the source: what also stands in the PDF, at its offset", () => {
  const md = "@frame fb-start remedial\nThe **loop** at $k_1 = alpha$ is\n[[fig:tank]] closed.\n@choice It falls -> fb-loop\n::: keyidea\n![A tank](figures/tank.png)\n@goto fb-end";
  const w = sourceWords(md, markdownMathRanges);
  assert.deepEqual(texts(w), ["the", "loop", "at", "is", "closed", "it", "falls", "tank"]);
  for (const x of w) assert.equal(md.slice(x.at, x.at + x.text.length).toLowerCase(), x.text);
});

/** A stand-in for pdf.js: `lines` are [y, text] of one page. */
const fakeDoc = (lines, dests = new Map()) => ({
  getPage: async () => ({ getTextContent: async () => ({ items: lines.map(([y, str]) => ({ str, transform: [1, 0, 0, 1, 50, y], width: str.length * 5, height: 10, hasEOL: true })) }) }),
  getDestinations: async () => dests,
  getPageIndex: async (ref) => ref.page,
});

test("words of the PDF: ligatures, words broken at the line's end, their boxes", async () => {
  const w = await pageWords(fakeDoc([[700, "The ﬁrst regu-"], [686, "lation 12 of x"]]), 0);
  assert.deepEqual(texts(w), ["the", "first", "regulation", "of"]);
  assert.ok(Math.abs(w[1].x - 70) < 3);
  assert.deepEqual([w[1].y, w[3].y], [700, 686]);
});

test("frames by their place, in the order of the PDF", async () => {
  const at = (page, y) => [{ page }, { name: "XYZ" }, 54, y, null];
  const places = await framePlaces(fakeDoc([], new Map([["f-b", at(1, 300)], ["f-a", at(0, 500)], ["f-c", at(1, 100)]])), ["a", "b", "c", "gone"]);
  assert.deepEqual(places.map((p) => p.id), ["a", "b", "c"]);
  assert.equal(placeAt(places, 0, 600), -1, "before the first");
  assert.equal(placeAt(places, 0, 100), 0);
  assert.equal(placeAt(places, 1, 700), 0, "it goes on on the next page");
  assert.equal(placeAt(places, 1, 310), 1, "the frame's own number, above its base line");
  assert.ok(isBefore(places[2], 1, 200) && !isBefore(places[2], 1, 90));
});

const list = (s) => s.split(" ").map((text, at) => ({ text, at }));

test("the same words again, with others in between", () => {
  const source = list("the added base changes the next measurement which in turn determines the next action that is feedback");
  const pdf = list("go to frame the added xx base changes the next measurement determines the next action");
  const hit = findWords(pdf, pdf.findIndex((w) => w.text === "base"), source);
  assert.deepEqual([source[hit.index].text, hit.index, hit.exact], ["base", 2, true]);
  assert.ok(hit.score >= SURE);
  // "next" stands there twice: the neighbours decide.
  assert.equal(findWords(pdf, 13, source).index, 12);
  assert.equal(findWords(pdf, 9, source).index, 5);
  // A word that is only in the PDF: the nearest one that is in both.
  const near = findWords(pdf, 5, source);
  assert.ok(!near.exact && [1, 2].includes(near.index));
  assert.ok((findWords(list("nothing like it"), 1, source)?.score ?? 0) < SURE);
});

test("the word at a point: its own line before a nearer one above", () => {
  const w = (text, x, y) => ({ text, at: 0, page: 0, x, y, width: 30, height: 10 });
  const words = [w("up", 100, 114), w("left", 20, 100), w("right", 200, 100)];
  assert.equal(words[wordAt(words, 105, 103)].text, "left");
  assert.equal(words[wordAt(words, 110, 118)].text, "up");
  assert.equal(wordAt([], 1, 1), -1);
});
