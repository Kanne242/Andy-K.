"""AK PERFORMANCE//LAB – offizielles Logo (Tacho-Design, Variante A).

Monogramm "ΛK" in der AK-Schrift Alfa Slab One (SIL OFL 1.1, fonts/OFL.txt), das A als Λ.
Die Striche werden per SVG-Maske verdünnt. Schriftzug in Inter Black Italic, als Pfade.
"""

import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

FONT_DIR = Path("/usr/share/fonts/opentype/inter")
HERE = Path(__file__).resolve().parent
OUT = HERE
WEB = HERE.parent / "web"

INK = "#0B0B0F"
RED = "#E0263F"
RED2 = "#FF5A6E"
WHITE = "#FFFFFF"
GREY = "#2A2A33"
MUTED = "#8A8A96"


class Font:
    def __init__(self, name):
        f = TTFont(FONT_DIR / name)
        self.gs, self.cmap, self.upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm

    def width(self, text, size, tr=0.0):
        s = size / self.upm
        return sum(self.gs[self.cmap[ord(c)]].width * s + tr * size for c in text) - tr * size

    def path(self, text, x, y, size, tr=0.0):
        s = size / self.upm
        pen = SVGPathPen(self.gs)
        for c in text:
            g = self.gs[self.cmap[ord(c)]]
            g.draw(TransformPen(pen, (s, 0, 0, -s, x, y)))
            x += g.width * s + tr * size
        return pen.getCommands()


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


SLAB = Slab()
BI = Font("Inter-BlackItalic.otf")
SB = Font("Inter-SemiBold.otf")
XB = Font("Inter-ExtraBold.otf")

DEFS = f"""<defs>
<linearGradient id="red" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="{RED}"/><stop offset="1" stop-color="{RED2}"/></linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{RED2}"/><stop offset=".5" stop-color="{RED}"/><stop offset="1" stop-color="#7A0F20"/></linearGradient>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17171D"/><stop offset="1" stop-color="{INK}"/></linearGradient>
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>"""

THIN = 0.075  # Verdünnung relativ zur Schriftgröße (Kontur wird um die Hälfte abgetragen)
_mask_id = [0]


def monogram(cx, base, size, letters=WHITE):
    """ΛK zentriert auf cx, Grundlinie base, Schriftgröße size. Dünner über Maske."""
    _mask_id[0] += 1
    mid = f"thin{_mask_id[0]}"
    w = SLAB.width("AK", size, 0.02)
    d = SLAB.path("AK", cx - w / 2, base, size, 0.02)
    sw = size * THIN
    return (f'<mask id="{mid}" maskUnits="userSpaceOnUse"><path d="{d}" fill="#fff"/>'
            f'<path d="{d}" fill="none" stroke="#000" stroke-width="{sw:.2f}" stroke-linejoin="miter"/></mask>'
            f'<path d="{d}" fill="{letters}" mask="url(#{mid})"/>')


def arc(cx, cy, r, a0, a1):
    p = lambda a: (cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a)))
    (x0, y0), (x1, y1) = p(a0), p(a1)
    return f"M{x0:.2f} {y0:.2f}A{r} {r} 0 {1 if (a1 - a0) % 360 > 180 else 0} 1 {x1:.2f} {y1:.2f}"


def ticks(cx, cy, r, a0, a1, n, red_from, w=8, long=26, short=16):
    out = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        L = long if i % 2 == 0 else short
        c = "url(#red)" if i >= red_from else MUTED
        x1, y1 = cx + r * math.cos(a), cy + r * math.sin(a)
        x2, y2 = cx + (r - L) * math.cos(a), cy + (r - L) * math.sin(a)
        out.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{c}" stroke-width="{w}" stroke-linecap="round"/>')
    return "".join(out)


def svg(w, h, body, bg=None):
    back = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{DEFS}{back}{body}</svg>\n'


