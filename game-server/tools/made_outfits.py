"""직접 그린 의상 — 모자·후드·망토를 도트로 찍고, 몸은 구매한 도트의 동작을 그대로 씀. build-assets.py가 부름.

그림은 16배율(한 칸 16×32)의 글자 그림: 글자마다 색이 정해져 있고 '.'은 빈 곳. 세 방향(3 앞 · 0 오른쪽 · 1 뒤)만 그리고 왼쪽은 뒤집음.
머리가 움직이는 만큼(HEAD_DY) 따라 붙이고, f_*(줄, 칸, 방향) 함수가 깜빡임·흔들림 같은 움직임을 더함.
새로 만들면 ACC·SKIN 맨 뒤에 붙일 것 — 중간에 끼우면 이미 뽑은 옷의 번호가 밀림.
"""

import colorsys
import glob
import os
import sys

from PIL import Image

CHARS = os.path.join(sys.argv[1] if len(sys.argv) > 1 else ".", "2_Characters", "Character_Generator")
ANIM_ROWS = [(1, 24), (2, 24), (13, 24), (19, 12), (9, 48)]  # 서 있기 · 걷기 · 휘두르기 · 맞기 · 임무
_PICK_S, _PICK_F = [0, 0, 1, 2, 2, 1, 0, 0, 0, 0, 0, 0], [1, 1, 2, 3, 3, 2, 1, 1, 1, 1, 0, 0]
HEAD_DY = [
    [[0, 0, -1, -1, 0, 0]],
    [[0, -1, 0, 0, -1, 0]] * 3 + [[-1, 0, -1, -1, 0, -1]],
    [[0, 0, 1, 0, 0, 0]],
    [[0, 1, 0]],
    [_PICK_S, _PICK_F, _PICK_S, _PICK_F],
]
K = (58, 58, 80)  # 외곽선


def source(folder, name):
    return Image.open(sorted(glob.glob(os.path.join(CHARS, folder, "16x16", name)))[0]).convert("RGBA")


def cell(im, r, f):
    return im.crop((f * 16, r * 32, f * 16 + 16, r * 32 + 32))


def T(text, y0, colors):
    """글자 그림 → 16×32 그림(y0줄부터)"""
    pal = {"K": K, **colors}
    im = Image.new("RGBA", (16, 32))
    for j, row in enumerate(text.split()):
        assert len(row) == 16, (len(row), row)
        for i, ch in enumerate(row):
            if ch != ".":
                im.putpixel((i, y0 + j), pal[ch] if len(pal[ch]) == 4 else pal[ch] + (255,))
    return im


def tri(front, side, back, y0, colors):
    return {3: T(front, y0, colors), 0: T(side, y0, colors), 1: T(back, y0, colors)}


def recol(im, f):
    out = im.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (*f(r, g, b), a)
    return out


def lum(r, g, b):
    return 0.3 * r + 0.59 * g + 0.11 * b


def dark(r, g, b):  # 외곽선 색인지
    return max(r, g, b) < 112 and b >= r - 4 and abs(r - g) < 14


def suit(shirt, pants):
    """기본 티셔츠·바지의 색을 바꿈 — 각각 어두운 색부터"""
    pick = lambda cs, l, lo, hi: cs[int(max(0, min(0.999, (l - lo) / (hi - lo))) * len(cs))]

    def f(r, g, b):
        if dark(r, g, b):
            return r, g, b
        h = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)[0]
        return pick(shirt, lum(r, g, b), 90, 140) if 0.65 < h < 0.95 else pick(pants, lum(r, g, b), 85, 115)

    return recol(source("Outfits", "Outfit_01_01.png"), f)


def edit(im, points):
    out = im.copy()
    for p, c in points:
        out.putpixel(p, c if len(c) == 4 else c + (255,))
    return out


def rows_shift(im, y0, y1, dx):
    out = im.copy()
    band = im.crop((0, y0, 16, y1))
    out.paste((0, 0, 0, 0), (0, y0, 16, y1))
    out.paste(band, (dx, y0))
    return out


