// Frames of a programmed-instruction book in Markdown: `@frame id` starts one,
// `@choice answer -> id`, `@goto id` and `[[id]]` lead to one, and
// `[[fig:name]]` names a figure. For the suggestions while typing and for
// Ctrl+click.
//
// Free of imports, so scripts/frames.test.mjs can load it.

export interface Frame {
  id: string;
  /** A detour for a wrong answer (`@frame id remedial`). */
  detour: boolean;
  /** 1-based line of `@frame`. */
  line: number;
  /** The start of its text, to recognise it by. */
  text: string;
}

const ID = "[A-Za-z][A-Za-z0-9_-]*";
const FRAME = new RegExp(`^\\s*@frame\\s+(${ID})(?:\\s+(\\w+))?`);

/** Every frame of a chapter, in order. Code blocks are skipped. */
export function parseFrames(doc: string): Frame[] {
  const out: Frame[] = [];
  let code = false;
  doc.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) code = !code;
    if (code) return;
    const m = FRAME.exec(line);
    if (m) {
      out.push({ id: m[1], detour: m[2] === "remedial", line: i + 1, text: "" });
      return;
    }
    const last = out.at(-1);
    if (last && last.text.length < 160 && line.trim() && !/^\s*(@|:::|```)/.test(line)) last.text = `${last.text} ${line.trim()}`.trim().slice(0, 200);
  });
  return out;
}

export interface Query {
  kind: "frame" | "figure";
  /** What is typed of the name so far. */
  text: string;
}

/** Whether a frame or figure name is being typed at the end of `before` (the line up to the cursor). */
export function nameQuery(before: string): Query | null {
  const figure = /\[\[fig:([\w-]*)$/.exec(before);
  if (figure) return { kind: "figure", text: figure[1] };
  const frame = /^\s*@goto\s+([\w-]*)$/.exec(before) ?? /^\s*@choice\s.*->\s+([\w-]*)$/.exec(before) ?? /\[\[([\w-]*)$/.exec(before);
  return frame ? { kind: "frame", text: frame[1] } : null;
}

export interface Target {
  kind: "frame" | "figure";
  name: string;
}

/** The frame or figure the text at `column` (0-based) of `line` leads to. */
export function targetAt(line: string, column: number): Target | null {
  const patterns: [RegExp, Target["kind"]][] = [
    [/\[\[fig:([\w-]+)\]\]/g, "figure"],
    [/\]\(figures\/([\w-]+)\.\w+\)/g, "figure"],
    [new RegExp(`\\[\\[(${ID})\\]\\]`, "g"), "frame"],
    [new RegExp(`^\\s*@goto\\s+(${ID})\\s*$`, "g"), "frame"],
  ];
  // Of a choice only the part from the arrow on: its answer may hold links of its own.
  const arrow = /^\s*@choice\s/.test(line) ? line.lastIndexOf("->") : -1;
  if (arrow >= 0 && column >= arrow) {
    const id = new RegExp(`^->\\s*(${ID})\\s*$`).exec(line.slice(arrow));
    return id ? { kind: "frame", name: id[1] } : null;
  }
  for (const [re, kind] of patterns) {
    for (const m of line.matchAll(re)) {
      if (column >= m.index && column <= m.index + m[0].length) return { kind, name: m[1] };
    }
  }
  return null;
}

/** The frame that line `line` (1-based) belongs to: index into `frames`, or -1 before the first. */
export function frameAt(frames: Frame[], line: number): number {
  let i = -1;
  while (i + 1 < frames.length && frames[i + 1].line <= line) i++;
  return i;
}

/**
 * How high a frame of the same chapter stands among the suggestions: those near
 * the cursor first, and what comes next before what came before.
 */
export function nearness(index: number, current: number): number {
  const d = index - current;
  return Math.max(1, 90 - (d > 0 ? 2 * d : -2 * d + 9));
}
