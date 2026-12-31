// node --test scripts/
// Accessible PDFs: pictures without a description (src/lib/latex/accessible.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makesTaggedPdf, picturesWithoutDescription } from "../src/lib/latex/accessible.ts";

const bare = (doc) => picturesWithoutDescription(doc).map((p) => doc.slice(p.from, p.to));
/** The text after “Add a description”, with the cursor as `|`. */
function described(doc) {
  const p = picturesWithoutDescription(doc)[0];
  if (p.empty != null) return `${doc.slice(0, p.empty)}|${doc.slice(p.empty)}`;
  const { at, before, after } = p.insert;
  return `${doc.slice(0, at)}${before}alt={|}${after}${doc.slice(at)}`;
}

test("only documents that ask for tagging", () => {
  assert.ok(makesTaggedPdf("\\DocumentMetadata{lang=en-US, tagging=on, tagging-setup={math/setup=mathml-SE}}\n\\documentclass{article}"));
  assert.ok(makesTaggedPdf("\\DocumentMetadata{\n  lang = en,\n  tagging = on\n}"));
  assert.ok(makesTaggedPdf("\\DocumentMetadata{testphase={phase-III,math}}"));
  for (const no of ["\\documentclass{article}", "\\DocumentMetadata{lang=en}", "\\DocumentMetadata{tagging=off}", "% \\DocumentMetadata{tagging=on}", "\\DocumentMetadata{tagging=on"]) assert.ok(!makesTaggedPdf(no), no);
});

test("pictures and drawings without a description", () => {
  assert.deepEqual(bare("\\includegraphics{a.png} and \\includegraphics[width=3cm]{b.png}"), ["\\includegraphics", "\\includegraphics[width=3cm]"]);
  assert.deepEqual(bare("\\begin{tikzpicture}\n\\draw (0,0);\n\\end{tikzpicture}"), ["\\begin{tikzpicture}"]);
  assert.equal(bare("\\begin{tikzpicture}[scale=2]\\end{tikzpicture}\\includegraphics{x}").length, 2);
  assert.equal(bare("\\includegraphics[alt={}]{a.png}").length, 1, "an empty one is none");
});

test("described, decorative, or not a picture of the document", () => {
  for (const ok of [
    "\\includegraphics[width=3cm, alt={A hill, with a sun [above]}]{a.png}",
    "\\includegraphics[alt=Hill]{a.png}",
    "\\includegraphics[artifact]{line.png}",
    "\\begin{tikzpicture}[scale=2, alt = {A curve}]\\node {\\includegraphics{x}};\\end{tikzpicture}",
    "% \\includegraphics{a.png}",
    "\\verb|\\includegraphics{a}| \\begin{verbatim}\n\\includegraphics{a}\n\\end{verbatim}",
    "\\newcommand{\\pic}[1]{\\includegraphics{#1}}",
    "\\includegraphics[width=3cm",
  ]) assert.deepEqual(bare(ok), [], ok);
});

test("a picture inside a drawing without a description is reported once", () => {
  assert.deepEqual(bare("\\begin{tikzpicture}\\node {\\includegraphics{x}};\\end{tikzpicture}"), ["\\begin{tikzpicture}"]);
});

test("adding a description leaves the cursor in it", () => {
  assert.equal(described("\\includegraphics{a.png}"), "\\includegraphics[alt={|}]{a.png}");
  assert.equal(described("\\includegraphics[width=3cm]{a.png}"), "\\includegraphics[width=3cm, alt={|}]{a.png}");
  assert.equal(described("\\includegraphics[]{a.png}"), "\\includegraphics[alt={|}]{a.png}");
  assert.equal(described("\\includegraphics[width=3cm, alt={}]{a.png}"), "\\includegraphics[width=3cm, alt={|}]{a.png}");
  assert.equal(described("\\begin{tikzpicture}\n\\end{tikzpicture}"), "\\begin{tikzpicture}[alt={|}]\n\\end{tikzpicture}");
});

test("the templates are tagged and all their pictures described", () => {
  for (const name of ["accessible-article", "accessible-talk"]) {
    const doc = readFileSync(new URL(`../src-tauri/templates/${name}.tex`, import.meta.url), "utf8");
    assert.ok(makesTaggedPdf(doc), name);
    assert.match(doc, /\\begin\{tikzpicture\}/);
    assert.deepEqual(bare(doc), [], name);
  }
});
