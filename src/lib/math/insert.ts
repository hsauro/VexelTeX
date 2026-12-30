// One click in the symbol palette: what goes into the document, and where the
// cursor is afterwards. Inside a formula the symbol goes in as it is; in the
// text it gets its own `$…$`; right beside an inline formula it joins that one,
// so several clicks in a row make one formula.
//
// Free of imports apart from types, so scripts/symbol-insert.test.mjs can load
// it; the helpers from formula.ts, typst.ts and mathRanges.ts are passed in.

import type { MathRange } from "../latex/mathRanges";
import type { Edit } from "./formula";

export interface SymbolEdit {
  from: number;
  to: number;
  insert: string;
  /** The selection afterwards. */
  selFrom: number;
  selTo: number;
}

export interface Helpers {
  ranges(doc: string): MathRange[];
  insertBlock(code: string, from: number, to: number, template: string): Edit;
  inPreamble(doc: string, pos: number): boolean;
  /** Markdown: a `$` with a space before it doesn't close a formula. */
  markdown?: boolean;
  /** Null for LaTeX; in a Typst file, how a block is written there. */
  toTypst: ((latex: string) => string) | null;
  fillSlots(text: string): { text: string; from: number; to: number };
  padPiece(text: string, before: string, after: string, typst: boolean): { text: string; shift: number };
}

const SLOT = "□";

/** Start of the paragraph `pos` is in. */
function paragraphStart(doc: string, pos: number): number {
  let start = 0;
  for (const m of doc.slice(0, pos).matchAll(/\n[ \t]*\r?\n/g)) start = m.index + m[0].length;
  return start;
}

/** The cursor follows a `$` that isn't closed yet (`$x + |`): this counts as inside a formula. */
function afterOpenDollar(doc: string, pos: number, h: Helpers): boolean {
  // The x: also where a space or nothing stands before the cursor, it is what will be typed next.
  const before = doc.slice(paragraphStart(doc, pos), pos) + "x$";
  const last = h.ranges(before).at(-1);
  return last != null && last.to === before.length && last.env === null;
}

/** Null: the selection crosses the edge of a formula, so there is no sensible edit. */
export function insertSymbol(doc: string, from: number, to: number, latex: string, h: Helpers): SymbolEdit | null {
  const typst = h.toTypst != null;
  const ranges = h.ranges(doc);
  // Between the two of a just typed `$$`: an empty formula, not the start of a display one.
  const between =
    from === to && doc[from - 1] === "$" && doc[from] === "$" && doc[from - 2] !== "$" && doc[from - 2] !== "\\" && doc[from + 1] !== "$" &&
    !ranges.some((r) => r.to === from);
  let inside = between || (!typst && h.inPreamble(doc, from));
  /** Set when the cursor goes behind the closing delimiter, this many characters on. */
  let leave: number | null = null;

  if (!inside) {
    const r = ranges.find((r) => r.from <= from && r.to >= to && (from < to || (from > r.from && from < r.to)));
    if (r) {
      // On a delimiter (or with the delimiters selected): only what is between them.
      if (from === r.from && to === r.to) leave = r.to - r.innerTo;
      from = Math.min(Math.max(from, r.innerFrom), r.innerTo);
      to = Math.max(from, Math.min(to, r.innerTo));
      inside = true;
    } else if (from === to) {
      const beside = ranges.find((r) => !r.display && r.env === null && (r.to === from || r.from === from));
      if (beside) {
        const atEnd = beside.to === from;
        from = to = atEnd ? beside.innerTo : beside.innerFrom;
        inside = true;
        if (atEnd) leave = beside.to - beside.innerTo;
      } else inside = afterOpenDollar(doc, from, h);
    } else {
      if (ranges.some((r) => r.from < to && r.to > from) || /\n[ \t]*\r?\n/.test(doc.slice(from, to))) return null;
      inside = afterOpenDollar(doc, from, h);
    }
  }

  // The symbol, with the selected text in its first empty place.
  let text: string, a: number, b: number;
  if (h.toTypst) {
    let t = h.toTypst(latex);
    const selected = doc.slice(from, to);
    if (selected && t.includes(SLOT)) t = t.replace(SLOT, () => selected);
    ({ text, from: a, to: b } = h.fillSlots(t));
    if (inside) {
      const p = h.padPiece(text, doc.slice(Math.max(0, from - 40), from), doc.slice(to, to + 1), true);
      text = p.text;
      a += p.shift;
      b += p.shift;
    }
  } else {
    // In the text the neighbours don't matter: the `$` keeps the symbol apart from them.
    const head = inside ? doc.slice(0, from) : "";
    const tail = inside ? doc.slice(to) : "";
    const e = h.insertBlock(head + doc.slice(from, to) + tail, head.length, head.length + to - from, latex);
    const raw = e.code.slice(head.length, e.code.length - tail.length);
    const slot = raw.indexOf(SLOT);
    text = raw.replaceAll(SLOT, "");
    a = b = slot >= 0 ? slot : text.length;
  }
  const atEnd = a === text.length;

  if (!inside) {
    // Several lines need an aligned block to stand in one formula.
    if (!typst && /&/.test(text) && !/\\begin\{/.test(text)) {
      const open = "\\begin{aligned} ";
      text = `${open}${text} \\end{aligned}`;
      a += open.length;
      b += open.length;
    }
    // Never `$$`: that would be the start of a display formula.
    const lead = doc[from - 1] === "$" && doc[from - 2] !== "\\" ? " $" : "$";
    const trail = doc[to] === "$" ? "$ " : "$";
    const shift = atEnd ? lead.length + 1 : lead.length;
    return { from, to, insert: lead + text + trail, selFrom: from + a + shift, selTo: from + b + shift };
  }
  if (atEnd && leave != null) return { from, to, insert: text, selFrom: from + a + leave, selTo: from + b + leave };
  // The next typed letter must not become part of the name (`\alpha` + `x`).
  if (atEnd && (typst ? /[A-Za-z]$/ : /\\[A-Za-z]+$/).test(text)) {
    const closes = h.markdown && doc[to] === "$";
    if (doc[to] !== " " && !closes) text += " ";
    if (!closes) {
      a++;
      b++;
    }
  }
  return { from, to, insert: text, selFrom: from + a, selTo: from + b };
}
