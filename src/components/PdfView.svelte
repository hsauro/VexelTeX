<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import Search from "@lucide/svelte/icons/search";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import FileInput from "@lucide/svelte/icons/file-input";
  import X from "@lucide/svelte/icons/x";
  import ZoomIn from "@lucide/svelte/icons/zoom-in";
  import ZoomOut from "@lucide/svelte/icons/zoom-out";
  import Share2 from "@lucide/svelte/icons/share-2";
  import { platform } from "../lib/platform.svelte";
  import FolderSearch from "@lucide/svelte/icons/folder-search";
  import FileWarning from "@lucide/svelte/icons/file-warning";
  import { ws } from "../lib/workspace.svelte";
  import { settings } from "../lib/settings.svelte";
  import { api, joinPath, openUrl, revealInFolder, toAppError } from "../lib/api";
  import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
  import type { PdfSpot } from "../lib/types";
  import { loadPdfjs } from "../lib/pdfjs";
  import { pageLinks, resolveDest, type PdfLink } from "../lib/pdfLinks";
  import { setShownPdf } from "../lib/bookSync.svelte";
  import { trackTextSelection } from "../lib/pdfTextSelection";
  import { fromViewPoint, toViewRect } from "../lib/pdfRotate";
  import { findOnPage, pageText, partCorners, plainQuery, type PageText, type TextItem } from "../lib/pdfSearch";
  import { fmt, isMac, ui } from "../lib/commands.svelte";

  /** A document point (page + fraction of that page) and where it sits in the viewport. */
  type Anchor = { index: number; fx: number; fy: number; px: number; py: number };
  /** CSS transform on the current layer: scale `k` around (ox, oy), then shift by (dx, dy). */
  type Transform = { ox: number; oy: number; k: number; dx: number; dy: number };

  let scroller: HTMLDivElement | undefined = $state();
  let doc: PDFDocumentProxy | null = null;
  let pageCount = $state(0);
  let currentPage = $state(1);
  let error: string | null = $state(null);
  let loading = $state(false);
  /** Page sizes as shown (after `/Rotate`), in big points. */
  let sizes: { w: number; h: number }[] = [];
  /** The unrotated page sizes and `/Rotate`: SyncTeX positions are on the unrotated page. */
  let unrotated: { w: number; h: number; rotate: number }[] = [];
  let layer: HTMLDivElement | null = null;
  let layerScale = 1;
  let observer: IntersectionObserver | null = null;
  let generation = 0;

  // Zoom gesture state, kept until the re-rendered layer is swapped in.
  let anchor: Anchor | null = null;
  let pendingZoom: number | null = null;
  let xf: Transform = { ox: 0, oy: 0, k: 1, dx: 0, dy: 0 };
  let sizer: HTMLDivElement | null = null;
  let buildTimer: ReturnType<typeof setTimeout> | undefined;
  /** A "Show in PDF" target waiting for its page to be laid out. */
  let pendingSync: PdfSpot | null = null;

  const GAP = 14;
  const PAD = 16;
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 5;
  /** Wait this long after the last zoom step before re-rendering sharply. */
  const ZOOM_SETTLE_MS = 140;

  function computeScale(): number {
    if (!scroller || sizes.length === 0) return 1;
    const z = settings.pdfZoom;
    const first = sizes[0];
    const availW = scroller.clientWidth - PAD * 2;
    if (z === "fit-width") return Math.max(0.2, availW / first.w);
    if (z === "fit-page") return Math.max(0.2, Math.min(availW / first.w, (scroller.clientHeight - PAD * 2) / first.h));
    return z;
  }

  async function renderPage(box: HTMLDivElement, index: number, gen: number, s: number) {
    if (!doc || gen !== generation) return;
    const page = await doc.getPage(index + 1);
    if (gen !== generation) return;
    const dpr = window.devicePixelRatio || 1;
    const viewport = page.getViewport({ scale: s * dpr });
    const canvas = box.querySelector("canvas")!;
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise.catch(() => {});
    // The observer may ask for a page that is already being drawn: add its text and links once.
    if (box.dataset.rendered) return;
    box.dataset.rendered = "1";
    await addTextLayer(box, page, s).catch(() => {});
    if (!box.isConnected) return;
    // Links go after the text so they stay clickable on top of it.
    const links = await pageLinks(page).catch(() => []);
    box.append(...links.map(linkButton));
  }

  /** Invisible, selectable text over the canvas, so the PDF's text can be marked and copied. */
  async function addTextLayer(box: HTMLDivElement, page: PDFPageProxy, s: number) {
    const lib = await loadPdfjs();
    const div = document.createElement("div");
    div.className = "textLayer";
    div.style.setProperty("--total-scale-factor", String(s));
    box.appendChild(div);
    const textLayer = new lib.TextLayer({
      textContentSource: page.streamTextContent({ includeMarkedContent: true, disableNormalization: true }),
      container: div,
      viewport: page.getViewport({ scale: s }),
    });
    await textLayer.render();
    // Lets a drag that leaves the text (a margin, between lines) keep selecting; see trackTextSelection.
    const end = document.createElement("div");
    end.className = "endOfContent";
    div.appendChild(end);
  }

  function linkButton(link: PdfLink): HTMLButtonElement {
    const b = document.createElement("button");
    b.className = "pdflink";
    Object.assign(b.style, { left: `${link.left}%`, top: `${link.top}%`, width: `${link.width}%`, height: `${link.height}%` });
    b.title = "url" in link ? link.url : "Go to this place in the PDF";
    b.setAttribute("aria-label", b.title);
    b.onclick = () => void followLink(link);
    return b;
  }

  async function followLink(link: PdfLink) {
    if ("url" in link) return openUrl(link.url);
    if (!doc) return;
    if ("action" in link) {
      const to = { FirstPage: 1, PrevPage: currentPage - 1, NextPage: currentPage + 1, LastPage: pageCount }[link.action];
      if (to != null) scrollToPage(to - 1, 0);
      return;
    }
    const target = await resolveDest(doc, link.dest).catch(() => null);
    if (target) scrollToPage(target.index, target.fy);
  }

  function scrollToPage(index: number, fy: number) {
    const page = layer?.querySelector<HTMLDivElement>(`.page[data-index="${index}"]`);
    if (!scroller || !page) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Leave a little room above the target so it doesn't stick to the edge.
    scroller.scrollTo({ top: page.offsetTop + fy * page.offsetHeight - 24, behavior: smooth ? "smooth" : "auto" });
  }

  function applyTransform() {
    if (!layer) return;
    layer.style.transformOrigin = `${xf.ox}px ${xf.oy}px`;
    layer.style.transform = `translate(${xf.dx}px, ${xf.dy}px) scale(${xf.k})`;
  }

  /** Maps a viewport point to untransformed coordinates of the current layer. */
  function toLayer(px: number, py: number): { x: number; y: number } {
    const vx = scroller!.scrollLeft + px;
    const vy = scroller!.scrollTop + py;
    return { x: xf.ox + (vx - xf.dx - xf.ox) / xf.k, y: xf.oy + (vy - xf.dy - xf.oy) / xf.k };
  }

  /** Remembers which spot of which page is under viewport point (px, py). */
  function captureAnchor(px: number, py: number): Anchor | null {
    if (!scroller || !layer) return null;
    const pages = layer.querySelectorAll<HTMLDivElement>(".page");
    if (pages.length === 0) return null;
    const u = toLayer(px, py);
    let c = pages[0];
    for (const p of pages) {
      if (p.offsetTop <= u.y) c = p;
      else break;
    }
    return {
      index: Number(c.dataset.index),
      fx: (u.x - c.offsetLeft) / c.offsetWidth,
      fy: (u.y - c.offsetTop) / c.offsetHeight,
      px,
      py,
    };
  }

  /** Builds a fresh page layer; swaps it in once visible pages are drawn (no flicker). */
  async function buildLayer() {
    if (!scroller || !doc) return;
    clearTimeout(buildTimer);
    const gen = ++generation;
    const s = computeScale();
    // Without a zoom gesture (reload, resize) keep the top-left spot of the view in place.
    const a = anchor ?? captureAnchor(0, 0);
    const next = document.createElement("div");
    next.className = "layer incoming";
    next.style.padding = `${PAD}px`;
    next.style.gap = `${GAP}px`;
    const boxes: HTMLDivElement[] = [];
    for (let i = 0; i < sizes.length; i++) {
      const c = document.createElement("div");
      c.className = "page";
      c.style.width = `${Math.floor(sizes[i].w * s)}px`;
      c.style.height = `${Math.floor(sizes[i].h * s)}px`;
      c.dataset.index = String(i);
      c.title = "Double-click to show the source line";
      c.appendChild(document.createElement("canvas"));
      drawHits(c, i);
      next.appendChild(c);
      boxes.push(c);
    }
    scroller.appendChild(next);

    // Scroll so the anchored spot lands where it was on screen; shift the old
    // layer by the same amount so it stays visually still until the swap.
    if (a && boxes.length > 0) {
      const sameIndex = a.index < boxes.length;
      const c = boxes[sameIndex ? a.index : boxes.length - 1];
      const left0 = scroller.scrollLeft;
      const top0 = scroller.scrollTop;
      scroller.scrollLeft = c.offsetLeft + a.fx * c.offsetWidth - a.px;
      scroller.scrollTop = c.offsetTop + (sameIndex ? a.fy : 1) * c.offsetHeight - a.py;
      const dx = scroller.scrollLeft - left0;
      const dy = scroller.scrollTop - top0;
      if (layer && (dx || dy)) {
        xf.dx += dx;
        xf.dy += dy;
        applyTransform();
      }
    }

    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const c = e.target as HTMLDivElement;
          if (e.isIntersecting && !c.dataset.rendered) renderPage(c, Number(c.dataset.index), gen, s);
        }
        updateCurrentPage();
      },
      { root: scroller, rootMargin: "600px 0px" },
    );
    // Render what's visible now, then fade the new layer in.
    const top = scroller.scrollTop, bottom = top + scroller.clientHeight;
    const visible = boxes.filter((c) => c.offsetTop + c.offsetHeight >= top - 200 && c.offsetTop <= bottom + 200);
    await Promise.all(visible.map((c) => renderPage(c, Number(c.dataset.index), gen, s)));
    if (gen !== generation) {
      next.remove();
      return;
    }
    boxes.forEach((c) => observer!.observe(c));
    const old = layer;
    layer = next;
    layerScale = s;
    xf = { ox: 0, oy: 0, k: 1, dx: 0, dy: 0 };
    anchor = null;
    pendingZoom = null;
    sizer?.remove();
    sizer = null;
    next.classList.remove("incoming");
    if (old) {
      old.classList.add("outgoing");
      setTimeout(() => old.remove(), 260);
    }
    updateCurrentPage();
    applySync();
  }

  /** Scrolls to a "Show in PDF" target and briefly highlights its text lines. */
  function applySync() {
    const spot = pendingSync;
    const size = spot && sizes[spot.page - 1];
    const raw = spot && unrotated[spot.page - 1];
    const page = spot && layer?.querySelector<HTMLDivElement>(`.page[data-index="${spot.page - 1}"]`);
    if (!spot || !size || !raw || !page || !scroller) return;
    pendingSync = null;
    const boxes = spot.boxes.map((b) => toViewRect(b, raw.rotate, raw.w, raw.h));
    const first = boxes[0];
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (first) {
      // The target a third down the view; sideways only when zoomed in past the width.
      const top = page.offsetTop + (first.y / size.h) * page.offsetHeight - scroller.clientHeight / 3;
      const cx = page.offsetLeft + ((first.x + first.width / 2) / size.w) * page.offsetWidth;
      const left = scroller.scrollWidth > scroller.clientWidth ? cx - scroller.clientWidth / 2 : scroller.scrollLeft;
      scroller.scrollTo({ top, left, behavior: smooth ? "smooth" : "auto" });
    } else {
      scrollToPage(spot.page - 1, 0);
    }
    page.querySelectorAll(".synchl").forEach((el) => el.remove());
    const pad = 2; // big points around each line
    for (const b of boxes) {
      const hl = document.createElement("div");
      hl.className = "synchl";
      Object.assign(hl.style, {
        left: `${((b.x - pad) / size.w) * 100}%`,
        top: `${((b.y - pad) / size.h) * 100}%`,
        width: `${((b.width + 2 * pad) / size.w) * 100}%`,
        height: `${((b.height + 2 * pad) / size.h) * 100}%`,
      });
      hl.addEventListener("animationend", () => hl.remove());
      page.appendChild(hl);
    }
  }

  /** PDF → source: the point under the pointer in PDF big points from the page's top-left corner. */
  function onDblClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const page = target.closest<HTMLDivElement>(".page");
    if (!page || target.closest(".pdflink")) return;
    const i = Number(page.dataset.index);
    const r = page.getBoundingClientRect();
    const raw = unrotated[i];
    if (!sizes[i] || !raw || r.width === 0 || r.height === 0) return;
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    const [x, y] = fromViewPoint(fx * sizes[i].w, fy * sizes[i].h, raw.rotate, raw.w, raw.h);
    void ws.showSource(i + 1, x, y);
  }

  function scheduleBuild(delay: number) {
    clearTimeout(buildTimer);
    buildTimer = setTimeout(() => void buildLayer(), delay);
  }

  function updateCurrentPage() {
    if (!scroller || !layer) return;
    const mid = scroller.scrollTop + scroller.clientHeight / 3;
    const pages = layer.querySelectorAll<HTMLDivElement>(".page");
    let n = 1;
    for (const p of pages) {
      if (p.offsetTop <= mid) n = Number(p.dataset.index) + 1;
      else break;
    }
    currentPage = n;
  }

  let loads = 0;
  let shownPrint = "";
  async function fingerprint(bytes: ArrayBuffer): Promise<string> {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).join();
  }

  async function load() {
    const p = ws.project;
    const main = ws.mainFile;
    if (!p || !main) return;
    loading = true;
    const mine = ++loads;
    try {
      const [lib, bytes] = await Promise.all([loadPdfjs(), api.readPdf(p.root, main)]);
      const data = new Uint8Array(bytes);
      // Our own build is also reported as a changed file: the same PDF isn't drawn twice.
      const print = await fingerprint(bytes);
      if (mine !== loads || (doc && !error && print === shownPrint)) return;
      const next = await lib.getDocument({ data }).promise;
      const nextSizes: { w: number; h: number }[] = [];
      const nextUnrotated: { w: number; h: number; rotate: number }[] = [];
      for (let i = 1; i <= next.numPages; i++) {
        const page = await next.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        nextSizes.push({ w: vp.width, h: vp.height });
        const [x0, y0, x1, y1] = page.view;
        nextUnrotated.push({ w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), rotate: page.rotate });
      }
      if (mine !== loads) return void next.loadingTask.destroy(); // a newer PDF is being loaded
      const old = doc;
      doc = next;
      shownPrint = print;
      setShownPdf(next);
      sizes = nextSizes;
      unrotated = nextUnrotated;
      pageCount = next.numPages;
      error = null;
      await buildLayer();
      if (finding) void search(false);
      void old?.loadingTask.destroy();
    } catch (e) {
      if (mine !== loads) return;
      const err = toAppError(e);
      // No PDF yet is normal before the first successful compile.
      error = err.source === "fileSystem" ? null : err.title;
      if (err.source !== "fileSystem") console.error(e);
    } finally {
      if (mine === loads) loading = false;
    }
  }

  $effect(() => {
    void ws.pdfVersion;
    void ws.pdfFile; // another PDF set in the project's settings
    load();
  });

  $effect(() => {
    const sync = ws.pdfSync;
    if (!sync) return;
    untrack(() => {
      pendingSync = sync.spot;
      ws.pdfSync = null;
      applySync();
    });
  });

  $effect(() => {
    void settings.pdfZoom;
    untrack(() => {
      if (!doc || !scroller) return;
      // Zoom changed outside a gesture (e.g. the dropdown): keep the viewport centre in place.
      if (!anchor) anchor = captureAnchor(scroller.clientWidth / 2, scroller.clientHeight / 2);
      generation++;
      scheduleBuild(pendingZoom != null ? ZOOM_SETTLE_MS : 0);
    });
  });

  onMount(() => {
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (doc && typeof settings.pdfZoom === "string" && Math.abs(computeScale() - layerScale) > 0.01) {
          void buildLayer();
        }
      }, 150);
    });
    ro.observe(scroller!);
    // Touch screens: pinch to zoom around the fingers (the page itself never zooms).
    let pinch: number | null = null;
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const tStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = dist(e);
    };
    const tMove = (e: TouchEvent) => {
      if (pinch == null || e.touches.length !== 2) return;
      e.preventDefault();
      const d = dist(e);
      const f = d / pinch;
      if (Math.abs(f - 1) < 0.03) return;
      zoom(Math.max(0.5, Math.min(2, f)), (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
      pinch = d;
    };
    const tEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    scroller!.addEventListener("touchstart", tStart, { passive: true });
    scroller!.addEventListener("touchmove", tMove, { passive: false });
    scroller!.addEventListener("touchend", tEnd, { passive: true });
    scroller!.addEventListener("touchcancel", tEnd, { passive: true });
    const stopSelection = trackTextSelection(scroller!);
    return () => {
      stopSelection();
      scroller?.removeEventListener("touchstart", tStart);
      scroller?.removeEventListener("touchmove", tMove);
      scroller?.removeEventListener("touchend", tEnd);
      scroller?.removeEventListener("touchcancel", tEnd);
      ro.disconnect();
      clearTimeout(buildTimer);
      observer?.disconnect();
      setShownPdf(null);
      void doc?.loadingTask.destroy();
    };
  });

  /**
   * Zooms around a viewport point (the cursor, or the centre for the buttons).
   * The current layer is scaled with CSS right away; the sharp re-render
   * follows once the gesture settles.
   */
  function zoom(factor: number, clientX?: number, clientY?: number) {
    if (!scroller || !layer) return;
    const base = pendingZoom ?? computeScale();
    const target = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, base * factor));
    if (Math.abs(target - base) < 1e-4) return;
    pendingZoom = target;
    generation++; // a rebuild already in flight would snap back to the old zoom

    if (!anchor) {
      const r = scroller.getBoundingClientRect();
      const px = clientX != null ? clientX - r.left : scroller.clientWidth / 2;
      const py = clientY != null ? clientY - r.top : scroller.clientHeight / 2;
      anchor = captureAnchor(px, py);
      // Move the transform origin under the anchor without moving anything on screen.
      const u = toLayer(px, py);
      xf.dx += (1 - xf.k) * (xf.ox - u.x);
      xf.dy += (1 - xf.k) * (xf.oy - u.y);
      xf.ox = u.x;
      xf.oy = u.y;
      // Hold the scroll extent while the layer shrinks visually, so scrollTop isn't clamped.
      if (!sizer) {
        sizer = document.createElement("div");
        sizer.className = "sizer";
        sizer.style.width = `${layer.offsetWidth}px`;
        sizer.style.height = `${layer.offsetHeight}px`;
        scroller.appendChild(sizer);
      }
    }
    xf.k = target / layerScale;
    applyTransform();

    settings.pdfZoom = Math.round(target * 100) / 100;
    scheduleBuild(ZOOM_SETTLE_MS);
  }

  function onZoomSelect(e: Event) {
    const v = (e.currentTarget as HTMLSelectElement).value;
    settings.pdfZoom = v === "fit-width" || v === "fit-page" ? v : Number(v);
  }

  function wheel(e: WheelEvent) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    // Proportional to the wheel delta: a mouse notch is ~16 %, trackpad pinches stay fine-grained.
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
    zoom(Math.max(0.5, Math.min(2, Math.exp(-dy * 0.0015))), e.clientX, e.clientY);
  }

  function reveal() {
    const p = ws.project;
    if (p && ws.pdfFile) void revealInFolder(joinPath(p.root, ws.pdfFile));
  }

  // --- Find in the PDF ---
  /** A found place: its page (0-based) and its boxes in percent of the page, so they follow every zoom level. */
  type Hit = { page: number; boxes: { left: number; top: number; width: number; height: number }[] };
  /** More than this are not listed: nobody steps through them. */
  const MAX_HITS = 2000;
  let finding = $state(false);
  let query = $state("");
  let hits: Hit[] = $state.raw([]);
  let hitIndex = $state(-1);
  let reading = $state(false);
  let findInput: HTMLInputElement | undefined = $state();
  /** The text of every page, read once per PDF. */
  const texts = new WeakMap<PDFDocumentProxy, Promise<{ pages: PageText[]; families: Map<string, string>[] }>>();
  let searchRun = 0;
  /** Where the search starts: the page on screen when it was opened, then the last place stepped to. The places shown while typing don't move it. */
  let startPage = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  function textsOf(d: PDFDocumentProxy) {
    let t = texts.get(d);
    if (!t) {
      t = (async () => {
        const pages: PageText[] = [];
        const families: Map<string, string>[] = [];
        for (let i = 1; i <= d.numPages; i++) {
          const content = await (await d.getPage(i)).getTextContent();
          pages.push(pageText(content.items.filter((it) => "str" in it) as TextItem[]));
          families.push(new Map(Object.entries(content.styles).map(([name, s]) => [name, s.fontFamily])));
        }
        return { pages, families };
      })();
      texts.set(d, t);
    }
    return t;
  }

  let ruler: CanvasRenderingContext2D | null = null;
  /** How far into an item a character starts, 0 to 1: letters differ in width, so measure them in a font of the same kind. */
  function shareIn(family: string) {
    return (item: TextItem, at: number) => {
      if (at <= 0) return 0;
      if (at >= item.str.length) return 1;
      ruler ??= document.createElement("canvas").getContext("2d");
      if (!ruler) return at / item.str.length;
      ruler.font = `100px ${family || "serif"}`;
      return ruler.measureText(item.str.slice(0, at)).width / (ruler.measureText(item.str).width || 1);
    };
  }

  /** Looks for the query; `jump`: go to the first place from the page on screen (not after a new build: the view stays). */
  async function search(jump = true) {
    const d = doc;
    const q = plainQuery(query);
    const run = ++searchRun;
    if (!d || !q) {
      hits = [];
      hitIndex = -1;
      redrawHits();
      return;
    }
    reading = true;
    const t = await textsOf(d).catch(() => null);
    if (run !== searchRun || d !== doc) return;
    reading = false;
    const found: Hit[] = [];
    for (let p = 0; t && p < t.pages.length && found.length < MAX_HITS; p++) {
      const places = findOnPage(t.pages[p], q, MAX_HITS - found.length);
      if (places.length === 0) continue;
      const view = (await d.getPage(p + 1)).getViewport({ scale: 1 });
      if (run !== searchRun || d !== doc) return;
      for (const parts of places) {
        found.push({
          page: p,
          boxes: parts.map((part) => {
            const item = t.pages[p].items[part.item];
            const corners = partCorners(item, part.from, part.to, shareIn(t.families[p].get(item.fontName ?? "") ?? "serif")).map(([x, y]) => view.convertToViewportPoint(x, y));
            const xs = corners.map((c) => c[0]);
            const ys = corners.map((c) => c[1]);
            const [left, top] = [Math.min(...xs), Math.min(...ys)];
            return { left: (left / view.width) * 100, top: (top / view.height) * 100, width: ((Math.max(...xs) - left) / view.width) * 100, height: ((Math.max(...ys) - top) / view.height) * 100 };
          }),
        });
      }
    }
    const before = hitIndex;
    // A new PDF came while the first search was still on: nothing was shown yet, so there is no view to keep.
    if (before < 0) jump = true;
    hits = found;
    if (jump) {
      const from = found.findIndex((h) => h.page >= startPage);
      hitIndex = found.length ? Math.max(0, from) : -1;
      // Too many to list them as far as the start ("e"): stay there until there is more to go by.
      if (from < 0 && found.length >= MAX_HITS) jump = false;
    } else hitIndex = Math.min(before, found.length - 1);
    redrawHits();
    if (jump) showHit();
  }

  function onQuery() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void search(), 120);
  }

  function drawHits(box: HTMLElement, page: number) {
    box.querySelectorAll(".hit").forEach((el) => el.remove());
    if (!finding) return;
    hits.forEach((h, i) => {
      if (h.page !== page) return;
      for (const b of h.boxes) {
        const el = document.createElement("div");
        el.className = i === hitIndex ? "hit now" : "hit";
        Object.assign(el.style, { left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` });
        box.appendChild(el);
      }
    });
  }

  function redrawHits() {
    const pages = new Set(hits.map((h) => h.page));
    layer?.querySelectorAll<HTMLElement>(".page").forEach((box) => {
      const i = Number(box.dataset.index);
      if (pages.has(i) || box.querySelector(".hit")) drawHits(box, i);
    });
  }

  /** Scrolls to the current place, unless it is well in view already. */
  function showHit() {
    const h = hits[hitIndex];
    const box = h && layer?.querySelector<HTMLDivElement>(`.page[data-index="${h.page}"]`);
    if (!h || !box || !scroller) return;
    const b = h.boxes[0];
    const top = box.offsetTop + (b.top / 100) * box.offsetHeight;
    const left = box.offsetLeft + (b.left / 100) * box.offsetWidth;
    const right = left + (b.width / 100) * box.offsetWidth;
    const inView = top > scroller.scrollTop + 30 && top < scroller.scrollTop + scroller.clientHeight - 60;
    const sideways = left < scroller.scrollLeft || right > scroller.scrollLeft + scroller.clientWidth;
    if (inView && !sideways) return;
    scroller.scrollTo({ top: inView ? scroller.scrollTop : top - scroller.clientHeight / 3, left: sideways ? left - scroller.clientWidth / 3 : scroller.scrollLeft });
  }

  function step(by: number) {
    if (hits.length === 0) return;
    hitIndex = (hitIndex + by + hits.length) % hits.length;
    startPage = hits[hitIndex].page;
    redrawHits();
    showHit();
  }

  /** Opens the source of the current place, like a double-click on it. */
  function openHitSource() {
    const h = hits[hitIndex];
    const raw = h && unrotated[h.page];
    if (!h || !raw) return;
    const b = h.boxes[0];
    const size = sizes[h.page];
    const [x, y] = fromViewPoint(((b.left + b.width / 2) / 100) * size.w, ((b.top + b.height * 0.6) / 100) * size.h, raw.rotate, raw.w, raw.h);
    void ws.showSource(h.page + 1, x, y);
  }

  async function openFind() {
    if (!finding) startPage = currentPage - 1;
    finding = true;
    await tick();
    findInput?.focus();
    findInput?.select();
    if (query) void search();
    else if (doc) void textsOf(doc).catch(() => {}); // read ahead while the user types
  }

  function closeFind() {
    finding = false;
    searchRun++;
    reading = false;
    redrawHits();
    scroller?.focus({ preventScroll: true });
  }

  function findKeys(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (isMac ? e.metaKey : e.ctrlKey) openHitSource();
      else step(e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeFind();
    }
  }

  /** Mod+F with the PDF in focus searches it; in the editor the same keys search the file. */
  function paneKeys(e: KeyboardEvent) {
    if ((isMac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      void openFind();
    } else if (finding && e.key === "F3") {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    } else if (finding && e.key === "Escape" && !e.defaultPrevented) {
      e.preventDefault();
      closeFind();
    }
  }

  let asked = ui.findPdf;
  $effect(() => {
    if (ui.findPdf === asked) return;
    asked = ui.findPdf;
    untrack(() => void openFind());
  });

  const zoomLabel = $derived(typeof settings.pdfZoom === "number" ? `${Math.round(settings.pdfZoom * 100)}%` : null);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="pdfview" onkeydown={paneKeys}>
  <div class="bar">
    <div class="group">
      <button class="icon-btn" title="Zoom out (Ctrl+scroll)" aria-label="Zoom out" onclick={() => zoom(1 / 1.15)}><ZoomOut size={16} /></button>
      <select class="zoom" value={typeof settings.pdfZoom === "number" ? String(settings.pdfZoom) : settings.pdfZoom} onchange={onZoomSelect} aria-label="Zoom">
        <option value="fit-width">Fit width</option>
        <option value="fit-page">Fit page</option>
        {#if zoomLabel && ![0.5, 0.75, 1, 1.25, 1.5, 2].includes(settings.pdfZoom as number)}
          <option value={String(settings.pdfZoom)}>{zoomLabel}</option>
        {/if}
        {#each [0.5, 0.75, 1, 1.25, 1.5, 2] as z}<option value={String(z)}>{z * 100}%</option>{/each}
      </select>
      <button class="icon-btn" title="Zoom in (Ctrl+scroll)" aria-label="Zoom in" onclick={() => zoom(1.15)}><ZoomIn size={16} /></button>
      <button class="find-btn" aria-pressed={finding} title="Find in PDF ({fmt('Mod+Alt+F')}, or {fmt('Mod+F')} after a click in the PDF)" aria-label="Find in PDF" onclick={() => (finding ? closeFind() : void openFind())} disabled={pageCount === 0}><Search size={14} aria-hidden="true" /><span>Find in PDF</span></button>
    </div>
    <div class="group">
      {#if pageCount > 0}<span class="pages muted">Page {currentPage} / {pageCount}</span>{/if}
      {#if loading}<span class="spinner" title="Loading PDF"></span>{/if}
      {#if platform.mobile}
        <button class="icon-btn" title="Share PDF" aria-label="Share PDF" onclick={() => ws.exportToDevice("pdf", "share")} disabled={pageCount === 0}><Share2 size={16} /></button>
      {:else}
        <button class="icon-btn" title="Show PDF in file manager" aria-label="Show PDF in file manager" onclick={reveal} disabled={pageCount === 0}><FolderSearch size={16} /></button>
      {/if}
    </div>
  </div>
  {#if finding}
    <div class="find" role="search" aria-label="Find in PDF">
      <input class="input" bind:this={findInput} bind:value={query} oninput={onQuery} onkeydown={findKeys} placeholder="Find in PDF" aria-label="Find in PDF" spellcheck="false" autocomplete="off" />
      <span class="count muted" role="status">
        {#if reading}Searching…{:else if !query.trim()}{:else if hits.length === 0}Not found{:else}{hitIndex + 1} of {hits.length}{hits.length >= MAX_HITS ? "+" : ""}{/if}
      </span>
      <button class="icon-btn" title="Previous (Shift+Enter)" aria-label="Previous match" disabled={hits.length === 0} onclick={() => step(-1)}><ChevronUp size={16} /></button>
      <button class="icon-btn" title="Next (Enter)" aria-label="Next match" disabled={hits.length === 0} onclick={() => step(1)}><ChevronDown size={16} /></button>
      <button class="icon-btn" title="Open the source of this place ({fmt('Mod+Enter')}, or double-click it)" aria-label="Open the source of this match" disabled={hits.length === 0} onclick={openHitSource}><FileInput size={16} /></button>
      <button class="icon-btn" title="Close (Esc)" aria-label="Close the search" onclick={closeFind}><X size={16} /></button>
    </div>
  {/if}
  <!-- Double-click (PDF → source) is a pointer shortcut on top of the pages, not a control. -->
  <!-- Focusable, so the pages can be scrolled with the arrow and Page keys even when they hold no links. -->
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_tabindex -->
  <div class="scroller" role="region" aria-label="PDF pages" tabindex="0" bind:this={scroller} onscroll={updateCurrentPage} onwheel={wheel} ondblclick={onDblClick}>
    {#if pageCount === 0 && !loading}
      <div class="empty">
        {#if error}
          <FileWarning size={30} strokeWidth={1.4} />
          <p>Couldn't display the PDF</p>
          <p class="muted">{error}</p>
        {:else if ws.status.state === "running"}
          <span class="spinner big"></span>
          <p>Creating your PDF…</p>
        {:else}
          <p>No PDF yet</p>
          <p class="muted">Compile to see your document here.</p>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .pdfview {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--pdf-bg);
  }
  .bar {
    flex: none;
    display: flex;
    /* A narrow panel (small window, 200 % zoom) wraps the second group onto its own row instead of cutting it off. */
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    min-height: 36px;
    padding: 0 var(--space-1_5);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .find-btn {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 26px;
    margin-left: var(--space-1);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .find-btn:hover:not(:disabled) {
    background: var(--hover);
    border-color: var(--accent);
  }
  .find-btn:active:not(:disabled) {
    background: var(--pressed);
  }
  .find-btn[aria-pressed="true"] {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .find-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .find {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-1_5);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .find .input {
    flex: 1;
    min-width: 80px;
    max-width: 320px;
  }
  /* Always as wide as a long count, so the buttons stay where they are. */
  .count {
    min-width: 88px;
    padding: 0 var(--space-1);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .group {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .zoom {
    min-height: 26px; /* grows with the system font size (Android) */
    padding: 0 var(--space-1);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--input-bg);
    cursor: pointer;
  }
  .pages {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    padding: 0 var(--space-1_5);
  }
  .scroller {
    flex: 1;
    position: relative;
    overflow: auto;
    min-height: 0;
  }
  /* Inside, so the panel edges don't clip the ring. */
  .scroller:focus-visible {
    outline-offset: -2px;
  }
  .scroller :global(.layer) {
    position: absolute;
    top: 0;
    left: 0;
    min-width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    transition: opacity var(--dur-slow) var(--ease);
  }
  .scroller :global(.layer.incoming) {
    opacity: 0;
    pointer-events: none;
  }
  .scroller :global(.layer.outgoing) {
    opacity: 0;
    pointer-events: none;
  }
  .scroller :global(.sizer) {
    position: absolute;
    top: 0;
    left: 0;
    visibility: hidden;
    pointer-events: none;
  }
  .scroller :global(.page) {
    position: relative;
    overflow: hidden;
    flex: none;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18), 0 4px 14px rgba(0, 0, 0, 0.08);
    border-radius: 2px;
  }
  .scroller :global(.page canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }
  /* Text layer (after pdf.js's viewer CSS): transparent text placed exactly over the canvas. */
  .scroller :global(.textLayer) {
    --scale-round-x: 1px;
    --scale-round-y: 1px;
    --min-font-size: 1;
    --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size));
    --min-font-size-inv: calc(1 / var(--min-font-size));
    position: absolute;
    inset: 0;
    overflow: clip;
    line-height: 1;
    text-align: initial;
    text-size-adjust: none;
    forced-color-adjust: none;
    transform-origin: 0 0;
    z-index: 0;
    user-select: text;
    -webkit-user-select: text;
  }
  .scroller :global(.textLayer[data-main-rotation="90"]) {
    transform: rotate(90deg) translateY(-100%);
  }
  .scroller :global(.textLayer[data-main-rotation="180"]) {
    transform: rotate(180deg) translate(-100%, -100%);
  }
  .scroller :global(.textLayer[data-main-rotation="270"]) {
    transform: rotate(270deg) translateX(-100%);
  }
  .scroller :global(.textLayer :is(span, br)) {
    color: transparent;
    position: absolute;
    white-space: pre;
    cursor: text;
    transform-origin: 0% 0%;
  }
  .scroller :global(.textLayer > :not(.markedContent)),
  .scroller :global(.textLayer .markedContent span:not(.markedContent)) {
    z-index: 1;
    --font-height: 0;
    font-size: calc(var(--text-scale-factor) * var(--font-height));
    --scale-x: 1;
    --rotate: 0deg;
    transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));
  }
  .scroller :global(.textLayer .markedContent) {
    display: contents;
  }
  .scroller :global(.textLayer span[role="img"]) {
    user-select: none;
    cursor: default;
  }
  .scroller :global(.textLayer ::selection) {
    background: color-mix(in srgb, var(--accent) 30%, transparent);
  }
  .scroller :global(.textLayer br::selection) {
    background: transparent;
  }
  .scroller :global(.textLayer .endOfContent) {
    display: block;
    position: absolute;
    inset: 100% 0 0;
    z-index: 0;
    cursor: default;
    user-select: none;
  }
  .scroller :global(.textLayer.selecting .endOfContent) {
    top: 0;
  }
  .scroller :global(.pdflink) {
    position: absolute;
    padding: 0;
    border: none;
    border-radius: 2px;
    background: transparent;
    cursor: pointer;
  }
  /* The page is white paper in both themes: a see-through tint keeps the text readable. */
  .scroller :global(.pdflink:hover),
  .scroller :global(.pdflink:focus-visible) {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .scroller :global(.pdflink:active) {
    background: color-mix(in srgb, var(--accent) 32%, transparent);
  }
  /* Found places. The page is white paper in both themes, so the colours are the same too. */
  .scroller :global(.hit) {
    position: absolute;
    pointer-events: none;
    border-radius: 2px;
    background: #ffd84d;
    mix-blend-mode: multiply;
  }
  .scroller :global(.hit.now) {
    background: #ff9a3d;
    box-shadow: 0 0 0 2px #ff9a3d;
  }
  /* "Show in PDF": the lines a source line became, fading out. */
  .scroller :global(.synchl) {
    position: absolute;
    pointer-events: none;
    border-radius: 3px;
    background: color-mix(in srgb, var(--accent) 30%, transparent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent);
    animation: synchl 1800ms var(--ease) forwards;
  }
  @keyframes synchl {
    0%,
    55% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  .empty {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-0_5);
    color: var(--text-muted);
    text-align: center;
    padding: var(--space-5);
  }
  .empty p {
    margin: var(--space-1) 0 0;
  }
  .spinner.big {
    width: 22px;
    height: 22px;
  }
</style>
