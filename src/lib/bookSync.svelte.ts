// Jumping between the PDF of a Markdown book and its chapters (see pdfSource.ts
// for how a place is found again). Used for projects with a build command,
// where SyncTeX knows only the TeX files the build script made.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { ws } from "./workspace.svelte";
import { chaptersBeside, pagesBelow, type Chapter } from "./frames.svelte";
import { frameAt } from "./latex/frames";
import { isMarkdown, markdownMathRanges } from "./latex/mathRanges";
import {
  findWords, framePlaces, isBefore, pageWords, placeAt, sourceWords, wordAt, SURE, type Match, type PdfWord, type Place, type Word,
} from "./pdfSource";
import type { PdfSpot } from "./types";

/** The PDF on screen; set by the PDF view. */
let shown: PDFDocumentProxy | null = null;
export function setShownPdf(doc: PDFDocumentProxy | null) {
  shown = doc;
}

/** Frames farther back than this many pages have nothing to do with the click (index, appendix). */
const FAR = 4;

/** A stretch of a chapter: a frame with its lines, or what stands before the first frame. */
interface Region {
  path: string;
  /** 1-based first line. */
  line: number;
  text: string;
}

function region(c: Chapter, frame: number): Region {
  const line = frame < 0 ? 1 : c.frames[frame].line;
  const end = c.frames[frame + 1]?.line ?? Infinity;
  return { path: c.path, line, text: c.text.split("\n").slice(line - 1, end === Infinity ? undefined : end - 1).join("\n") };
}

const wordsOf = (r: Region) => sourceWords(r.text, markdownMathRanges);

/** A chapter of the book last used, for when the open file and the main file don't lead there. */
let lastBook: { root: string; path: string } | null = null;

/** The chapters of the book: beside the open Markdown file or in the folder above it (from a preface), else beside the main file. */
async function book(): Promise<Chapter[]> {
  const root = ws.project?.root;
  const above = ws.active?.replace(/[^/]*\/([^/]*)$/, "$1");
  for (const path of [ws.active, above, ws.mainFile, lastBook?.root === root ? lastBook?.path : null]) {
    if (!path || !isMarkdown(path)) continue;
    const chapters = await chaptersBeside(path);
    if (chapters.length === 0) continue;
    if (root) lastBook = { root, path: chapters[0].path };
    return chapters;
  }
  return [];
}

let known: { doc: PDFDocumentProxy; ids: string; places: Place[] } | null = null;

async function placesIn(doc: PDFDocumentProxy, chapters: Chapter[]): Promise<Place[]> {
  const ids = chapters.flatMap((c) => c.frames.map((f) => f.id));
  const key = ids.join(" ");
  if (known?.doc !== doc || known.ids !== key) known = { doc, ids: key, places: await framePlaces(doc, ids) };
  return known.places;
}

/**
 * Opens the Markdown behind a spot of the PDF (big points from the top-left
 * corner of `page`, 1-based), with the word there selected. False: not found.
 */
