"""늑대와 양떼 — 구매한 도트(LimeZu Modern Interiors)로 게임 그림과 맵 데이터를 만드는 스크립트.

사용법(game-server 폴더에서):  python tools/build-assets.py "<Modern Interiors 압축 푼 폴더>"
결과:
  assets/maps/<맵>.png 등     맵마다 바닥·벽·가구 그림, 가림 그림, 임무 물건 그림, 문 그림(맵: tools/maps/*.py)
  assets/chars/<부위>/<n>.png 캐릭터 부위별 동작 그림
  src/maps/<맵>.json          벽·임무·숨는 곳·문·시작 위치(서버용, 같은 내용이 assets/maps/<맵>.json에도 — 화면용)
구매한 도트 원본과 assets/는 재배포 금지라 git에 올리지 않음(.gitignore).
필요: Python 3, Pillow (pip install pillow)
"""
import colorsys
import json
import re
import os
import sys

from PIL import Image

T = 32  # 타일 크기(px)
SRC = sys.argv[1] if len(sys.argv) > 1 else "."
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT_ASSETS = os.path.join(ROOT, "assets")
OUT_MAP_JSON = os.path.join(ROOT, "src", "maps", "school.json")

DOORS = os.path.join(SRC, "3_Animated_objects", "32x32", "spritesheets")
CHARS = os.path.join(SRC, "2_Characters", "Character_Generator")


def img(path):
    return Image.open(path).convert("RGBA")


# ── 맵 ────────────────────────────────────────────────────────────────────
# 맵마다 tools/maps/<id>.py(방·문·가구 배치) → tools/mapkit.py 가 그림·정보를 만들고 검사함.
# 판마다 서버가 이 중 하나를 골라 시작함(game-server/src/maps/index.ts).
MAP_IDS = ["school", "hospital", "jail", "mansion"]


# ── 캐릭터 ────────────────────────────────────────────────────────────────
# 캐릭터 생성기의 부위를 전부 씀: 몸(피부)·눈·옷·머리·액세서리(작가 설명서의 겹치는 순서 그대로).
# 부위마다 한 개씩 따로 파일(assets/chars/<부위>/<번호>.png, 1536×320 = 줄마다 동작 하나(아래 ANIM_ROWS), 칸 32×64)로 —
# 한 장에 다 쌓으면 너무 커서, 화면은 판에 나온 사람 것만 받아감.
# 옷장 미리보기용으로 부위마다 "앞을 보고 서 있는 첫 칸"만 모은 작은 그림(<부위>-thumbs.png, 가로 20칸)도 만듦.
# 목록 순서 = 외형 번호. 개수는 src/looks.json(서버 검사)과 assets/chars/index.json(화면)에 같이 적힘.
THUMB_COLS = 20
ACC_NAMES = {
    "Ladybug": "무당벌레", "Bee": "꿀벌", "Backpack": "백팩", "Snapback": "스냅백", "Dino_Snapback": "공룡 스냅백",
    "Policeman_Hat": "경찰 모자", "Bataclava": "복면", "Detective_Hat": "탐정 모자", "Zombie_Brain": "좀비 뇌",
    "Bolt": "번개", "Beanie": "비니", "Mustache": "콧수염", "Beard": "턱수염", "Gloves": "장갑", "Glasses": "안경",
    "Monocle": "외눈 안경", "Medical_Mask": "마스크", "Chef": "셰프 모자", "Party_Cone": "파티 고깔",
}
# 피부는 사람 피부색 넷을 앞에, 나머지(특이한 색)는 뒤에
BODY_ORDER = ["02", "03", "01", "04", "05", "06", "07", "08", "09"]


# 생성기 시트에서 쓰는 동작 줄: (시트의 줄 번호, 칸 수) — 방향마다 같은 수씩, 오른쪽·위·왼쪽·아래 순서
# 결과 줄: 0 서 있기(6×4) · 1 걷기(6×4) · 2 휘두르기 hit(6×4) · 3 맞기 hurt(3×4) · 4 줍기 pick up(12×4)
ANIM_ROWS = [(1, 24), (2, 24), (13, 24), (19, 12), (9, 48)]
STRIP_W = max(n for _, n in ANIM_ROWS) * 32


