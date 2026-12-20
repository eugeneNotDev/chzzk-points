"""늑대와 양떼 — 구매한 도트(LimeZu Modern Interiors)로 게임 그림과 맵 데이터를 만드는 스크립트.

사용법(game-server 폴더에서):  python tools/build-assets.py "<Modern Interiors 압축 푼 폴더>"
결과:
  assets/maps/school.png      맵 바닥·벽·가구를 한 장으로 합친 그림
  assets/chars/body.png ...   캐릭터 부위별 묶음(서 있기·걷기 줄만)
  src/maps/school.json        벽·임무·사물함·시작 위치(서버용, 같은 내용이 assets/maps/school.json에도 — 화면용)
구매한 도트 원본과 assets/는 재배포 금지라 git에 올리지 않음(.gitignore).
필요: Python 3, Pillow (pip install pillow)
"""
import json
import os
import sys

from PIL import Image

T = 32  # 타일 크기(px)
SRC = sys.argv[1] if len(sys.argv) > 1 else "."
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT_ASSETS = os.path.join(ROOT, "assets")
OUT_MAP_JSON = os.path.join(ROOT, "src", "maps", "school.json")

INTERIORS = os.path.join(SRC, "1_Interiors", "32x32")
BUILDER = os.path.join(INTERIORS, "Room_Bulder_subfiles_32x32")
THEMES = os.path.join(INTERIORS, "Theme_Sorter_32x32")
CHARS = os.path.join(SRC, "2_Characters", "Character_Generator")


def img(path):
    return Image.open(path).convert("RGBA")


FLOORS = img(os.path.join(BUILDER, "Room_Builder_Floors_32x32.png"))
WALLS = img(os.path.join(BUILDER, "Room_Builder_Walls_32x32.png"))
SHEETS = {
    "class": img(os.path.join(THEMES, "5_Classroom_and_library_32x32.png")),
    "xmas": img(os.path.join(THEMES, "15_Christmas_32x32.png")),
}

# ── 맵 설계 ───────────────────────────────────────────────────────────────
# 글자 하나가 한 칸. '#' 벽, 나머지는 바닥 종류.
#  a 교실 / h 복도 / l 도서실 / x 크리스마스 홀 / t 교무실
# 가로벽은 2칸 두께(앞면이 보이게), 세로벽은 1칸.
MAP = """
##############################################
##############################################
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#
#aaaaaaaaaaaaaaaaaaaaaaaaaaa#llllllllllllllll#
#aaaaaaaaaaaaaaaaaaaaaaaaaaa#llllllllllllllll#
#aaaaaaaaaaaaa#aaaaaaaaaaaaalllllllllllllllll#
#aaaaaaaaaaaaa#aaaaaaaaaaaaalllllllllllllllll#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#
######hh############hh###############hh#######
######hh############hh###############hh#######
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
##########hh##################hh#########hh###
##########hh##################hh#########hh###
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaaattttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaaattttttttt#
#xxxxxxxxxxxxxxxxxxxxxxxaaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxxxaaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#
##############################################
##############################################
""".strip().split("\n")
H = len(MAP)
W = len(MAP[0])
assert all(len(r) == W for r in MAP), "줄 길이가 다름"

# 바닥 무늬(Floors 시트: 열 x=0/128/256/384, 행 y=64+64*n, 96×64 한 묶음)
FLOOR_STYLE = {"a": (0, 5), "h": (1, 14), "l": (1, 6), "x": (1, 9), "t": (3, 12)}
# 벽 앞면 무늬(Walls 시트: 열 x=0/352/704, 행 y=64*n, 가운데 32×64 조각을 반복)
WALL_STYLE = {"a": (2, 12), "h": (2, 3), "l": (1, 7), "x": (1, 16), "t": (0, 13)}

# 가구: (시트, 시트의 칸 x, y, 너비, 높이, 맵 칸 x, y, 막히는 줄 수(아래에서부터, 0이면 안 막힘))
FURN = []


def put(sheet, sx, sy, w, h, x, y, solid_rows=None):
    FURN.append((sheet, sx, sy, w, h, x, y, h if solid_rows is None else solid_rows))