async function toSource(page: number, x: number, top: number): Promise<boolean> {
  const doc = shown;
  const project = ws.project;
  const chapters = await book();
  if (!doc || chapters.length === 0) return false;
  const places = await placesIn(doc, chapters);
  if (places.length === 0) return false;
  const index = page - 1;
  const y = (await doc.getPage(page)).view[3] - top;
  const at = placeAt(places, index, y);
  const find = (id: string) => {
    for (const c of chapters) {
      const frame = c.frames.findIndex((f) => f.id === id);
      if (frame >= 0) return { c, frame };
    }
    return null;
  };

  // The frame above the spot; what stands before the next chapter's first frame; the pages after the last chapter.
  const regions: Region[] = [];
  const here = at >= 0 ? find(places[at].id) : null;
  if (here) regions.push(region(here.c, here.frame));
  const next = places[at + 1] && find(places[at + 1].id);
  if (next?.frame === 0) regions.push(region(next.c, -1));
  if (at === places.length - 1) for (const p of await pagesBelow(chapters[0].path)) regions.push({ path: p.path, line: 1, text: p.text });

  const list = (await pageWords(doc, index)).filter((w) => placeAt(places, w.page, w.y) === at);
  if (ws.project !== project) return true;
  const clicked = wordAt(list, x, y);
  let best: { r: Region; words: Word[]; m: Match } | null = null;
  for (const r of clicked < 0 ? [] : regions) {
    const words = wordsOf(r);
    const m = findWords(list, clicked, words);
    if (m && (!best || m.score > best.m.score)) best = { r, words, m };
  }
  if (best && best.m.score >= SURE) {
    const word = best.words[best.m.index];
    const before = best.r.text.slice(0, word.at).split("\n");
    const column = before.at(-1)!.length + 1;
    await ws.openFile(best.r.path, best.r.line + before.length - 1, column, column + word.text.length);
    return true;
  }
  // No words to go by (a figure, a formula): the frame itself.
  if (!here || index - places[at].page > FAR) return false;
  await ws.openFile(here.c.path, here.c.frames[here.frame].line);
  return true;
}

/** Scrolls the PDF to `line` of a chapter (at the cursor's word, if it is on that line). False: not found. */
async function toPdf(path: string, line: number): Promise<boolean> {
  const doc = shown;
  const project = ws.project;
  if (!doc || !isMarkdown(path)) return false;
  const chapters = await chaptersBeside(path);
  const c = chapters.find((c) => c.path === path);
  if (!c) return false;
  const places = await placesIn(doc, chapters);
  const frame = frameAt(c.frames, line);
  const r = region(c, frame);
  // The part of the PDF the words can be in: from this frame to the next, or the pages before the chapter's first frame.
  const own = places.findIndex((p) => p.id === c.frames[Math.max(0, frame)].id);
  if (own < 0) return false;
  const from = frame < 0 ? places[own - 1] : places[own];
  const to = frame < 0 ? places[own] : places[own + 1];
  const first = Math.max(from?.page ?? 0, frame < 0 ? places[own].page - FAR : 0);
  const last = Math.min(to?.page ?? doc.numPages - 1, first + FAR);
  const list: PdfWord[] = [];
  for (let p = first; p <= last; p++) {
    list.push(...(await pageWords(doc, p)).filter((w) => !(from && isBefore(from, w.page, w.y)) && (!to || isBefore(to, w.page, w.y))));
  }
  if (ws.project !== project) return true;

  const words = wordsOf(r);
  const lines = r.text.split("\n");
  const start = lines.slice(0, line - r.line).reduce((n, l) => n + l.length + 1, 0);
  const sel = ws.active === path ? ws.editor?.view.state.selection.main.head : undefined;
  const lineStart = sel == null ? null : ws.editor!.view.state.doc.lineAt(sel);
  const offset = start + (lineStart?.number === line ? sel! - lineStart.from : 0);
  let near = -1;
  words.forEach((w, i) => {
    if (near < 0 || Math.abs(w.at - offset) < Math.abs(words[near].at - offset)) near = i;
  });
  const m = near < 0 ? null : findWords(words, near, list);
  let boxes: PdfSpot["boxes"];
  let page: number;
  if (m && m.score >= SURE) {
    const w = list[m.index];
    page = w.page;
    const height = (await doc.getPage(page + 1)).view[3];
    const row = list.filter((v) => v.page === page && Math.abs(v.y - w.y) < 3);
    const left = Math.min(...row.map((v) => v.x));
    const right = Math.max(...row.map((v) => v.x + v.width));
    boxes = [{ x: left, y: height - w.y - w.height, width: right - left, height: w.height * 1.25 }];
  } else {
    page = places[own].page;
    const [, , width, height] = (await doc.getPage(page + 1)).view;
    boxes = [{ x: 0.1 * width, y: height - places[own].y - 12, width: 0.8 * width, height: 16 }];
  }
  ws.showPdfSpot({ page: page + 1, boxes, line });
  return true;
}

ws.bookSync = { toSource, toPdf };
