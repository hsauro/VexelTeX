// Searching the text of a PDF. What a reader sees as one phrase is in pieces in
// the file: lines, words broken with a hyphen, ligatures (ﬁ), letters from a
// math font. So both the text and the query are brought into one plain form,
// and every letter of it remembers where it came from.
//
// Free of imports apart from types, so node can load it (scripts/pdf-search.test.mjs).

/** A text item of pdf.js (`getTextContent`), as far as it is used here. */
export interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL: boolean;
  fontName?: string;
}

/** A page's text in plain form: `text[i]` comes from character `at[i]` of item `item[i]`. */
export interface PageText {
  text: string;
  item: Int32Array;
  at: Int32Array;
  items: TextItem[];
}

const HYPHEN = /[-\u00ad\u2010\u2011]/;

/**
 * One character in plain form: lower case, without accents, ligatures and math
 * letters as ordinary ones; "" for a hyphen (it may be there only to break a
 * line) and " " for any space.
 */
function plain(c: string): string {
  if (HYPHEN.test(c)) return "";
  if (/\s/.test(c)) return " ";
  return c.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** The query in plain form; "" when there is nothing to look for. */
export function plainQuery(query: string): string {
  return [...query].map(plain).join("").replace(/ +/g, " ").trim();
}

export function pageText(items: TextItem[]): PageText {
  let text = "";
  const item: number[] = [];
  const at: number[] = [];
  const add = (s: string, i: number, k: number) => {
    for (const c of s) {
      // Runs of space count as one, and none at the start.
      if (c === " " && (text === "" || text.endsWith(" "))) continue;
      text += c;
      for (let n = 0; n < c.length; n++) {
        item.push(i);
        at.push(k);
      }
    }
  };
  let broken = false; // the line before ended with a hyphen: its word goes on
  items.forEach((it, i) => {
    const last = items[i - 1];
    const newLine = last && (last.hasEOL || Math.abs(last.transform[5] - it.transform[5]) > 4);
    if (newLine && !broken) add(" ", i, 0);
    let k = 0;
    for (const c of it.str) {
      add(plain(c), i, k);
      k += c.length;
    }
    if (it.str.trim()) broken = HYPHEN.test(it.str.trimEnd().slice(-1));
  });
  return { text, item: Int32Array.from(item), at: Int32Array.from(at), items };
}

/** A part of one item: characters `from` up to (not including) `to`. */
export interface Part {
  item: number;
  from: number;
  to: number;
}

/** Every place of `query` (in plain form) on the page, each as the parts of the items it covers. */
export function findOnPage(page: PageText, query: string, max = Infinity): Part[][] {
  const out: Part[][] = [];
  if (!query) return out;
  for (let i = page.text.indexOf(query); i >= 0 && out.length < max; i = page.text.indexOf(query, i + query.length)) {
    const parts: Part[] = [];
    for (let k = i; k < i + query.length; k++) {
      if (page.text[k] === " ") continue; // between lines it belongs to neither
      const item = page.item[k];
      const from = page.at[k];
      // A letter may take two places (a math letter outside the basic plane).
      const to = from + ((page.items[item].str.codePointAt(from) ?? 0) > 0xffff ? 2 : 1);
      const last = parts.at(-1);
      if (last?.item === item) last.to = Math.max(last.to, to);
      else parts.push({ item, from, to });
    }
    if (parts.length) out.push(parts);
  }
  return out;
}

/**
 * The corners of a part of an item, in PDF units: [x1, y1, x2, y2, …]. `share`
 * tells how far into the item a character starts (0 to 1); items can be turned.
 */
export function partCorners(item: TextItem, from: number, to: number, share: (item: TextItem, at: number) => number): number[][] {
  const [a, b, c, d, x, y] = item.transform;
  const along = Math.hypot(a, b) || 1;
  const up = Math.hypot(c, d) || 1;
  const [ux, uy] = [a / along, b / along];
  const [vx, vy] = [c / up, d / up];
  const height = item.height || up;
  const s = share(item, from) * item.width;
  const e = share(item, to) * item.width;
  // A little below the base line, for letters such as g and p.
  const point = (t: number, h: number) => [x + ux * t + vx * h, y + uy * t + vy * h];
  return [point(s, -0.22 * height), point(e, -0.22 * height), point(e, 0.85 * height), point(s, 0.85 * height)];
}