def build(layers):
    """layers: ("sheet", 원본 시트) | ("fx", f(줄, 칸, 방향) → (그림, 옆으로, 아래로) 또는 None). 게임이 쓰는 줄 모양(32배율)으로"""
    out = Image.new("RGBA", (48 * 16, 32 * len(ANIM_ROWS)))
    for i, (row, n) in enumerate(ANIM_ROWS):
        per = n // 4
        for f in range(n):
            d = f // per
            c = Image.new("RGBA", (16, 32))
            for kind, l in layers:
                if kind == "sheet":
                    c.alpha_composite(cell(l, row, f))
                    continue
                got = l(i, f % per, 0 if d == 2 else d)
                if not got:
                    continue
                im, dx, dy = got
                if d == 2:
                    im, dx = im.transpose(Image.FLIP_LEFT_RIGHT), -dx
                t = Image.new("RGBA", (16, 32))
                t.paste(im, (dx, HEAD_DY[i][d % len(HEAD_DY[i])][f % per] + dy))
                c.alpha_composite(t)
            out.paste(c, (f * 16, i * 32))
    return out.resize((out.width * 2, out.height * 2), Image.NEAREST)


pale, eye = source("Bodies", "*02.png"), source("Eyes", "*01.png")


def st(v):
    return ("fx", lambda r, i, d: (v[d], 0, 0) if d in v else None)


SH = {"z": (176, 84, 84, 96), "Z": (176, 84, 84, 44)}


def shade(y, side=9):
    return st({3: T("....zzzzzzzz....\n....ZZZZZZZZ....", y, SH), 0: T("." * side + "z" * (14 - side) + "..\n" + "." * side + "Z" * (14 - side) + "..", y, SH)})


# ── 왕관 ──
cr = {
    "p": (255, 255, 255),
    "h": (255, 244, 180),
    "y": (255, 214, 92),
    "Y": (238, 172, 58),
    "o": (196, 122, 46),
    "v": (214, 56, 84),
    "V": (158, 34, 66),
    "r": (255, 96, 110),
    "R": (206, 40, 72),
    "b": (132, 206, 255),
    "B": (66, 132, 232),
}
cf_ = """..K....KK....K..
.KpK..KppK..KpK.
.KyK..KhyK..KyK.
.KhyKKhyyYKKyYK.
.KhyvVhyyYVvyYK.
.KhyyyhyyyyyyYK.
.KhrRyybbyyrRYK.
.KyRRyyBByyRRoK.
.KYYYYYYYYYYYoK.
.KhyhyhyhyhyhoK.
..KKKKKKKKKKKK.."""
cs__ = """..K....KK....K..
.KpK..KppK..KpK.
.KyK..KhyK..KyK.
.KhyKKhyyYKKyYK.
.KhyvVhyyYVvyYK.
.KhyyyyyyyyyyYK.
.KhyybbyyyrRyYK.
.KyyyBByyyRRyoK.
.KYYYYYYYYYYYoK.
.KhyhyhyhyhyhoK.
..KKKKKKKKKKKK.."""
cb_ = "\n".join(l if i not in (6, 7) else (".KhyyyyyyyyyyYK." if i == 6 else ".KyyyyyyyyyyyoK.") for i, l in enumerate(cf_.split()))
CR = tri(cf_, cs__, cb_, 6, cr)


def f_crown(r, i, d):
    im = CR[d]
    if r == 0 and i in (2, 3):
        x = {3: 4, 0: 5, 1: 7}[d]
        w = (255, 255, 255)
        im = edit(
            im,
            [((x, 12), w)]
            + ([((x - 1, 12), (255, 250, 214)), ((x + 1, 12), (255, 250, 214)), ((x, 11), (255, 250, 214)), ((x, 13), (255, 250, 214))] if i == 2 else []),
        )
    return im, 0, 0


