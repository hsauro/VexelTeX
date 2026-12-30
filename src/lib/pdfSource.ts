// From a place in the PDF of a Markdown book to its source and back. SyncTeX
// can't do it: the TeX files in between are made by the book's build script.
// What helps instead: every frame is a named place in the PDF (`f-<id>`), and
// within a frame the words around the click are found again in the Markdown.
//
// Free of imports apart from types, so node can load it (scripts/pdf-source.test.mjs).

import type { PDFDocumentProxy } from "pdfjs-dist";

/** A frame's place in the PDF: page index and height above the page's lower edge (PDF units). */
export interface Place {
  id: string;
  page: number;
  y: number;
}

/** A word with where it is: in the source an offset, in the PDF a box. */
export interface Word {
  text: string;
  at: number;
}

export interface PdfWord extends Word {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

// ---------- Words of the source ----------

const blank = (s: string) => s.replace(/[^\n]/g, " ");

/**
 * The words of a piece of Markdown that also stand in the PDF, with their
 * offsets: without formulas, frame names and the build script's directives.
 */
export function sourceWords(text: string, formulas: (doc: string) => { from: number; to: number }[]): Word[] {
  let s = text;
  for (const r of formulas(text)) s = s.slice(0, r.from) + blank(s.slice(r.from, r.to)) + s.slice(r.to);
  s = s
    .replace(/^[ \t]*@(?:frame|goto)\b.*$/gm, blank)
    .replace(/^[ \t]*@[a-z]+\b/gm, blank)
    .replace(/->[ \t]*[\w-]+[ \t]*$/gm, blank)
    .replace(/^[ \t]*(?::::|```).*$/gm, blank)
    .replace(/\[\[[^\]\n]*\]\]/g, blank)
    .replace(/\]\([^)\n]*\)/g, blank)
    .replace(/<!--[\s\S]*?-->/g, blank);
  return words(s);
}

function words(s: string): Word[] {
  const out: Word[] = [];
  // A word the PDF broke at the end of a line is one word again.
  for (const m of s.matchAll(/\p{L}+(?:-\n\p{L}+)*/gu)) {
    const text = m[0].replace(/-\n/g, "").toLowerCase();
    if (text.length > 1) out.push({ text, at: m.index });
  }
  return out;
}

// ---------- Words of the PDF ----------

/** The words of one page in reading order; ligatures (ﬁ) as letters. */
export async function pageWords(doc: PDFDocumentProxy, page: number): Promise<PdfWord[]> {
  const content = await (await doc.getPage(page + 1)).getTextContent();
  let text = "";
  const pieces: { from: number; to: number; x: number; y: number; width: number; height: number }[] = [];
  for (const item of content.items) {
    if (!("str" in item)) continue;
    const last = pieces.at(-1);
    const [, , , , x, y] = item.transform as number[];
    if (last && Math.abs(last.y - y) > 4 && !text.endsWith("\n")) text += "\n";
    const str = item.str.normalize("NFKC");
    if (str) pieces.push({ from: text.length, to: text.length + str.length, x, y, width: item.width, height: item.height || 10 });
    text += str;
    if (item.hasEOL && !text.endsWith("\n")) text += "\n";
  }
  let p = 0;
  return words(text).map((w) => {
    while (p < pieces.length - 1 && pieces[p].to <= w.at) p++;
    const piece = pieces[p];
    const one = piece.width / Math.max(1, piece.to - piece.from);
    return { ...w, page, x: piece.x + (w.at - piece.from) * one, y: piece.y, width: w.text.length * one, height: piece.height };
  });
}

/** The places of the frames `ids`, in the order of the PDF. */
export async function framePlaces(doc: PDFDocumentProxy, ids: Iterable<string>): Promise<Place[]> {
  const named = (await doc.getDestinations()) as unknown;
  const get = (name: string): unknown[] | undefined => (named instanceof Map ? named.get(name) : (named as Record<string, unknown[]>)[name]);
  const out: Place[] = [];
  for (const id of ids) {
    const dest = get(`f-${id}`) ?? get(id);
    if (!dest) continue;
    const [ref, mode, , top] = dest as [Parameters<PDFDocumentProxy["getPageIndex"]>[0] | number, { name: string }, number | null, number | null];
    if (mode.name !== "XYZ" || top == null) continue;
    out.push({ id, page: typeof ref === "number" ? ref : await doc.getPageIndex(ref), y: top });
  }
  return out.sort((a, b) => a.page - b.page || b.y - a.y);
}

/** A frame's place is the base line of its number: its digits stand above it. */
const NUMBER_HEIGHT = 16;

/** Whether a point of the PDF comes before `place` in reading order. */
export function isBefore(place: Place, page: number, y: number): boolean {
  return page < place.page || (page === place.page && y > place.y + NUMBER_HEIGHT);
}

/** The last frame that starts before the point: index into `places`, or -1. */
export function placeAt(places: Place[], page: number, y: number): number {
  let i = -1;
  while (i + 1 < places.length && !isBefore(places[i + 1], page, y)) i++;
  return i;
}

// ---------- Finding the same words again ----------

export interface Match {
  /** Index of the word in `b` that belongs to `at` in `a` (or to the nearest word that has a partner). */
  index: number;
  /** Whether it is the partner of that very word. */
  exact: boolean;
  /** 2 for every word in common, less 1 for every one that differs. */
  score: number;
}

/** Fewer words in common than this may be chance. */
export const SURE = 6;
const AROUND = 25;

/**
 * Finds the words around `a[at]` in `b`, tolerating words that are only in one
 * of the two (local alignment, Smith-Waterman): formulas and inserted text differ.
 */
export function findWords(a: Word[], at: number, b: Word[]): Match | null {
  const start = Math.max(0, at - AROUND);
  const part = a.slice(start, at + AROUND + 1);
  const n = part.length;
  const m = b.length;
  if (n === 0 || m === 0) return null;
  const width = m + 1;
  const cells = new Int16Array((n + 1) * width);
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = part[i - 1].text === b[j - 1].text;
      cells[i * width + j] = Math.max(0, cells[(i - 1) * width + j - 1] + (same ? 2 : -1), cells[(i - 1) * width + j] - 1, cells[i * width + j - 1] - 1);
    }
  }
  // Every good end is a candidate: the one whose words lie closest to the click wins over a longer one far away.
  let best: (Match & { value: number }) | null = null;
  const wanted = at - start;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const score = cells[i * width + j];
      if (score < 2 || part[i - 1].text !== b[j - 1].text) continue;
      const off = Math.abs(i - 1 - wanted);
      // Only ends at or after the click carry the words before it in their score.
      const value = score - 1.5 * off;
      if (best && value <= best.value) continue;
      const near = nearest(cells, width, part, b, i, j, wanted);
      best = { index: near.j, exact: near.i === wanted, score, value };
    }
  }
  return best && { index: best.index, exact: best.exact, score: best.score };
}

/** Walks the alignment that ends at (i, j) back; the pair whose word in `a` is nearest to `wanted`. */
function nearest(cells: Int16Array, width: number, a: Word[], b: Word[], i: number, j: number, wanted: number): { i: number; j: number } {
  let found = { i: i - 1, j: j - 1 };
  while (i > 0 && j > 0 && cells[i * width + j] > 0) {
    const here = cells[i * width + j];
    const same = a[i - 1].text === b[j - 1].text;
    if (here === cells[(i - 1) * width + j - 1] + (same ? 2 : -1)) {
      if (same && Math.abs(i - 1 - wanted) < Math.abs(found.i - wanted)) found = { i: i - 1, j: j - 1 };
      i--;
      j--;
    } else if (here === cells[(i - 1) * width + j] - 1) i--;
    else j--;
  }
  return found;
}

/** The word of a page nearest to a point: a line further away counts more than a word further along. */
export function wordAt(list: PdfWord[], x: number, y: number): number {
  let best = -1;
  let least = Infinity;
  list.forEach((w, i) => {
    const dx = x < w.x ? w.x - x : x > w.x + w.width ? x - w.x - w.width : 0;
    const dy = y < w.y - 3 ? w.y - 3 - y : y > w.y + w.height ? y - w.y - w.height : 0;
    const d = dx + 20 * dy;
    if (d < least) [least, best] = [d, i];
  });
  return best;
}
