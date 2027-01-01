"""스페셜 외형 마무리 — build-assets.py가 캐릭터 그림을 다 만든 뒤 부름(assets/chars의 완성된 줄 그림만 씀).

1. 휘두르기·임무 동작이 없는 스페셜(예전 완성 캐릭터, 꼬마, 잠옷)에 일반 옷의 팔 움직임을 옮김 — 색은 그 캐릭터 옷에서 가져옴
2. 호랑이·늑대·백호 잠옷의 두건·무늬·꼬리를 직접 그린 그림으로 바꿈(몸 동작은 호랑이 잠옷 원본)
3. 후드 4종(늑대 가죽 망토·여우·판다·양털)을 몸·눈을 뺀 "옷"으로 떼어 옷 맨 뒤에 붙임 — 스페셜 쪽 번호는 안 밀리게 그대로 둠
모두 16배율(한 칸 16x32)로 다루고, 저장할 때 32배율로 키움.
"""

import os
from collections import Counter

from PIL import Image

K = (58, 58, 80)  # 외곽선
ROWS = [24, 24, 24, 12, 48]  # 서 있기 · 걷기 · 휘두르기 · 맞기 · 임무
PS, PF = [0, 0, 1, 2, 2, 1, 0, 0, 0, 0, 0, 0], [1, 1, 2, 3, 3, 2, 1, 1, 1, 1, 0, 0]
DY = {2: [[0, 0, 1, 0, 0, 0]] * 4, 4: [PS, PF, PS, PF]}  # 동작마다 머리가 내려가는 정도
LEGACY, KIDS, FROG, PAJAMAS = range(0, 39), range(19, 25), 39, {40: "tiger", 41: "wolf", 42: "white"}
HOODS = {45: "늑대 가죽 망토", 46: "여우 후드", 47: "판다 후드", 48: "양털 후드"}


def half(t):  # 왼쪽 반(1~8칸, 8이 한가운데) -> 16칸
    return ["." + r + r[:-1][::-1] for r in t.split()]


def full(t):
    return [r.ljust(16, ".") for r in t.split()]


def cell(s, r, f):
    return s.crop((f * 16, r * 32, f * 16 + 16, r * 32 + 32))


