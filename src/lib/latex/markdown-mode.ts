// Syntax highlighting for Markdown with LaTeX formulas ($…$, $$…$$), as Pandoc
// reads it, as a CodeMirror stream language. Lines such as `@frame id` or
// `@choice answer -> id` (directives of a book's build script) and fenced divs
// (`::: note`) stand out too. Token names map onto the same highlight tags as
// the LaTeX mode, so both themes work unchanged.

import type { StreamParser, StringStream } from "@codemirror/language";

interface State {
  /** The fence that ends the code block we are in. */
  fence: string | null;
  math: "$" | "$$" | null;
  /** Inside `<!-- … -->`. */
  comment: boolean;
  /** Front matter (`---` … `---`) at the top of the file. */
  front: "possible" | "inside" | "done";
}

function mathToken(stream: StringStream, state: State): string | null {
  if (stream.match(state.math!)) {
    state.math = null;
    return "keyword";
  }
  if (stream.match(/^\\([a-zA-Z]+|.)/)) return "tagName";
  if (stream.match(/^[{}[\]()&_^]/)) return "bracket";
  if (stream.match(/^\d+(\.\d+)?/)) return "number";
  stream.next();
  return "variableName.special";
}

/** A `$` here opens a formula: something follows it at once, and it isn't just a price. */
function opensMath(stream: StringStream): boolean {
  const rest = stream.string.slice(stream.pos + 1);
  if (rest === "" || /^\s/.test(rest)) return false;
  return !/^\d/.test(rest) || /[^\s\\]\$(?!\d)/.test(rest);
}

export const markdown: StreamParser<State> = {
  name: "markdown",
  startState: () => ({ fence: null, math: null, comment: false, front: "possible" }),
  copyState: (s) => ({ ...s }),
  blankLine(state) {
    // A formula inside a paragraph ends with it.
    if (state.math === "$") state.math = null;
    if (state.front === "possible") state.front = "done";
  },
  token(stream, state) {
    if (state.front !== "done" && stream.sol()) {
      const rule = /^---\s*$/.test(stream.string);
      if (state.front === "possible") state.front = rule ? "inside" : "done";
      else if (rule) state.front = "done";
      if (rule) {
        stream.skipToEnd();
        return "comment";
      }
    }
    if (state.front === "inside") {
      if (stream.sol() && stream.match(/^[\w-]+(?=\s*:)/)) return "keyword";
      stream.skipToEnd();
      return null;
    }
    if (state.fence) {
      if (stream.sol() && stream.string.trim().startsWith(state.fence)) state.fence = null;
      stream.skipToEnd();
      return "string";
    }
    if (state.math) return mathToken(stream, state);
    if (state.comment || stream.match("<!--")) {
      state.comment = !stream.match(/^.*?-->/);
      if (state.comment) stream.skipToEnd();
      return "comment";
    }

    if (stream.sol()) {
      const fence = stream.string.match(/^\s*(`{3,}|~{3,})/);
      if (fence) {
        state.fence = fence[1];
        stream.skipToEnd();
        return "string";
      }
      if (/^#{1,6}\s/.test(stream.string)) {
        stream.skipToEnd();
        return "keyword";
      }
      if (stream.match(/^@[a-zA-Z]+/)) return "keyword";
      if (stream.match(/^:{3,}.*/)) return "keyword";
      if (stream.match(/^\s*([-*+]|\d+[.)])\s+/)) return "bracket";
      if (stream.match(/^>\s?/)) return "bracket";
    }
    // Where a choice or link leads.
    if (stream.string.startsWith("@") && stream.match(/^->\s*[\w-]+/)) return "atom";
    if (stream.match(/^\[\[[^\]]*\]\]/)) return "atom";
    if (stream.match(/^\\./)) return null;
    if (stream.match(/^(`+)(?!`).*?\1(?!`)/)) return "string";
    if (stream.peek() === "$") {
      if (stream.match("$$")) {
        state.math = "$$";
        return "keyword";
      }
      const opens = opensMath(stream);
      stream.next();
      if (!opens) return null;
      state.math = "$";
      return "keyword";
    }
    if (stream.match(/^\*\*(?=\S)[^*]*\S?\*\*/) || stream.match(/^__(?=\S)[^_]*__/)) return "strong";
    if (stream.match(/^\*(?=[^\s*])[^*]*[^\s*]\*/) || stream.match(/^\*[^\s*]\*/)) return "emphasis";
    if (stream.match(/^!?\[[^\]]*\]\([^)]*\)/)) return "tagName";
    // Words in one go, so an underscore inside one isn't looked at.
    if (stream.match(/^[\p{L}\p{N}_]+/u)) return null;
    stream.next();
    return null;
  },
  languageData: { commentTokens: { block: { open: "<!--", close: "-->" } } },
};