# 교실 A (x1~13, y2~11) — 칠판은 위쪽 벽면에 걸고, 교탁, 책상 두 줄
put("class", 13, 5, 2, 2, 6, 0, 0)  # 칠판(벽)
put("class", 5, 1, 2, 2, 6, 3)  # 교탁
for cx in (2, 4, 6, 8, 10, 12):
    put("class", 2, 1, 1, 2, cx, 6)  # 책상
    put("class", 2, 1, 1, 2, cx, 9)
# 교실 B (x15~27) — 이젤 칠판, 지구본, 책상
put("class", 10, 5, 2, 2, 20, 2)  # 이젤 칠판
put("class", 13, 1, 1, 2, 26, 2)  # 지구본
for cx in (16, 18, 22, 24):
    put("class", 2, 1, 1, 2, cx, 6)
    put("class", 2, 1, 1, 2, cx, 9)
# 도서실 (x29~44) — 위쪽 벽에 책장, 가운데 책장 두 줄
for bx in (30, 33, 36, 39, 42):
    put("class", 4, 7, 2, 3, bx, 0, 1)
for bx in (31, 35, 39):
    put("class", 8, 7, 2, 3, bx, 5, 2)
    put("class", 12, 7, 2, 3, bx, 9, 2) if bx != 35 else None
# 복도 사물함(숨는 곳) — 위쪽 벽에 붙여 세움
LOCKER_XS = [3, 12, 16, 25, 31, 42]
for lx in LOCKER_XS:
    put("class", 12, 5, 1, 2, lx, 13, 1)
# 크리스마스 홀 (x1~22, y21~31) — 큰 트리, 선물 더미, 벽난로, 호두까기 인형
put("xmas", 1, 0, 2, 3, 11, 24)  # 트리
put("xmas", 0, 6, 3, 3, 10.5, 23.2, 0)  # 트리 전구·별(겹쳐 그림, 칸 사이에 맞춤)
put("xmas", 3, 3, 3, 3, 14, 25, 2)  # 선물 더미
put("xmas", 0, 3, 1, 1, 9, 26)
put("xmas", 2, 3, 1, 1, 8, 25)
put("xmas", 14, 4, 2, 2, 4, 19, 0)  # 벽난로(벽)
put("xmas", 10, 4, 1, 2, 2, 21)  # 호두까기
put("xmas", 10, 4, 1, 2, 7, 21)
put("xmas", 14, 7, 1, 1, 20, 21)  # 작은 트리
put("xmas", 14, 7, 1, 1, 2, 30)
put("xmas", 11, 1, 1, 1, 16, 19, 0)  # 리스(벽)
# 교실 C (x24~34)
put("class", 13, 5, 2, 2, 28, 19, 0)  # 칠판(벽)
for cx in (25, 27, 29, 31, 33):
    put("class", 2, 1, 1, 2, cx, 24)
    put("class", 2, 1, 1, 2, cx, 28)
# 교무실 (x36~44)
put("class", 8, 3, 2, 2, 38, 22)  # 책상
put("class", 8, 5, 2, 2, 41, 25)
put("class", 12, 5, 1, 2, 43, 21)  # 캐비닛(숨는 곳)
put("class", 14, 1, 1, 2, 37, 28)  # 지구본

# 복도 게시판(벽, 임무용)
put("class", 0, 6, 2, 1, 8.5, 12.6, 0)

# 숨는 사물함 = 복도 사물함 + 교무실 캐비닛 (발 놓는 칸 기준)
LOCKERS = [{"x": lx, "y": 14, "obj": [(lx, 13)]} for lx in LOCKER_XS] + [{"x": 43, "y": 22, "obj": [(43, 21)]}]

