"""Erzeugt das Logo von AK PERFORMANCE//LAB als SVG mit Text in Pfaden.

Die SVG-Dateien sind dadurch unabhängig von installierten Schriften.
Schrift: Inter (SIL Open Font License). Aufruf: python make_logo.py
Benötigt: fonttools
"""

import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

FONT_DIR = Path("/usr/share/fonts/opentype/inter")
OUT = Path(__file__).resolve().parent

RED = "#FF3B30"
ORANGE = "#FF7A1A"
INK = "#0B0D10"
GREY = "#262B33"
MUTED = "#8B929C"


class Font:
    def __init__(self, name):
        self.f = TTFont(FONT_DIR / name)
        self.gs = self.f.getGlyphSet()
        self.cmap = self.f.getBestCmap()
        self.upm = self.f["head"].unitsPerEm

    def width(self, text, size, tracking=0.0):
        scale = size / self.upm
        w = sum(self.gs[self.cmap[ord(c)]].width * scale + tracking * size for c in text)
        return w - tracking * size

    def path(self, text, x, y, size, tracking=0.0):
        """SVG-Pfad für Text, Grundlinie bei y."""
        scale = size / self.upm
        pen = SVGPathPen(self.gs)
        cx = x
        for c in text:
            g = self.gs[self.cmap[ord(c)]]
            g.draw(TransformPen(pen, (scale, 0, 0, -scale, cx, y)))
            cx += g.width * scale + tracking * size
        return pen.getCommands()


BLACK = Font("Inter-Black.otf")
MEDIUM = Font("Inter-SemiBold.otf")


def arc(cx, cy, r, a0, a1):
    """Kreisbogen von a0 nach a1 (Grad, 0 = rechts, im Uhrzeigersinn)."""
    x0, y0 = cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0))
    x1, y1 = cx + r * math.cos(math.radians(a1)), cy + r * math.sin(math.radians(a1))
    large = 1 if (a1 - a0) % 360 > 180 else 0
    return f"M{x0:.2f} {y0:.2f}A{r} {r} 0 {large} 1 {x1:.2f} {y1:.2f}"


def mark(x, y, s, bg=True, text_color="#FFFFFF"):
    """Bildmarke (Drehzahlmesser mit AK) in einem Quadrat der Seitenlänge s."""
    k = s / 512
    parts = []
    if bg:
        parts.append(f'<rect x="{x}" y="{y}" width="{s}" height="{s}" rx="{112 * k:.1f}" fill="{INK}"/>')
        parts.append(f'<rect x="{x + 3 * k:.1f}" y="{y + 3 * k:.1f}" width="{s - 6 * k:.1f}" height="{s - 6 * k:.1f}" '
                     f'rx="{109 * k:.1f}" fill="none" stroke="#1E232A" stroke-width="{6 * k:.1f}"/>')
    cx, cy, r = x + 256 * k, y + 250 * k, 168 * k
    a0, a1, red_end = 140, 400, 340
    parts.append(f'<path d="{arc(cx, cy, r, a0, a1)}" fill="none" stroke="{GREY}" stroke-width="{30 * k:.1f}" stroke-linecap="round"/>')
    parts.append(f'<path d="{arc(cx, cy, r, a0, red_end)}" fill="none" stroke="url(#akGrad)" stroke-width="{30 * k:.1f}" stroke-linecap="round"/>')
    for i in range(9):  # Skalenstriche
        a = math.radians(a0 + (a1 - a0) * i / 8)
        r1, r2 = r - 34 * k, r - (52 if i % 2 == 0 else 44) * k
        parts.append(
            f'<line x1="{cx + r1 * math.cos(a):.2f}" y1="{cy + r1 * math.sin(a):.2f}" x2="{cx + r2 * math.cos(a):.2f}" '
            f'y2="{cy + r2 * math.sin(a):.2f}" stroke="{MUTED if i < 7 else RED}" stroke-width="{7 * k:.1f}" stroke-linecap="round"/>')
    na = math.radians(red_end - 8)  # Nadel
    nl = r - 30 * k
    parts.append(f'<line x1="{cx:.2f}" y1="{cy:.2f}" x2="{cx + nl * math.cos(na):.2f}" y2="{cy + nl * math.sin(na):.2f}" '
                 f'stroke="{text_color}" stroke-width="{14 * k:.1f}" stroke-linecap="round"/>')
    parts.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{24 * k:.1f}" fill="{RED}"/>')
    parts.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{9 * k:.1f}" fill="{INK if bg else text_color}"/>')
    size = 132 * k
    w = BLACK.width("AK", size, -0.02)
    parts.append(f'<path d="{BLACK.path("AK", cx - w / 2, y + 462 * k, size, -0.02)}" fill="{text_color}"/>')
    return "\n".join(parts)


DEFS = (f'<defs><linearGradient id="akGrad" x1="0" y1="1" x2="1" y2="0">'
        f'<stop offset="0" stop-color="{ORANGE}"/><stop offset="1" stop-color="{RED}"/></linearGradient></defs>')


def svg(w, h, body, bg=None):
    back = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
            f"{DEFS}{back}{body}</svg>\n")


def wordmark(x, y, text_color, sub_color):
    """Schriftzug: [AK] PERFORMANCE//LAB, darunter Claim."""
    size = 64
    parts = []
    ak_w = BLACK.width("AK", size, 0.0)
    pad_x, badge_h = 16, 78
    parts.append(f'<rect x="{x}" y="{y}" width="{ak_w + 2 * pad_x:.1f}" height="{badge_h}" rx="12" fill="{RED}"/>')
    base = y + badge_h / 2 + size * 0.36
    parts.append(f'<path d="{BLACK.path("AK", x + pad_x, base, size)}" fill="#FFFFFF"/>')
    tx = x + ak_w + 2 * pad_x + 22
    t = 0.03
    for word, color in (("PERFORMANCE", text_color), ("//", RED), ("LAB", text_color)):
        parts.append(f'<path d="{BLACK.path(word, tx, base, size, t)}" fill="{color}"/>')
        tx += BLACK.width(word, size, t) + t * size
    claim = "DIAGNOSE  ·  ANALYSE  ·  PERFORMANCE"
    parts.append(f'<path d="{MEDIUM.path(claim, x + 2, y + badge_h + 46, 22, 0.28)}" fill="{sub_color}"/>')
    return "\n".join(parts), tx - x


def main():
    # Bildmarke / App-Symbol
    (OUT / "ak-performance-lab-icon.svg").write_text(svg(512, 512, mark(0, 0, 512)))
    (OUT / "ak-performance-lab-icon-transparent.svg").write_text(svg(512, 512, mark(0, 0, 512, bg=False)))

    # Querformat: Bildmarke + Schriftzug
    for name, bg, text, sub in (("dark", INK, "#FFFFFF", MUTED), ("light", "#FFFFFF", INK, "#5A616B")):
        wm, wm_w = wordmark(0, 0, text, sub)
        h = 200
        width = int(40 + 160 + 36 + wm_w + 48)
        body = mark(40, 20, 160, bg=(name == "dark"), text_color=text) if name == "dark" else mark(40, 20, 160)
        body += f'<g transform="translate({40 + 160 + 36},{(h - 124) / 2:.1f})">{wm}</g>'
        (OUT / f"ak-performance-lab-logo-{name}.svg").write_text(svg(width, h, body, bg))
    print("SVG-Dateien erzeugt in", OUT)


if __name__ == "__main__":
    main()