# ── 2. 잠옷 그림 ──
ART = {}
ART["tiger"] = dict(
    y=10,
    pal=dict(K=K, H=(255, 196, 84), A=(246, 154, 44), B=(222, 112, 34), S=(74, 46, 48), W=(255, 250, 240), P=(240, 140, 150), N=(56, 38, 52), T=(255, 255, 255), G=(96, 170, 84)),
    f=half("""
.KKK....
KSSAKKKK
KSPAHSHS
KAPHHSHS
.KAHHHHS
KSAAWWAA
KAAAGNAA
SSAAAWWP
KAAWWWPP
SSAWWWWN
KAAKKKKK
SSAK....
KAAK....
KSSK....
.KBAK..."""),
    b=half("""
.KKK....
KSSAKKKK
KSSAHHHS
KAAHHHHS
.KAHHSHH
KSSHHHSS
KAAHHHHS
KSSSHHHH
KAAAASHH
KBBAAASS
KSSSBAAS
KBBBBBBB
KBBBBSBB
.KSSBBSS
..KKBBBB"""),
    s=full("""
....KKK
...KSSAKKKK
...KSPPAHSHKK
..KAAPAHHSHSAK
..KSAAHHHAAWNAK
..KSSAHHAAAAAWPK
..KBAAAASSAWWWPK
..KBSAAAAAWWWWK
..KBSSAASSAWWNK
..KBBAAAAAKKKK
..KBSSSAABK..K
..KBBBBBBBK
...KBBSSBK
...KSSBBBK
....KBBBBK"""),
)
ART["wolf"] = dict(
    y=7,
    pal=dict(
        K=K, H=(178, 188, 212), A=(134, 146, 178), B=(104, 114, 148), D=(74, 82, 114), W=(240, 243, 250), P=(214, 140, 158), N=(34, 32, 48), T=(255, 255, 255), Y=(255, 206, 84)
    ),
    f=half("""
.K......
KDK.....
KDDK....
KDPDK...
KDPPDKKK
KDPPBAAD
KDDBAAHD
KBBAAHHA
KDDDBAAA
KBWYNBAA
KBWWWWAA
KWWWWWNN
DWWWWWWN
KWWKKKKK
KBWK.T..
DBWK....
KBWK....
.KWBK..."""),
    b=half("""
.K......
KDK.....
KDDK....
KDDDK...
KDDDDKKK
KDDDBAAD
KDDBAAAD
KBBAAHHD
KBAAHHHD
KBAAHHHH
KBAAAHHD
DBBAAAHD
KDBBAAAD
KBDBBAAA
DBBDBBAD
KDBBDBBD
KBDBBDBB
KKBDKBDK"""),
    s=full("""
....K...K
....KK.KDK
...KDDKDDK
...KDPDDPDK
..KDDPPDPDKK
..KDDPPBAAAK
..KBDBBAAHHAK
..KBBAAAHHAAAK
.KBBAAAAADDAAKK
.KBAAAAAAYNAAWNN
.KBBAAAAWWWWWWNN
.DBBBAAWWWWWWWWK
.KDBBAAWWWKKKKK
..KBBBAWWKT..T
.KDBBBBAWK
..KBBDBBWK
..KDBBBBWK
...KKDBBBK"""),
)
ART["white"] = dict(
    y=10,
    pal=dict(
        K=K, H=(255, 255, 255), A=(236, 240, 248), B=(200, 208, 226), S=(58, 60, 84), W=(255, 255, 255), P=(244, 160, 176), N=(40, 40, 60), T=(255, 255, 255), G=(72, 176, 246)
    ),
    f=half("""
.KKK....
KSSBKKKK
KSPAHHSS
KAPAHHHS
.KAHHHSS
SSAHHHHS
KAASSHSS
SSAAGNHA
KAAAWWWP
SSAWWWPP
KAAWWWWN
SSAKKKKK
KAAK....
SSAK....
.KBAK...""".strip()),
    b=half("""
.KKK....
KSSBKKKK
KSSAHHHS
KAAHHHSS
.KAHHHHS
SSSHHHHH
KAASSHHS
KAAAHHSS
SSSAHHHS
KBAASSHH
KBBAAAAS
SSSBAASS
KBBSSBBS
.KBBBBBB
..KKSSBB"""),
    s=full("""
....KKK
...KSSBKKKK
...KSPPAHHSKK
..KAAPAHHSHHSK
..KSSAHHHSHGNAK
..KASSHHHHHAAWPK
..KBAAHSSSAWWWPK
..KSSAAHHAWWWWK
..KBSSAASSSWWNK
..KBBAAAAAKKKK
..KSSSBAABK..K
..KBBSSBBBK
...KBBBBBK
...KSSSBBK
....KBBBBK"""),
)
# 꼬리: 방향별 (그림, 시작 줄, 몸 앞인지)
TAIL = {
    "tiger": {
        1: (["........KK......", ".......KAAK.....", ".......KSSK.....", "......KAAK......", "......KSSK......", "......KAAK......", ".......KK......."], 24, 1),
        0: ([".KK.............", "KSSK............", "KAAK............", ".KSSK...........", ".KAAAK..........", "..KKK..........."], 23, 0),
        3: (["..............K.", "..............SK", "..............AK", "..............SK", "..............K."], 23, 0),
    },
}
TAIL["white"] = TAIL["tiger"]
TAIL["wolf"] = {
    1: ([".......KK.......", "......KBBK......", ".....KBAABK.....", ".....KAAHBK.....", ".....KAAABK.....", "......KWWK......", ".......KK......."], 24, 1),
    0: (["KKK.............", "KBBKK...........", "KAABBK..........", "KAAABK..........", "KWAAK...........", ".KWK............", "..K............."], 23, 0),
    3: ([".............KK.", ".............BBK", ".............AAK", ".............AAK", ".............WWK", ".............KK."], 23, 0),
}


