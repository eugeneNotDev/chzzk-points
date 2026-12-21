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

INTERIORS = os.path.join(SRC, "1_Interiors", "32x32")
BUILDER = os.path.join(INTERIORS, "Room_Bulder_subfiles_32x32")
THEMES = os.path.join(INTERIORS, "Theme_Sorter_32x32")
DOORS = os.path.join(SRC, "3_Animated_objects", "32x32", "spritesheets")
CHARS = os.path.join(SRC, "2_Characters", "Character_Generator")


def img(path):
    return Image.open(path).convert("RGBA")


FLOORS = img(os.path.join(BUILDER, "Room_Builder_Floors_32x32.png"))
WALLS = img(os.path.join(BUILDER, "Room_Builder_Walls_32x32.png"))
SHEETS = {
    "class": img(os.path.join(THEMES, "5_Classroom_and_library_32x32.png")),
    "xmas": img(os.path.join(THEMES, "15_Christmas_32x32.png")),
    "music": img(os.path.join(THEMES, "6_Music_and_sport_32x32.png")),
    "kitchen": img(os.path.join(THEMES, "12_Kitchen_32x32.png")),
    "basement": img(os.path.join(THEMES, "14_Basement_32x32.png")),
}

# ── 맵 설계 ───────────────────────────────────────────────────────────────
# 글자 하나가 한 칸. '#' 벽, 나머지는 바닥 종류.
#  a 교실 / h 복도 / l 도서실 / x 크리스마스 홀 / t 교무실
# 가로벽은 2칸 두께(앞면이 보이게), 세로벽은 1칸.
MAP = """
################################################################
################################################################
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#mmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#mmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#mmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllllmmmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaaaaaaaaaaaaaaaa#llllllllllllllllmmmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaaaaaaaaaaaaaaaa#llllllllllllllll#mmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaa#aaaaaaaaaaaaalllllllllllllllll#mmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaa#aaaaaaaaaaaaalllllllllllllllll#mmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#mmmmmmmmmmmmmmmmm#
#aaaaaaaaaaaaa#aaaaaaaaaaaaa#llllllllllllllll#mmmmmmmmmmmmmmmmm#
######hh############hh###############hh##############hh#########
######hh############hh###############hh##############hh#########
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#
##########hh##################hh#########hh############hh#######
##########hh##################hh#########hh############hh#######
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaaattttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaaatttttttttkkkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxxxaaaaaaaaaaa#tttttttttkkkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxxxaaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
#xxxxxxxxxxxxxxxxxxxxxx#aaaaaaaaaaa#ttttttttt#kkkkkkkkkkkkkkkkk#
################################################################
################################################################
""".strip().split("\n")
H = len(MAP)
W = len(MAP[0])
assert all(len(r) == W for r in MAP), "줄 길이가 다름"

# 바닥 무늬(Floors 시트: 열 x=0/128/256/384, 행 y=64+64*n, 96×64 한 묶음)
FLOOR_STYLE = {"a": (0, 5), "h": (1, 14), "l": (1, 6), "x": (1, 9), "t": (3, 12), "m": (2, 4), "k": (3, 13)}
# 벽 앞면 무늬(Walls 시트: 열 x=0/352/704, 행 y=64*n, 가운데 32×64 조각을 반복)
WALL_STYLE = {"a": (2, 12), "h": (2, 3), "l": (1, 7), "x": (1, 16), "t": (0, 13), "m": (2, 12), "k": (0, 13)}

# 가구: (시트, 시트의 칸 x, y, 너비, 높이, 맵 칸 x, y, 막히는 줄 수(아래에서부터, 0이면 안 막힘))
FURN = []


def put(sheet, sx, sy, w, h, x, y, solid_rows=None):
    FURN.append((sheet, sx, sy, w, h, x, y, h if solid_rows is None else solid_rows))


# 교실 A (x1~13, y2~11) — 칠판은 위쪽 벽면에 걸고, 교탁, 책상 두 줄
put("class", 13, 5, 2, 2, 6, 0, 0)  # 칠판(벽)
put("class", 5, 1, 2, 2, 6, 3, 1)  # 교탁
for cx in (2, 4, 6, 8, 10, 12):
    put("class", 2, 1, 1, 2, cx, 6, 1)  # 책상(아랫칸만 막힘 — 윗칸은 책상 뒤로 지나감)
    put("class", 2, 1, 1, 2, cx, 9, 1)
