// Accessible (tagged) PDFs: which documents ask for one, and which of their
// pictures have no description for screen readers. LaTeX warns about pictures it
// includes, but says nothing about a TikZ drawing: it is just missing then.
//
// Free of imports, so scripts/accessible.test.mjs can load it.

/** The text with comments, verbatim environments and `\verb` blanked out, at the same length. */
function codeOnly(doc: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  return doc
    .replace(/\\begin\{(verbatim\*?|Verbatim|lstlisting|minted|comment)\}[\s\S]*?\\end\{\1\}/g, blank)
    .replace(/\\verb\*?([^\sa-zA-Z*]).*?\1/g, blank)
    .replace(/(^|[^\\])((?:\\\\)*)%.*$/gm, (m, a: string, b: string) => a + b + blank(m.slice(a.length + b.length)));
}

/** End of the group that opens at `i` (`{…}` or `[…]`), after its bracket; -1 if it isn't closed. */
function groupEnd(s: string, i: number): number {
  const close = s[i] === "[" ? "]" : "}";
  let braces = 0;
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === close && braces === 0) return j + 1;
    else if (s[j] === "{") braces++;
    else if (s[j] === "}") braces--;
  }
  return -1;
}

/** `key = value` pairs of an option list; a key without a value has "". */
function options(list: string): Map<string, string> {
  const out = new Map<string, string>();
  let depth = 0;
  let item = "";
  const add = () => {
    const i = item.indexOf("=");
    const key = (i < 0 ? item : item.slice(0, i)).trim();
    if (key) out.set(key, i < 0 ? "" : item.slice(i + 1).trim().replace(/^\{([\s\S]*)\}$/, "$1").trim());
    item = "";
  };
  for (const c of list) {
    if (c === "{") depth++;
    if (c === "}") depth--;
    if (c === "," && depth === 0) add();
    else item += c;
  }
  add();
  return out;
}

/** Whether a document with this preamble makes a tagged PDF (`\DocumentMetadata{tagging = on, …}`). */
export function makesTaggedPdf(preamble: string): boolean {
  const code = codeOnly(preamble);
  const m = /\\DocumentMetadata\s*(?=\{)/.exec(code);
  if (!m) return false;
  const start = m.index + m[0].length;
  const end = groupEnd(code, start);
  if (end < 0) return false;
  const set = options(code.slice(start + 1, end - 1));
  // `testphase` is how it was switched on before 2025.
  return ["on", "true"].includes(set.get("tagging") ?? "") || set.has("testphase");
}

export interface BarePicture {
  from: number;
  to: number;
  kind: "picture" | "drawing";
  /** `alt` is there but empty: the place for the text. */
  empty: number | null;
  /** Where a new option goes, and what has to stand around it. */
  insert: { at: number; before: string; after: string };
}

/** Pictures and TikZ drawings that neither have a description nor are marked as decoration. */
export function picturesWithoutDescription(doc: string): BarePicture[] {
  const code = codeOnly(doc);
  const out: BarePicture[] = [];
  const drawings: number[] = []; // where the drawing we are in ends
  for (const m of code.matchAll(/\\includegraphics\s*\*?|\\begin\s*\{tikzpicture\}/g)) {
    const from = m.index;
    const drawing = m[0].startsWith("\\begin");
    // Part of a drawing: that one has the description.
    if (drawings.some((end) => from < end)) continue;
    if (drawing) {
      const end = code.indexOf("\\end{tikzpicture}", from);
      drawings.push(end < 0 ? code.length : end);
    }
    const next = from + m[0].length;
    const open = next + (/^\s*/.exec(code.slice(next))?.[0].length ?? 0);
    const has = code[open] === "[";
    const end = has ? groupEnd(code, open) : next;
    if (end < 0) continue; // still being typed
    if (!drawing) {
      // A macro's own definition (`\includegraphics{#1}`) can't have the text.
      const file = /^\s*\{([^}]*)\}/.exec(code.slice(end));
      if (!file || file[1].includes("#")) continue;
    }
    const list = has ? code.slice(open + 1, end - 1) : "";
    const set = options(list);
    const alt = set.get("alt");
    if (set.has("artifact") || set.has("actualtext") || alt) continue;
    let empty: number | null = null;
    if (alt === "") {
      const at = /(?:^|,)\s*alt\s*=\s*\{?\s*/.exec(list);
      if (at) empty = open + 1 + at.index + at[0].length;
    }
    const comma = list.trim() && !/,\s*$/.test(list) ? ", " : "";
    out.push({
      from,
      to: end,
      kind: drawing ? "drawing" : "picture",
      empty,
      insert: has ? { at: open + 1 + list.trimEnd().length, before: comma, after: "" } : { at: next, before: "[", after: "]" },
    });
  }
  return out;
}