# ── 1. 동작 옮기기 ──
def warp(G, d):
    # 꼬마 몸 자리에 맞춤: 몸이 한 줄 낮고, 앞·뒤에선 왼팔이 한 칸 안쪽
    o = Image.new("RGBA", (16, 32))
    for y in range(24, 32):
        sy = y - 1 if y < 29 else y
        row = G.crop((0, sy, 16, sy + 1))
        if d in (1, 3):
            l = row.crop((0, 0, 7, 1))
            o.paste(row.crop((8, 0, 16, 1)), (8, y))
            o.paste(l, (1, y))
        else:
            o.paste(row, (0, y))
    return o


def give(gen, s16, kid=False):
    out = s16.copy()
    CUT = 25 if kid else 24
    W = warp if kid else (lambda G, d: G)
    idles = [(W(cell(gen, 0, d * 6), d), cell(s16, 0, d * 6)) for d in range(4)]

    # 재질 짝: 일반 옷 색 → 이 캐릭터의 같은 자리 색
    def table(ds):
        t = {}
        for d in ds:
            G, L = idles[d]
            g, l = G.load(), L.load()
            for y in range(CUT, 32):
                for x in range(16):
                    if g[x, y][3] and l[x, y][3]:
                        t.setdefault(g[x, y], Counter())[l[x, y]] += 1
        return {k: v.most_common(1)[0][0] for k, v in t.items()}

    allt = table((3, 0, 2, 1))
    skin = lambda c: c[0] > 225 and c[0] > c[2] + 35 and c[1] > 125
    for r, n in ((2, 6), (4, 12)):
        for d in range(4):
            G, L = idles[d]
            g, l = G.load(), L.load()
            t = {**allt, **table((d,))}
            # 살색은 손 자리에서
            hands = Counter(l[x, y] for y in range(CUT, 29) for x in range(16) if g[x, y][3] and skin(g[x, y]) and l[x, y][3])
            for f in range(n):
                m = W(cell(gen, r, d * n + f), d).load()
                h = DY[r][d][f]
                c = Image.new("RGBA", (16, 32))
                p = c.load()
                for y in range(CUT, 32):
                    for x in range(16):
                        q = m[x, y]
                        ks = (h, 0) if y < 28 else (0, h)
                        src = next((k for k in ks if CUT <= y - k < 32 and g[x, y - k] == q and l[x, y - k][3]), None) if q[3] else None
                        if src is not None:
                            p[x, y] = l[x, y - src]
                        elif q[3]:
                            p[x, y] = hands.most_common(1)[0][0] if skin(q) and hands else t.get(q) or t.get(min(t, key=lambda k: sum(abs(a - b) for a, b in zip(k, q))))
                        else:  # 일반 몸 밖으로 나온 것(긴 머리·수염·치마)
                            k = h if y < 29 else 0
                            if y - k >= CUT and l[x, y - k][3] and not g[x, y - k][3]:
                                p[x, y] = l[x, y - k]
                head = Image.new("RGBA", (16, 32))
                head.paste(L.crop((0, 0, 16, CUT)), (0, h))
                c.alpha_composite(head)
                out.paste(c, ((d * n + f) * 16, r * 32))
    return out


def im(rows, y, pal):
    o = Image.new("RGBA", (16, 32))
    for j, r in enumerate(rows):
        assert len(r) == 16, (len(r), r)
        for i, c in enumerate(r):
            if c != ".":
                o.putpixel((i, y + j), pal[c] + (255,))
    return o


def shift(i, dx, dy):
    o = Image.new("RGBA", (16, 32))
    o.paste(i, (dx, dy))
    return o


def top(c):
    return c.getbbox()[1]