# ── 천사 고리 ──
hl2 = {"h": (255, 253, 224), "y": (255, 232, 130), "Y": (250, 196, 78), "o": (206, 140, 54), "g": (255, 236, 150, 70), "G": (255, 236, 150, 36)}
Hh = """....gGGGGGGg....
...YhhhhhhhhY...
.GYhhyyyyyyhhYG.
gYhyoooooooohyYg
gYhYo......oYhYg
.oYyyYYYYYYyyYo.
..ooYyyyyyyYoo..
....oooooooo...."""
HL = T(Hh, 1, hl2)


def f_halo(r, i, d):
    up = [0, 0, -1, -1, -1, 0][i % 6] if r == 0 else 0
    ring = [(4, 2), (7, 2), (10, 2), (12, 4), (9, 7), (5, 7)]
    im = HL
    if r in (0, 1):
        x, y = ring[i % 6]
        im = edit(im, [((x, y), (255, 255, 255)), ((x + 1, y), (255, 255, 255))])
    return im, 0, up


# ── 병아리 ──
ck2 = {
    "y": (255, 226, 104),
    "Y": (244, 190, 72),
    "q": (214, 150, 56),
    "h": (255, 248, 190),
    "o": (255, 150, 64),
    "O": (226, 108, 48),
    "n": (48, 42, 58),
    "p": (255, 176, 140),
}
cfr = """.......KK.......
......KyKK......
....KKhhyyKK....
...KhhyyyyyyK...
...KhnyyyynyK...
...KpyyooyypK...
..KYyyyOOyyyYK..
..KyYyyyyyyYyK..
..KqYYyyyyYYqK..
...KKKKKKKKKK..."""
csd = """........KK......
.......KyK......
.....KKhyyKK....
....KhhyyyyyK...
....KhyyyynyKK..
.K..KyyyyypyooK.
KyKKyyyyyyyyKK..
KyyyyYYYYyyyYK..
.KqyyYyyyYyYqK..
..KKKKKKKKKKK..."""
cbk = """.......KK.......
......KyKK......
....KKhhyyKK....
...KhhyyyyyyK...
...KhyyyyyyyK...
...KyyyyyyyyK...
..KYyyyKKyyyYK..
..KyYyKyyKyYyK..
..KqYYKYYKYYqK..
...KKKKKKKKKK..."""
CK = tri(cfr, csd, cbk, 2, ck2)


def f_chick(r, i, d):
    im = CK[d]
    if r == 0 and i == 4 and d != 1:
        im = edit(im, [((x, 6), (204, 146, 64)) for x in ((5, 10) if d == 3 else (10,))])
    return im, 0, (-1 if r == 1 and i in (2, 5) else 0)


# ── 토끼 귀 ──
bn2 = {"w": (255, 255, 255), "s": (216, 212, 234), "p": (255, 176, 198), "q": (238, 132, 164), "b": (255, 132, 168), "B": (214, 84, 130)}
bf = """...KK...........
..KwwK....KKKK..
..KwwsK..KwwwwK.
..KwpsK..KwppwsK
..KwpsK..KwpKwsK
..KwpsK..KwpKKsK
..KwpqK..KwpsKK.
..KwpqK..KwpsK..
..KwqqK..KwqsK..
...KwwK..KwwK...
..KKbbbbbbbbKK..
.KBBKKKKKKKKBBK."""
bs = """......KK........
.....KwwKKK.....
.....KwwsKwK....
.....KwpsKwsK...
.....KwpsKwsK...
.....KwpsKwsK...
.....KwpqKwsK...
.....KwpqKsK....
.....KwqqKsK....
......KwwKK.....
......KbbK......
......KbBK......
......KbBK......
......KBBK......
.......KK......."""
bb = """...........KK...
..KKKK....KwwK..
.KwwwwK..KwwsK..
KwwwwwsK.KwwsK..
KwsKwwsK.KwwsK..
KsKKwwsK.KwwsK..
.KK.KwwsKKwwsK..
....KwwsKKwwsK..
....KwwsKKwwsK..
....KwwK..KwwK..
..KKbbbbbbbbKK..
.KBBKKKKKKKKBBK."""
bb = """...........KK...
..KKKK....KwwK..
.KwwwwK..KwwsK..
KwwwwsK..KwwsK..
KwKwwsK..KwwsK..
KwKKwsK..KwwsK..
.KKwwsK..KwwsK..
..KwwsK..KwwsK..
..KwwsK..KwwsK..
...KwwK..KwwK...
..KKbbbbbbbbKK..
.KBBKKKKKKKKBBK."""
BN = tri(bf, bs, bb, 1, bn2)


