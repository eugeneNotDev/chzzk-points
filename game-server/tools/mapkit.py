"""늑대와 양떼 맵 도구 — 방·문·가구를 글로 적으면 맵 그림·가림 그림·임무 물건 그림·맵 정보(json)를 만듦.

맵 하나 = tools/maps/<id>.py 의 build(kit) 함수. 공통 뼈대(쪼갠 구조):
  위 방(y2~8) / 벽 9~10 / 큰 복도(11~14) / 벽 15~16 / 가운데 방(17~23) / 벽 24~25 / 아래 방(26~31)
  세로 복도 두 줄(x21~22, x43~44)이 큰 복도에서 맨 아래까지 내려감.
가로벽은 2칸 두께(앞면이 보이게), 세로벽은 1칸. 벽은 윗칸까지 다 막힘(기둥과 높이가 같아야 벽을 따라 걸을 때 안 걸림).

가구 놓기: put(시트, 픽셀 박스, 왼쪽 칸 x, 맨 아래 칸 y, 막히는 줄 수)
  - 막히는 물건은 그림 둘레의 투명한 여백을 잘라 내고 아랫변을 칸 y의 아랫변에 맞춰 놓음.
  - 이동은 칸이 아니라 그림이 실제로 차지하는 네모(rects)로 막음 — 보이는 대로 막히고 보이는 대로 지나감.
  - 막히는 줄 수 0이면 벽 장식·바닥 깔개(안 막힘).
check()가 문 앞 막힘, 그림이 문을 가림, 투명한데 막힌 칸, 못 가는 곳, 한 칸 막다른 틈을 잡아냄.
"""
import math
import os

from PIL import Image

T = 32
THEME_FILES = {
    "H": "19_Hospital_32x32.png", "J": "18_Jail_32x32.png", "W": "11_Halloween_32x32.png",
    "K": "12_Kitchen_32x32.png", "LV": "2_LivingRoom_32x32.png", "G": "1_Generic_32x32.png",
    "BA": "3_Bathroom_32x32.png", "GY": "8_Gym_32x32.png", "MU": "6_Music_and_sport_32x32.png",
    "CL": "5_Classroom_and_library_32x32.png", "XM": "15_Christmas_32x32.png", "AR": "7_Art_32x32.png",
}
CAP = (52, 48, 70, 255)
CAP_EDGE = (28, 26, 38, 255)


def tb(sx, sy, w, h):
    """칸 단위 시트 좌표 → 픽셀 박스"""
    return (round(sx * T), round(sy * T), round((sx + w) * T), round((sy + h) * T))


