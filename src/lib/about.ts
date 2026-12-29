// Version, where VexelTeX comes from, and the credits.

export const APP_VERSION = __APP_VERSION__;
/**
 * VexelTeX is derived from KernTeX (MIT License). Shown in the About dialog.
 * Only a credit: nothing in the app sends reports or changes there.
 */
export const ORIGINAL = { name: "KernTeX", author: "Nicolas Sauer", url: "https://github.com/nicolasasauer/kerntex" };

/** Third-party building blocks shown in the About dialog. */
export const CREDITS: { name: string; what: string; license: string; url: string }[] = [
  { name: "Tectonic", what: "TeX engine", license: "MIT", url: "https://tectonic-typesetting.github.io" },
  { name: "Tauri", what: "App shell", license: "MIT / Apache-2.0", url: "https://tauri.app" },
  { name: "Svelte", what: "Interface", license: "MIT", url: "https://svelte.dev" },
  { name: "CodeMirror", what: "Editor", license: "MIT", url: "https://codemirror.net" },
  { name: "pdf.js", what: "PDF preview", license: "Apache-2.0", url: "https://mozilla.github.io/pdf.js/" },
  { name: "Lucide", what: "Icons", license: "ISC", url: "https://lucide.dev" },
  { name: "Spellbook", what: "Spell checker", license: "MPL-2.0", url: "https://github.com/helix-editor/spellbook" },
  { name: "igerman98", what: "German dictionary", license: "GPL-2.0 / GPL-3.0", url: "https://www.j3e.de/ispell/igerman98/" },
  { name: "SCOWL", what: "English dictionary", license: "MIT / BSD", url: "http://wordlist.aspell.net" },
  { name: "KaTeX", what: "Formulas, logo lettering", license: "MIT", url: "https://katex.org" },
];
