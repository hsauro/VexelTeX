// node --test scripts/
// Formulas in Markdown files, by Pandoc's rules: finding them, the symbol
// palette, the formula builder and the syntax highlighting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { StringStream } from "@codemirror/language";
import { markdownMathRanges, rangesOf, takesFormulas, mathRanges, typstMathRanges } from "../src/lib/latex/mathRanges.ts";
import { markdown } from "../src/lib/latex/markdown-mode.ts";
import { insertSymbol } from "../src/lib/math/insert.ts";
import { insertBlock, inPreamble, padPiece, formulaText } from "../src/lib/math/formula.ts";
import { fillSlots } from "../src/lib/math/typst.ts";

const found = (doc) => markdownMathRanges(doc).map((r) => (r.display ? "D:" : "") + doc.slice(r.innerFrom, r.innerTo));

test("formulas: in the text, on their own line, over several lines", () => {
  assert.deepEqual(found("a $x_1$ and $y$, then\n\n$$v = k\n  x$$\n\nend"), ["x_1", "y", "D:v = k\n  x"]);
  assert.deepEqual(found("rises by 50%: $k_4$ goes"), ["k_4"], "a % is not a comment");
  assert.deepEqual(found("@choice $0.667$ mM -> fb-compare"), ["0.667"]);
});

test("not formulas: prices, escaped dollars, code, an unfinished one", () => {
  assert.deepEqual(found("costs $5 and $6 today"), []);
  assert.deepEqual(found("\\$x$ and a $ b $ c"), []);
  assert.deepEqual(found("`$no$` $yes$\n\n```python\nx = '$no$'\n```\n$z$"), ["yes", "z"]);
  assert.deepEqual(found("open $x\n\nnext $y$"), ["y"], "it ends with its paragraph");
});

test("each kind of file has its own rules", () => {
  assert.equal(rangesOf("src/ch01.md"), markdownMathRanges);
  assert.equal(rangesOf("a.tex"), mathRanges);
  assert.equal(rangesOf("a.typ"), typstMathRanges);
  assert.ok(takesFormulas("ch.md") && takesFormulas("a.ltx") && !takesFormulas("x.py"));
});

/** The text after clicking one symbol or several; `|` is the cursor. */
function click(marked, latex) {
  let at = marked.indexOf("|");
  let doc = marked.replace("|", "");
  for (const l of [latex].flat()) {
    const e = insertSymbol(doc, at, at, l, { ranges: markdownMathRanges, markdown: true, insertBlock, inPreamble, padPiece, fillSlots, toTypst: null });
    doc = doc.slice(0, e.from) + e.insert + doc.slice(e.to);
    at = e.selFrom;
  }
  return `${doc.slice(0, at)}|${doc.slice(at)}`;
}

test("palette: what it writes is a formula for Pandoc", () => {
  assert.equal(click("rises by 50%: | goes", ["\\alpha", "\\leq", "\\beta"]), "rises by 50%: $\\alpha\\leq\\beta$| goes");
  // A space before the closing $ would undo the formula.
  assert.equal(click("the $k |$ is", "\\alpha"), "the $k \\alpha|$ is");
  assert.equal(click("the $|x$ is", "\\alpha"), "the $\\alpha |x$ is");
  assert.equal(click("so $x + |", "\\alpha"), "so $x + \\alpha |");
  assert.equal(click("$$v = |$$", "\\frac{□}{□}"), "$$v = \\frac{|}{}$$");
  for (const doc of ["the $k |$ is", "a | b"]) assert.equal(found(click(doc, "\\alpha").replace("|", "")).length, 1, doc);
});

test("formula builder: on its own line is $$…$$, never \\[", () => {
  assert.deepEqual(formulaText("x^2", "display", { markdown: true }), { text: "$$x^2$$", cursor: 7 });
  assert.equal(formulaText("a = b \\\\ = c", "display", { markdown: true }).text.startsWith("$$\\begin{aligned}"), true);
  assert.equal(formulaText("x^2", "display").text, "\\[\n  x^2\n\\]", "LaTeX as before");
});

/** [text, style] for every styled piece. */
function tokens(text) {
  const state = markdown.startState(2);
  const out = [];
  for (const line of text.split("\n")) {
    if (line === "") { markdown.blankLine(state, 2); continue; }
    const stream = new StringStream(line, 2, 2);
    while (!stream.eol()) {
      stream.start = stream.pos;
      const style = markdown.token(stream, state);
      assert.ok(stream.pos > stream.start, `no progress in “${line}”`);
      if (style) out.push([stream.current(), style]);
    }
  }
  return out;
}

test("highlighting: formulas, directives, boxes, code, emphasis", () => {
  const t = tokens("---\nchapter: 2\n---\n\n@frame fb-start remedial\nThe **loop** is *open* at $k_1$ for $5.\n@choice It falls -> fb-demand\n::: keyidea\n```python\n$x$\n```\nsnake_case_word [[fb-loop]]");
  const has = (text, style) => assert.ok(t.some(([a, b]) => a === text && b === style), `${text} as ${style} in ${JSON.stringify(t)}`);
  has("chapter", "keyword");
  has("@frame", "keyword");
  has("**loop**", "strong");
  has("*open*", "emphasis");
  has("k", "variableName.special");
  has("-> fb-demand", "atom");
  has("::: keyidea", "keyword");
  has("$x$", "string");
  has("[[fb-loop]]", "atom");
  assert.ok(!t.some(([a]) => a.includes("5") || a.includes("snake")), "a price and a name with underscores are plain text");
});

test("highlighting: a comment over several lines, and what follows it", () => {
  const t = tokens("a <!-- one $x$\n\n@goto two --> **b**\n$y$");
  assert.deepEqual(t.filter(([, s]) => s === "comment").map(([x]) => x), ["<!-- one $x$", "@goto two -->"]);
  assert.ok(t.some(([x, s]) => x === "**b**" && s === "strong"));
  assert.ok(t.some(([x, s]) => x === "y" && s === "variableName.special"));
});