# 임무 지점(사람이 서는 바닥 칸) + 빛나게 할 물건(가구 목록에서 그 자리에 놓인 것, 여러 개면 합쳐서)
TASKS = [
    {"x": 7, "y": 2, "name": "칠판 지우기", "obj": [(6, 0)]},
    {"x": 21, "y": 4, "name": "판서 정리", "obj": [(20, 2)]},
    {"x": 26, "y": 4, "name": "지구본 맞추기", "obj": [(26, 2)]},
    {"x": 33, "y": 4, "name": "책 정리", "obj": [(33, 0)]},
    {"x": 38, "y": 11, "name": "반납 도서 꽂기", "obj": [(39, 9)]},
    {"x": 9, "y": 14, "name": "게시판 공지 붙이기", "obj": [(8.5, 12.6)]},
    {"x": 12, "y": 27, "name": "트리 전구 켜기", "obj": [(11, 24), (10.5, 23.2)]},
    {"x": 15, "y": 28, "name": "선물 포장", "obj": [(14, 25)]},
    {"x": 5, "y": 21, "name": "벽난로 장작 넣기", "obj": [(4, 19)]},
    {"x": 29, "y": 21, "name": "칠판 시간표 쓰기", "obj": [(28, 19)]},
    {"x": 39, "y": 24, "name": "방송실 열쇠 찾기", "obj": [(38, 22)]},
    {"x": 37, "y": 30, "name": "지구본 먼지 털기", "obj": [(37, 28)]},
]
SHEEP_SPAWNS = [[x, y] for y in (15, 16, 17) for x in (4, 8, 14, 20, 26, 32)]
WOLF_SPAWN = [42, 30]


# ── 그리기 ────────────────────────────────────────────────────────────────
def is_wall(x, y):
    return x < 0 or y < 0 or x >= W or y >= H or MAP[y][x] == "#"


def floor_at(x, y):
    c = MAP[y][x]
    return c if c != "#" else None


def floor_tile(style, x, y):
    col, row = FLOOR_STYLE[style]
    bx, by = [0, 128, 256, 384][col], 64 + 64 * row
    return FLOORS.crop((bx + (x % 3) * T, by + (y % 2) * T, bx + (x % 3) * T + T, by + (y % 2) * T + T))


def wall_face(style, half):
    col, row = WALL_STYLE[style]
    bx, by = [0, 352, 704][col] + 32, 64 * row
    return WALLS.crop((bx, by + half * T, bx + T, by + half * T + T))


CAP = (52, 48, 70, 255)
CAP_EDGE = (28, 26, 38, 255)


# 두 칸 두께 가로벽(위쪽 방 바닥 / 벽 윗칸 / 벽 아랫칸 / 아래쪽 방 바닥)의 "윗칸"은 지나갈 수 있게 열어 둠.
# 위쪽 방에서 내려오면 캐릭터가 벽 뒤로 한 칸 들어가고, 벽 앞면이 캐릭터 위에 그려짐(반투명으로 비침).
# 아래쪽 방에서는 벽 앞면(아랫칸) 앞에서 멈춤 — 벽 앞을 뚫고 들어가지 않음.
def _back_candidate(x, y):
    return (
        0 <= x < W and 0 < y < H - 2 and is_wall(x, y) and is_wall(x, y + 1)
        and floor_at(x, y - 1) is not None and floor_at(x, y + 2) is not None
    )


def wall_back(x, y):
    return _back_candidate(x, y) and (_back_candidate(x - 1, y) or _back_candidate(x + 1, y))


def build_map():
    out = Image.new("RGBA", (W * T, H * T), (0, 0, 0, 255))
    solid = [["#" if is_wall(x, y) and not wall_back(x, y) else "." for x in range(W)] for y in range(H)]
    for y in range(H):
        for x in range(W):
            f = floor_at(x, y)
            if f:
                out.paste(floor_tile(f, x, y), (x * T, y * T))
                continue
            # 벽: 바로 아래가 바닥이면 앞면 아랫단, 두 칸 아래가 바닥이면 앞면 윗단, 나머지는 벽 윗면(어두운 색)
            below = floor_at(x, y + 1) if y + 1 < H else None
            below2 = floor_at(x, y + 2) if y + 2 < H and is_wall(x, y + 1) else None
            if below:
                out.paste(wall_face(below, 1), (x * T, y * T))
            elif below2:
                out.paste(wall_face(below2, 0), (x * T, y * T))
            else:
                tile = Image.new("RGBA", (T, T), CAP)
                px = tile.load()
                for i in range(T):
                    for j in range(3):
                        # 바닥·앞면과 맞닿은 쪽에 어두운 테두리
                        if not is_wall(x - 1, y) or (floor_at(x - 1, y + 1) if y + 1 < H and x > 0 else None):
                            px[j, i] = CAP_EDGE
                        if not is_wall(x + 1, y) or (floor_at(x + 1, y + 1) if y + 1 < H and x + 1 < W else None):
                            px[T - 1 - j, i] = CAP_EDGE
                        if not is_wall(x, y - 1):
                            px[i, j] = CAP_EDGE
                out.paste(tile, (x * T, y * T))
    for sheet, sx, sy, w, h, x, y, solid_rows in FURN:
        piece = SHEETS[sheet].crop((sx * T, sy * T, (sx + w) * T, (sy + h) * T))
        out.alpha_composite(piece, (round(x * T), round(y * T)))
        if solid_rows == 0:
            continue
        for yy in range(y + h - solid_rows, y + h):
            for xx in range(x, x + w):
                if 0 <= xx < W and 0 <= yy < H:
                    solid[yy][xx] = "#"
    # 임무·사물함·시작 칸이 막혀 있으면 설계 실수
    for t in TASKS:
        assert solid[t["y"]][t["x"]] == ".", f"임무 칸이 막힘: {t}"
    for s in SHEEP_SPAWNS + [WOLF_SPAWN]:
        assert solid[s[1]][s[0]] == ".", f"시작 칸이 막힘: {s}"
    for l in LOCKERS:
        assert solid[l["y"]][l["x"]] == "#", f"사물함 칸이 안 막힘: {l}"
    return out, ["".join(r) for r in solid]