def pajama(base, kind):
    A = ART[kind]
    pal = A["pal"]
    st = pal.get("S")
    heads = {3: im(A["f"], A["y"], pal), 1: im(A["b"], A["y"], pal), 0: im(A["s"], A["y"], pal)}
    out = Image.new("RGBA", (768, 160))
    for r, n in enumerate(ROWS):
        per = n // 4
        for f in range(n):
            d = f // per
            c = base.crop((f * 16, r * 32, f * 16 + 16, r * 32 + 32))
            if c.getbbox() is None:
                continue
            flip = d == 2
            if flip:
                c = c.transpose(0)
            v = 0 if flip else d
            ref = base.crop(((0 if flip else d) * 6 * 16, 0, (0 if flip else d) * 6 * 16 + 16, 32))
            dy = top(c) - top(ref)
            p = c.load()
            # 머리: 얼굴만 남기고 지움
            face = {3: (5, 21, 12, 25), 0: (10, 20, 14, 25), 1: (0, 0, 0, 0)}[v]
            body = Image.new("RGBA", (16, 32))
            bp = body.load()
            for y in range(32):
                for x in range(16):
                    q = p[x, y]
                    if not q[3]:
                        continue
                    yy = y - dy
                    if yy < 25 and not (face[0] <= x < face[2] and face[1] <= yy < face[3]):
                        continue
                    R, G, B, a = q
                    if R > 190 and B < 60 or (R, G, B) == (102, 69, 30):  # 주황 털
                        l = R * 0.3 + G * 0.59 + B * 0.11
                        t = pal["B"] if l < 145 else pal["A"] if l < 172 else pal["H"]
                        q = t + (a,)
                        # 몸 줄무늬(호랑이·백호)
                        if st and (
                            (v == 1 and yy in (26, 28) and x in (5, 6, 10, 11))
                            or (v == 3 and yy in (26, 28) and x in (4, 5, 11, 12))
                            or (v == 0 and yy in (26, 28) and x in (5, 6))
                        ):
                            q = st + (a,)
                    bp[x, y] = q
            cell = Image.new("RGBA", (16, 32))
            t, ty, front = TAIL[kind][v]
            w = [0, 0, 0, 1, 1, 0][f % 6] if r == 0 else [0, 1, 0, 0, -1, 0][f % 6] if r == 1 else 0
            tl = shift(im(t, ty, pal), 0 if v == 3 else (w if v == 1 else 0), dy + (0 if v == 1 else -max(0, w)))
            if not front:
                cell.alpha_composite(tl)
            cell.alpha_composite(body)
            if front:
                cell.alpha_composite(tl)
            cell.alpha_composite(shift(heads[v], 0, dy))
            if flip:
                cell = cell.transpose(0)
            out.paste(cell, (f * 16, r * 32))
    return out


def hurt(s, outline, red):
    """맞기 줄(방향마다 3칸): 흰 테두리 -> 붉게 -> 원래 모습"""
    big = s.resize((1536, 320), 0)
    for d in range(4):
        base = big.crop((d * 192, 0, d * 192 + 32, 64))
        for f, c in enumerate((outline(base), red(base), base)):
            big.paste(c, ((d * 3 + f) * 32, 192))
    return big


# ── 3. 후드를 옷으로 ──
def under(img, mask):
    o = img.copy()
    p, q = o.load(), mask.load()
    for y in range(o.height):
        for x in range(o.width):
            if q[x, y][3]:
                p[x, y] = (0, 0, 0, 0)
    return o


def hood(made, skin, full_, body, eye):
    down = lambda im: im.resize((768, 160), 0)
    if skin == 45:  # 완성본에서 몸·눈과 같은 점을 뺌
        b = body.copy()
        b.alpha_composite(eye)
        o = full_.copy()
        p, q = o.load(), b.load()
        for y in range(160):
            for x in range(768):
                if p[x, y] == q[x, y]:
                    p[x, y] = (0, 0, 0, 0)
        return o
    layers = made.SKIN[skin - 46][1]
    is_body = lambda l: l[0] == "sheet" and (l[1] is made.pale or l[1] is made.eye)
    k = next(i for i, l in enumerate(layers) if is_body(l))
    front = down(made.build([l for l in layers[k:] if not is_body(l)]))
    if k:  # 몸 뒤에 있는 꼬리
        back = under(down(made.build(layers[:k])), body)
        back.alpha_composite(front)
        front = back
    return front


