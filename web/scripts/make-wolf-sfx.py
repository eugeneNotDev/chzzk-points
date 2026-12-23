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
    n = max(int(off * SR) + len(p) for off, p in parts)
    y = np.zeros(n)
    for off, p in parts:
        i = int(off * SR)
        y[i : i + len(p)] += p[: n - i]
    return y


def save(name, y, peak_db=PEAK_DB):
    y = y / (np.abs(y).max() + 1e-9) * (10 ** (peak_db / 20))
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
# 심장 박동 — 55Hz 하나뿐이면 폰·노트북 스피커에선 거의 안 들려서, 배음(2·3·4배)과 짧은 "퍽" 소리를 섞어 작은 스피커에서도 들리게
beat = lambda: mix(
    (0, tone(62, 0.28, ((1, 1), (2, 0.7), (3, 0.4), (4.2, 0.18)), a=0.003, d=0.1, curve=3)),
    (0, noise(0.04, lp=0.15) * env(int(SR * 0.04), 0.001, 0.012, 5) * 0.4),
)
# 다른 효과음에 묻히지 않게 심장 박동만 더 크게(-11 → -3dB)
save("heartbeat", mix((0, beat()), (0.16, beat() * 0.7)), peak_db=-3.0)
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
# 유리 미닫이문 — 바퀴가 레일을 "드르륵" 구르는 소리(거친 저음 잡음 + 잘게 떨리는 진폭)
wood = lambda f, d: tone(f, 0.35, ((1, 1), (1.7, 0.6), (2.9, 0.35)), a=0.001, d=d, curve=5)
def roll(sec):
    x = t(sec)
    rumble = noise(sec, lp=0.05) * (0.6 + 0.4 * (np.sin(2 * np.pi * 38 * x) > 0))
    return rumble * np.sin(np.pi * np.clip(x / sec, 0, 1)) ** 0.7
clack = lambda f=1800: mix((0, noise(0.03) * env(int(SR * 0.03), 0.0005, 0.008, 5) * 0.6), (0, tone(f, 0.08, ((1, 1), (2.6, 0.5)), a=0.0005, d=0.02)), (0, tone(160, 0.15, ((1, 1),), a=0.001, d=0.04) * 0.7))
# 닫기 — 드르륵 미끄러지다 "탁" 하고 맞물림
save("board-drop", mix((0, roll(0.26) * 0.8), (0.24, clack())))
# 열기 — 걸쇠 "딸깍" 뒤 드르륵
save("door-open", mix((0, clack(2300) * 0.5), (0.04, roll(0.28) * 0.7)))
# 깨짐 — 유리가 "와장창"(높은 깨지는 소리 + 흩어지는 유리 조각 딸랑딸랑)
def shatter():
    hi = noise(0.5) * env(int(SR * 0.5), 0.001, 0.12, 4)
    hi = hi - noise(0.5, lp=0.3) * env(int(SR * 0.5), 0.001, 0.12, 4) * 0.8  # 저음 빼서 날카롭게
    rng = np.random.default_rng(3)
    bits = [(0.05 + rng.random() * 0.5, tone(2500 + rng.random() * 3500, 0.12, ((1, 1), (2.7, 0.4)), a=0.0005, d=0.03) * (0.25 + rng.random() * 0.3)) for _ in range(14)]
    return mix((0, hi), (0, tone(110, 0.3, ((1, 1),), a=0.001, d=0.08) * 0.6), *bits)
save("board-break", shatter())

# 아이템 받음 — 반짝이는 짧은 세 음
save("item-get", mix(*[(i * 0.06, tone(f, 0.5, bell, d=0.2) * (0.9 - i * 0.15)) for i, f in enumerate([1319, 1568, 2093])]))
# 아이템 씀 — 짧은 "뿅"
def pop():
    x = t(0.16)
    return np.sin(2 * np.pi * np.cumsum(500 + 900 * x / 0.16) / SR) * env(len(x), 0.002, 0.06, 4)
save("item-use", pop())
# 소화기 — "치이익" 뿜는 소리
def spray(sec=0.8):
    x = t(sec)
    n = noise(sec) - noise(sec, lp=0.2) * 0.9
    return n * np.clip(x / 0.03, 0, 1) * np.clip((sec - x) / 0.35, 0, 1) * 0.8
save("spray", spray())
# 바나나 미끄러짐 — "쭈욱" 내려가는 소리 + "쿵"
def slide_down(sec=0.35):
    x = t(sec)
    return np.sin(2 * np.pi * np.cumsum(900 - 650 * x / sec) / SR) * np.sin(np.pi * np.clip(x / sec, 0, 1)) * 0.5
save("slip", mix((0, slide_down()), (0.3, tone(80, 0.4, ((1, 1), (1.5, 0.4)), a=0.002, d=0.12)), (0.3, noise(0.1, lp=0.3) * env(int(SR * 0.1), 0.001, 0.03, 5) * 0.6)))
# 알람시계 — "따르르릉" 4초(울리는 동안 계속)
def ring(sec=3.8):
    x = t(sec)
    bellish = sum(a * np.sin(2 * np.pi * f * x) for f, a in ((2100, 1), (2650, 0.5), (4200, 0.25)))
    trill = (np.sin(2 * np.pi * 24 * x) > 0).astype(float)
    gate = ((x % 0.9) < 0.6).astype(float)  # 울렸다 잠깐 쉬었다
    return bellish * trill * gate * 0.5 * np.clip((sec - x) / 0.2, 0, 1)
