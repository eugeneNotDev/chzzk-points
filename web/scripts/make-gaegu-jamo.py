# 개구(Gaegu, SIL OFL 1.1) 700의 낱글자(ㅋ ㅎ ㅠ ㅜ ...)가 아주 작게 그려져 있어서,
# 그 글자만 뽑아 보통 글자 높이로 키우고 간격을 좁힌 작은 글꼴을 만듦.
# 실행: web 폴더에서 python scripts/make-gaegu-jamo.py  (pip install fonttools brotli)
import glob
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

SRC = "node_modules/@fontsource/gaegu/files/gaegu-*-700-normal.woff2"
JAMO = list(range(0x3131, 0x3164))
found, ref, upm = {}, None, 1000
for f in glob.glob(SRC):
    t = TTFont(f)
    cm, gs = t.getBestCmap(), t.getGlyphSet()
    def box(c):
        p = BoundsPen(gs)
        gs[cm[c]].draw(p)
        return p.bounds
    if 0xAC00 in cm:
        ref, upm = box(0xAC00), t["head"].unitsPerEm
        asc, desc = t["hhea"].ascent, t["hhea"].descent
    for c in JAMO:
        if c in cm and box(c):
            found[c] = (gs, cm[c], box(c))
mid = (ref[1] + ref[3]) / 2  # '가'의 세로 가운데
high = ref[3] - ref[1]
order, glyphs, metrics, cmap = [".notdef"], {".notdef": TTGlyphPen(None).glyph()}, {".notdef": (upm // 2, 0)}, {}
print("가", ref, "낱글자", len(found), "ㅋ", found[0x314B][2])
K = high * 0.95 / (found[0x314B][2][3] - found[0x314B][2][1])  # ㅋ이 '가'와 비슷한 높이가 되는 배율
for c, (gs, name, (x0, y0, x1, y1)) in sorted(found.items()):
    k = min(K, upm * 0.8 / (x1 - x0), high * 1.12 / (y1 - y0))
    side = upm * 0.055
    pen = TTGlyphPen(None)
    gs[name].draw(TransformPen(pen, (k, 0, 0, k, side - x0 * k, mid - (y0 + y1) / 2 * k)))
    n = f"j{c:04X}"
    order.append(n)
    glyphs[n] = pen.glyph()
    metrics[n] = (round((x1 - x0) * k + side * 2), round(side))
    cmap[c] = n
fb = FontBuilder(upm, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=asc, descent=desc)
fb.setupNameTable({"familyName": "Eugene Jamo", "styleName": "Bold", "licenseDescription": "SIL Open Font License 1.1 (modified from Gaegu)"})
fb.setupOS2(sTypoAscender=asc, sTypoDescender=desc, usWinAscent=asc, usWinDescent=-desc)
fb.setupPost()
fb.font.flavor = "woff2"
fb.save("src/pages/xmas/gaegu-jamo.woff2")
W = {chr(c): round(metrics[f"j{c:04X}"][0] / upm, 2) for c in found}
print("배율", round(K, 2), "폭", W, "최대", max(W.values()))
