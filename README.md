<p align="center"><img src="assets/logo/logo.svg" alt="VexelTeX logo" width="112"></p>

# VexelTeX

[![Written in Rust](https://img.shields.io/badge/written%20in-Rust-dea584?logo=rust&logoColor=white)](#built-with)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24c8db?logo=tauri&logoColor=white)](https://tauri.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A fast, modern, local LaTeX and Typst editor — file tree, editor and live PDF side by side, with clear error messages, built-in engines and Git built in: import a project from GitHub, write, then commit and push in one click. No account, no cloud, nothing else to install. **Written in Rust.**

**VexelTeX is derived from [KernTeX](https://github.com/nicolasasauer/kerntex) by Nicolas Sauer** (MIT License). It is developed independently and isn't affiliated with or endorsed by the original project.

KernTeX takes a minimalist approach to the UI which is a perfectly reasonable thing to do. However, I wanted the ability to easily select symbols as done for example in WinEdt. So
I took the liberty to make a copy of the original code and add the feature to my own copy. I didn't want to disturb the author's
original vision by suggesting such a change to their repo. In the process I noticed a couple of things that would be useful, in
particular remembered window size and position. A full list of changes is given below.

## Implemented Changes Compared to KernTeX

- **Symbol palette** — a panel above the editor with Greek letters, relations, arrows and more. One click inserts a symbol, and the panel stays open across restarts.
- **About 100 more symbols**, in the palette and in the formula builder.
- **Markdown editing** — the palette, formula builder, formula preview and syntax coloring also work in `.md` files.
- **Build commands** — a project can be compiled by its own script, with the resulting PDF shown beside the source.
- **Books made of frames** (programmed instruction) — frame names are suggested while typing, and links between frames can be followed.
- **Jumping between the PDF and Markdown** in such books, in both directions, usually to the exact word.
- **Accessible PDFs** — templates for an article and slides (`ltx-talk`) that LuaLaTeX turns into tagged PDFs, and a warning for pictures and drawings without a description.
- **Drag and drop of source files** — a `.tex`, `.typ` or `.md` file dropped on the start screen or the editor opens and compiles.
- **Find in the PDF** — search the finished document and open the source of any match. The project search can keep to Markdown files.
- **Right-click menu in the text** — cut, copy, paste, comment out or uncomment, bold, italic, and show in the PDF.
- **A restart continues where you left off** — the project, its open tabs and the window position and size are remembered.
- **The PDF is saved beside its source**, as `main.pdf` next to `main.tex`, like in other editors.
- **Very large folders** open quickly: about 10,000 files are listed at most.
- **Complete error messages with MiKTeX** — long messages are no longer cut off.
- **Missing Perl generates an error message** — MiKTeX needs Perl to compile with latexmk; Settings and the error message now say so and what to install.

<p align="center">
  <img src="docs/screenshots/light.png" alt="VexelTeX in light mode with the symbol palette" width="49%">
  <img src="docs/screenshots/dark.png" alt="VexelTeX in dark mode" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/markdown.png" alt="A Markdown book in VexelTeX: the symbol palette, suggested frame names and the finished PDF" width="80%"><br>
  <em>A book written in Markdown: symbols, suggestions for frame names, and the PDF its own build script makes</em>
</p>

## Quickstart

1. **Windows:** download the installer (`…-setup.exe`) from the [Releases page](https://github.com/hsauro/VexelTeX/releases/latest) and run it. **Linux and macOS:** [build it from source](#build-from-source).
2. **Open VexelTeX.** The first start opens a compiled example project that tours LaTeX.
3. **Click “New project”** — or drag a project folder or an Overleaf ZIP onto the window.

**Platforms:** VexelTeX is developed and tested on Windows. The code for macOS, Linux and Android comes from KernTeX and hasn't been tested here.

No TeX installation needed: VexelTeX ships with [Tectonic](https://tectonic-typesetting.github.io), which downloads the LaTeX packages your document uses automatically (the very first compile needs an internet connection).

> **Windows SmartScreen:** the installer isn't code-signed yet, so Windows may show “Windows protected your PC”. Click **More info → Run anyway**.

## Features

- **Overleaf-style layout** — file tree, editor with tabs, PDF preview, collapsible problems panel; all panels resizable.
- **Import from GitHub** — paste `owner/repo` or any GitHub link (even one to a file or folder in the repository) on the start screen or in *File → Import from GitHub…*, choose where it goes, and VexelTeX clones it and opens it, ready to commit and push. GitLab, Codeberg, Overleaf's Git access and any other Git URL work the same way; private repositories ask for a sign-in.
- **Git built in** — the *Git* tab next to *Files* shows what changed (with a diff per file), suggests a commit message from what changed (e.g. *Add figure “Setup”, revise “Methods”, cite smith2021*; typo fixes and re-wrapped lines are recognised as such), and commits and pushes in one click (*Commit & Push*; *Commit* alone is next to it). Pull with one click, conflicts are shown clearly and never resolved silently. Uses the Git on your computer, so your GitHub sign-in (Git Credential Manager), SSH keys and Overleaf Git access just work. Where no credential helper is set up, VexelTeX asks for the username and token itself (with a link to where GitHub, GitLab or Overleaf create one) and can remember it in your system's credential store.
- **File menu** — new, open, import, recent projects and export in the top left; the logo leads back to the start screen.
- **Jump between PDF and source** — double-click a place in the PDF to see the line that made it; Ctrl+click in the editor (Cmd+click on macOS) shows that spot in the PDF. Works for LaTeX, Typst and Markdown books made of frames.
- **Find in the PDF** — the *Find* button above the PDF (`Ctrl+Alt+F`, or `Ctrl+F` after a click in the PDF) marks every match, also across lines and hyphens. `Enter` goes to the next one; double-click a match to open its source.
- **Clickable PDF links** — table of contents, references and citations jump to their target; web links open in your browser.
- **Save = compile** — `Ctrl+S` saves and compiles (can be turned off); autosave compiles too while builds are quick (under 5 s), so long theses don't build on every pause; compiling shows its live progress (“Typesetting (pass 2)”, “Downloading packages – amsmath.sty”) and can be stopped.
- **Errors you can act on** — every problem says where it came from (LaTeX, a package, BibTeX/Biber, Tectonic, latexmk, the file system), its file and line (click to jump) and how to fix it in plain language. The raw log is one click away.
- **Missing packages** — the editor notices when you use `\includegraphics`, `\toprule`, `\SI` … without loading the package and offers a one-click fix. Hover `\usepackage{…}` to see what a package does.
- **Smart completion** — commands, environments, `\ref{` with all labels of the project and `\cite{` with all entries from your `.bib` files, searchable by key, author, year or title — plus your whole Zotero library, with the entry added to the `.bib` for you ([Cite from Zotero](#cite-from-zotero)).
- **Symbol palette** — *Symbols* above the editor (`Ctrl+Shift+M`) keeps a strip of Greek letters, relations, arrows and more open while you write. One click puts a symbol at the cursor, with `$…$` only where it is needed and the package it needs. VexelTeX remembers whether it is open.
- **Markdown books** — `.md` files get the symbol palette, the formula builder and formula colouring too (`$…$` and `$$…$$`, by Pandoc's rules). A project with a build script of its own can set it under *Settings → This project → Build command* (e.g. `python tools/build.py --pdf`): *Compile* then runs it and shows the PDF it makes. VexelTeX asks before it runs a command for the first time, and again if the command changes. In books made of frames (`@frame`, `@choice … -> id`, `@goto id`, `[[id]]`) the names are suggested while you type, and Ctrl+click or `F12` goes to the frame or figure (`Shift+F12` goes back). Double-click in the PDF opens the Markdown at that word, and Ctrl+click in the Markdown shows it in the PDF.
- **Formulas without knowing the commands** — *Edit → Insert or edit formula…* (`Alt+=`) opens a formula builder: search for what you need in everyday words, English or German (“fraction”, “ungefähr”, “daraus folgt”, “Mitternachtsformel”), click building blocks into place and fill their empty boxes, and see the typeset formula and its LaTeX side by side. It goes in as inline math, on its own line, numbered with a label, or as aligned lines, and packages such as `amssymb` are added to the preamble for you. In a Typst file it writes Typst. Your own `\newcommand`s show up as blocks, favourites and recently used blocks are one click away, and with the cursor in a formula the same shortcut edits it. Hover over any formula in the editor to see it typeset.
- **Accessible PDFs** — *New project → Accessible article* or *Accessible slides* makes a tagged PDF for screen readers with LuaLaTeX (needs TeX Live or MiKTeX). In such documents, pictures and TikZ drawings without a description are underlined, with a button to add one. Check the result with an accessibility checker: tags alone don't make a PDF compliant.
- **Spell checking in German and English** — misspelled words in your prose get a wavy underline; commands, math, `\ref`/`\cite` keys, comments and code listings are left alone. Right-click (or `Ctrl+.`) for suggestions, or add a word to the project dictionary (`.vexeltex/dictionary.txt`, shared via Git). The language comes from babel / polyglossia, a `% !TEX spellcheck = de-DE` comment or the project settings. Works offline; the dictionaries are built in.
- **Document outline** — a sidebar tab with the parts, chapters and sections of the whole document, including files pulled in with `\input` / `\include` (Typst: headings and `#include`), optionally with figures and tables by caption. Click to jump; the section you are typing in is highlighted, and the outline follows while you type.
- **Search and replace in the whole project** (the magnifying glass in the sidebar, `Ctrl+Shift+F`, `Cmd+Shift+F` on macOS) — every text file, or *only Markdown files*, including unsaved changes, with match case, whole word and regular expressions (`$1` in replacements); results are grouped by file, one click jumps there. Replacing can be undone, and files ignored by `.gitignore` and build output are left alone.
- **Command palette** (`Ctrl+K`) with every action and its shortcut — and the same actions in a classic menu bar (File, Edit, View …), which can be hidden in Settings on Windows and Linux; on macOS it is the usual app menu bar.
- **Light and dark mode**, following your system by default. Respects “reduce motion”.
- **LaTeX and Typst** — write classic LaTeX, or try [Typst](https://typst.app), a modern alternative with simpler markup that compiles in milliseconds. Both engines are built in; Typst errors are underlined exactly where they are. New projects let you pick the format; *Take the Typst tour* on the start screen shows what it can do.
- **Images in two clicks** — drag files onto the file tree (or *Add files…*), preview images and PDF figures, insert a ready-made `figure` with one click.
- **Works with AI assistants** — let Claude Code, Claude Desktop, Cursor or VS Code read your project, make edits you see live and can undo, compile and fix errors (MCP). Off by default; one click to connect, one click to disconnect. See [docs/mcp.md](docs/mcp.md).
- **Look under the hood** — *Build details* shows the engine and its version, the document class and every package with its version, plus links to the output folder and the full log. No log flood: it's there when you open it.
- **Safe with your files** — atomic saves, autosave, deleting goes to the system trash, and your sources are never overwritten without asking. Files changed outside VexelTeX (a Git pull, another editor, a sync tool) are reloaded; if you have unsaved edits in one, VexelTeX asks which version to keep. The PDF is saved beside its source; LaTeX's other files (`.aux`, `.log` …) go to `.vexeltex/out/`, keeping your folder clean.

### A quick look

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/errors.png" alt="Problems panel with plain-language hints and a one-click fix for a missing package"></td>
    <td width="50%"><img src="docs/screenshots/figures.png" alt="Image preview with Insert figure and Copy includegraphics buttons"></td>
  </tr>
  <tr>
    <td><b>Errors you can act on.</b> Each problem names its source, file and line, and explains the fix. Missing packages are caught while you type and added with one click.</td>
    <td><b>Images made easy.</b> Drag files onto the tree, preview them, and insert a ready-made figure at the cursor.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/build-details.png" alt="Build details: engine version, document class and the packages your document uses"></td>
    <td><img src="docs/screenshots/palette.png" alt="Command palette in dark mode"></td>
  </tr>
  <tr>
    <td><b>Under the hood, on request.</b> Build details show the engine, its version and every package with its version — no log flood.</td>
    <td><b>Everything one shortcut away.</b> <kbd>Ctrl</kbd>+<kbd>K</kbd> finds every action, with its keyboard shortcut.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/git.png" alt="Git tab with changed files, a suggested commit message and the diff of main.tex"></td>
    <td><img src="docs/screenshots/ai.png" alt="AI assistants dialog in dark mode with Claude Code connected and its recent actions"></td>
  </tr>
  <tr>
    <td><b>Git built in.</b> See what changed, get a suggested commit message, then <i>Commit &amp; Push</i> in one click.</td>
    <td><b>Works with AI assistants.</b> Claude Code, Cursor or VS Code can read, edit and compile your project — every edit visible and undoable.</td>
  </tr>
</table>

## Built with

VexelTeX's core is **written in Rust**: file access with path protection, running and cancelling the TeX engine, the log parser that turns TeX output into clear, actionable messages, ZIP import/export and build details. It has no dependency on the UI framework, so the same code also backs the MCP server for AI assistants.

| Part | Technology |
| --- | --- |
| Core logic | **Rust** (`src-tauri/src/core/`) |
| App shell | [Tauri 2](https://tauri.app) (Rust) — small installers, native WebView, low memory |
| TeX engine | [Tectonic](https://tectonic-typesetting.github.io) (Rust + XeTeX), bundled; or your own TeX Live / MiKTeX via latexmk |
| Typst engine | The [Typst](https://typst.app) compiler (Rust), built in as a library |
| Interface | [Svelte 5](https://svelte.dev) + TypeScript, [CodeMirror 6](https://codemirror.net), [pdf.js](https://mozilla.github.io/pdf.js/) |

## Bring your Overleaf projects

VexelTeX works on ordinary folders — there's no special project format.

- **From Overleaf:** *Menu → Download → Source*, then drop the ZIP on VexelTeX (or *Import ZIP*). The main file is detected automatically (`% !TEX root` and `% !TEX program` are respected).
- **Back to Overleaf:** *Export project as ZIP* and upload it as a new project.
- **For arXiv and journals:** *Export clean ZIP* leaves out auxiliary files but keeps the `.bbl`.

Per-project choices (main file, engine) are stored in `.vexeltex/project.json` — commit it so they travel with the project via Git. The build files in `.vexeltex/out/` and the PDF are git-ignored in new projects.

## Cite from Zotero

VexelTeX works with [Zotero](https://www.zotero.org) and its [Better BibTeX](https://retorque.re/zotero-better-bibtex/installation/) add-on — no VexelTeX plugin, no account. Install Better BibTeX in Zotero and keep Zotero running while you write. Then:

- **Type `\cite{` (Typst: `@`) and a few letters.** Below your project's own entries, VexelTeX lists matching references from your whole Zotero library (author, title, year or key). Pick one and its entry is added to your project's `.bib` file automatically.
- **Or use Zotero's own search window:** *Edit → Insert citation from Zotero…* (or the command palette). Pick one or more references, add a page or a note if you like, press Enter — VexelTeX inserts `\cite{…}` (Typst: `@key`) at the cursor; inside an existing `\cite{…}` only the keys are added. Missing entries go into the `.bib` as well.
- **Cited keys typed by hand** (or from a co-author): *Zotero: add cited references missing from the .bib* looks them up in Zotero and adds them.

New entries go into the `.bib` file your document uses (`\addbibresource{…}`, `\bibliography{…}`, Typst's `#bibliography("…")`), else into the project's `.bib`, else into a new `references.bib` — VexelTeX then tells you the line to add. They are written by Better BibTeX (BibLaTeX format when the document loads `biblatex`, and for Typst), saved right away, and one *Undo* in that file takes them out again. The `.bib` holds only what you cite, so it travels well via Git and to Overleaf. Both can be turned off in *Settings → Zotero*.

**Prefer one exported file for the whole library?** Right-click your library or a collection in Zotero → *Export*, pick **Better BibLaTeX** or **Better BibTeX**, tick **Keep updated** and save it into your project folder. `\cite{` completion then searches it like any `.bib` file — this also works with other tools that write `.bib` files, such as JabRef.

Everything stays on your computer: VexelTeX talks to Zotero only through Zotero's local port (`127.0.0.1:23119`).

### Without Zotero running — and on Android (optional)

If Zotero isn't open on the device, VexelTeX can use your **online Zotero library** instead (the one Zotero syncs to zotero.org). It's off until you connect it: *Settings → Zotero → Online library → Connect…*, create a read-only key on zotero.org (the link fills in the right options) and paste it. `\cite{` / `@` completion and *add cited references* then work with the online library whenever the local Zotero can't be reached; Zotero on the computer always comes first. The key is stored only on this device, and only search terms and the key are sent to zotero.org. Citation keys are the ones Zotero stores (its citation key field, or a key Better BibTeX pinned into *Extra*); other items get a key like `knuth1984texbook`.

## Use your own TeX distribution

Prefer TeX Live or MiKTeX? Open **Settings → Default engine → latexmk** and pick pdfLaTeX, XeLaTeX or LuaLaTeX — or set it per project. Projects with a `latexmkrc` use latexmk automatically. If a package is missing, VexelTeX shows the `tlmgr install …` command, a MiKTeX hint, or offers to switch that project to Tectonic.

> **MiKTeX on Windows needs Perl.** latexmk is a Perl script, and MiKTeX doesn't include Perl; without it, compiling stops with *“could not find the script engine 'perl'”*. Install [Strawberry Perl](https://strawberryperl.com), for example with `winget install StrawberryPerl.StrawberryPerl`, then restart VexelTeX. `latexmk -version` in a new terminal shows whether it works. The built-in Tectonic engine doesn't need Perl.

## Build from source

Requirements: [Node.js 22+](https://nodejs.org), [Rust (stable)](https://rustup.rs) and the Tauri prerequisites for your OS:

- **Windows:** Microsoft C++ Build Tools and WebView2 (preinstalled on Windows 10/11).
- **Linux (Debian/Ubuntu):** `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev build-essential`
- **macOS:** Xcode Command Line Tools (`xcode-select --install`).

```sh
npm install
npm run setup:tectonic   # downloads Tectonic into src-tauri/binaries/
npm run build:mcp        # builds vexeltex-mcp (lets AI assistants connect) into src-tauri/binaries/
npm run tauri dev        # run the app with hot reload
npm run build:quick      # the app without installer, in about a minute after the first time
npm run tauri build -- --config src-tauri/tauri.tectonic.conf.json   # installers with bundled Tectonic
```

`npm run dev` alone starts the UI in a normal browser with a mock backend — handy for working on the interface.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the UX rules in [DESIGN.md](DESIGN.md). How AI assistants connect is described in [docs/mcp.md](docs/mcp.md); open points are tracked in [docs/roadmap.md](docs/roadmap.md). Releasing to the Microsoft Store is described in [docs/microsoft-store.md](docs/microsoft-store.md).

## License

[MIT](LICENSE) © Nicolas Sauer, the author of KernTeX, which VexelTeX is derived from. Tectonic is distributed under its own [MIT license](https://github.com/tectonic-typesetting/tectonic/blob/master/LICENSE).