class Kit:
    def __init__(self, src, map_id, name, W=64, H=34):
        interiors = os.path.join(src, "1_Interiors", "32x32")
        builder = os.path.join(interiors, "Room_Bulder_subfiles_32x32")
        self.themes = os.path.join(interiors, "Theme_Sorter_32x32")
        self.FLOORS = Image.open(os.path.join(builder, "Room_Builder_Floors_32x32.png")).convert("RGBA")
        self.WALLS = Image.open(os.path.join(builder, "Room_Builder_Walls_32x32.png")).convert("RGBA")
        self.sheets = {}
        self.id, self.name, self.W, self.H = map_id, name, W, H
        self.g = [["#"] * W for _ in range(H)]
        self.furn = []  # dict: sheet, box, px, py, fy, solid, tiles
        self.tasks, self.hides, self.doors, self.overlays = [], [], [], []
        self.floor_style, self.wall_style = {}, {}
        self.spawns, self.wolf = [], None

    def sheet(self, key):
        if key not in self.sheets:
            self.sheets[key] = Image.open(os.path.join(self.themes, THEME_FILES[key])).convert("RGBA")
        return self.sheets[key]

    # ── 구조 ──
    def room(self, x0, y0, x1, y1, c, label=None):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.g[y][x] = c

    def skeleton(self, hall="h"):
        self.room(1, 11, 62, 14, hall)
        for vx in (21, 43):
            self.room(vx, 15, vx + 1, 31, hall)

    def hdoor(self, x, ywall, c):
        """가로벽(ywall, ywall+1)을 두 칸 폭으로 뚫고 문은 아랫줄"""
        for y in (ywall, ywall + 1):
            self.g[y][x] = self.g[y][x + 1] = c
        self.doors.append([[x, ywall + 1], [x + 1, ywall + 1]])

    def vdoor(self, xwall, y, c):
        self.g[y][xwall] = self.g[y + 1][xwall] = c
        self.doors.append([[xwall, y], [xwall, y + 1]])

    def pillar(self, x, y):
        self.g[y][x] = "#"

    # ── 가구 ──
    def put(self, sheet, box, tx, fy, solid=1, dx=0, foot=20):
        """foot: 발치로 볼 높이(px) — 다리가 가늘거나 짧은 물건(커튼 등)은 크게 줌"""
        x0, y0, x1, y1 = box
        if solid:  # 투명한 여백 잘라 내기(그림이 떠 보이거나 빈 곳이 막히지 않게)
            bb = self.sheet(sheet).crop(box).getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
            x0, y0, x1, y1 = x0 + bb[0], y0 + bb[1], x0 + bb[2], y0 + bb[3]
            box = (x0, y0, x1, y1)
        w, h = x1 - x0, y1 - y0
        tw = max(1, math.ceil(w / T - 0.16))
        px = round(tx * T + (tw * T - w) / 2 + dx)
        py = round((fy + 1) * T - h)
        if solid:  # 벽 밖으로 삐져나가지 않게 방 안으로 밀어 넣음
            cx = int(tx)
            if self.floor_at(cx, int(fy)):
                lo = hi = cx
                while self.floor_at(lo - 1, int(fy)):
                    lo -= 1
                while self.floor_at(hi + 1, int(fy)):
                    hi += 1
                if w <= (hi + 1 - lo) * T:
                    px = min(max(px, lo * T), (hi + 1) * T - w)
        f = {"sheet": sheet, "box": box, "px": px, "py": py, "w": w, "h": h, "fy": int(fy), "solid": solid, "foot": foot}
        self.furn.append(f)
        return f

    def hide(self, sheet, box, tx, fy, foot=20):
        f = self.put(sheet, box, tx, fy, 1, foot=foot)
        self.hides.append(f)
        return f

    def task(self, x, y, name, obj=None):
        self.tasks.append({"x": x, "y": y, "name": name, "obj": obj})

    def rect(self, f):
        """가구가 실제로 막는 네모(칸 단위) — 아래쪽 solid 줄 높이 안에서, 발치(맨 아래 20px)에 그림이 있는 폭"""
        if f["solid"] <= 0:
            return None
        if "_rect" in f:
            return f["_rect"]
        a = self.piece(f).getchannel("A").load()
        w, h = f["w"], f["h"]
        foot = min(f["foot"], h)
        cols = [x for x in range(w) if sum(a[x, y] > 40 for y in range(h - foot, h)) >= foot * 0.3]
        xs = (min(cols), max(cols) + 1) if cols else (0, w)
        top = max(0, h - f["solid"] * T)
        inset = 3 if xs[1] - xs[0] > 16 else 1
        f["_rect"] = [round(v / T, 3) for v in (f["px"] + xs[0] + inset, f["py"] + top + 2, f["px"] + xs[1] - inset, f["py"] + h)]
        return f["_rect"]

    def solid_tiles(self, f):
        """가구가 3분의 1 넘게 차지하는 칸(시야·임무 자리·숨는 곳에서 나올 자리를 정할 때만 씀)"""
        q = self.rect(f)
        if not q:
            return []
        out = []
        for y in range(int(q[1]), math.ceil(q[3])):
            for x in range(int(q[0]), math.ceil(q[2])):
                area = (min(q[2], x + 1) - max(q[0], x)) * (min(q[3], y + 1) - max(q[1], y))
                if area >= 0.33:
                    out.append((x, y))
        return out or [(int((q[0] + q[2]) / 2), f["fy"])]

    # ── 칸 판정 ──
    def is_wall(self, x, y):
        return x < 0 or y < 0 or x >= self.W or y >= self.H or self.g[y][x] == "#"

    def floor_at(self, x, y):
        if 0 <= x < self.W and 0 <= y < self.H and self.g[y][x] != "#":
            return self.g[y][x]
        return None

    def solid_grid(self):
        s = [["#" if self.is_wall(x, y) else "." for x in range(self.W)] for y in range(self.H)]
        for f in self.furn:
            for x, y in self.solid_tiles(f):
                if 0 <= x < self.W and 0 <= y < self.H:
                    s[y][x] = "#"
        return s

    # ── 그리기 ──
    def floor_tile(self, c, x, y):
        col, row = self.floor_style[c]
        bx, by = [0, 128, 256, 384][col], 64 + 64 * row
        return self.FLOORS.crop((bx + (x % 3) * T, by + (y % 2) * T, bx + (x % 3) * T + T, by + (y % 2) * T + T))

    def wall_face(self, c, half):
        col, row = self.wall_style[c]
        bx, by = [0, 352, 704][col] + 32, 64 * row
        return self.WALLS.crop((bx, by + half * T, bx + T, by + half * T + T))

    def piece(self, f):
        return self.sheet(f["sheet"]).crop(f["box"])

    def build_map(self):
        out = Image.new("RGBA", (self.W * T, self.H * T), (0, 0, 0, 255))
        for y in range(self.H):
            for x in range(self.W):
                f = self.floor_at(x, y)
                if f:
                    out.paste(self.floor_tile(f, x, y), (x * T, y * T))
                    continue
                below = self.floor_at(x, y + 1)
                below2 = self.floor_at(x, y + 2) if self.is_wall(x, y + 1) else None
                if below:
                    out.paste(self.wall_face(below, 1), (x * T, y * T))
                elif below2:
                    out.paste(self.wall_face(below2, 0), (x * T, y * T))
                else:
                    tile = Image.new("RGBA", (T, T), CAP)
                    px = tile.load()
                    for i in range(T):
                        for j in range(3):
                            if not self.is_wall(x - 1, y) or self.floor_at(x - 1, y + 1):
                                px[j, i] = CAP_EDGE
                            if not self.is_wall(x + 1, y) or self.floor_at(x + 1, y + 1):
                                px[T - 1 - j, i] = CAP_EDGE
                            if not self.is_wall(x, y - 1):
                                px[i, j] = CAP_EDGE
                    out.paste(tile, (x * T, y * T))
        for im, x, y in self.overlays:
            out.alpha_composite(im, (x, y))
        for f in self.furn:
            out.alpha_composite(self.piece(f), (f["px"], f["py"]))
        return out

    def build_front(self):
        """캐릭터 앞에 그려질 수 있는 것(가구)만 모은 투명 그림 + 조각 목록(base 아래로 선 캐릭터만 앞에 그려짐)"""
        out = Image.new("RGBA", (self.W * T, self.H * T))
        pieces = []
        for f in self.furn:
            out.alpha_composite(self.piece(f), (f["px"], f["py"]))
            pieces.append({"x": f["px"], "y": f["py"], "w": f["w"], "h": f["h"], "base": f["fy"] + 1})
        return out, pieces

    def nearest_furn(self, x, y, maxd=2.6):
        best, bd = None, maxd
        cx, cy = (x + 0.5) * T, (y + 0.5) * T
        for f in self.furn:
            dx = max(f["px"] - cx, 0, cx - (f["px"] + f["w"]))
            dy = max(f["py"] - cy, 0, cy - (f["py"] + f["h"]))
            d = math.hypot(dx, dy) / T
            if d < bd:
                best, bd = f, d
        return best

    def task_box(self, t):
        """임무 물건이 막는 칸 묶음(가로세로 네모) — 물건 바로 옆 어느 쪽에 서도 임무를 할 수 있게
        서버·화면이 이 네모까지의 거리로 판정함. 벽에 붙은 그림(막는 칸 없음)은 앞 칸 한 점만 씀."""
        f = t["obj"] or self.nearest_furn(t["x"], t["y"])
        tiles = self.solid_tiles(f) if f else []
        if not tiles:
            return {}
        xs = [x for x, _ in tiles]
        ys = [y for _, y in tiles]
        return {"box": [min(xs), min(ys), max(xs) + 1, max(ys) + 1]}

    def build_objects(self):
        """임무 물건·숨는 곳만 잘라 한 장에 가로로 이어 붙임(화면이 이 그림에 빛 테두리를 그림)"""
        objs = []
        for t in self.tasks:
            f = t["obj"] or self.nearest_furn(t["x"], t["y"])
            assert f is not None, f"임무 물건을 못 찾음: {t['name']}"
            objs.append(f)
        objs += self.hides
        pieces = []
        for f in objs:
            im = self.piece(f)
            bb = im.getbbox()
            pieces.append((im.crop(bb), f["px"] + bb[0], f["py"] + bb[1]))
        sheet = Image.new("RGBA", (sum(p[0].width for p in pieces), max(p[0].height for p in pieces)))
        sx, out = 0, []
        for im, x, y in pieces:
            sheet.paste(im, (sx, 0))
            out.append({"x": x, "y": y, "w": im.width, "h": im.height, "sx": sx})
            sx += im.width
        return sheet, out

    def locker_tile(self, f, solid):
        """숨는 곳 칸: 막힌 칸 중 앞(아래)이 빈 칸인 것, 가운데에 가까운 것"""
        tiles = [t for t in self.solid_tiles(f) if t[1] == f["fy"]]
        cx = (f["px"] + f["w"] / 2) / T
        tiles.sort(key=lambda t: (solid[t[1] + 1][t[0]] == "#", abs(t[0] + 0.5 - cx)))
        return tiles[0]

    # ── 걸어 보기 ──
    def blocked(self, x, y, r=0.3):
        for ty in range(math.floor(y - r), math.floor(y + r) + 1):
            for tx in range(math.floor(x - r), math.floor(x + r) + 1):
                if self.is_wall(tx, ty):
                    return True
        return any(x + r > q[0] and x - r < q[2] and y + r > q[1] and y - r < q[3] for q in self.rects_near(x, y))

    def rects(self):
        return [q for q in (self.rect(f) for f in self.furn) if q]

    def rects_near(self, x, y):
        if not hasattr(self, "_near"):
            self._near = {}
            for q in self.rects():
                for ty in range(int(q[1]) - 1, int(q[3]) + 2):
                    for tx in range(int(q[0]) - 1, int(q[2]) + 2):
                        self._near.setdefault((tx, ty), []).append(q)
        return self._near.get((int(x), int(y)), [])

    def walk(self, start=None, within=None):
        s = start or (self.spawns[0][0] * 10 + 5, self.spawns[0][1] * 10 + 5)
        seen, stack = {s}, [s]
        while stack:
            a, b = stack.pop()
            for n in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                if n in seen or (within and not within(n[0] / 10, n[1] / 10)) or self.blocked(n[0] / 10, n[1] / 10, 0.295):
                    continue
                seen.add(n)
                stack.append(n)
        return seen

    def tight_gaps(self, near):
        """물건끼리·물건과 옆 벽 사이의 어정쩡한 틈 — 틈의 양쪽이 다 걸을 수 있는 곳일 때만(벽에 붙은 물건 사이는 지나갈 일이 없음)"""
        open_v = lambda x0, x1, y0, y1: near((x0 + x1) / 2, y0 - 0.4, 0.3) and near((x0 + x1) / 2, y1 + 0.4, 0.3)
        open_h = lambda x0, x1, y0, y1: near(x0 - 0.4, (y0 + y1) / 2, 0.3) and near(x1 + 0.4, (y0 + y1) / 2, 0.3)
        out, rs = [], self.rects()
        for i, q in enumerate(rs):
            for p in rs[i + 1:]:
                oy, ox = min(q[3], p[3]) - max(q[1], p[1]), min(q[2], p[2]) - max(q[0], p[0])
                if oy > 0.3:
                    g = max(p[0] - q[2], q[0] - p[2])
                    through = 0.34 < g < 0.7 and open_v(min(q[2], p[2]), max(q[0], p[0]), max(q[1], p[1]), min(q[3], p[3]))
                elif ox > 0.3:
                    g = max(p[1] - q[3], q[1] - p[3])
                    through = 0.34 < g < 0.7 and open_h(max(q[0], p[0]), min(q[2], p[2]), min(q[3], p[3]), max(q[1], p[1]))
                else:
                    continue
                if through:
                    out.append((tuple(q), tuple(p), g))
            y = int((q[1] + q[3]) / 2)
            left, right = int(q[0]), int(q[2])
            while not self.is_wall(left, y):
                left -= 1
            while not self.is_wall(right, y):
                right += 1
            for g, side, a, b in ((q[0] - left - 1, "왼쪽 벽", left + 1, q[0]), (right - q[2], "오른쪽 벽", q[2], right)):
                if 0.34 < g < 0.7 and open_v(a, b, q[1], q[3]):
                    out.append((tuple(q), side, g))
        return out

    def split_rooms(self, seen):
        """방마다 방 안에서만 걸었을 때 한 덩어리인지"""
        out, done = [], set()
        for y in range(self.H):
            for x in range(self.W):
                if not self.floor_at(x, y) or (x, y) in done:
                    continue
                c, comp, st = self.g[y][x], set(), [(x, y)]
                while st:
                    a, b = st.pop()
                    if (a, b) in comp or self.floor_at(a, b) != c:
                        continue
                    comp.add((a, b))
                    st += [(a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)]
                done |= comp
                pts = {p for p in seen if (p[0] // 10, p[1] // 10) in comp}
                if not pts:
                    continue
                part = self.walk(next(iter(pts)), lambda u, v: (int(u), int(v)) in comp)
                if len(part) < len(pts) * 0.97:
                    other = next(iter(pts - part))
                    out.append(f"방이 가구로 끊김: {(x, y)} 방 안에서 {next(iter(part))} ↮ {other}")
        return out

    # ── 검사 ──
    def check(self, quiet=False):
        solid = self.solid_grid()
        bad = []
        door_tiles = set(tuple(t) for d in self.doors for t in d)
        for d in self.doors:
            (ax, ay), (bx, by) = d
            if ay == by:
                sides = [(ax, ay - 2), (bx, by - 2), (ax, ay + 1), (bx, by + 1)]
                look = sides + [(ax, ay - 1), (bx, by - 1), (ax, ay), (bx, by)]
            else:
                sides = [(ax - 1, ay), (ax - 1, by), (ax + 1, ay), (ax + 1, by)]
                look = sides + [(ax, ay), (ax, by)]
            for sx, sy in sides:
                if solid[sy][sx] == "#":
                    bad.append(f"문 앞 막힘 {d} → ({sx},{sy})")
            for f in self.furn:
                for tx_, ty_ in look:
                    ox = min(f["px"] + f["w"], (tx_ + 1) * T) - max(f["px"], tx_ * T)
                    oy = min(f["py"] + f["h"], (ty_ + 1) * T) - max(f["py"], ty_ * T)
                    if ox > 6 and oy > 6:
                        bad.append(f"그림이 문을 가림 {d} ← {f['sheet']}{f['box']}")
                        break
        for t in self.tasks:
            if solid[t["y"]][t["x"]] == "#":
                bad.append(f"임무 칸 막힘 {t['name']}")
        for s in self.spawns + [self.wolf]:
            if solid[s[1]][s[0]] == "#":
                bad.append(f"시작 칸 막힘 {s}")
        # 실제 캐릭터 크기(반지름 0.3칸)로 0.1칸씩 걸어 보며 갈 수 있는 곳을 다 찾음(문 열림 기준)
        seen = self.walk()
        near = lambda x, y, r: any((a, b) in seen for a in range(round((x - r) * 10), round((x + r) * 10) + 1) for b in range(round((y - r) * 10), round((y + r) * 10) + 1))
        for t in self.tasks:
            if not near(t["x"] + 0.5, t["y"] + 0.5, 0.3):
                bad.append(f"못 가는 임무 {t['name']}")
        for s in self.spawns + [self.wolf]:
            if (s[0] * 10 + 5, s[1] * 10 + 5) not in seen:
                bad.append(f"못 가는 시작 칸 {s}")
        for f in self.hides:
            lx, ly = self.locker_tile(f, solid)
            if not any(near(lx + 0.5 + ox * 1.1, ly + 0.5 + oy * 1.1, 0.35) for ox, oy in ((0, 1), (0, -1), (1, 0), (-1, 0))):
                bad.append(f"숨는 곳 앞에 설 데가 없음 ({lx},{ly})")
        lost = [(x, y) for y in range(self.H) for x in range(self.W) if solid[y][x] == "." and not near(x + 0.5, y + 0.5, 0.45)]
        if lost:
            bad.append(f"갇힌 바닥 {len(lost)}칸 예: {lost[:8]}")
        # 눈에는 틈이 보이는데 못 지나가는 곳: 물건과 물건·벽 사이가 0.3~0.7칸
        for a, b, g in self.tight_gaps(near):
            bad.append(f"어정쩡한 틈 {g:.2f}칸 {a} ↔ {b}")
        for f in self.furn:
            if f["solid"] and (self.is_wall(int((f["px"] + 5) / T), f["fy"]) or self.is_wall(int((f["px"] + f["w"] - 5) / T), f["fy"])):
                bad.append(f"벽 밖으로 삐져나감 {f['sheet']}{f['box']} 칸 {f['px'] / T:.1f},{f['fy']}")
        # 방 안이 가구로 끊겨 멀리 돌아가야 하는 곳
        for d in self.split_rooms(seen):
            bad.append(d)
        if not quiet:
            for b in bad:
                print("  !", b)
            print(f"  [{self.id}] 검사:", "OK" if not bad else f"{len(bad)}건")
        return bad

    # ── 내보내기 ──
    def export(self, out_assets, out_json_dir, door_sheet):
        solid = self.solid_grid()
        bad = self.check()
        assert not bad, f"{self.id} 맵 검사 실패"
        maps_dir = os.path.join(out_assets, "maps")
        self.build_map().save(os.path.join(maps_dir, f"{self.id}.png"))
        front, front_pieces = self.build_front()
        front.save(os.path.join(maps_dir, f"{self.id}-front.png"))
        objs_img, objs = self.build_objects()
        objs_img.save(os.path.join(maps_dir, f"{self.id}-objects.png"))
        door_sheet.crop((0, 0, 8 * 64, 64)).save(os.path.join(maps_dir, f"{self.id}-door-h.png"))
        door_sheet.crop((0, 4, 4, 62)).resize((4, 2 * T), Image.NEAREST).save(os.path.join(maps_dir, f"{self.id}-door-v.png"))
        nt = len(self.tasks)
        lockers = []
        for f, o in zip(self.hides, objs[nt:]):
            lx, ly = self.locker_tile(f, solid)
            lockers.append({"x": lx, "y": ly, "obj": o})
        data = {
            "id": self.id,
            "name": self.name,
            "w": self.W,
            "h": self.H,
            "solid": ["".join(r) for r in solid],
            "walls": ["".join("#" if self.is_wall(x, y) else "." for x in range(self.W)) for y in range(self.H)],
            "rects": self.rects(),
            "sheepSpawns": self.spawns,
            "wolfSpawn": self.wolf,
            "tasks": [{"x": t["x"], "y": t["y"], "name": t["name"], "obj": o, **self.task_box(t)} for t, o in zip(self.tasks, objs[:nt])],
            "lockers": lockers,
            "boards": [{"tiles": d} for d in self.doors],
            "front": front_pieces,
        }
        import json
        for path in (os.path.join(out_json_dir, f"{self.id}.json"), os.path.join(maps_dir, f"{self.id}.json")):
            with open(path, "w", encoding="utf-8") as fp:
                json.dump(data, fp, ensure_ascii=False)
        print(f"  [{self.id}] {self.name}: 임무 {nt}, 숨는 곳 {len(lockers)}, 문 {len(self.doors)}")
        return data
