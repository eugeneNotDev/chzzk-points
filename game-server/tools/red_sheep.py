"""붉은 양 옷 — 양털 후드(옷)를 붉게 바꾸고 상아색 양 뿔을 얹음. 이벤트로만 주는 옷이라 상자에는 안 들어감(DB wolf_items 등급 3).

build-assets.py를 돌리면 finish_chars.py가 불러서 옷 맨 뒤에 붙음. 구매한 팩 없이 이 옷만 다시 만들 땐:
  python tools/red_sheep.py assets/chars
"""

import json
import os
import sys

from PIL import Image

NAME, COLOR = "붉은 양", "#ea4743"
hx = lambda s: tuple(int(s[k : k + 2], 16) for k in (0, 2, 4))
# 양털 후드 색 → 붉은 양 색
PAL = {
    hx(a): hx(b)
    for a, b in {
        "ffffff": "ff8d78", "f3f1fa": "ea4743", "dad7ea": "bf2c3c", "bcb8d4": "8f1f37", "6c6486": "4b1531",  # 털(밝은 곳 → 외곽선)
        "e49896": "dca080", "ffc4b8": "ffe6cc",  # 귀
        "a92d3c": "c98a22", "e06069": "c98a22", "ec6c70": "ffd65c", "f27272": "ffd65c",  # 목줄
    }.items()
}
HORN = [(0.34, hx("4b1531")), (0.58, hx("b98a6a")), (0.78, hx("e8cfa6")), (9, hx("fff4da"))]  # 밝기 → 상아색


def make(hood, horn, red):
    """hood: 양털 후드 옷 줄 그림, horn: 양 뿔 액세서리 줄 그림(둘 다 1536×320), red: 맞기 둘째 칸의 붉게 번쩍"""
    half = lambda im: im.convert("RGBA").resize((768, 160), 0)
    out, top = half(hood), half(horn)
    p, q = out.load(), top.load()
    for y in range(160):
        for x in range(768):
            r, g, b, a = q[x, y]
            if a >= 200:
                v = (r * 3 + g * 6 + b) / 2550
                p[x, y] = next(c for lim, c in HORN if v < lim) + (255,)
            elif p[x, y][3] >= 200:
                p[x, y] = PAL.get(p[x, y][:3], p[x, y][:3]) + (255,)
    big = out.resize((1536, 320), 0)
    # 맞기 줄(방향마다 3칸): 흰 테두리 → 붉게 → 원래 모습. 셋째 칸으로 앞 두 칸을 다시 만듦
    src = hood.convert("RGBA")
    for d in range(4):
        box = lambda f: ((d * 3 + f) * 32, 192, (d * 3 + f) * 32 + 32, 256)
        base, first, solid = big.crop(box(2)), src.crop(box(0)).load(), src.crop(box(2)).load()
        line = base.copy()
        w = line.load()
        for y in range(64):
            for x in range(32):
                if first[x, y][3] and not solid[x, y][3]:
                    w[x, y] = first[x, y]
        big.paste(line, box(0))
        big.paste(red(base), box(1))
    return big


def add_thumb(chars, cols, i, s):
    path = os.path.join(chars, "outfit-thumbs.png")
    t = Image.open(path).convert("RGBA")
    rows = i // cols + 1
    if t.height < rows * 64:
        big = Image.new("RGBA", (t.width, rows * 64))
        big.paste(t, (0, 0))
        t = big
    t.paste(s.crop((18 * 32, 0, 19 * 32, 64)), ((i % cols) * 32, (i // cols) * 64))
    t.save(path)


def red_flash(cell):  # build-assets.py의 red_flash와 같음
    out = cell.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (min(255, int(r * 0.5 + 115)), int(g * 0.45), int(b * 0.45), a)
    return out


if __name__ == "__main__":
    chars = sys.argv[1]
    path = os.path.join(chars, "index.json")
    with open(path, encoding="utf-8") as f:
        index = json.load(f)
    outfits, accs = index["parts"]["outfit"], index["parts"]["acc"]
    at = lambda items, name: next(i for i, x in enumerate(items) if x.get("n") == name)
    hood_i, horn_i = at(outfits, "양털 후드"), at(accs, "양 뿔")
    i = next((k for k, x in enumerate(outfits) if x.get("n") == NAME), len(outfits))
    s = make(Image.open(os.path.join(chars, f"outfit/{hood_i}.png")), Image.open(os.path.join(chars, f"acc/{horn_i}.png")), red_flash)
    s.save(os.path.join(chars, f"outfit/{i}.png"))
    add_thumb(chars, index["cols"], i, s)
    if i == len(outfits):
        outfits.append({"s": outfits[-1]["s"] + 1, "v": 1, "c": COLOR, "n": NAME})
        with open(path, "w", encoding="utf-8") as f:
            json.dump(index, f, ensure_ascii=False)
    print(f"옷 {i}번 {NAME}")