# 교실 B (x15~27) — 이젤 칠판, 지구본, 책상
put("class", 10, 5, 2, 2, 20, 2, 1)  # 이젤 칠판
put("class", 13, 1, 1, 2, 26, 2, 1)  # 지구본
for cx in (16, 18, 22, 24):
    put("class", 2, 1, 1, 2, cx, 6, 1)
    put("class", 2, 1, 1, 2, cx, 9, 1)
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
put("xmas", 1, 0, 2, 3, 11, 24, 2)  # 트리
put("xmas", 0, 6, 3, 3, 10.5, 23.2, 0)  # 트리 전구·별(겹쳐 그림, 칸 사이에 맞춤)
put("xmas", 3, 3, 3, 3, 14, 25, 2)  # 선물 더미
put("xmas", 0, 3, 1, 1, 9, 26)
put("xmas", 2, 3, 1, 1, 8, 25)
put("xmas", 14, 4, 2, 2, 4, 19, 0)  # 벽난로(벽)
put("xmas", 10, 4, 1, 2, 2, 21, 1)  # 호두까기
put("xmas", 10, 4, 1, 2, 7, 21, 1)
put("xmas", 14, 7, 1, 1, 20, 21)  # 작은 트리
put("xmas", 14, 7, 1, 1, 2, 30)
put("xmas", 11, 1, 1, 1, 16, 19, 0)  # 리스(벽)
# 교실 C (x24~34)
put("class", 13, 5, 2, 2, 28, 19, 0)  # 칠판(벽)
for cx in (25, 27, 29, 31, 33):
    put("class", 2, 1, 1, 2, cx, 24, 1)
    put("class", 2, 1, 1, 2, cx, 28, 1)
# 교무실 (x36~44)
put("class", 8, 3, 2, 2, 38, 22, 1)  # 책상
put("class", 8, 5, 2, 2, 41, 25, 1)
put("class", 12, 5, 1, 2, 43, 21)  # 캐비닛(숨는 곳)
put("class", 14, 1, 1, 2, 37, 28, 1)  # 지구본

# 복도 게시판(벽, 임무용)
put("class", 0, 6, 2, 1, 8.5, 12.6, 0)

# 별관(동쪽, 2026-12 맵 넓힘) — 음악실 (x46~62, y2~11)
put("music", 0, 1, 2, 3, 47, 1, 1)  # 업라이트 피아노(벽에 붙임)
put("music", 0, 1, 2, 3, 50, 1, 1)
put("music", 0, 18, 3, 2, 56, 2, 1)  # 드럼 세트
put("music", 0, 12, 2, 3, 50, 6, 2)  # 그랜드 피아노
put("music", 0, 12, 2, 3, 57, 7, 2)
# 급식실 (x46~62, y21~31) — 위쪽 벽에 조리대·냉장고, 가운데 긴 식탁
put("kitchen", 8, 11, 1, 2, 47, 20, 1)  # 화구
put("kitchen", 9, 11, 1, 2, 48, 20, 1)
put("kitchen", 9, 23.5, 1, 2, 60, 20, 1)  # 냉장고
put("kitchen", 10, 23.5, 1, 2, 61, 20, 1)
for ty in (24, 27, 30):
    for tx in (48, 53, 58):
        put("kitchen", 12.5, 17.25, 3, 1, tx, ty, 1)  # 긴 식탁

# 숨는 사물함 = 복도 사물함 + 교무실 캐비닛 + 방 안 사물함 (막히는 칸 기준)
# 방 안에도 군데군데 — (그림 왼쪽 위 칸 x, y): 벽에 붙여 세움, 막히는 칸은 아래 한 줄
ROOM_LOCKERS = [(12, 1), (16, 1), (29, 1), (13, 20), (32, 20), (61, 1), (52, 20)]
for rx, ry in ROOM_LOCKERS:
    put("class", 12, 5, 1, 2, rx, ry, 1)
LOCKERS = (
    [{"x": lx, "y": 14, "obj": [(lx, 13)]} for lx in LOCKER_XS]
    + [{"x": 43, "y": 22, "obj": [(43, 21)]}]
    + [{"x": rx, "y": ry + 1, "obj": [(rx, ry)]} for rx, ry in ROOM_LOCKERS]
)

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
    {"x": 48, "y": 4, "name": "피아노 조율하기", "obj": [(47, 1)]},
    {"x": 57, "y": 4, "name": "드럼 세팅", "obj": [(56, 2)]},
    {"x": 52, "y": 7, "name": "악보 넘기기", "obj": [(50, 6)]},
    {"x": 48, "y": 22, "name": "배식 준비", "obj": [(47, 20), (48, 20)]},
    {"x": 60, "y": 22, "name": "냉장고 정리", "obj": [(60, 20)]},
]
SHEEP_SPAWNS = [[x, y] for y in (15, 16, 17) for x in (4, 8, 14, 20, 26, 32, 44, 50, 58)]