def f_bunny(r, i, d):
    im = BN[d]
    if r == 1:
        im = rows_shift(im, 0, 6, [0, -1, -1, 0, 1, 1][i] if d == 0 else [0, 1, 0, 0, -1, 0][i])
    elif r == 0 and d == 3 and i in (4,):  # 귀 쫑긋
        im = rows_shift(im, 0, 5, -1)
    return im, 0, 0


# ── 양 뿔 ──
hn = {"h": (250, 232, 196), "y": (226, 192, 140), "d": (176, 132, 90)}
RM = tri(
    """..KKK......KKK..
.KhhyK....KyhhK.
KhyyyyK..KyyyyhK
KyyKKyK..KyKKyyK
KyKhKyK..KyKhKyK
KdKyyKK..KKyyKdK
KdyKK......KKydK
.KKK........KKK.""",
    """....KKKKK.......
...KhhhyyK......
..KhyyyyyyK.....
..KyyKKKyyK.....
..KyKhhyKyK.....
..KyKyKKKyK.....
..KdKyyyyK......
..KdyKKKK.......
...KddyK........
....KKKK........""",
    """..KKK......KKK..
.KhhyK....KyhhK.
KhyyyyK..KyyyyhK
KyyydyK..KydyyyK
KydyydK..KdyydyK
KdyydKK..KKdyydK
KddKK......KKddK
.KKK........KKK.""",
    10,
    hn,
)
# ── 여우 후드 ──
fx2 = {
    "H": (255, 206, 132),
    "A": (248, 154, 74),
    "B": (222, 112, 50),
    "C": (170, 76, 46),
    "W": (255, 250, 238),
    "w": (240, 220, 206),
    "N": (54, 40, 54),
    "d": (92, 54, 62),
    "k": (70, 42, 56),
    "P": (236, 150, 140),
    "O": K,
}
ff_ = """..OO........OO..
.OddO......OddO.
.OdkAO....OAkdO.
.OAkPAOOOOAPkAO.
.OAPPAHHHHAPPAO.
.OAAHHHAAHHAAAO.
OAAHHAAAAAAHAABO
OAAAAAABBAAAAABO
OAANNAAAAAANNABO
OANAANWWWWNAANBO
OBWWWWWNNWWWWWBO
OBWOOWWNNWWOOWBO
OBWO.OOOOOO.OWBO
OBWO........OwBO
OBWO........OwBO
OCBO........OBCO
.OCO........OCO.
..OCO......OCO..
...OO......OO..."""
fs_ = """....OO..OO......
...OddOOddO.....
...OAkAOAkAO....
..OAAkPAAkPAO...
..OAAAAHHHHAOO..
.OAAAAHHAAAAAAO.
.OAAAAAAAAAAAAO.
OBAAAAAAAANNAAAO
OBAAAAAAANAANAWO
OBAAAAAAAAAAWWNN
OBBAAAWWWWWWWWNN
OBBAAWWWwwwwwwO.
OBBBAWWOOOOOOO..
OCBBAWWO........
OCBBBWwO........
OCCBBBwO........
.OCBBBBO........
.OCCBBBBO.......
..OOOOOOO......."""
fb_ = """..OO........OO..
.OddO......OddO.
.OddBO....OBddO.
.OBBBBOOOOBBBBO.
.OAAAAHHHHAAAAO.
.OAAAHHAAHHAAAO.
OAAAAAAAAAAAAABO
OAAAAAAAAAAAAABO
OAAAAAAAAAAAAABO
OBAAAAAAAAAAABBO
OBAAAAAAAAAAABBO
OBBAAAAAAAAABBCO
OBBBAAAAAAABBBCO
OCBBBAABAABBBCCO
OCCBBBBABBBBBCCO
OCCBBCBBBBCBBCCO
.OCCCCBBBBCCCCO.
..OCCCCCCCCCCO..
...OOOOOOOOOO..."""
FX = tri(ff_, fs_, fb_, 5, fx2)
ftail = {
    1: T(
        """......OOOO......
.....OHHAAO.....
....OHAAAABO....
....OAAAAABO....
....OBAAABBO....
.....OWWWWO.....
......OWwO......
.......OO.......""",
        23,
        fx2,
    ),
    0: T(
        """.OOO............
OAHAO...........
OHAAAO..........
OAAAABO.........
OBAABO..........
OWWWO...........
.OWO............
..O.............""",
        23,
        fx2,
    ),
    3: T(
        """............OO..
...........OAHO.
...........OAAAO
...........OBAAO
...........OBWWO
............OWO.
.............O..""",
        24,
        fx2,
    ),
}


