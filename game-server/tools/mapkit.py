"""늑대와 양떼 맵 도구 — 방·문·가구를 글로 적으면 맵 그림·가림 그림·임무 물건 그림·맵 정보(json)를 만듦.

맵 하나 = tools/maps/<id>.py 의 build(kit) 함수. 공통 뼈대(쪼갠 구조):
  위 방(y2~8) / 벽 9~10 / 큰 복도(11~14) / 벽 15~16 / 가운데 방(17~23) / 벽 24~25 / 아래 방(26~31)
  세로 복도 두 줄(x21~22, x43~44)이 큰 복도에서 맨 아래까지 내려감.
가로벽은 2칸 두께(앞면이 보이게), 세로벽은 1칸. 가로벽 윗칸은 지나갈 수 있음(캐릭터가 벽 뒤로 살짝 들어가 가려짐).

가구 놓기: put(시트, 픽셀 박스, 왼쪽 칸 x, 맨 아래 칸 y, 막히는 줄 수)
  - 그림의 아랫변을 칸 y의 아랫변에 맞춰 놓음. 막히는 칸 = 그림이 실제로 덮는 칸들의 아래쪽 '막히는 줄 수' 줄.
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
    def put(self, sheet, box, tx, fy, solid=1, dx=0):
        x0, y0, x1, y1 = box
        w, h = x1 - x0, y1 - y0
        tw = max(1, math.ceil(w / T - 0.05))
        px = round(tx * T + (tw * T - w) / 2 + dx)
        py = round((fy + 1) * T - h)
        f = {"sheet": sheet, "box": box, "px": px, "py": py, "w": w, "h": h, "fy": int(fy), "solid": solid}
        self.furn.append(f)
        return f

    def hide(self, sheet, box, tx, fy):
        f = self.put(sheet, box, tx, fy, 1)
        self.hides.append(f)
        return f

    def task(self, x, y, name, obj=None):
        self.tasks.append({"x": x, "y": y, "name": name, "obj": obj})

    def solid_tiles(self, f):
        """그림이 실제로 덮는 칸 중 아래쪽 solid 줄. 칸 안에 그림 픽셀이 10% 넘게 있어야 막힘
        (그림 가장자리 몇 픽셀이 옆 칸에 걸쳤다고 그 칸까지 막지 않게 — 한 칸짜리가 두 칸 먹는 일 방지)"""
        if f["solid"] <= 0:
            return []
        if "_tiles" in f:
            return f["_tiles"]
        a = self.piece(f).getchannel("A").point(lambda v: 255 if v > 40 else 0)
        out = []
        for y in range(f["fy"] - f["solid"] + 1, f["fy"] + 1):
            for x in range(f["px"] // T - 1, (f["px"] + f["w"]) // T + 2):
                box = (max(0, x * T - f["px"]), max(0, y * T - f["py"]), min(f["w"], (x + 1) * T - f["px"]), min(f["h"], (y + 1) * T - f["py"]))
                if box[2] <= box[0] or box[3] <= box[1]:
                    continue
                n = sum(a.crop(box).histogram()[255:])
                if n >= 0.10 * T * T:
                    out.append((x, y))
        # 한 줄 안에서는 왼쪽 끝~오른쪽 끝을 다 막음(식탁 의자 사이 같은 그림 틈에 끼지 않게)
        filled = []
        for y in sorted(set(t[1] for t in out)):
            xs = [t[0] for t in out if t[1] == y]
            filled += [(x, y) for x in range(min(xs), max(xs) + 1)]
        out = filled
        f["_tiles"] = out
        return out

    # ── 칸 판정 ──
    def is_wall(self, x, y):
        return x < 0 or y < 0 or x >= self.W or y >= self.H or self.g[y][x] == "#"

    def floor_at(self, x, y):
        if 0 <= x < self.W and 0 <= y < self.H and self.g[y][x] != "#":
            return self.g[y][x]
        return None

    def _back_candidate(self, x, y):
        return (0 <= x < self.W and 0 < y < self.H - 2 and self.is_wall(x, y) and self.is_wall(x, y + 1)
                and self.floor_at(x, y - 1) is not None and self.floor_at(x, y + 2) is not None)

    def wall_back(self, x, y):
        """두 칸 가로벽의 윗칸 — 지나갈 수 있음(위쪽 방에서 내려오면 벽 뒤로 한 칸 들어감)"""
        return self._back_candidate(x, y) and (self._back_candidate(x - 1, y) or self._back_candidate(x + 1, y))

    def solid_grid(self):
        s = [["#" if self.is_wall(x, y) and not self.wall_back(x, y) else "." for x in range(self.W)] for y in range(self.H)]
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
        """캐릭터 앞에 그려질 수 있는 것(벽 앞면·가구)만 모은 투명 그림 + 조각 목록(base 아래로 선 캐릭터만 앞에 그려짐)"""
        out = Image.new("RGBA", (self.W * T, self.H * T))
        pieces = []
        for y in range(self.H):
            x = 0
            while x < self.W:
                if not self.wall_back(x, y):
                    x += 1
                    continue
                x0 = x
                while x < self.W and self.wall_back(x, y):
                    x += 1
                for xx in range(x0, x):
                    below = self.floor_at(xx, y + 2)
                    out.paste(self.wall_face(below, 0), (xx * T, y * T))
                    out.paste(self.wall_face(below, 1), (xx * T, (y + 1) * T))
                pieces.append({"x": x0 * T, "y": y * T, "w": (x - x0) * T, "h": 2 * T, "base": y + 2})
        for im, x, y in self.overlays:  # 벽에 겹친 그림(쇠창살 등)도 벽 앞면과 같이 가려야 함
            out.alpha_composite(im, (x, y))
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
        # 갈 수 있는 곳(문 열림 기준) — 플레이어 시작에서 퍼져 나감
        seen = set()
        stack = [tuple(self.spawns[0])]
        while stack:
            x, y = stack.pop()
            if (x, y) in seen or not (0 <= x < self.W and 0 <= y < self.H) or solid[y][x] == "#":
                continue
            seen.add((x, y))
            stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
        for t in self.tasks:
            if (t["x"], t["y"]) not in seen:
                bad.append(f"못 가는 임무 {t['name']}")
        for s in self.spawns + [self.wolf]:
            if tuple(s) not in seen:
                bad.append(f"못 가는 시작 칸 {s}")
        for f in self.hides:
            lx, ly = self.locker_tile(f, solid)
            if not any((lx + ox, ly + oy) in seen for ox, oy in ((0, 1), (0, -1), (1, 0), (-1, 0))):
                bad.append(f"숨는 곳 앞에 설 데가 없음 ({lx},{ly})")
        lost = [(x, y) for y in range(self.H) for x in range(self.W) if solid[y][x] == "." and self.floor_at(x, y) and (x, y) not in seen]
        if lost:
            bad.append(f"갇힌 바닥 {len(lost)}칸 예: {lost[:6]}")
        # 한 칸 막다른 틈(세 방향이 막힌 빈 칸) — 끼이기 쉬움
        for (x, y) in seen:
            if (x, y) in door_tiles or self.wall_back(x, y):
                continue
            nb = [(x + ox, y + oy) for ox, oy in ((0, 1), (0, -1), (1, 0), (-1, 0))]
            n = sum(solid[b][a] == "#" for a, b in nb)
            furn_sides = sum(solid[b][a] == "#" and not (self.is_wall(a, b) and not self.wall_back(a, b)) for a, b in nb)
            if n >= 3 and furn_sides >= 2:
                bad.append(f"막다른 한 칸 ({x},{y})")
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