# ---------- Konzept A: Tacho-Monogramm ----------
def icon_a(size=512):
    s = size / 512
    b = f'<rect width="{size}" height="{size}" rx="{104 * s}" fill="url(#bg)"/>'
    b += f'<rect x="{2 * s}" y="{2 * s}" width="{size - 4 * s}" height="{size - 4 * s}" rx="{102 * s}" fill="none" stroke="#24242C" stroke-width="{4 * s}"/>'
    cx, cy, r = 256 * s, 300 * s, 200 * s
    b += f'<path d="{arc(cx, cy, r, 200, 340)}" fill="none" stroke="{GREY}" stroke-width="{10 * s}" stroke-linecap="round"/>'
    b += f'<path d="{arc(cx, cy, r, 300, 340)}" fill="none" stroke="url(#red)" stroke-width="{10 * s}" stroke-linecap="round"/>'
    b += ticks(cx, cy, r - 22 * s, 200, 340, 10, 7, w=7 * s, long=24 * s, short=14 * s)
    b += monogram(cx, 398 * s, 178 * s)
    t = "PERFORMANCE//LAB"
    fs = 30 * s
    tw = SB.width(t, fs, 0.28)
    b += f'<path d="{SB.path(t, cx - tw / 2, 448 * s, fs, 0.28)}" fill="{MUTED}"/>'
    return svg(size, size, b)


# ---------- Querformat-Logo ----------
def lockup(icon_fn, dark=True, name="a"):
    H = 240
    icon = icon_fn(200).split(DEFS, 1)[1].rsplit("</svg>", 1)[0]
    text = WHITE if dark else INK
    sub = MUTED if dark else "#5A5A66"
    x = 260
    fs = 76
    parts = [f'<g transform="translate(20,20)">{icon}</g>']
    w1 = BI.width("PERFORMANCE", fs, 0.01)
    parts.append(f'<path d="{BI.path("PERFORMANCE", x, 124, fs, 0.01)}" fill="{text}"/>')
    parts.append(f'<path d="{BI.path("//", x + w1 + 6, 124, fs, 0)}" fill="url(#red)"/>')
    w2 = BI.width("//", fs, 0)
    parts.append(f'<path d="{BI.path("LAB", x + w1 + w2 + 12, 124, fs, 0.01)}" fill="{text}"/>')
    total = w1 + w2 + 12 + BI.width("LAB", fs, 0.01)
    parts.append(f'<rect x="{x + 4}" y="146" width="{total - 8:.0f}" height="4" fill="url(#red)" transform="skewX(-12) translate(31,0)"/>')
    # Absender rechtsbündig: "by AK Business", Claim links passend gesperrt
    by_fs = 22
    by_w = SB.width("by ", by_fs, 0.05) + XB.width("AK BUSINESS", by_fs, 0.12)
    claim = "DIAGNOSE · ANALYSE · PERFORMANCE"
    room = total - by_w - 48
    tr = 0.3
    while SB.width(claim, 20, tr) > room and tr > 0:
        tr -= 0.01
    parts.append(f'<path d="{SB.path(claim, x + 2, 190, 20, tr)}" fill="{sub}"/>')
    bx = x + total - by_w - 4
    parts.append(f'<path d="{SB.path("by ", bx, 190, by_fs, 0.05)}" fill="{sub}"/>')
    parts.append(f'<path d="{XB.path("AK BUSINESS", bx + SB.width("by ", by_fs, 0.05), 190, by_fs, 0.12)}" fill="url(#red)"/>')
    W = int(x + total + 50)
    return svg(W, H, "".join(parts), INK if dark else "#FFFFFF")


def main():
    (OUT / "ak-performance-lab-icon.svg").write_text(icon_a(1024))
    (OUT / "ak-performance-lab-logo-dark.svg").write_text(lockup(icon_a, True))
    (OUT / "ak-performance-lab-logo-light.svg").write_text(lockup(icon_a, False))
    (WEB / "icon.svg").write_text(icon_a(512))
    print("fertig")


if __name__ == "__main__":
    main()
