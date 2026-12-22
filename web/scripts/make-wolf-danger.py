# 늑대와 양떼 — 늑대가 가까울 때 화면 가장자리 그림 두 장을 만듦(src/pages/wolf/danger-*.webp).
#   danger-smoke: 연기처럼 번지는 검붉은 어둠 · danger-heat: 심장이 뛸 때 연기 안쪽에서 달아오르는 빛
#   python3 scripts/make-wolf-danger.py   (numpy, opencv-python-headless)
import cv2, numpy as np
W, H = 960, 480
rng = np.random.default_rng(11)
OUT = "src/pages/wolf/"

def noise(w, h, cell, octaves=5):
    out = np.zeros((h, w), np.float32); amp = 1; tot = 0
    for _ in range(octaves):
        g = rng.random((int(h / cell) + 3, int(w / cell) + 3)).astype(np.float32)
        out += amp * cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC); tot += amp; amp *= 0.5; cell = max(2, cell / 2)
    return out / tot

def save(name, bgr, alpha):
    img = np.dstack([np.clip(bgr, 0, 255), np.clip(alpha, 0, 1) * 255]).astype(np.uint8)
    cv2.imwrite(OUT + name + ".webp", img, [cv2.IMWRITE_WEBP_QUALITY, 80])

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
# 가장자리에서의 거리(0 가장자리 ~ 1 가운데) — 모서리는 둥글게
ex = np.minimum(xx, W - 1 - xx) / (H / 2); ey = np.minimum(yy, H - 1 - yy) / (H / 2)
p = 3.0
edge = 1 - (np.clip(1 - ex, 0, 1) ** p + np.clip(1 - ey, 0, 1) ** p) ** (1 / p)
edge = np.clip(edge, 0, 1)

# ── 연기
n1, n2 = noise(W, H, 128), noise(W, H, 45)
d = edge + (n1 - 0.5) * 0.55 + (n2 - 0.5) * 0.18
a = np.clip(1 - d / 0.62, 0, 1); a = a * a * (3 - 2 * a)
a *= np.clip(1 - edge / 0.72, 0, 1) ** 0.5
rim = np.clip(1 - edge / 0.55, 0, 1)
lit = np.clip((n2 - 0.32) * 2.2, 0, 1) * a  # 밝은 결
col = np.stack([26 + 10 * lit, 8 + 12 * lit, 96 + 120 * lit * (0.45 + 0.55 * rim)], -1)  # BGR
col *= (1 - 0.62 * np.clip(1 - edge / 0.16, 0, 1) ** 1.4)[..., None]  # 맨 끝은 거의 검게
alpha = a * 0.94
save("danger-smoke", col, alpha)

# ── 달아오르는 빛 — 연기의 밝은 결을 따라, 맨 끝보다 조금 안쪽이 가장 밝음
n3 = noise(W, H, 150, 3)
band = np.exp(-(((edge - 0.10 - (n1 - 0.5) * 0.22) / 0.15) ** 2))
h = band * (0.35 + 0.65 * np.clip((n3 * 0.75 + n2 * 0.25 - 0.28) * 2.2, 0, 1))
h = cv2.GaussianBlur(h, (0, 0), 5) * 0.6 + cv2.GaussianBlur(h, (0, 0), 26) * 0.7
h = np.clip(h, 0, 1)
hc = np.stack([26 + 22 * h, 8 + 26 * h, 165 + 75 * h], -1)
save("danger-heat", hc, h * 0.85)