# 캐릭터보다 앞에 그려질 수 있는 것(벽 앞면·가구)만 모은 투명 그림 + 조각 목록.
# 조각마다 base(바닥 기준선, 칸)가 있어서, 발이 base보다 위(작은 y)에 있는 캐릭터는 이 조각 뒤에 가려짐.
def build_front():
    out = Image.new("RGBA", (W * T, H * T))
    pieces = []
    for y in range(H):
        x = 0
        while x < W:
            if not wall_back(x, y):
                x += 1
                continue
            x0 = x
            while x < W and wall_back(x, y):
                x += 1
            # 앞면 두 줄(윗칸·아랫칸)을 맵 그림과 똑같이 그림 — 기준선은 아래쪽 방 바닥
            for xx in range(x0, x):
                below = floor_at(xx, y + 2)
                out.paste(wall_face(below, 0), (xx * T, y * T))
                out.paste(wall_face(below, 1), (xx * T, (y + 1) * T))
            pieces.append({"x": x0 * T, "y": y * T, "w": (x - x0) * T, "h": 2 * T, "base": y + 2})
    for sheet, sx, sy, w, h, x, y, _ in FURN:
        piece = SHEETS[sheet].crop((sx * T, sy * T, (sx + w) * T, (sy + h) * T))
        px, py = round(x * T), round(y * T)
        out.alpha_composite(piece, (px, py))
        pieces.append({"x": px, "y": py, "w": w * T, "h": h * T, "base": round(y + h, 2)})
    out.save(os.path.join(OUT_ASSETS, "maps", "school-front.png"))
    return pieces


# 임무 물건·사물함만 따로 잘라 한 장에 가로로 이어 붙임(화면이 이 그림에 빛 테두리를 그림)
def build_task_objects():
    pieces = []
    for t in TASKS + LOCKERS:
        furn = [f for f in FURN if any(abs(f[5] - ox) < 1e-6 and abs(f[6] - oy) < 1e-6 for ox, oy in t["obj"])]
        assert len(furn) == len(t["obj"]), f"물건을 못 찾음: {t}"
        x0 = min(round(f[5] * T) for f in furn)
        y0 = min(round(f[6] * T) for f in furn)
        x1 = max(round(f[5] * T) + f[3] * T for f in furn)
        y1 = max(round(f[6] * T) + f[4] * T for f in furn)
        im = Image.new("RGBA", (x1 - x0, y1 - y0))
        for sheet, sx, sy, w, h, x, y, _ in furn:
            im.alpha_composite(SHEETS[sheet].crop((sx * T, sy * T, (sx + w) * T, (sy + h) * T)), (round(x * T) - x0, round(y * T) - y0))
        # 빈 가장자리 잘라냄
        bb = im.getbbox()
        pieces.append((im.crop(bb), x0 + bb[0], y0 + bb[1]))
    sheet = Image.new("RGBA", (sum(p[0].width for p in pieces), max(p[0].height for p in pieces)))
    sx = 0
    out = []
    for im, x, y in pieces:
        sheet.paste(im, (sx, 0))
        out.append({"x": x, "y": y, "w": im.width, "h": im.height, "sx": sx})
        sx += im.width
    sheet.save(os.path.join(OUT_ASSETS, "maps", "school-objects.png"))
    return out