# 문 — 출입구(두 칸)마다 하나. 네루가 여닫고, 닫히면 아무도 못 지나감(유령 빼고). 늑대는 부숴야 지나감. 막는 칸 두 개.
BOARDS = (
    [[[x, 13], [x + 1, 13]] for x in (6, 20, 37, 53)]  # 위쪽 교실들 ↔ 복도
    + [[[x, 20], [x + 1, 20]] for x in (10, 30, 41, 55)]  # 복도 ↔ 아래쪽 방들
    + [[[14, 6], [14, 7]], [[28, 8], [28, 9]], [[45, 5], [45, 6]], [[23, 26], [23, 27]], [[35, 24], [35, 25]], [[45, 25], [45, 26]]]  # 방 사이 문
)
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
    for b in BOARDS:
        for bx, by in b:
            assert solid[by][bx] == "." and floor_at(bx, by), f"판자 칸이 바닥이 아님: {b}"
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
    sheet = img(os.path.join(LEGACY, f"{name}_32x32.png"))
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
    index = {}
    counts = {}
    for part in ("body", "eyes", "outfit", "hair", "acc"):
        out_dir = os.path.join(OUT_ASSETS, "chars", part)
        os.makedirs(out_dir, exist_ok=True)
        items = part_items(part)
        rows = (len(items) + THUMB_COLS - 1) // THUMB_COLS
        thumbs = Image.new("RGBA", (THUMB_COLS * 32, rows * 64))
        for i, (path, style, variant, name) in enumerate(items):
            s = strip(path)
            s.save(os.path.join(out_dir, f"{i}.png"))
            thumbs.paste(s.crop((18 * 32, 0, 19 * 32, 64)), ((i % THUMB_COLS) * 32, (i // THUMB_COLS) * 64))
        thumbs.save(os.path.join(OUT_ASSETS, "chars", f"{part}-thumbs.png"))
        colors = {}
        for st in sorted({t[1] for t in items}):
            group = [i for i, t in enumerate(items) if t[1] == st]
            for i, c in zip(group, style_colors([strip(items[i][0]) for i in group])):
                colors[i] = c
        index[part] = [{"s": st, "v": v, "c": colors[i], **({"n": n} if n else {})} for i, (_, st, v, n) in enumerate(items)]
        counts[part] = len(items)
    out_dir = os.path.join(OUT_ASSETS, "chars", "skin")
    os.makedirs(out_dir, exist_ok=True)
    rows = (len(SKINS) + THUMB_COLS - 1) // THUMB_COLS
    thumbs = Image.new("RGBA", (THUMB_COLS * 32, rows * 64))
    for i, (name, _) in enumerate(SKINS):
        s = skin_strip(name)
        s.save(os.path.join(out_dir, f"{i}.png"))
        thumbs.paste(s.crop((18 * 32, 0, 19 * 32, 64)), ((i % THUMB_COLS) * 32, (i // THUMB_COLS) * 64))
    thumbs.save(os.path.join(OUT_ASSETS, "chars", "skin-thumbs.png"))
    index["skin"] = [{"s": i, "v": 1, "c": "#888", "n": n} for i, (_, n) in enumerate(SKINS)]
    counts["skin"] = len(SKINS)
    with open(os.path.join(OUT_ASSETS, "chars", "index.json"), "w", encoding="utf-8") as f:
        json.dump({"cols": THUMB_COLS, "parts": index}, f, ensure_ascii=False)
    with open(os.path.join(ROOT, "src", "looks.json"), "w", encoding="utf-8") as f:
        json.dump(counts, f)
    return counts


def main():
    os.makedirs(os.path.join(OUT_ASSETS, "maps"), exist_ok=True)
    pic, solid = build_map()
    pic.save(os.path.join(OUT_ASSETS, "maps", "school.png"))
    objs = build_task_objects()
    front = build_front()
    tasks = [{"x": t["x"], "y": t["y"], "name": t["name"], "obj": o} for t, o in zip(TASKS, objs)]
    # 문 그림 — 유리 미닫이문. 가로 출입구는 시트 그대로(64×64, 0 닫힘 → 7 열림, 문짝이 양쪽 벽으로 밀려 들어감),
    # 세로 출입구는 위에서 문 옆면만 보이니까 문틀 왼쪽 띠(4px)를 두 칸 높이로 늘린 그림 한 장
    glass = img(os.path.join(DOORS, "animated_door_glass_sliding_32x32.png"))
    glass.crop((0, 0, 8 * 64, 64)).save(os.path.join(OUT_ASSETS, "maps", "school-door-h.png"))
    glass.crop((0, 4, 4, 62)).resize((4, 2 * T), Image.NEAREST).save(os.path.join(OUT_ASSETS, "maps", "school-door-v.png"))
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
        "boards": [{"tiles": b} for b in BOARDS],
        "front": front,
    }
    # 팬보드(다른 주소)에서 맵 정보를 fetch로 읽을 수 있게 — Cloudflare 정적 파일 머리말 설정
    with open(os.path.join(OUT_ASSETS, "_headers"), "w", encoding="utf-8") as f:
        f.write("/*\n  Access-Control-Allow-Origin: *\n")
    # 서버(src/maps)와 화면(assets/maps — 화면이 받아감)이 같은 맵 정보를 씀
    for path in (OUT_MAP_JSON, os.path.join(OUT_ASSETS, "maps", "school.json")):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
    counts = build_chars()
    print(f"맵 {W}×{H}, 임무 {len(TASKS)}개, 사물함 {len(LOCKERS)}개, 외형 {counts}")


if __name__ == "__main__":
    main()
