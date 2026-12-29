// node --test scripts/
// One click in the symbol palette (src/lib/math/insert.ts).
// In the texts `|` is the cursor and «…» a selection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BLOCKS } from "../src/lib/math/catalog.ts";
import { insertSymbol } from "../src/lib/math/insert.ts";
import { insertBlock, inPreamble, padPiece } from "../src/lib/math/formula.ts";
import { fillSlots, latexToTypst } from "../src/lib/math/typst.ts";
import { mathRanges, typstMathRanges } from "../src/lib/latex/mathRanges.ts";
import { findMissingPackages } from "../src/lib/latex/packages.ts";
import { mergeStored } from "../src/lib/settingsRules.ts";

/** The text after clicking one symbol, or several in a row; null when a click is refused. */
function click(marked, latex, typst = false) {
  let from = marked.search(/[|«]/);
  let doc = marked.slice(0, from) + marked.slice(from + 1);
  let to = doc.indexOf("»");
  if (to < 0) to = from;
  else doc = doc.replace("»", "");
  for (const l of [latex].flat()) {
    const e = insertSymbol(doc, from, to, l, {
      ranges: typst ? typstMathRanges : mathRanges, insertBlock, inPreamble, padPiece, fillSlots,
      toTypst: typst ? (x) => latexToTypst(x).text : null,
    });
    if (!e) return null;
    doc = doc.slice(0, e.from) + e.insert + doc.slice(e.to);
    [from, to] = [e.selFrom, e.selTo];
  }
  return from === to ? `${doc.slice(0, from)}|${doc.slice(from)}` : `${doc.slice(0, from)}«${doc.slice(from, to)}»${doc.slice(to)}`;
}
const FRAC = "\\frac{□}{□}";
const SQRT = "\\sqrt{□}";

test("in the text: its own formula, the cursor after it", () => {
  assert.equal(click("The angle | is", "\\alpha"), "The angle $\\alpha$| is");
  assert.equal(click("a |", FRAC), "a $\\frac{|}{}$");
  assert.match(click("|", "□ &= □ \\\\ &= □"), /^\$\\begin\{aligned\} \| &=.*\\end\{aligned\}\$$/);
});

test("several clicks in a row make one formula", () => {
  assert.equal(click("see | now", ["\\alpha", "\\leq", "\\beta"]), "see $\\alpha\\leq\\beta$| now");
  assert.equal(click("|$x$", "\\alpha"), "$\\alpha |x$");
});

test("inside a formula: as it is, apart from the next typed letter", () => {
  assert.equal(click("$a |$", "\\leq"), "$a \\leq |$");
  assert.equal(click("$a | b$", "\\leq"), "$a \\leq |b$");
  assert.equal(click("$|x$", "\\alpha"), "$\\alpha |x$");
  assert.equal(click("$\\frac{|}{}$", "\\pi"), "$\\frac{\\pi |}{}$");
  assert.equal(click("$x^|$", FRAC), "$x^{\\frac{|}{}}$");
  assert.equal(click("\\begin{align}\n  a &| b\n\\end{align}", "="), "\\begin{align}\n  a &=| b\n\\end{align}");
});

test("a formula that is only being typed", () => {
  assert.equal(click("so $|$ holds", "\\alpha"), "so $\\alpha |$ holds");
  assert.equal(click("so $x + |", "\\alpha"), "so $x + \\alpha |");
  assert.equal(click("costs \\$5 |", "\\alpha"), "costs \\$5 $\\alpha$|");
  assert.equal(click("open $x\n\nnext |", "\\alpha"), "open $x\n\nnext $\\alpha$|");
});

test("selected text goes into the symbol", () => {
  assert.equal(click("let «x» be", SQRT), "let $\\sqrt{x}$| be");
  assert.equal(click("$a + «x»$", SQRT), "$a + \\sqrt{x}|$");
  assert.equal(click("let «$x$» be", SQRT), "let $\\sqrt{x}$| be");
  assert.equal(click("«a $x$» b", SQRT), null);
});

test("never a $$ by accident, and no $ in the preamble", () => {
  assert.equal(click("$$x$$|", "\\alpha"), "$$x$$ $\\alpha$|");
  assert.equal(click("\\newcommand{\\e}{|}\n\\begin{document}", "\\epsilon"), "\\newcommand{\\e}{\\epsilon |}\n\\begin{document}");
});

test("Typst", () => {
  assert.equal(click("the |", "\\alpha", true), "the $alpha$|");
  assert.equal(click("the |", ["\\alpha", "\\beta"], true), "the $alpha beta$|");
  assert.equal(click("$a |$", "\\leq", true), "$a <=|$");
  assert.equal(click("$|$", FRAC, true), '$frac(«""», "")$');
  assert.equal(click("let «x» be", SQRT, true), "let $sqrt(x)$| be");
});

test("every block leaves one closed formula and no box behind", () => {
  for (const typst of [false, true]) {
    for (const b of BLOCKS) {
      const at = "text ".length;
      const e = insertSymbol("text  more", at, at, b.latex, {
        ranges: typst ? typstMathRanges : mathRanges, insertBlock, inPreamble, padPiece, fillSlots,
        toTypst: typst ? (x) => latexToTypst(x).text : null,
      });
      const out = "text " + e.insert + " more";
      assert.ok(!out.includes("□"), b.id);
      const found = (typst ? typstMathRanges : mathRanges)(out);
      // A Typst box holds a formula of its own ($…$ inside #box), so there it can be more than one.
      assert.ok(typst && b.id === "boxed" ? found.length > 0 : found.length === 1, `${b.id}: ${out}`);
    }
  }
});

test("the symbols' packages are known", () => {
  const doc = "\\documentclass{article}\n\\begin{document}\n\\end{document}";
  for (const c of ["\\lesssim", "\\varkappa", "\\nleq", "\\mathfrak{g}", "\\leadsto"]) assert.deepEqual(findMissingPackages(c, doc).map((m) => m.pkg), ["amssymb"], c);
  for (const c of ["\\alpha", "\\Xi", "\\prec", "\\models"]) assert.deepEqual(findMissingPackages(c, doc), [], c);
});

test("whether the palette is open, and its tab, survive a restart", () => {
  const src = readFileSync(new URL("../src/lib/settings.svelte.ts", import.meta.url), "utf8");
  assert.match(src, /symbolsOpen: false, symbolsTab: "Greek"/);
  const defaults = { layout: { symbolsOpen: false, symbolsTab: "Greek" } };
  const saved = { layout: { symbolsOpen: true, symbolsTab: "Arrows" } };
  assert.deepEqual(mergeStored(defaults, JSON.parse(JSON.stringify(saved))), saved);
  assert.deepEqual(mergeStored(defaults, { layout: { tree: 1 } }), defaults);
});

test("no button is only an empty box: letter styles show a sample letter", async () => {
  const { default: katex } = await import("katex");
  const { tileSource } = await import("../src/lib/math/formula.ts");
  for (const b of BLOCKS) {
    const html = katex.renderToString(tileSource(b), { strict: "ignore", trust: true, output: "html" });
    const shows = /<svg|class="[^"]*(frac-line|overline-line|underline-line|fbox)/.test(html) || html.replace(/<[^>]*>/g, "").replace(/[\s\u200b]|X/g, "") !== "";
    // Two or more boxes show by their places what the block does.
    assert.ok(shows || b.latex.split("□").length > 2, b.id);
  }
  assert.equal(tileSource({ id: "mathbb", latex: "\\mathbb{□}" }), "\\mathbb{A}");
  assert.equal(click("$|$", "\\mathbb{□}"), "$\\mathbb{|}$");
});