# ── 캐릭터 ────────────────────────────────────────────────────────────────
# 서 있기(2번째 줄)·걷기(3번째 줄)만 잘라서 부위별로 세로로 쌓음. 한 묶음 = 24칸 × 2줄(32×64).
# 목록 순서 = 외형 번호(서버 looks.ts의 LOOK_LIMITS와 개수가 같아야 함)
BODIES = ["02", "03", "01", "04"]
HAIRS = [("01", "01"), ("01", "03"), ("05", "02"), ("07", "04"), ("10", "01"), ("13", "05"),
         ("15", "02"), ("17", "03"), ("21", "05"), ("21", "01"), ("26", "02"), ("28", "01")]
OUTFITS = [("01", "01"), ("02", "01"), ("05", "03"), ("08", "01"), ("10", "02"), ("13", "04"),
           ("16", "02"), ("19", "01"), ("24", "03"), ("31", "05")]


def strip(path):
    sheet = img(path)
    return sheet.crop((0, 64, 24 * 32, 64 + 128))


def build_chars():
    os.makedirs(os.path.join(OUT_ASSETS, "chars"), exist_ok=True)
    eyes = img(os.path.join(CHARS, "Eyes", "32x32", "Eyes_32x32_01.png")).crop((0, 64, 24 * 32, 192))
    out = Image.new("RGBA", (768, 128 * len(BODIES)))
    for i, b in enumerate(BODIES):
        s = strip(os.path.join(CHARS, "Bodies", "32x32", f"Body_32x32_{b}.png"))
        s.alpha_composite(eyes)
        out.paste(s, (0, i * 128))
    out.save(os.path.join(OUT_ASSETS, "chars", "body.png"))
    for name, folder, prefix, items in [("hair", "Hairstyles", "Hairstyle", HAIRS), ("outfit", "Outfits", "Outfit", OUTFITS)]:
        out = Image.new("RGBA", (768, 128 * len(items)))
        for i, (n, v) in enumerate(items):
            out.paste(strip(os.path.join(CHARS, folder, "32x32", f"{prefix}_{n}_32x32_{v}.png")), (0, i * 128))
        out.save(os.path.join(OUT_ASSETS, "chars", f"{name}.png"))


def main():
    os.makedirs(os.path.join(OUT_ASSETS, "maps"), exist_ok=True)
    pic, solid = build_map()
    pic.save(os.path.join(OUT_ASSETS, "maps", "school.png"))
    objs = build_task_objects()
    front = build_front()
    tasks = [{"x": t["x"], "y": t["y"], "name": t["name"], "obj": o} for t, o in zip(TASKS, objs)]
    lockers = [{"x": l["x"], "y": l["y"], "obj": o} for l, o in zip(LOCKERS, objs[len(TASKS):])]
    data = {
        "id": "school",
        "name": "밤의 학교",
        "w": W,
        "h": H,
        "solid": solid,
        "sheepSpawns": SHEEP_SPAWNS,
        "wolfSpawn": WOLF_SPAWN,
        "tasks": tasks,
        "lockers": lockers,
        "front": front,
    }
    # 팬보드(다른 주소)에서 맵 정보를 fetch로 읽을 수 있게 — Cloudflare 정적 파일 머리말 설정
    with open(os.path.join(OUT_ASSETS, "_headers"), "w", encoding="utf-8") as f:
        f.write("/*\n  Access-Control-Allow-Origin: *\n")
    # 서버(src/maps)와 화면(assets/maps — 화면이 받아감)이 같은 맵 정보를 씀
    for path in (OUT_MAP_JSON, os.path.join(OUT_ASSETS, "maps", "school.json")):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
    build_chars()
    print(f"맵 {W}×{H}, 임무 {len(TASKS)}개, 사물함 {len(LOCKERS)}개, 외형 몸{len(BODIES)}·머리{len(HAIRS)}·옷{len(OUTFITS)}")


if __name__ == "__main__":
    main()
