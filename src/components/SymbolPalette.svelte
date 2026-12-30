<script lang="ts">
  // The symbol palette: a strip above the editor that stays open. One click
  // puts a symbol at the cursor, and the editor keeps the focus. Whether it is
  // open and which tab was used last are remembered.
  import { untrack } from "svelte";
  import X from "@lucide/svelte/icons/x";
  import { ws } from "../lib/workspace.svelte";
  import { settings } from "../lib/settings.svelte";
  import { fmt } from "../lib/commands.svelte";
  import { radioKeys } from "../lib/radioKeys";
  import { toast } from "../lib/toasts.svelte";
  import { BLOCKS, CATEGORIES, type Block } from "../lib/math/catalog";
  import { insertBlock, inPreamble, padPiece, tileSource } from "../lib/math/formula";
  import { fillSlots, latexToTypst } from "../lib/math/typst";
  import { insertSymbol } from "../lib/math/insert";
  import { isMarkdown, rangesOf } from "../lib/latex/mathRanges";
  import { findMissingPackages } from "../lib/latex/packages";
  import { loadMath, mathNow } from "../lib/math/katex";

  const L = settings.layout;
  /** Whole formulas are the formula builder's job. */
  const TABS = CATEGORIES.filter((c) => c !== "Templates");
  /** The remembered tab, unless this version doesn't have it. */
  const tab = $derived(TABS.find((c) => c === L.symbolsTab) ?? "Greek");
  /** Fractions, limits and matrices need higher buttons. */
  const HIGH = new Set<string>(["Structures", "Calculus", "Matrices"]);
  const shown = $derived(BLOCKS.filter((b) => b.category === tab));
  const typst = $derived(/\.typ$/i.test(ws.active ?? ""));

  let math = $state.raw(mathNow());
  if (!mathNow()) loadMath().then((m) => (math = m));

  let grid: HTMLDivElement | undefined = $state();
  /** The one symbol Tab reaches; the arrow keys move from there. */
  let current = $state(0);
  $effect(() => {
    void tab;
    untrack(() => {
      current = 0;
      if (grid) grid.scrollTop = 0;
    });
  });

  const drawn = new Map<string, string>();
  function draw(b: Block): string {
    let html = drawn.get(b.id);
    if (html == null && math) {
      html = math.renderFormula(tileSource(b), { display: false, slots: true }).html ?? "";
      drawn.set(b.id, html);
    }
    return html ?? "";
  }

  function add(b: Block) {
    const view = ws.editor?.view;
    const path = ws.active;
    if (!view || !path || view.state.readOnly) return;
    const doc = view.state.doc.toString();
    const { from, to } = view.state.selection.main;
    const edit = insertSymbol(doc, from, to, b.latex, {
      ranges: rangesOf(path),
      markdown: isMarkdown(path),
      insertBlock,
      inPreamble,
      toTypst: typst ? (l) => latexToTypst(l).text : null,
      fillSlots,
      padPiece,
    });
    if (!edit) {
      toast({ kind: "info", source: "VexelTeX", title: "Select text inside one formula, or text without a formula" });
      view.focus();
      return;
    }
    view.dispatch({
      changes: { from: edit.from, to: edit.to, insert: edit.insert },
      selection: { anchor: edit.selFrom, head: edit.selTo },
      scrollIntoView: true,
      userEvent: "input.symbol",
    });
    view.focus();
    if (!typst && !isMarkdown(path)) addPackages(b, path, doc);
  }

  /** Loads what the symbol needs, like the formula builder does. */
  function addPackages(b: Block, path: string, doc: string) {
    if (!ws.mainFile) return; // the editor's own hint covers it
    const preamble = ws.mainFile === path ? doc : ws.preambleFiles()[0]?.text;
    if (preamble == null) return;
    for (const m of findMissingPackages(b.latex, preamble, ws.preambleIncludedText())) void ws.addPackage(m.pkg);
  }

  function gridKeys(e: KeyboardEvent) {
    const n = shown.length;
    let to = current;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") to = (current + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") to = (current - 1 + n) % n;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = n - 1;
    else if (e.key === "Escape") {
      e.preventDefault();
      ws.editor?.focus();
      return;
    } else return;
    e.preventDefault();
    current = to;
    grid?.querySelectorAll<HTMLElement>("button")[to]?.focus();
  }

  function hide() {
    L.symbolsOpen = false;
    ws.editor?.focus();
  }

  /** A click must not take the focus (and the selection) from the editor. */
  const keepFocus = (e: MouseEvent) => e.preventDefault();
</script>

<section class="palette" aria-label="Symbols">
  <div class="head">
    <div class="cats" role="radiogroup" aria-label="Symbol category" tabindex="-1" onkeydown={radioKeys}>
      {#each TABS as c (c)}
        <button type="button" role="radio" class="cat" aria-checked={tab === c} tabindex={tab === c ? 0 : -1} onmousedown={keepFocus} onclick={() => (L.symbolsTab = c)}>{c}</button>
      {/each}
    </div>
    <button type="button" class="icon-btn" title="Hide symbols ({fmt('Mod+Shift+M')})" aria-label="Hide symbols" onmousedown={keepFocus} onclick={hide}>
      <X size={14} />
    </button>
  </div>
  <div class="grid" class:high={HIGH.has(tab)} role="toolbar" tabindex="-1" aria-label="{tab} symbols" bind:this={grid} onkeydown={gridKeys}>
    {#each shown as b, i (b.id)}
      <button
        type="button"
        class="sym"
        class:tall={b.latex.includes("\\\\")}
        tabindex={i === current ? 0 : -1}
        aria-label={b.name}
        title="{b.name} — {typst ? latexToTypst(b.latex).text : b.latex}"
        onmousedown={keepFocus}
        onclick={() => { current = i; add(b); }}
      ><span aria-hidden="true">{@html draw(b)}</span></button>
    {/each}
  </div>
</section>

<style>
  .palette {
    flex: none;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .head {
    display: flex;
    align-items: flex-start;
    padding: var(--space-0_5) var(--space-1) 0;
  }
  .cats {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap; /* every category in sight, also in a narrow editor */
  }
  .cat {
    flex: none;
    height: var(--control-h-sm);
    padding: 0 var(--space-2);
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--text-muted);
    font-size: var(--text-sm);
    white-space: nowrap;
    cursor: pointer;
  }
  .cat:hover {
    color: var(--text);
  }
  .cat:active {
    background: var(--pressed);
  }
  .cat[aria-checked="true"] {
    color: var(--text);
    border-bottom-color: var(--accent);
  }
  .cat:focus-visible,
  .sym:focus-visible {
    outline-offset: -2px;
  }
  /* The same height on every tab, so the text below never jumps. */
  .grid {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: var(--space-0_5);
    height: 116px;
    padding: var(--space-1) var(--space-2);
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .sym {
    display: grid;
    place-items: center;
    min-width: 36px;
    height: 34px;
    padding: 0 var(--space-1);
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text);
    font-size: 15.7px;
    line-height: 1;
    white-space: nowrap;
    overflow: hidden;
    cursor: pointer;
  }
  .sym.tall {
    font-size: 9px;
  }
  .grid.high .sym {
    height: 52px;
  }
  .sym:hover {
    background: var(--hover);
  }
  .sym:active {
    background: var(--pressed);
  }
  .grid :global(.kx-slot) {
    display: inline-block;
    border-radius: 2px;
    outline: 1px solid color-mix(in srgb, var(--text) 40%, transparent);
    outline-offset: -1.5px;
  }
</style>