def f_tail(front):
    def f(r, i, d):
        if (d == 1) != front:
            return None
        w = [0, 0, 1, 1, 0, 0][i % 6] if r == 0 else [0, 1, 1, 0, -1, -1][i % 6] if r == 1 else 0
        return ftail[d], (w if d != 0 else 0), (0 if d else (-w if w > 0 else 0))

    return ("fx", f)


orange = suit([(206, 98, 46), (240, 140, 66), (255, 176, 100)], [(120, 66, 56), (160, 86, 60)])
fbelly = st({3: T("....OWWWWWWO....\n....OWWwwWWO....\n....OOOOOOOO....".replace("O", "."), 24, fx2)})
# ── 판다 후드 ──
pd2 = dict(L=(255, 255, 255), W=(240, 240, 250), w=(214, 214, 234), v=(180, 180, 208), b=(82, 80, 110), B=(56, 54, 80), n=(26, 24, 38), G=(255, 255, 255))
pf2 = """..KKK......KKK..
.KBbbK....KbbBK.
.KBbbbKKKKbbbBK.
..KBbLLLWWWbBK..
..KWLLLWWWWWWK..
.KWLLLWWWWWWWwK.
.KWLWWWWWWWWWwK.
KWWbbbWWWWbbbWwK
KWbGnbWWWWbGnbwK
KWbnnbWnnWbnnbwK
KwWbbWWWWWWbbwvK
KwwwwWwKKwWwwwvK
KwwKKKKKKKKKKwvK
KwwK........KwvK
KwwK........KwvK
KwwK........KvvK
.KwK........KvK.
..KwK......KvK..
...KK......KK..."""
ps2 = """...KKK..KKK.....
..KBbbKKBbbK....
..KBbbbKBbbK....
..KKBbLLWWWKKK..
..KWWLLLWWWWWWK.
.KWWLLWWWWWWWWK.
.KWWWWWWWWWWWWWK
KWWWWWWWWbbbWWWK
KWWWWWWWbbGnbWWK
KwWWWWWWbbnnbWnK
KwWWWWWWWbbWWWWK
KwwWWWWWWWWWwwK.
KwwwWWwKKKKKKK..
KvwwWWwK........
KvwwwWwK........
KvvwwwwK........
.KvwwwwK........
.KvvwwwvK.......
..KKKKKKK......."""
pb2 = """..KKK......KKK..
.KbbBK....KbbBK.
.KbbBBKKKKbbBBK.
..KBBLLLWWWBBK..
..KWLLLWWWWWWK..
.KWLLLWWWWWWWwK.
.KWLLWWWWWWWWwK.
KWWWWWWWWWWWWWwK
KWWWWWWWWWWWWwwK
KWWWWWWWWWWWWwwK
KWWWWWWWWWWWWwvK
KwWWWWWWWWWWwwvK
KwWWWWWWWWWWwwvK
KwwWWWWWWWWwwvvK
KvwwwWWWWwwwwvvK
KvwwwwwwwwwwvvvK
.KvvwwwwwwvvvvK.
..KvvvvvvvvvvK..
...KKKKKKKKKK..."""
PD = tri(pf2, ps2, pb2, 5, pd2)


