# 늑대와 양떼 효과음 만들기 — 직접 합성(외부 소리 파일 안 씀). 결과: public/assets/audio/wolf/*.mp3
# 크기는 상점 알림음(spend-alert.mp3, 최고 -11dB)과 비슷하게 맞춤.
#   python scripts/make-wolf-sfx.py   (numpy, ffmpeg 필요)
import os, subprocess, tempfile, wave
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "assets", "audio", "wolf")
PEAK_DB = -11.0


def t(sec):
    return np.arange(int(SR * sec)) / SR


def env(n, a=0.005, d=0.2, curve=4.0):
    x = np.arange(n) / SR
    att = np.clip(x / a, 0, 1)
    return att * np.exp(-curve * x / d)


def tone(freq, sec, partials=((1, 1.0),), a=0.004, d=0.25, curve=4.0):
    x = t(sec)
    y = sum(amp * np.sin(2 * np.pi * freq * k * x) for k, amp in partials)
    return y * env(len(x), a, d, curve)


def noise(sec, lp=0.0):
    y = np.random.default_rng(7).standard_normal(int(SR * sec))
    if lp:
        # 간단한 저역 통과(지수 평균)
        out = np.zeros_like(y)
        acc = 0.0
        for i, v in enumerate(y):
            acc += lp * (v - acc)
            out[i] = acc
        y = out / (np.abs(out).max() + 1e-9)
    return y


def mix(*parts):
    n = max(len(p) for _, p in parts)
    y = np.zeros(n)
    for off, p in parts:
        i = int(off * SR)
        y[i : i + len(p)] += p[: n - i]
    return y