def strip(path):
    sheet = img(path)
    out = Image.new("RGBA", (STRIP_W, 64 * len(ANIM_ROWS)))
    for i, (row, n) in enumerate(ANIM_ROWS):
        out.paste(sheet.crop((0, row * 64, n * 32, row * 64 + 64)), (0, i * 64))
    return out


def part_items(part):
    """부위별 (파일 경로, 모양 번호, 색 번호, 이름) 목록"""
    d = {"body": "Bodies", "eyes": "Eyes", "outfit": "Outfits", "hair": "Hairstyles", "acc": "Accessories"}[part]
    folder = os.path.join(CHARS, d, "32x32")
    files = sorted(os.listdir(folder))
    items = []
    if part == "body":
        for n in BODY_ORDER:
            items.append((os.path.join(folder, f"Body_32x32_{n}.png"), int(n), 1, None))
        return items
    for f in files:
        m = re.match(r"^(?:Eyes|Outfit|Hairstyle|Accessory)_(?:(\d+)_)?(?:([A-Za-z_]+?)_)?32x32_(\d+)\.png$", f)
        assert m, f"이름 모양이 다름: {f}"
        style = int(m.group(1)) if m.group(1) else int(m.group(3))
        variant = int(m.group(3)) if m.group(1) else 1
        name = ACC_NAMES.get(m.group(2)) if part == "acc" else None
        items.append((os.path.join(folder, f), style, variant, name))
    items.sort(key=lambda t: (t[1], t[2]))
    return items


def _front(strip_img):
    return list(strip_img.crop((18 * 32, 0, 19 * 32, 64)).get_flattened_data())