def hood_hurt(suit, whole, red):
    """맞기 줄 — 흰 테두리는 완성본에서(몸 그림에 없는 후드 바깥 둘레), 붉은 칸은 후드만 붉게"""
    for d in range(4):
        base = suit.crop((d * 192, 0, d * 192 + 32, 64))
        flash = whole.crop((d * 96, 192, d * 96 + 32, 256))
        solid = whole.crop((d * 96 + 64, 192, d * 96 + 96, 256)).load()  # 셋째 칸 = 원래 모습
        line = Image.new("RGBA", (32, 64))
        p, q = flash.load(), line.load()
        for y in range(64):
            for x in range(32):
                if p[x, y][3] and not solid[x, y][3]:
                    q[x, y] = p[x, y]
        first = base.copy()
        first.alpha_composite(line)
        for f, c in enumerate((first, red(base), base)):
            suit.paste(c, ((d * 3 + f) * 32, 192))
    return suit


def finish(chars, made, outline, red, outfits, last_shape, cols, horn):
    """chars: assets/chars 폴더, outfits: 지금까지의 옷 그림 수, horn: 양 뿔 액세서리 번호. 옷장 목록에 더할 후드 항목을 돌려줌"""
    load = lambda p: Image.open(os.path.join(chars, p)).convert("RGBA").resize((768, 160), 0)
    body, eye = load("body/0.png"), load("eyes/0.png")
    gen = load("body/1.png")
    gen.alpha_composite(eye)
    gen.alpha_composite(load("outfit/0.png"))
    skins = {}
    tiger = give(gen, load("skin/40.png"), True)
    for i in [*LEGACY, FROG]:
        src = Image.open(os.path.join(chars, f"skin/{i}.png")).convert("RGBA")
        new = give(gen, load(f"skin/{i}.png"), i in KIDS or i == FROG).resize((1536, 320), 0)
        for r in (2, 4):  # 휘두르기·임무 줄만 새로(맞기 줄의 가는 흰 테두리는 원본 그대로)
            src.paste(new.crop((0, r * 64, 1536, r * 64 + 64)), (0, r * 64))
        skins[i] = src
    for i, kind in PAJAMAS.items():
        skins[i] = hurt(pajama(tiger, kind), outline, red)
    wear, extra = {}, []
    for n, (i, name) in enumerate(HOODS.items()):
        suit = hood(made, i, load(f"skin/{i}.png"), body, eye).resize((1536, 320), 0)
        wear[outfits + n] = hood_hurt(suit, Image.open(os.path.join(chars, f"skin/{i}.png")).convert("RGBA"), red)
        extra.append({"s": last_shape + 1 + n, "v": 1, "c": ["#a0aac4", "#f89a4a", "#f0eef8", "#f3f1fa"][n], "n": name})
    for part, made_ in (("skin", skins), ("outfit", wear)):
        path = os.path.join(chars, f"{part}-thumbs.png")
        t = Image.open(path).convert("RGBA")
        rows = (max(made_) + cols) // cols
        if t.height < rows * 64:
            big = Image.new("RGBA", (t.width, rows * 64))
            big.paste(t, (0, 0))
            t = big
        for i, s in made_.items():
            s.save(os.path.join(chars, part, f"{i}.png"))
            t.paste(s.crop((18 * 32, 0, 19 * 32, 64)), ((i % cols) * 32, (i // cols) * 64))
        t.save(path)
    # 붉은 양 — 양털 후드와 양 뿔로 만듦(후드 바로 뒤 번호)
    import red_sheep

    accs = os.path.join(chars, "acc", f"{horn}.png")
    i = outfits + len(HOODS)
    s = red_sheep.make(wear[i - 1], Image.open(accs), red)
    s.save(os.path.join(chars, "outfit", f"{i}.png"))
    red_sheep.add_thumb(chars, cols, i, s)
    extra.append({"s": last_shape + 1 + len(HOODS), "v": 1, "c": red_sheep.COLOR, "n": red_sheep.NAME})
    return extra
