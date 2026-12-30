// node --test scripts/
// Frames of a Markdown book: finding them, and what is typed or clicked (src/lib/latex/frames.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFrames, nameQuery, targetAt, frameAt, nearness } from "../src/lib/latex/frames.ts";

const doc = [
  "@section Start", "@frame fb-start", "The body keeps", "glucose steady.", "", "@choice A pump -> fb-r-open", "@choice A loop -> fb-loop",
  "", "@frame fb-r-open remedial", "Ask again.", "@goto fb-loop", "```", "@frame not-this", "```", "@frame fb-loop", "$x$ falls",
].join("\n");

test("frames: id, detour, line and the start of the text; not in code", () => {
  assert.deepEqual(parseFrames(doc), [
    { id: "fb-start", detour: false, line: 2, text: "The body keeps glucose steady." },
    { id: "fb-r-open", detour: true, line: 9, text: "Ask again." },
    { id: "fb-loop", detour: false, line: 15, text: "$x$ falls" },
  ]);
});

test("typing a name: after ->, after @goto, in [[…]]", () => {
  assert.deepEqual(nameQuery("@choice It rises -> "), { kind: "frame", text: "" });
  assert.deepEqual(nameQuery("@choice a -> b -> fb-l"), { kind: "frame", text: "fb-l" });
  assert.deepEqual(nameQuery("@goto fb"), { kind: "frame", text: "fb" });
  assert.deepEqual(nameQuery("see frame [["), { kind: "frame", text: "" });
  assert.deepEqual(nameQuery("In [[fig:ep-"), { kind: "figure", text: "ep-" });
  for (const no of ["@choice It rises", "A -> B", "@frame fb", "[[fb-loop]] and", "text"]) assert.equal(nameQuery(no), null, no);
});

test("clicking a name", () => {
  const choice = "@choice see [[fb-a]] now -> fb-loop";
  assert.deepEqual(targetAt(choice, choice.length - 2), { kind: "frame", name: "fb-loop" });
  assert.deepEqual(targetAt(choice, choice.indexOf("fb-a")), { kind: "frame", name: "fb-a" });
  assert.equal(targetAt(choice, 9), null, "the answer's words lead nowhere");
  assert.deepEqual(targetAt("@goto fb-loop", 8), { kind: "frame", name: "fb-loop" });
  assert.deepEqual(targetAt("[[fig:ep-pathway]] shows", 7), { kind: "figure", name: "ep-pathway" });
  assert.deepEqual(targetAt("end.](figures/ep-pathway.png)", 14), { kind: "figure", name: "ep-pathway" });
  assert.equal(targetAt("[[fb-a]] text", 11), null);
});

test("near frames come first, the next ones before the previous", () => {
  const frames = parseFrames(doc);
  assert.deepEqual([1, 2, 8, 9, 99].map((l) => frameAt(frames, l)), [-1, 0, 0, 1, 2]);
  const order = [0, 1, 2, 3, 4, 5].filter((i) => i !== 2).sort((a, b) => nearness(b, 2) - nearness(a, 2));
  assert.deepEqual(order, [3, 4, 5, 1, 0]);
  assert.ok(nearness(500, 0) >= 1, "still above other chapters");
});
