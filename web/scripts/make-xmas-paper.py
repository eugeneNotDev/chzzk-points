# 편지 트리 방송 화면의 편지지 질감(남색 종이) — 섬유 결, 얼룩, 요철에 비스듬한 빛
import numpy as np, cv2
W, H = 1020, 870
r = np.random.default_rng(1225)
def noise(s): return cv2.resize(r.standard_normal((max(2, int(H / s)), max(2, int(W / s)))).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
def fibers(n, lo, hi, w):
    im = np.zeros((H, W), np.float32)
    for _ in range(n):
        x, y = r.uniform(0, W), r.uniform(0, H); a = r.uniform(0, np.pi); L = r.uniform(lo, hi); b = r.normal(0, .5)
        t = np.linspace(0, 1, 12); px = x + np.cos(a + b * t) * L * t; py = y + np.sin(a + b * t) * L * t
        cv2.polylines(im, [np.int32(np.stack([px, py], 1) * 16)], False, float(r.uniform(.3, 1)), w, cv2.LINE_AA, 4)
    return im
height = noise(2) * .5 + noise(4) * .7 + noise(9) * .8 + noise(26) * .7 + cv2.GaussianBlur(fibers(2600, 14, 60, 1), (0, 0), .8) * 2.2
gx, gy = cv2.Sobel(height, cv2.CV_32F, 1, 0), cv2.Sobel(height, cv2.CV_32F, 0, 1)
relief = cv2.GaussianBlur(-(gx * .6 + gy * .8), (0, 0), .7); relief /= relief.std()
blot = noise(120) * .6 + noise(300); blot /= blot.std()
fl = cv2.GaussianBlur(fibers(240, 16, 46, 1), (0, 0), .55)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); u, v = xx / W, yy / H
edge = np.minimum.reduce([xx, yy, W - xx, H - yy]); rim = np.exp(-edge / 26) + .5 * np.exp(-edge / 90)
def out(name, rgb, rel, bl, light, rimc, fc):
    im = np.ones((H, W, 3), np.float32) * np.array(rgb, np.float32)
    im *= (1 + light * (.55 - .6 * u - .5 * v))[..., None]
    im += (relief * rel + blot * bl)[..., None]
    im += fl[..., None] * np.array(fc, np.float32)
    im -= rim[..., None] * np.array(rimc, np.float32)
    im += r.normal(0, .7, (H, W, 1))
    cv2.imwrite(f"src/pages/xmas/{name}.webp", cv2.cvtColor(np.clip(im, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_WEBP_QUALITY, 86])
out("paper-navy", (25, 36, 78), 2.4, 1.3, .42, (9, 12, 22), (16, 20, 34))