def _mode(pixels):
    counts = {}
    for r, g, b, a in pixels:
        if a < 200:
            continue
        key = (r // 8 * 8, g // 8 * 8, b // 8 * 8)
        counts[key] = counts.get(key, 0) + 1
    if not counts:
        return "#888888"
    r, g, b = max(counts, key=counts.get)
    return f"#{r:02x}{g:02x}{b:02x}"


def style_colors(strips):
    """옷장 색 칸에 쓸 대표색 — 같은 모양의 색 버전끼리 서로 다른 픽셀(= 색이 바뀌는 부분)에서 가장 많이 쓰인 색.
    색 버전이 하나뿐이면 테두리 같은 어두운 색을 빼고 가장 많이 쓰인 색."""
    fronts = [_front(st) for st in strips]
    if len(fronts) > 1:
        diff = [i for i in range(len(fronts[0])) if len({f[i] for f in fronts}) > 1 and all(f[i][3] >= 200 for f in fronts)]
        if diff:
            return [_mode([f[i] for i in diff]) for f in fronts]
    out = []
    for f in fronts:
        bright = [px for px in f if (px[0] * 299 + px[1] * 587 + px[2] * 114) / 1000 >= 75]
        out.append(_mode(bright or f))
    return out


# 스페셜 외형 — 같은 팩의 예전 완성 캐릭터(Single_Characters_Legacy) 중 네 방향 서 있기·걷기가 다 있는 것.
# 통째로 입는 외형이라 다른 부위와 안 겹침. 예전 그림이라 휘두르기·맞기·줍기 줄이 없어서 서 있기 칸으로 채움.
SKINS = [
    ("Santa_Claus", "산타"), ("Doctor_1", "의사"), ("Doctor_2", "의사 2"), ("Nurse_1", "간호사"), ("Nurse_2", "간호사 2"),
    ("Chef_Rob", "요리사"), ("Chef_Alex", "요리사 2"), ("Butcher", "정육점"), ("Butcher_2", "정육점 2"),
    ("Fishmonger_1", "생선가게"), ("Fishmonger_2", "생선가게 2"), ("Prisoner_1", "죄수"), ("Prisoner_2", "죄수 2"),
    ("Prisoner_3", "죄수 3"), ("Bouncer", "경호원"), ("Conference_man", "정장"), ("Conference_woman", "정장 2"),
    ("Halloween_Kid_2", "핼러윈 유령"), ("Old_woman_Jenny", "할머니"), ("Kid_Abby", "꼬마 애비"), ("Kid_Mitty", "꼬마 미티"),
    ("Kid_Oscar", "꼬마 오스카"), ("Kid_Romeo", "꼬마 로미오"), ("Kid_Tim", "꼬마 팀"), ("kid_Karen", "꼬마 캐런"),
    ("Adam", "아담"), ("Alex", "알렉스"), ("Amelia", "아멜리아"), ("Ash", "애쉬"), ("Bob", "밥"), ("Bruce", "브루스"),
    ("Dan", "댄"), ("Edward", "에드워드"), ("Lucy", "루시"), ("Molly", "몰리"), ("Pier", "피어"), ("Rob", "롭"),
    ("Roki", "로키"), ("Samuel", "새뮤얼"),
]
LEGACY = os.path.join(SRC, "2_Characters", "Old", "Single_Characters_Legacy", "32x32")


# 원본에 완성된 그림이 없어서 부위를 합쳐 만드는 스페셜 — 번호는 SKINS 뒤에 이어짐(중간에 끼워 넣으면 이미 뽑은 옷 번호가 밀림)
MADE = [
    ("개구리 잠옷", lambda: pajama("6_pajama_frog")), ("호랑이 잠옷", lambda: pajama("7_pajama_tiger")),
    ("늑대 잠옷", lambda: pajama("7_pajama_tiger", (58, 62, 88), (150, 160, 186))), ("백호 잠옷", lambda: pajama("7_pajama_tiger", (92, 98, 124), (246, 248, 252))),
    ("청소부", lambda: cleaner("Cleaner_boy")), ("청소부 2", lambda: cleaner("Cleaner_girl")), ("늑대 가죽 망토", lambda: pelt()),
]


def recolor(sheet, f):
    out = sheet.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (*f(r, g, b), a)
    return out


def pajama(outfit, dark=None, light=None):
    """꼬마 몸 + 동물 잠옷. dark·light를 주면 주황 털색을 그 색으로 바꿈"""
    part = lambda d, f: img(os.path.join(CHARS, d, "32x32", f)).crop((0, 0, 768, 192))
    suit = part("Outfits_kids", f"Outfit_kid_{outfit}_32x32.png")
    if dark:
        def fur(r, g, b):
            h, s, _ = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s < 0.35 or not 0.02 < h < 0.17:
                return r, g, b
            t = max(0, min(1, ((r * 0.3 + g * 0.59 + b * 0.11) / 255 - 0.25) / 0.5))
            return tuple(round(a + (c - a) * t) for a, c in zip(dark, light))
        suit = recolor(suit, fur)
    sheet = Image.new("RGBA", (768, 192))
    for layer in (part("Bodies_kids", "Body_2_kid_32x32.png"), part("Eyes_kids", "Eyes_kids_32x32_1.png"), suit):
        sheet.alpha_composite(layer)
    return legacy_strip(sheet)


# 동작마다 머리가 위아래로 움직이는 정도(원본 16배율 도트, 줄 순서는 ANIM_ROWS). 방향이 넷 다 같으면 하나만, 다르면 오른쪽·위·왼쪽·아래
_PICK_S, _PICK_F = [0, 0, 1, 2, 2, 1, 0, 0, 0, 0, 0, 0], [1, 1, 2, 3, 3, 2, 1, 1, 1, 1, 0, 0]
HEAD_DY = [
    [[0, 0, -1, -1, 0, 0]], [[0, -1, 0, 0, -1, 0]] * 3 + [[-1, 0, -1, -1, 0, -1]],
    [[0, 0, 1, 0, 0, 0]], [[0, 1, 0]], [_PICK_S, _PICK_F, _PICK_S, _PICK_F],
]


def cleaner(name):
    """걷기 그림이 없는 청소부 — 머리는 원본, 몸은 생성기 몸·옷(하늘색 윗옷, 흰 바지)의 동작을 씀"""
    def cloth(r, g, b):
        if max(r, g, b) < 112 and b >= r - 4 and abs(r - g) < 14:
            return r, g, b  # 외곽선
        h, _, _ = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        l = r * 0.3 + g * 0.59 + b * 0.11
        shirt, pants = ((140, 160, 214), (164, 182, 234), (194, 212, 242)), ((204, 200, 224), (236, 232, 246), (236, 232, 246))
        ramp, t = (shirt, (l - 90) / 50) if 0.65 < h < 0.95 else (pants, (l - 85) / 30)
        return ramp[int(max(0, min(0.999, t)) * 3)]
    out = strip(os.path.join(CHARS, "Bodies", "32x32", "Body_32x32_02.png"))
    out.alpha_composite(recolor(strip(os.path.join(CHARS, "Outfits", "32x32", "Outfit_01_32x32_01.png")), cloth))
    heads = img(os.path.join(LEGACY, f"{name}_32x32.png"))
    for row, (_, n) in enumerate(ANIM_ROWS):
        per = n // 4
        for i in range(n):
            d, y = i // per, HEAD_DY[row][(i // per) % len(HEAD_DY[row])][i % per] * 2
            cut = 46 + y  # 목 아래부터 몸
            cell = out.crop((i * 32, row * 64, i * 32 + 32, row * 64 + 64))
            cell.paste((0, 0, 0, 0), (0, 0, 32, cut))
            cell.alpha_composite(heads.crop((d * 192, 64, d * 192 + 32, 64 + 46)).crop((0, max(0, -y), 32, 46)), (0, max(0, y)))
            if row == 3:  # 맞기: 흰 테두리 → 붉게 → 원래 모습
                cell = (white_outline, red_flash, lambda c: c)[i % per](cell)
            out.paste(cell, (i * 32, row * 64))
    return out


# ── 늑대 가죽 망토 ── 직접 그린 머리 가죽·망토(16배율 도트). 사람 몸·옷 동작 위에 머리 위치를 따라 붙임
# 글자: O 외곽선 · H A B C 털(밝은 → 어두운) · W 흰 털 · N 검정 · P 귀 안 · T 이빨 · R 금색 고리. 앞의 숫자는 시작 줄
PELT_COLORS = {
    "O": (58, 58, 80), "H": (196, 204, 224), "A": (160, 170, 196), "B": (122, 131, 160), "C": (92, 98, 126),
    "W": (242, 240, 248), "N": (42, 38, 56), "P": (224, 142, 152), "T": (255, 255, 255), "R": (226, 176, 70),
}
PELT = {  # 방향: (망토, 머리) — 0 오른쪽 · 1 위 · 3 아래(왼쪽은 오른쪽을 뒤집음)
    0: ((22, """
...OCBBBBO......
..OCBBAABBO.....
..OCBBAAWO......
..OCBBBAO.......
.OCCBBBO........
.OCCBBBO........
.OWCOWBO........
..OO.OO.........
"""), (6, """
....OO..OO......
...OBBOOBBO.....
...OBPBOBPBO....
..OBBPBBBPBOO...
..OBBBBHHHHAAO..
.OBBBBHHAAAAAAOO
.OBBBAAAAANNAAWN
OBBBAAAAAAAAWWWN
OBBBAAAAAAWWWWWO
OBBBBAAAWWWOTOTO
OBBBBBBOOOOO.O.O
OCBBBBO.........
OCBBBBO.........
.OCBBBO.........
.OCCBBBO........
..OCCBBBO.......
...OCCCOO.......
....OOO.........
""")),
    1: ((22, """
..OCBBBBBBBBCO..
.OCBBAAAAAABBCO.
.OCBBBAAAABBBCO.
.OCBBBAAAABBBCO.
.OCCBBBAABBBCCO.
..OCCBBBBBBCCO..
..OWCOBBBBOCWO..
...OO.OWWO.OO...
.......OO.......
"""), (6, """
..OO........OO..
.OBBO......OBBO.
.OBBBO....OBBBO.
.OBBBBOOOOBBBBO.
.OBBBHHHHHHBBBO.
.OBBHHAAAAHHBBO.
.OBAAAAAAAAAABO.
OBBAAAAAAAAAABBO
OBBAAAAAAAAAABBO
OBBBAAAAAAAABBBO
OBBBAAAAAAAABBBO
OCBBBAAAAAABBBCO
OCBBCBBAABBCBBCO
OCCBBCBBBBCBBCCO
.OCCBBCBBCBBCCO.
.OCCCCCBBCCCCCO.
..OCCCCCCCCCCO..
...OOOOOOOOOO...
""")),
    3: ((22, """
..OCBOOOOOOBCO..
.OCABBAAAABBACO.
.OBOWAAWWAAWOBO.
..O.OWWRRWWO.O..
.....OORROO.....
"""), (6, """
..OO........OO..
.OBBO......OBBO.
.OBPBO....OBPBO.
.OBPPBOOOOBPPBO.
.OBPBHHAAHHBPBO.
.OBBHAABBAAHBBO.
.OBAAAABBAAAABO.
OBANNAAAAAANNABO
OBBAAAWWWWAAABBO
OCBAWWWNNWWWABCO
OCBOWWWWWWWWOBCO
OCBOTOTOOTOTOBCO
OCBO.O.OO.O.OBCO
OCBO........OBCO
.OCO........OCO.
.OCO........OCO.
..OCO......OCO..
...OO......OO...
""")),
}


def pelt():
    def cloth(r, g, b):
        if max(r, g, b) < 112 and b >= r - 4 and abs(r - g) < 14:
            return r, g, b  # 외곽선
        h, _, _ = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        l = r * 0.3 + g * 0.59 + b * 0.11
        ramp, t = (((92, 58, 46), (122, 80, 58), (150, 104, 74)), (l - 90) / 50) if 0.65 < h < 0.95 else (((62, 58, 72), (84, 80, 96)), (l - 85) / 30)
        return ramp[int(max(0, min(0.999, t)) * len(ramp))]
    over = {}
    for d, layers in PELT.items():
        im = Image.new("RGBA", (16, 32))
        for y0, text in layers:
            for y, line in enumerate(text.split()):
                for x, ch in enumerate(line):
                    if ch != ".":
                        im.putpixel((x, y0 + y), PELT_COLORS[ch] + (255,))
        over[d] = im.resize((32, 64), Image.NEAREST)
    over[2] = over[0].transpose(Image.FLIP_LEFT_RIGHT)
    out = strip(os.path.join(CHARS, "Bodies", "32x32", "Body_32x32_02.png"))
    out.alpha_composite(strip(os.path.join(CHARS, "Eyes", "32x32", "Eyes_32x32_01.png")))
    out.alpha_composite(recolor(strip(os.path.join(CHARS, "Outfits", "32x32", "Outfit_01_32x32_01.png")), cloth))
    for row, (_, n) in enumerate(ANIM_ROWS):
        per = n // 4
        for i in range(n):
            d, y = i // per, HEAD_DY[row][(i // per) % len(HEAD_DY[row])][i % per] * 2
            cell = out.crop((i * 32, row * 64, i * 32 + 32, row * 64 + 64))
            fur = Image.new("RGBA", (32, 64))
            fur.paste(over[d], (0, y))
            cell.alpha_composite(fur)
            if row == 3:  # 맞기: 흰 테두리 → 붉게 → 원래 모습
                cell = (white_outline, red_flash, lambda c: c)[i % per](cell)
            out.paste(cell, (i * 32, row * 64))
    return out


def white_outline(cell):
    """그림 바깥쪽 한 칸 둘레를 흰색으로(맞을 때 번쩍)"""
    w, h = cell.size
    src = cell.load()
    out = cell.copy()
    px = out.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3]:
                continue
            if any(0 <= x + dx < w and 0 <= y + dy < h and src[x + dx, y + dy][3] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                px[x, y] = (255, 255, 255, 255)
    return out


def red_flash(cell):
    """그림 전체를 붉게(맞을 때 번쩍)"""
    out = cell.copy()
    px = out.load()
    w, h = out.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (min(255, int(r * 0.5 + 115)), int(g * 0.45), int(b * 0.45), a)
    return out


def skin_strip(name):
    return legacy_strip(img(os.path.join(LEGACY, f"{name}_32x32.png")))


def legacy_strip(sheet):
    """둘째 줄 서 있기·셋째 줄 걷기만 있는 그림을 게임이 쓰는 줄 모양으로"""
    out = Image.new("RGBA", (STRIP_W, 64 * len(ANIM_ROWS)))
    idle = sheet.crop((0, 64, 24 * 32, 128))
    out.paste(idle, (0, 0))
    out.paste(sheet.crop((0, 128, 24 * 32, 192)), (0, 64))
    out.paste(idle, (0, 128))  # 휘두르기 자리(그림이 없어서 서 있기 — 화면에선 앞으로 튀어 나가기·잔상만)
    for d in range(4):
        # 맞기(방향마다 3칸): 생성기 맞기와 같은 규칙 — 흰 테두리 → 붉게 → 원래 모습
        base = idle.crop((d * 6 * 32, 0, (d * 6 + 1) * 32, 64))
        for f, c in enumerate((white_outline(base), red_flash(base), base)):
            out.paste(c, ((d * 3 + f) * 32, 192))
        # 줍기(방향마다 12칸) 자리는 서 있기 칸으로
        for f in range(12):
            out.paste(idle.crop(((d * 6 + f % 6) * 32, 0, (d * 6 + f % 6 + 1) * 32, 64)), ((d * 12 + f) * 32, 256))
    return out


def build_chars():
    sys.path.insert(0, HERE)
    import made_outfits as made  # 직접 그린 액세서리·복장
    index = {}
    counts = {}
    for part in ("body", "eyes", "outfit", "hair", "acc"):
        out_dir = os.path.join(OUT_ASSETS, "chars", part)
        os.makedirs(out_dir, exist_ok=True)
        items = part_items(part)
        extra = made.accessories() if part == "acc" else []
        rows = (len(items) + len(extra) + THUMB_COLS - 1) // THUMB_COLS
        thumbs = Image.new("RGBA", (THUMB_COLS * 32, rows * 64))
        for i, (path, style, variant, name) in enumerate(items):
            s = strip(path)
            s.save(os.path.join(out_dir, f"{i}.png"))
            thumbs.paste(s.crop((18 * 32, 0, 19 * 32, 64)), ((i % THUMB_COLS) * 32, (i // THUMB_COLS) * 64))
        for i, (_, _, s) in enumerate(extra, len(items)):
            made.each_hurt(s, lambda k, cell: red_flash(cell) if k == 1 else cell).save(os.path.join(out_dir, f"{i}.png"))
            thumbs.paste(s.crop((18 * 32, 0, 19 * 32, 64)), ((i % THUMB_COLS) * 32, (i // THUMB_COLS) * 64))
        thumbs.save(os.path.join(OUT_ASSETS, "chars", f"{part}-thumbs.png"))
        colors = {}
        for st in sorted({t[1] for t in items}):
            group = [i for i, t in enumerate(items) if t[1] == st]
            for i, c in zip(group, style_colors([strip(items[i][0]) for i in group])):
                colors[i] = c
        index[part] = [{"s": st, "v": v, "c": colors[i], **({"n": n} if n else {})} for i, (_, st, v, n) in enumerate(items)]
        last = items[-1][1]
        index[part] += [{"s": last + 1 + i, "v": 1, "c": c, "n": n} for i, (n, c, _) in enumerate(extra)]
        counts[part] = len(items) + len(extra)
    out_dir = os.path.join(OUT_ASSETS, "chars", "skin")
    os.makedirs(out_dir, exist_ok=True)
    skins = [(n, lambda f=f: skin_strip(f)) for f, n in SKINS] + MADE
    hurt = lambda k, cell: (white_outline, red_flash, lambda c: c)[k](cell)  # 흰 테두리 → 붉게 → 원래 모습
    skins += [(n, lambda f=f: made.each_hurt(f(), hurt)) for n, f in made.skins()]
    rows = (len(skins) + THUMB_COLS - 1) // THUMB_COLS
    thumbs = Image.new("RGBA", (THUMB_COLS * 32, rows * 64))
    for i, (_, make) in enumerate(skins):
        s = make()
        s.save(os.path.join(out_dir, f"{i}.png"))
        thumbs.paste(s.crop((18 * 32, 0, 19 * 32, 64)), ((i % THUMB_COLS) * 32, (i // THUMB_COLS) * 64))
    thumbs.save(os.path.join(OUT_ASSETS, "chars", "skin-thumbs.png"))
    index["skin"] = [{"s": i, "v": 1, "c": "#888", "n": n} for i, (n, _) in enumerate(skins)]
    counts["skin"] = len(skins)
    import finish_chars  # 스페셜 동작·잠옷 그림·후드 옷
    extra = finish_chars.finish(os.path.join(OUT_ASSETS, "chars"), made, white_outline, red_flash, counts["outfit"], index["outfit"][-1]["s"], THUMB_COLS, next(i for i, x in enumerate(index["acc"]) if x.get("n") == "양 뿔"))
    index["outfit"] += extra
    counts["outfit"] += len(extra)
    with open(os.path.join(OUT_ASSETS, "chars", "index.json"), "w", encoding="utf-8") as f:
        json.dump({"cols": THUMB_COLS, "parts": index}, f, ensure_ascii=False)
    with open(os.path.join(ROOT, "src", "looks.json"), "w", encoding="utf-8") as f:
        json.dump(counts, f)
    # 외형 번호 → [모양 번호, 색 번호](서버가 옷장에서 가진 옷·색인지 확인할 때 씀)
    with open(os.path.join(ROOT, "src", "shapes.json"), "w", encoding="utf-8") as f:
        json.dump({k: [[x["s"], x["v"]] for x in index[k]] for k in ("outfit", "hair", "acc", "skin", "body", "eyes")}, f, separators=(",", ":"))
    return counts


def main():
    os.makedirs(os.path.join(OUT_ASSETS, "maps"), exist_ok=True)
    sys.path.insert(0, HERE)
    sys.path.insert(0, os.path.join(HERE, "maps"))
    import importlib
    from mapkit import Kit
    # 문 그림 — 유리 미닫이문. 가로 출입구는 시트 그대로(64×64, 0 닫힘 → 7 열림),
    # 세로 출입구는 위에서 문 옆면만 보이니까 문틀 왼쪽 띠(4px)를 두 칸 높이로 늘린 그림 한 장
    glass = img(os.path.join(DOORS, "animated_door_glass_sliding_32x32.png"))
    for mid in MAP_IDS:
        mod = importlib.import_module(mid)
        kit = Kit(SRC, mod.ID, mod.NAME)
        mod.build(kit)
        kit.export(OUT_ASSETS, os.path.dirname(OUT_MAP_JSON), glass)
    # 팬보드(다른 주소)에서 맵 정보를 fetch로 읽을 수 있게 — Cloudflare 정적 파일 머리말 설정
    with open(os.path.join(OUT_ASSETS, "_headers"), "w", encoding="utf-8") as f:
        f.write("/*\n  Access-Control-Allow-Origin: *\n")
    counts = build_chars()
    print(f"맵 {len(MAP_IDS)}개, 외형 {counts}")


if __name__ == "__main__":
    main()