save("alarm", ring())
# 부적 깨짐 — 맑은 "챙" + 흩어지는 반짝임
save("charm", mix((0, tone(1760, 1.0, bell, d=0.5)), (0, tone(2637, 0.8, bell, d=0.35) * 0.6), (0.05, noise(0.3) * env(int(SR * 0.3), 0.001, 0.08, 5) * 0.3), (0.12, tone(3520, 0.5, bell, d=0.2) * 0.4)))
# 늑대 헛손질 — 짧고 날카로운 "휙"
def swing(sec=0.22):
    x = t(sec)
    n = noise(sec) - noise(sec, lp=0.25) * 0.85
    return n * np.sin(np.pi * np.clip(x / sec, 0, 1)) ** 2 * 0.9
save("swing", swing())
print("만듦:", sorted(os.listdir(OUT)))
# 늑대가 숨는 곳을 열어볼 때 — 경첩 "끼익" 하며 문이 확 열리고 안을 뒤적이는 덜그럭
def creak(sec=0.32):
    x = t(sec)
    f = 520 + 380 * np.sin(np.pi * np.clip(x / sec, 0, 1)) + 30 * np.sin(2 * np.pi * 23 * x)
    s = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.25 + np.sin(2 * np.pi * np.cumsum(f * 2.01) / SR) * 0.2
    return s * np.sin(np.pi * np.clip(x / sec, 0, 1)) ** 0.6 * (0.6 + 0.4 * (np.sin(2 * np.pi * 31 * x) > 0))
rattle = lambda: mix(*[(i * 0.055, clank(260 + 90 * (i % 3)) * (0.55 - i * 0.07)) for i in range(5)])
save("locker-search", mix((0, creak() * 0.7), (0.28, boom * 0.55), (0.28, noise(0.12, lp=0.3) * env(int(SR * 0.12), 0.001, 0.04, 5) * 0.6), (0.36, rattle() * 0.8)))
# 덫 — 깔 때 "철컥"(쇠 맞물림), 걸릴 때 "쾅!"(쇠 이빨이 닫힘 + 낮은 충격)
save("trap-set", mix((0, clank(420) * 0.9), (0.07, clank(300) * 0.7), (0, noise(0.04) * env(int(SR * 0.04), 0.0005, 0.01, 5) * 0.5)))
save("trap-snap", mix((0, noise(0.06) * env(int(SR * 0.06), 0.0005, 0.012, 5) * 1.0), (0, clank(520) * 1.0), (0.004, clank(380) * 0.9), (0, boom * 0.8)))
# 유령이 불을 끌 때 — "파직, 파직" 전기 튀는 소리 뒤에 "부우웅" 힘이 빠지며 꺼짐
def zap(sec=0.07):
    x = t(sec)
    return (np.sign(np.sin(2 * np.pi * 120 * x)) * 0.4 + noise(sec) * 0.8) * env(len(x), 0.0005, 0.02, 4)
def power_down(sec=0.9):
    x = t(sec)
    f = 40 + 210 * np.exp(-x / 0.28)
    p = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(p) + 0.5 * np.sin(2 * p) + 0.3 * np.sign(np.sin(p))) * np.clip(x / 0.01, 0, 1) * np.exp(-x / 0.32) * 0.7
save("lights-out", mix((0, zap()), (0.14, zap() * 0.8), (0.28, zap() * 0.9), (0.33, power_down())))
# 늑대 화면에 위치 신호("!")가 뜰 때 — 낮은 "둥" 위로 불길하게 올라가는 두 음 "띠-링"
# 한 대 맞음 — 휙 하고 한 번에 가르는 소리 + 살짝 묵직한 충격 + 짧은 울림(잡혔을 때의 길고 낮은 소리와 구분)
def wound():
    r = np.random.default_rng(7)
    sec = 0.2
    n = r.standard_normal(int(SR * sec))
    f = 900 * (5200 / 900) ** (np.linspace(0, 1, len(n)) ** 0.7)  # 900 → 5200Hz로 미끄러지는 대역
    g = 2 * np.sin(np.pi * f / SR)
    lo = band = 0.0
    s = np.empty_like(n)
    for i in range(len(n)):
        lo += g[i] * band
        band += g[i] * (n[i] - lo - band)
        s[i] = band
    s /= np.abs(s).max()
    fall = lambda k, a, d, hold=0.0: np.minimum(1, t(k) / a) * np.where(t(k) < a + hold, 1, np.exp(-(t(k) - a - hold) / d))
    hiss = r.standard_normal(int(SR * 0.12))
    F = np.fft.rfft(hiss)
    hz = np.fft.rfftfreq(len(hiss), 1 / SR)
    hiss = np.fft.irfft(F * ((hz > 2500) & (hz < 8000)), len(hiss))
    low = np.sin(2 * np.pi * np.cumsum(75 + 95 * np.exp(-t(0.25) / 0.03)) / SR)
    y = mix((0, s * fall(sec, 0.035, 0.04, 0.02) * 0.9), (0.05, hiss * fall(0.12, 0.002, 0.025) * 0.5), (0.055, low * fall(0.25, 0.002, 0.06) * 0.8))
    tail = r.standard_normal(int(SR * 0.22)) * np.exp(-t(0.22) / 0.05)
    tail = np.convolve(tail, np.ones(9) / 9, "same")
    wet = np.convolve(y, tail)
    wet *= 0.12 * np.abs(y).max() / np.abs(wet).max()
    wet[: len(y)] += y
    return np.tanh(wet * 1.3)
save("wound", wound())
save("signal", mix((0, tone(110, 0.35, ((1, 1), (2, 0.4)), a=0.003, d=0.1) * 0.6), (0, tone(988, 0.3, bell, d=0.12) * 0.7), (0.11, tone(1397, 0.55, bell, d=0.22) * 0.9), (0.115, tone(1480, 0.5, bell, d=0.16) * 0.25)))
