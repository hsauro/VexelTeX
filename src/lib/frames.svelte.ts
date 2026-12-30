// The frames of the open Markdown book (see latex/frames.ts), from the chapters
// beside the open file: only that folder, because old versions and build output
// elsewhere in the project often hold the same frames again. Texts come from the
// editor where a chapter is open, else from disk, read once until a file changes.

import { api } from "./api";
import { toast } from "./toasts.svelte";
import { ws, toEditorText } from "./workspace.svelte";
import { isMarkdown } from "./latex/mathRanges";
import { parseFrames, targetAt, type Frame } from "./latex/frames";
import type { FileNode } from "./types";

export interface Chapter {
  path: string;
  text: string;
  frames: Frame[];
}

const disk = new Map<string, string>();
let diskState = "";

function filesOf(nodes: FileNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.isDir) filesOf(n.children, out);
    else out.push(n.path);
  }
  return out;
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

async function textOf(root: string, path: string): Promise<string> {
  if (ws.tabs.some((t) => t.path === path && t.kind === "text")) {
    const open = ws.editor?.text(path);
    if (open != null) return open;
  }
  let text = disk.get(path);
  if (text == null) {
    text = toEditorText(await api.readFile(root, path).catch(() => ""));
    disk.set(path, text);
  }
  return text;
}

/** The chapters in the folder of `path` that have frames. */
export async function chaptersBeside(path: string): Promise<Chapter[]> {
  const dir = folderOf(path);
  return (await read((f) => folderOf(f) === dir)).filter((c) => c.frames.length > 0);
}

/** The Markdown pages in the folders below that of `path`: a preface, further reading. */
export async function pagesBelow(path: string): Promise<Chapter[]> {
  const dir = folderOf(path);
  return read((f) => f.startsWith(dir) && folderOf(f) !== dir);
}

async function read(which: (path: string) => boolean): Promise<Chapter[]> {
  const p = ws.project;
  if (!p) return [];
  const state = `${p.root}\n${ws.fsVersion}`;
  if (state !== diskState) {
    disk.clear();
    diskState = state;
  }
  const files = filesOf(p.tree).filter((f) => isMarkdown(f) && which(f));
  return Promise.all(
    files.map(async (f) => {
      const text = await textOf(p.root, f);
      return { path: f, text, frames: parseFrames(text) };
    }),
  );
}

/** Names of the pictures in `figures/` beside `path`. */
export function figuresBeside(path: string): string[] {
  const dir = `${folderOf(path)}figures/`;
  const names = filesOf(ws.project?.tree ?? [])
    .filter((f) => folderOf(f) === dir && /\.(png|pdf|svg|jpe?g)$/i.test(f))
    .map((f) => f.slice(dir.length).replace(/\.\w+$/, ""));
  return [...new Set(names)].sort();
}

/** Where the user jumped from, latest last. */
const back: { path: string; line: number }[] = [];

function remember() {
  if (!ws.active || !ws.editor) return;
  back.push({ path: ws.active, line: ws.editor.cursorLine() });
  if (back.length > 50) back.shift();
}

/** Opens what the text at `column` (0-based) of `line` leads to; false if it isn't a link. */
export function followLink(path: string, line: string, column: number): boolean {
  const target = isMarkdown(path) ? targetAt(line, column) : null;
  if (!target) return false;
  void (target.kind === "figure" ? openFigure(path, target.name) : openFrame(path, target.name));
  return true;
}

async function openFrame(from: string, id: string) {
  const p = ws.project;
  const chapters = await chaptersBeside(from);
  if (ws.project !== p) return;
  for (const c of chapters) {
    const frame = c.frames.find((f) => f.id === id);
    if (!frame) continue;
    remember();
    await ws.openFile(c.path, frame.line);
    return;
  }
  toast({ kind: "info", source: "VexelTeX", title: `There is no frame “${id}”`, body: "Check the name, or add the frame with @frame." });
}

async function openFigure(from: string, name: string) {
  const base = `${folderOf(from)}figures/${name}`;
  const files = new Set(filesOf(ws.project?.tree ?? []));
  // The source first: that is what one edits.
  const file = [".tex", ".png", ".svg", ".pdf", ".jpg", ".jpeg"].map((ext) => base + ext).find((f) => files.has(f));
  if (!file) {
    toast({ kind: "info", source: "VexelTeX", title: `There is no figure “${name}”`, body: `Looked for it in ${folderOf(base)}` });
    return;
  }
  remember();
  await ws.openFile(file);
}

/** The keyboard's Ctrl+click: follows the link the cursor is in. */
export function followLinkAtCursor() {
  const view = ws.editor?.view;
  if (!view || !ws.active) return;
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  if (!followLink(ws.active, line.text, view.state.selection.main.head - line.from)) {
    toast({ kind: "info", source: "VexelTeX", title: "No frame or figure at the cursor", body: "Put the cursor on a name after -> or @goto, or on [[name]]." }, 3000);
  }
}

/** Back to where the last jump started. */
export function goBack() {
  const to = back.pop();
  if (to) void ws.openFile(to.path, to.line);
  else toast({ kind: "info", source: "VexelTeX", title: "Nowhere to go back to", body: "This returns to where you were before you jumped to a frame." }, 3000);
}
