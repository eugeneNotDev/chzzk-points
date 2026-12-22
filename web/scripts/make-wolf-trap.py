# 늑대와 양떼 덫 도트 그림 만들기 → src/pages/wolf/trap.png
# 맵 그림과 같은 규칙: 2픽셀이 도트 하나, 남색 외곽선, 보랏빛 회색 금속.
# 칸 순서(가로): 0 벌어짐 · 1~3 톱니를 훑는 반짝임 · 4 반쯤 닫힘 · 5 거의 닫힘 · 6 닫힘
# 줄(세로): 0 캐릭터 뒤에 그릴 부분 · 1 캐릭터 앞에 그릴 부분(앞쪽 턱)
#   python scripts/make-wolf-trap.py   (Pillow 필요)
import math, os
from PIL import Image

W, H = 34, 26  # 도트 단위 한 칸
CX, CY = 16.5, 15
O = (48, 48, 72, 255)
D = (84, 87, 112, 255)
S = (128, 132, 160, 255)
L = (178, 183, 208, 255)
HI = (240, 244, 255, 255)
RUST = (150, 82, 70, 255)
RUSTL = (196, 112, 84, 255)
R = 9.5


def blank():
    return {}


def put(c, x, y, v):
    x, y = int(round(x)), int(round(y))
    if 0 <= x < W and 0 <= y < H:
        c[(x, y)] = v


def outline(c):
    out = dict(c)
    for (x, y) in c:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            p = (x + dx, y + dy)
            if p not in c and 0 <= p[0] < W and 0 <= p[1] < H:
                out[p] = O
    return out


# 턱 하나. side -1 뒤쪽 · 1 앞쪽, th 세워진 각도(0 바닥에 누움 ~ 90 섬), glint 반짝이는 톱니 번호
def jaw(side, th, glint=-1):
    c = blank()
    s, k = math.sin(math.radians(th)), math.cos(math.radians(th))
    pt = lambda a, r=R: (CX + r * math.cos(a), CY + side * r * math.sin(a) * k * 0.52 - r * math.sin(a) * s * 0.4)
    # 띠 두 줄(윗면 밝게, 아랫면 어둡게)
    for i in range(241):
        a = math.pi * i / 240
        x, y = pt(a)
        put(c, x, y + 1, D)
    for i in range(241):
        a = math.pi * i / 240
        x, y = pt(a)
        put(c, x, y, L if math.cos(a) < 0.25 else S)
    # 톱니 — 누워 있으면 위로, 서면 안쪽 아래로
    n = 6
    for i in range(n):
        a = math.pi * (i + 0.75) / (n + 0.5)
        x, y = pt(a)
        x, y = round(x), round(y)
        hi = i == glint
        if th < 60:
            for j, v in enumerate((S, L, HI if not hi else HI)):
                put(c, x, y - 1 - j, HI if hi else v)
            put(c, x + 1, y - 1, D)
            if hi:
                put(c, x + 1, y - 2, HI)
        else:
            put(c, x, y + 2, L)
            put(c, x + 1, y + 2, S)
            put(c, x, y + 3, HI)
    return outline(c)


def base():
    c = blank()
    # 양옆 판스프링
    for sx in (-1, 1):
        for i in range(5):
            x = CX + sx * (R + 1 + i)
            put(c, x, CY - 1, L if i < 4 else S)
            put(c, x, CY, S)
            put(c, x, CY + 1, D)
        put(c, CX + sx * (R + 3), CY, O)
    # 가운데 가로 뼈대
    for x in range(int(CX - R), int(CX + R) + 2):
        put(c, x, CY, D)
    return outline(c)


def pan():
    c = blank()
    for y, half in ((-1, 2), (0, 3), (1, 2)):
        for x in range(-half, half + 2):
            put(c, CX - 0.5 + x, CY + y, RUSTL if y < 0 else RUST)
    return outline(c)


# 벌어진 턱 안쪽 바닥 — 어둡게 채워서 톱니가 또렷하게
def pit():
    c = blank()
    for y in range(H):
        for x in range(W):
            if ((x - CX) / R) ** 2 + ((y - CY) / (R * 0.52)) ** 2 <= 1:
                c[(x, y)] = (38, 36, 58, 255)
    return c


def shadow(big=True):
    c = blank()
    for y in range(H):
        for x in range(W):
            if ((x - CX) / 16.5) ** 2 + ((y - CY - (2.5 if big else 1)) / (7 if big else 3.6)) ** 2 <= 1:
                c[(x, y)] = (20, 18, 38, 74)
    return c


def render(layers):
    im = Image.new("RGBA", (W, H))
    for c in layers:
        for p, v in c.items():
            im.putpixel(p, v)
    return im


FR = [(0, -1), (0, 1), (0, 3), (0, 5), (38, -1), (64, -1), (80, -1)]
sheet = Image.new("RGBA", (W * len(FR), H * 2))
for i, (th, gl) in enumerate(FR):
    if th == 0:
        back = [shadow(), base(), pit(), jaw(-1, 0, gl), pan(), jaw(1, 0, gl)]
        front = []
    else:
        back = [shadow(False), base(), jaw(-1, th)]
        front = [jaw(1, th)]
    sheet.paste(render(back), (i * W, 0))
    sheet.paste(render(front), (i * W, H))
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "pages", "wolf", "trap.png")
sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).save(out)