def save(name, y):
    y = y / (np.abs(y).max() + 1e-9) * (10 ** (PEAK_DB / 20))
    fade = int(0.01 * SR)
    y[-fade:] *= np.linspace(1, 0, fade)
    pcm = (y * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        tmp = f.name
    with wave.open(tmp, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    os.makedirs(OUT, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-b:a", "96k", os.path.join(OUT, name + ".mp3")], check=True)
    os.remove(tmp)


bell = ((1, 1.0), (2.76, 0.35), (5.4, 0.12))

# 스킬 체크 경고 — 짧고 높은 "딩"(데바데처럼 원이 뜨기 직전)
save("skill-warn", tone(1568, 0.5, bell, d=0.22))
# 성공 — 맑은 딸깍 + 위로 올라가는 두 음
save("skill-ok", mix((0, tone(1046, 0.25, ((1, 1), (2, 0.3)), d=0.08)), (0.05, tone(1568, 0.35, ((1, 1), (2, 0.25)), d=0.12))))
# 실패 — 쾅(낮은 울림 + 거친 잡음 터짐)
boom = tone(70, 0.9, ((1, 1.0), (1.5, 0.4)), a=0.002, d=0.35, curve=3)
crack = noise(0.6, lp=0.25) * env(int(SR * 0.6), 0.001, 0.12, 5)
save("skill-fail", mix((0, boom * 1.0), (0, crack * 0.8), (0.02, tone(185, 0.5, ((1, 1), (1.41, 0.6)), d=0.2) * 0.4)))
# 임무 시작 — 작은 딸깍
save("task-start", mix((0, noise(0.04) * env(int(SR * 0.04), 0.001, 0.01, 6) * 0.6), (0, tone(660, 0.12, ((1, 1),), d=0.04))))
# 임무 완료 — 반짝이는 오르는 화음
save("task-done", mix(*[(i * 0.07, tone(f, 0.9, bell, d=0.45) * (0.9 - i * 0.1)) for i, f in enumerate([784, 988, 1175, 1568])]))
# 잡힘 — 낮은 충격 + 어긋난 두 음
save("caught", mix((0, boom), (0.03, tone(233, 1.0, ((1, 1), (1.06, 0.8)), d=0.5) * 0.6)))
# 늑대 출발 — 낮게 울리는 경고음 두 번
horn = lambda f: tone(f, 0.7, ((1, 1), (2, 0.5), (3, 0.25)), a=0.05, d=0.5, curve=2)
save("hunt", mix((0, horn(110)), (0.55, horn(98))))
# 심장 박동 한 번(두근) — 늑대가 가까우면 화면이 거리만큼 빠르게 반복해서 틈
beat = lambda: tone(55, 0.25, ((1, 1), (2, 0.2)), a=0.004, d=0.09, curve=3)
save("heartbeat", mix((0, beat()), (0.16, beat() * 0.7)))
# 사물함 들어가기 — 철문이 닫히는 짧은 "탁"
clank = lambda f: tone(f, 0.25, ((1, 1), (2.3, 0.5), (3.9, 0.3)), a=0.001, d=0.06, curve=4)
save("locker-in", mix((0, noise(0.05) * env(int(SR * 0.05), 0.001, 0.015, 5) * 0.7), (0, clank(380)), (0.01, tone(95, 0.3, ((1, 1),), a=0.002, d=0.08) * 0.8)))
# 사물함에서 튕겨 나오기 — 문이 확 열리며 "쿵"
save("locker-out", mix((0, boom * 1.0), (0, noise(0.3, lp=0.3) * env(int(SR * 0.3), 0.001, 0.07, 5) * 0.9), (0.005, clank(310) * 0.9)))
# 질주 — 질주가 이어지는 2초 내내 들리는 소리: 처음 "휙" 하고 치고 나간 뒤 바람 소리와 빠른 발소리가 이어지다 끝에서 잦아듦
def sprint(sec=2.0):
    x = t(sec)
    wind = noise(sec, lp=0.08)
    bed = np.clip(x / 0.12, 0, 1) * (0.55 + 0.45 * np.exp(-x / 0.35)) * np.clip((sec - x) / 0.45, 0, 1)
    sweep = np.sin(2 * np.pi * np.cumsum(380 + 600 * np.clip(x / 0.35, 0, 1)) / SR) * np.exp(-x / 0.25) * 0.3
    step = lambda: mix((0, noise(0.05) * env(int(SR * 0.05), 0.001, 0.015, 5) * 0.5), (0, tone(120, 0.08, ((1, 1),), a=0.001, d=0.03) * 0.6))
    steps = [(0.1 + i * 0.14, step() * (1 if i < 11 else 0.6)) for i in range(int((sec - 0.2) / 0.14))]
    return mix((0, wind * bed * 0.8 + sweep), *steps)
save("sprint", sprint())
# 문 닫기 — 나무 문이 "쾅" 닫히고 걸쇠가 "딸깍"
wood = lambda f, d: tone(f, 0.35, ((1, 1), (1.7, 0.6), (2.9, 0.35)), a=0.001, d=d, curve=5)
latch = lambda: mix((0, noise(0.02) * env(int(SR * 0.02), 0.0005, 0.005, 5) * 0.5), (0, tone(2100, 0.05, ((1, 1), (2.4, 0.4)), a=0.0005, d=0.012)))
save("board-drop", mix((0, noise(0.15, lp=0.3) * env(int(SR * 0.15), 0.001, 0.04, 5) * 0.8), (0, wood(110, 0.14)), (0.003, wood(210, 0.07) * 0.6), (0.07, latch() * 0.8)))
# 문 열기 — 걸쇠 "딸깍" + 짧게 삐걱
def creak(sec=0.32):
    x = t(sec)
    f = 520 + 160 * np.sin(2 * np.pi * 3 * x)
    tick = (np.sin(2 * np.pi * np.cumsum(38 + 10 * x) / SR) > 0.85).astype(float)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.4 + 0.6 * tick)
    return y * np.sin(np.pi * np.clip(x / sec, 0, 1)) ** 1.5 * 0.35
save("door-open", mix((0, latch()), (0.05, creak())))
# 문 부서짐 — 나무가 "우지끈" 갈라지는 소리(짧은 딱딱 소리 여러 번 + 무너지는 소리)
crack = lambda: noise(0.04) * env(int(SR * 0.04), 0.0005, 0.01, 5)
save("board-break", mix((0, crack()), (0.05, crack() * 0.8), (0.09, crack() * 0.9), (0.13, wood(120, 0.15) * 0.9), (0.14, noise(0.3, lp=0.25) * env(int(SR * 0.3), 0.002, 0.09, 5) * 0.7)))
print("만듦:", sorted(os.listdir(OUT)))
