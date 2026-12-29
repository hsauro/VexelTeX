#!/usr/bin/env python3
"""Builds the VexelTeX logo as pure-vector SVGs (glyph outlines, no fonts needed).

    python3 assets/logo/build_logo.py

Writes assets/logo/logo.svg and assets/logo/logo-small.svg (the same art; the
small one is set a little larger, for 16-32 px icons): a V and a lowered X.
Glyphs come from KaTeX's Computer Modern Bold in node_modules; needs fontTools.
"""

from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen

HERE = Path(__file__).resolve().parent
FONT_CANDIDATES = [HERE.parents[1] / "node_modules/katex/dist/fonts/KaTeX_Main-Bold.ttf"]

NAVY = "#1f2a5c"
CREAM = "#fbf7ef"
GOLD = "#ffc94d"

# Layout in a 512x512 box (designed by eye).
# The small icon is drawn a little larger, so it stays legible.
V = dict(char="V", x=186, y=304, size=300, fill=CREAM)
X = dict(char="X", x=330, y=402, size=300, fill=GOLD)


def load_font():
    for p in FONT_CANDIDATES:
        if Path(p).is_file():
            return TTFont(p)
    raise SystemExit("KaTeX_Main-Bold.ttf not found; run npm install first.")


def glyph_path(font, char, x0, baseline, size):
    """SVG <path> for one glyph whose advance box starts at x0."""
    gs = font.getGlyphSet()
    name = font.getBestCmap()[ord(char)]
    pen = SVGPathPen(gs)
    gs[name].draw(pen)
    s = size / font["head"].unitsPerEm
    return f'<path transform="translate({x0:.2f} {baseline}) scale({s:.5f} {-s:.5f})" d="{pen.getCommands()}"/>'


def advance(font, char, size):
    name = font.getBestCmap()[ord(char)]
    return font["hmtx"][name][0] * size / font["head"].unitsPerEm


def centered_text(font, text, cx, baseline, size, fill):
    """Like SVG text-anchor="middle": centre the run of advances on cx."""
    total = sum(advance(font, c, size) for c in text)
    x = cx - total / 2
    parts = []
    for c in text:
        parts.append(glyph_path(font, c, x, baseline, size))
        x += advance(font, c, size)
    return f'<g fill="{fill}">{"".join(parts)}</g>'


def svg(font, zoom):
    items = [centered_text(font, g["char"], g["x"], g["y"], g["size"], g["fill"]) for g in (V, X)]
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">\n'
        f'  <rect width="512" height="512" rx="112" fill="{NAVY}"/>\n'
        f'  <g transform="translate(256 256) scale({zoom}) translate(-256 -252)">{"".join(items)}</g>\n'
        "</svg>\n"
    )


def main():
    font = load_font()
    (HERE / "logo.svg").write_text(svg(font, 1.0))
    (HERE / "logo-small.svg").write_text(svg(font, 1.12))
    print("wrote", HERE / "logo.svg", "and", HERE / "logo-small.svg")


if __name__ == "__main__":
    main()
