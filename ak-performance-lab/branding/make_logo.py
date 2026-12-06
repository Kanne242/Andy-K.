"""AK PERFORMANCE//LAB – Logo v3 im AK-Stil (Konstruktivismus: Schwarz, Creme, Rot).

Schrift: Alfa Slab One (SIL Open Font License 1.1, siehe fonts/OFL.txt), als Pfade
eingebettet. Das A wird wie im AK-Stil als Λ (ohne Querstrich) gesetzt: gespiegeltes V.
"""

import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
WEB = HERE.parent / "web"

INK = "#0B0B0F"
CREAM = "#F1EADB"
RED = "#C8161D"
LINE = "#2A2A33"
MUTED = "#8A8A96"
STRETCH = 1.08  # etwas breiter, wie im Original


class Slab:
    def __init__(self):
        f = TTFont(HERE / "fonts" / "AlfaSlabOne-Regular.ttf")
        self.gs, self.cmap, self.upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm
        self.cap = f["OS/2"].sCapHeight

    def _glyph(self, c):
        return self.gs[self.cmap[ord("V" if c == "A" else c)]]

    def width(self, text, size, tr=0.0):
        s = size / self.upm
        return sum(self._glyph(c).width * s * STRETCH + tr * size for c in text) - tr * size

    def path(self, text, x, y, size, tr=0.0):
        """y = Grundlinie."""
        s = size / self.upm
        sx = s * STRETCH
        pen = SVGPathPen(self.gs)
        for c in text:
            g = self._glyph(c)
            if c == "A":  # Λ: V an der Mittellinie gespiegelt
                g.draw(TransformPen(pen, (sx, 0, 0, s, x, y - s * self.cap)))
            else:
                g.draw(TransformPen(pen, (sx, 0, 0, -s, x, y)))
            x += g.width * sx + tr * size
        return pen.getCommands()


F = Slab()


def svg(w, h, body, bg=None):
    back = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" '
            f'width="{w:.0f}" height="{h:.0f}">{back}{body}</svg>\n')


def icon(size=512, bg=INK, letters=CREAM, rounded=True):
    s = size / 512
    b = f'<rect width="{size}" height="{size}" rx="{(104 if rounded else 0) * s}" fill="{bg}"/>'
    clip = f'<clipPath id="c"><rect width="{size}" height="{size}" rx="{(104 if rounded else 0) * s}"/></clipPath>'
    g = f'<g clip-path="url(#c)">'
    g += f'<rect x="{204 * s}" y="0" width="{104 * s}" height="{size}" fill="{RED}"/>'  # rotes Band
    for y in (128, 392):
        g += f'<rect x="0" y="{y * s}" width="{size}" height="{3 * s}" fill="{LINE}"/>'
    g += f'<rect x="{416 * s}" y="0" width="{3 * s}" height="{size}" fill="{LINE}"/>'
    g += f'<rect x="{40 * s}" y="{44 * s}" width="{40 * s}" height="{40 * s}" fill="{letters}"/>'
    g += f'<circle cx="{466 * s}" cy="{68 * s}" r="{30 * s}" fill="none" stroke="{letters}" stroke-width="{3 * s}"/>'
    g += f'<rect x="{436 * s}" y="{424 * s}" width="{44 * s}" height="{44 * s}" fill="{RED}"/>'
    g += "</g>"
    fs = 236 * s
    w = F.width("AK", fs, 0.0)
    base = 256 * s + F.cap * fs / F.upm / 2
    g += f'<path d="{F.path("AK", size / 2 - w / 2, base, fs, 0.0)}" fill="{letters}"/>'
    return svg(size, size, f"<defs>{clip}</defs>" + b + g)


def wordmark(dark=True, x0=0, y0=0, fs=78):
    """Schriftzug PERFORMANCE//LAB + BY AK BUSINESS. Liefert (svg-teil, breite, höhe)."""
    text = CREAM if dark else INK
    w1 = F.width("PERFORMANCE", fs, 0.01)
    w2 = F.width("//", fs, 0.0)
    gap = fs * 0.06
    parts = [f'<path d="{F.path("PERFORMANCE", x0, y0 + fs * 0.78, fs, 0.01)}" fill="{text}"/>',
             f'<path d="{F.path("//", x0 + w1 + gap, y0 + fs * 0.78, fs, 0.0)}" fill="{RED}"/>',
             f'<path d="{F.path("LAB", x0 + w1 + w2 + 2 * gap, y0 + fs * 0.78, fs, 0.01)}" fill="{text}"/>']
    total = w1 + w2 + 2 * gap + F.width("LAB", fs, 0.01)
    # zweite Zeile, weit gesperrt wie "M U S I C"
    sub = "BY AK BUSINESS"
    sfs = fs * 0.3
    tr = 0.2
    while F.width(sub, sfs, tr) < total * 0.78 and tr < 2:
        tr += 0.01
    tr -= 0.01
    sw = F.width(sub, sfs, tr)
    sy = y0 + fs * 0.78 + fs * 0.62
    line_y = y0 + fs * 0.78 + fs * 0.2
    parts.append(f'<rect x="{x0}" y="{line_y:.1f}" width="{total:.1f}" height="{max(2, fs * 0.035):.1f}" fill="{text if dark else INK}" opacity=".9"/>')
    parts.append(f'<path d="{F.path(sub, x0 + (total - sw) / 2, sy, sfs, tr)}" fill="{RED}"/>')
    return "".join(parts), total, sy - y0 + 4


def lockup(dark=True):
    H = 200
    ic = icon(160).split(">", 1)[1].rsplit("</svg>", 1)[0]
    ic = ic.replace('id="c"', 'id="ci"').replace("url(#c)", "url(#ci)")
    body, w, h = wordmark(dark, 220, 34, 80)
    W = 220 + w + 40
    return svg(W, H, f'<g transform="translate(20,20)">{ic}</g>' + body, INK if dark else "#FFFFFF")


def main():
    (HERE / "ak-performance-lab-icon.svg").write_text(icon(1024))
    (HERE / "ak-performance-lab-logo-dark.svg").write_text(lockup(True))
    (HERE / "ak-performance-lab-logo-light.svg").write_text(lockup(False))
    (WEB / "icon.svg").write_text(icon(512))
    body, w, h = wordmark(True, 2, 2, 40)
    (WEB / "wordmark.svg").write_text(svg(w + 4, h + 4, body))
    print("fertig")


if __name__ == "__main__":
    main()