def f_panda(r, i, d):
    im = PD[d]
    if r == 0 and i == 4 and d != 1:
        b = (82, 80, 110)
        im = edit(
            im, [((x, 13), b) for x in ((3, 4, 11, 12) if d == 3 else (10, 11))] + [((x, 14), (26, 24, 38)) for x in ((3, 4, 11, 12) if d == 3 else (10, 11))]
        )
    return im, 0, 0


pbody = suit([(56, 54, 80), (74, 72, 100), (92, 90, 120)], [(56, 54, 80), (74, 72, 100)])
pbelly = st(
    {
        3: T("....vWWWWWWv....\n....vwWWWWwv....", 25, pd2),
        1: T("...vWWWWWWWWv...\n...vwWWKKWWwv...\n......KbBK......".replace("v", "."), 25, pd2),
        0: T("......WWWw......\n......wWWw......", 25, pd2),
    }
)
# ── 양털 후드 ──
wl = {
    "O": (108, 100, 134),
    "L": (255, 255, 255),
    "W": (243, 241, 250),
    "w": (218, 215, 234),
    "s": (188, 184, 212),
    "P": (255, 196, 184),
    "p": (228, 152, 150),
    "y": (255, 214, 92),
    "Y": (226, 160, 60),
    "n": (110, 70, 50),
}
sf2 = """....OOO.OOOO....
..OOLLLOLLLLOO..
.OLLLWLLLWWLLWO.
.OLWWWLLWWWWLWO.
OLLWLLWWWLLWWWwO
OLWWLWWWWLWWWwwO
OWWWWWLLWWWWLWwO
OOOWLLWWWLLWWOOO
PPPOLWWWWLWWOPPP
OPPpOWWLWWWOpPPO
OOppwWwWWWwwppOO
.OOwwwOwwOwwwOO.
.OWwOO.OO.OOwWO.
OLWO........OWwO
OWWO........OWwO
OWwO........OwwO
.OwO........OsO.
..OwOO....OOsO..
...OOO....OOO..."""
ss2 = """....OOO.OOO.....
..OOLLLOLLLOO...
.OLLLWLLLWWLLO..
.OLWWWLLWWWWLLO.
OLLWLLWWWLLWWWO.
OLWWLWWWWLWWWWwO
OWWWWWLLWWWWLWwO
OWLWWLLWWWLLWWwO
OWWWOOOOWWWWWwOO
OwWOPPPpOWWwwwO.
OWWOPPppOwWwOwO.
OWWWOppOwWwO.OO.
OwWLWOOWWwO.....
OwWWWLWWwO......
OswWWWWWwO......
OswWLWWwO.......
.OswWWwwO.......
.OsswwwwO.......
..OOOOOOO......."""
sb2 = """....OOO.OOOO....
..OOLLLOLLLLOO..
.OLLLWLLLWWLLWO.
.OLWWWLLWWWWLWO.
OLLWLLWWWLLWWWwO
OLWWLWWWWLWWWwwO
OWWWWWLLWWWWLWwO
OOOWLLWWWLLWWOOO
pppOLWWLWWWWOppp
OppOWWWWLWWLOppO
OOOWLLWWWWWLWOOO
.OWWLWWWLLWWWwO.
OWWWWWLWLWWLWWwO
OWLLWWWWWWLWWwwO
OwWWWLLWWWWWwwsO
OswWWLWWWLWwwssO
.OswwWWWWwwwssO.
..OsswwwwwwssO..
...OOOOOOOOOO..."""
SP = tri(sf2, ss2, sb2, 5, wl)
HOOF = (72, 58, 76)
sbody = st(
    {
        3: T(
            """..OWLWWyyWWLwO..
..OLWWWYnWWWwO..
..OWWLWWWWLWwO..
..OwWWWLWWWwsO..
...OOwwwwwwOO...
.....OOOOOO.....""",
            23,
            wl,
        ),
        1: T(
            """..OWLWWWWWWLwO..
..OLWWLOOLWWwO..
..OWWWOLLOWWwO..
..OwWWOWwOWwsO..
...OOwwOOwwOO...
.....OO..OO.....""",
            23,
            wl,
        ),
        0: T(
            """.OO.OWWWLyO.....
OLLOLWLWWYO.....
OWwOWWWWLWO.....
.OOOwWLWWwO.....
....OwwwwO......
.....OOOO.......""",
            23,
            wl,
        ),
    }
)
hoof = suit([(218, 215, 234), (243, 241, 250), (255, 255, 255)], [(74, 60, 76), (98, 80, 96)])
for _r, _n in ANIM_ROWS:
    for _f in range(_n):
        for _y in range(27, 32):
            for _x in range(16):
                p = (_f * 16 + _x, _r * 32 + _y)
                q = hoof.getpixel(p)
                if q[3] and min(q[:3]) > 200:
                    hoof.putpixel(p, HOOF + (q[3],))
# ── 뱀파이어 ──
vp = {
    "j": (66, 62, 92),
    "J": (48, 44, 70),
    "H": (118, 120, 160),
    "c": (98, 66, 132),
    "d": (76, 48, 108),
    "x": (56, 34, 84),
    "r": (226, 54, 72),
    "R": (168, 30, 58),
    "w": (250, 248, 255),
    "g": (255, 96, 110),
    "y": (255, 214, 92),
}
vh = tri(
    """....KKKKKKKK....
..KKjjHHHjjjKK..
.KjjHHHjjjjjjJK.
.KjHHjjjjjjjjJK.
KjjHjjjjjjjjjjJK
KjjjjjjjjjjjjjJK
KjjjKKjjjjKKjjJK
KjjK..KjjK..KjJK
KjK....KK....KJK
KjK..........KJK
.K............K.""",
    """....KKKKKKK.....
..KKjjHHHjjKK...
.KjjHHHjjjjjjK..
.KjHHjjjjjjjjjK.
KjjjjjjjjjjjjjK.
KjjjjjjjjjjKKKK.
KJjjjjjjjKK.....
KJjjjjjKK.......
KJjjjjKjK.......
KJjjjK.KK.......
KJJjjK..........
.KJJK...........
..KK............""",
    """....KKKKKKKK....
..KKjjHHHjjjKK..
.KjjHHHjjjjjjJK.
.KjHHjjjjjjjjJK.
KjjHjjjjjjjjjjJK
KjjjjjjjjjjjjjJK
KjjjjjjjjjjjjjJK
KjjjjjjjjjjjjJJK
KJjjjjjjjjjjjJJK
KJjjjjjjjjjjJJJK
KJJjjjjjjjjJJJJK
.KJJjjjjjJJJJJK.
..KJJJJJJJJJJK..""".strip(),
    9,
    vp,
)
VC = tri(
    """K..............K
KrK..........KrK
KrrK........KrrK
KcrrK......KrrcK
.KcrrKKwwKKrrcK.
KccrRK.yy.KRrccK
KcdrRK....KRrdcK
KcdrRK....KRrdcK
KddrRK....KRrddK
KdxRRK....KRRxdK
.KxKK......KKxK.
..K..........K..""",
    """...KK...........
..KrrK..........
..KrrrK.........
..KcrrrKK.......
..KccrRrK.......
.KcccdrK........
.KccdcrK........
KcccdcRK........
KccdccRK........
KcddcdRK........
KxxKdxxK........
.KK.KKK.........""",
    """K..............K
KrK..........KrK
KrrKKKKKKKKKKrrK
KcrrrrrrrrrrrrcK
.KccccccccccccK.
.KcccdcccccdccK.
KcccdccccccdcccK
KcccdccdcccdccdK
KccddccdcccddcdK
KcddxcddccdxddxK
KxxKxxxKKxxxKxxK
.KK.KKK..KKK.KK.""",
    19,
    vp,
)


def f_cape(r, i, d):
    im = VC[d]
    if r == 1:
        im = (
            rows_shift(im, 27, 32, ([0, -0, 0, 0, 0, 0] if d == 3 else [0, 1, 1, 0, -1, -1])[i])
            if d == 1
            else (rows_shift(im, 27, 32, [0, 0, 1, 1, 0, 0][i]) if d == 0 else im)
        )
    return im, 0, 0


vskin = recol(pale, lambda r, g, b: (r, g, b) if dark(r, g, b) else tuple(int(a * 0.3 + c * 0.7) for a, c in zip((r, g, b), (228, 222, 242))))
vsuit = suit([(48, 44, 70), (62, 58, 86), (78, 74, 104)], [(40, 38, 60), (54, 50, 74)])
fangs = st({3: T(".....KwwwwK.....\n......r..r......".replace("K", ".").replace("wwww", "w..w").replace("r", "."), 22, vp), 0: T("...........w....", 22, vp)})

# ── 8비트 선글라스 ──
SG = {"B": (16, 15, 22), "w": (255, 255, 255)}
GL = {
    3: T("""
BBBBBBBBBBBBBBBB
.BwBwBBBBwBwBBB.
.BBwBwB..BwBwBB.
..BBBB....BBBB..""", 19, SG),
    0: T("""
...BBBBBBBBBBBBB
........BwBwBBB.
........BBwBwB..
.........BBBB...""", 19, SG),
}


def f_shades(r, i, d):
    if d not in GL:
        return None  # 뒤에선 안 보임
    im = GL[d]
    if r == 0 and i in (2, 3):  # 가만히 서 있으면 모서리가 번쩍
        s = (214, 226, 255)
        im = edit(im, [((13, 19), (255, 255, 255))] + ([((12, 19), s), ((14, 19), s), ((13, 18), s), ((13, 20), s)] if i == 2 else []))
    return im, 0, 0


ACC = [
    ("왕관", "#ffd65c", f_crown),
    ("천사 고리", "#ffe882", f_halo),
    ("병아리", "#ffe268", f_chick),
    ("토끼 귀", "#ffb0c6", f_bunny),
    ("양 뿔", "#e2c08c", lambda r, i, d: (RM[d], 0, 0)),
    ("8비트 선글라스", "#1a1820", f_shades),
]
SKIN = [
    ("여우 후드", [f_tail(False), ("sheet", pale), ("sheet", eye), ("sheet", orange), fbelly, shade(17, 8), st(FX), f_tail(True)]),
    ("판다 후드", [("sheet", pale), ("sheet", eye), ("sheet", pbody), pbelly, shade(18, 8), ("fx", f_panda)]),
    ("양털 후드", [("sheet", pale), ("sheet", eye), ("sheet", hoof), sbody, shade(17, 10), st(SP)]),
    ("뱀파이어", [("sheet", vskin), ("sheet", recol(eye, lambda r, g, b: (214, 36, 60))), ("sheet", vsuit), st(vh), ("fx", f_cape), fangs]),
]


def each_hurt(strip, f):
    """맞기 줄의 칸마다 f(칸 순서, 그림)"""
    n = ANIM_ROWS[3][1]
    for i in range(n):
        box = (i * 32, 3 * 64, i * 32 + 32, 4 * 64)
        strip.paste(f(i % (n // 4), strip.crop(box)), box)
    return strip


def accessories():
    return [(name, color, build([("fx", f)])) for name, color, f in ACC]


def skins():
    return [(name, lambda l=l: build(l)) for name, l in SKIN]
