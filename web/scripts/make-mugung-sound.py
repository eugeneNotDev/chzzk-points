# 무궁화 꽃이 피었습니다 소리 전부를 만듦 — 배경음악(라단조)과 효과음. 직접 만든 음이라 저작권 걱정 없음.
# 실행: python scripts/make-mugung-sound.py <mp3를 둘 폴더>   (numpy, ffmpeg 필요)
import os, subprocess, sys, wave
import numpy as np
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
R = 44100; PAD = .25; rng = np.random.default_rng(7)
t = lambda s: np.arange(int(s * R)) / R
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def nz(n, lo, hi):
    x = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / R); x *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4); y = np.fft.irfft(x, n); return y / np.abs(y).max()
# 뜯는 줄 소리(가야금 비슷) — 줄 떨림을 되먹여서 만듦
_p = {}
def pluck(m, d=1.2, bright=.5):
    k = (m, d, bright)
    if k not in _p:
        f = hz(m); n = int(R / f); b = nz(n * 4, 60, 2500 + 6000 * bright)[:n]; o = np.zeros(int(d * R)); g = .5 ** (1 / (f * (.16 + .5 * 110 / f)))
        for i in range(0, len(o), n):
            s = o[i:i + n]; s[:] = b[:len(s)]; b = g * (.5 * b + .5 * np.roll(b, 1))
        _p[k] = o * np.minimum(1, t(d) / .002)[:len(o)] * np.minimum(1, (d - t(d)) / .05)[:len(o)]
    return _p[k]
def flute(m, d):
    q = t(d + .15); v = 1 + .006 * np.sin(6.283 * 5.2 * q) * np.minimum(1, q / .4); ph = 6.283 * np.cumsum(hz(m) * v) / R
    e = np.minimum(1, q / .07) * np.clip((d + .15 - q) / .15, 0, 1); return (np.sin(ph) + .28 * np.sin(2 * ph) + .1 * np.sin(3 * ph) + .05 * nz(len(q), 900, 4000)) * e
def drum(f=62, d=.5, n=.25): q = t(d); return np.tanh(1.5 * np.sin(6.283 * np.cumsum(f * (1 + 1.1 * np.exp(-q * 38))) / R) * np.exp(-q * 8)) + n * nz(len(q), 200, 2200) * np.exp(-q * 45)
def rim(): q = t(.09); return (np.sin(6.283 * 1150 * q) + .6 * np.sin(6.283 * 1730 * q)) * np.exp(-q * 75) + .3 * nz(len(q), 2000, 9000) * np.exp(-q * 120)
def heart(v=1): q = t(.24); return v * np.sin(6.283 * np.cumsum(58 * np.exp(-q * 5) + 34) / R) * np.exp(-q * 14) * np.minimum(1, q / .006)
def drone(ms, d, a=.5): q = t(d); return sum((np.sin(6.283 * hz(m) * q * (1 + e)) + .3 * np.sin(6.283 * 2 * hz(m) * q * (1 + e))) for m in ms for e in (-.0016, .0016)) / (2 * len(ms)) * np.minimum(1, q / a) * np.minimum(1, (d - q) / a)
class Mix:
    def __init__(s, T): s.o = np.zeros((int(T * R) + R * 3, 2))
    def add(s, x, at, v, pan=0):
        i = int(at * R); n = min(len(x), len(s.o) - i)
        if n > 0: s.o[i:i + n, 0] += x[:n] * v * min(1, 1 - pan); s.o[i:i + n, 1] += x[:n] * v * min(1, 1 + pan)
def room(o, wet=.35, d=1.1):
    n = int(d * R); ir = rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / R * 5.5)[:, None]; ir /= np.sqrt((ir ** 2).sum(0)); N = len(o) + n
    return o + wet * np.stack([np.fft.irfft(np.fft.rfft(o[:, c], N) * np.fft.rfft(ir[:, c], N), N)[:len(o)] for c in (0, 1)], 1)
def save(name, x, br="64k"):
    x = np.asarray(x); x = np.stack([x, x], 1) if x.ndim == 1 else x
    f = wave.open("/tmp/_m.wav", "wb"); f.setnchannels(2); f.setsampwidth(2); f.setframerate(R); f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()); f.close()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/_m.wav", "-b:a", br, f"{OUT}/{name}.mp3"], check=True)
# 반복 곡: 세 바퀴 돌리고 가운데 바퀴를 앞뒤 0.25초 여유를 붙여 잘라 냄
def loop(name, lap, fn, wet, rms):
    M = Mix(lap * 3)
    for k in range(3): fn(M, k * lap)
    o = room(M.o, wet); o = o[int((lap - PAD) * R):int((lap * 2 + PAD) * R)]; o *= rms / np.sqrt((o ** 2).mean()); save(name, np.tanh(o * 1.1) / 1.1, "96k")

# 대기실(84BPM, 16마디) — 느긋한 줄 소리와 피리. 레 미 파 라 시플랫으로만 된 가락
S = 60 / 84 / 4
CH = [[50, 57, 62, 65], [50, 57, 62, 64], [46, 53, 62, 65], [45, 52, 57, 64], [50, 57, 62, 65], [43, 55, 58, 62], [46, 53, 58, 65], [45, 52, 57, 61]]
MEL = [[(0, 74, 3), (4, 77, 2), (6, 76, 2), (8, 74, 6)], [(4, 69, 2), (6, 70, 2), (8, 69, 6)], [(0, 74, 3), (4, 77, 2), (6, 81, 2), (8, 82, 3), (12, 81, 4)], [(0, 76, 8)],
       [(0, 81, 3), (4, 82, 2), (6, 81, 2), (8, 77, 6)], [(0, 79, 3), (4, 77, 2), (6, 74, 2), (8, 70, 6)], [(0, 77, 3), (4, 76, 2), (6, 74, 2), (8, 77, 3), (12, 74, 4)], [(0, 73, 4), (4, 76, 4), (8, 69, 7)]]
def lobby(M, t0):
    for b in range(16):
        x = t0 + b * 16 * S; c = CH[b % 8]
        for i, k in enumerate([0, 1, 2, 3, 2, 1, 2, 3]): M.add(pluck(c[k] + (12 if b >= 8 and k else 0), 1.5, .35), x + i * 2 * S + (.012 * (i % 3)), .30 if i else .42, [-.3, .1, .3, -.1][k])
        for i in (0, 10) if b % 2 else (0,): M.add(drum(58, .5, .1), x + i * S, .34)
        for i in (4, 12): M.add(rim(), x + i * S, .05 if i == 4 else .07, .25)
        if b >= 4:
            for i, m, d in MEL[b % 8]: M.add(flute(m, d * S * .95) if b >= 8 else pluck(m, 1.3, .6), x + i * S, .085 if b >= 8 else .34, .1)
loop("bgm-lobby", 16 * 16 * S, lobby, .42, .115)
# 외치는 동안(144BPM, 8마디) — 쫓기는 북과 낮은 줄. 어느 순간에 끊겨도 어색하지 않게 마디마다 비슷한 세기
Q = 60 / 144 / 4
def run(M, t0):
    for b in range(8):
        x = t0 + b * 16 * Q; r = [38, 38, 41, 36, 38, 38, 43, 45][b]
        for i in range(16):
            at = x + i * Q
            if i % 4 == 0: M.add(drum(60, .35, .3), at, .5)
            elif i in (3, 6, 11, 14): M.add(drum(86, .25, .2), at, .24, .15)
            M.add(rim(), at, .07 if i % 2 else .035, .35 if i % 4 < 2 else -.35)
            M.add(pluck(r + [0, 0, 12, 0, 7, 0, 12, 7][i % 8], .35, .5), at, .36 if i % 4 == 0 else .24, -.1)
            if i in (0, 3, 6, 10, 13): M.add(pluck(r + 24 + [0, 3, 7, 5, 3][(0, 3, 6, 10, 13).index(i)], .5, .9), at, .2, .2)
loop("bgm-run", 8 * 16 * Q, run, .16, .14)
# 눈을 뜬 동안(8초) — 낮은 울림, 심장, 아주 높은 줄 하나
def stare(M, t0):
    M.add(drone([26, 33, 38], 8.6, .6), t0, .24); M.add(drone([81, 82], 8.6, 1.5), t0, .018, .3)
    for i in range(8): M.add(heart(), t0 + i, .55); M.add(heart(.6), t0 + i + .2, .5)
    M.add(nz(int(8.6 * R), 90, 420) * np.minimum(1, np.minimum(t(8.6) / .6, (8.6 - t(8.6)) / .6)), t0, .07)
loop("bgm-stare", 8, stare, .3, .12)

def fxmix(s, *xs):
    o = np.zeros(int(s * R))
    for x, at, v in xs: i = int(at * R); n = min(len(x), len(o) - i); o[i:i + n] += x[:n] * v
    return np.tanh(o) * np.minimum(1, (s - t(s)) / .02)
def sweep(a, b, s, d): q = t(s); return np.sin(6.283 * np.cumsum(a + (b - a) * q / s) / R) * np.exp(-q * d) * np.minimum(1, q / .003)
def wh(a, b, s): q = t(s); return nz(len(q), a, b) * np.sin(np.pi * q / s) ** 1.6
def metal(f, s, d): q = t(s); return sum(np.sin(6.283 * f * k * q) * np.exp(-q * d * (1 + .4 * i)) for i, k in enumerate((1, 2.76, 5.4, 8.9))) / 2.4
save("syl", fxmix(.5, (pluck(62, .5, .7), 0, .8), (rim(), 0, .22), (drum(70, .3, .1), 0, .3)))
save("open", fxmix(1.9, (drum(44, 1.2, .5), 0, .9), (metal(196, 1.8, 2.4), 0, .28), (metal(207.6, 1.8, 2.2), 0, .22), (wh(300, 5000, .3), 0, .25)))
save("close", fxmix(.5, (wh(200, 1600, .45), 0, .5), (drum(50, .4, .05), .05, .35)))
q = t(1.5); save("shot", fxmix(1.5, (nz(len(q), 120, 7000) * np.exp(-q * 17), 0, 1.1), (sweep(150, 38, .5, 8), 0, 1.1), (nz(len(q), 80, 900) * np.exp(-q * 4) * np.minimum(1, q / .03), .03, .32), (nz(int(.03 * R), 3000, 12000), 0, .7)), "96k")
save("bolt", fxmix(.75, *[(metal(f, .12, 40), a, .3) for f, a in ((1900, 0), (1500, .2), (1700, .47), (2300, .6))], *[(nz(int(.05 * R), 1500, 8000) * np.exp(-t(.05) * 70), a, .4) for a in (0, .2, .47, .6)], (wh(1500, 5000, .12), .07, .12)))
save("hit", fxmix(.7, (wh(400, 3500, .22), 0, .45), (sweep(520, 150, .3, 9), 0, .6), (sweep(700, 1100, .1, 20), .12, .22)))
save("wrong", fxmix(.9, (pluck(50, .8, 1), 0, .6), (pluck(51, .8, 1), .0, .6), (pluck(44, .8, 1), .18, .7), (pluck(45, .8, 1), .18, .6)))
save("fall", fxmix(.6, (sweep(480, 180, .25, 6), 0, .4), (drum(80, .3, .5), .2, .6)))
save("step", fxmix(.12, (nz(int(.1 * R), 150, 1400) * np.exp(-t(.1) * 45), 0, .6), (sweep(110, 60, .1, 30), 0, .5)))
save("pass", fxmix(1.5, *[(pluck(m, 1.1, .8), i * .09, .5) for i, m in enumerate((69, 74, 77, 81))], (metal(1174, 1, 5), .27, .12)))
save("aimed", fxmix(.5, (metal(880, .45, 9), 0, .3)))
save("dry", fxmix(.1, (metal(1500, .08, 60), 0, .4)))
save("win", fxmix(3, *[(pluck(m, 1.6, .8), i * .12, .45) for i, m in enumerate((62, 69, 74, 77, 81, 86))], (flute(81, 1.2), .72, .16), (flute(77, 1.2), .72, .1), (drum(58, .6, .2), 0, .5), (drum(58, .6, .2), .72, .6)), "96k")
save("lose", fxmix(2.8, *[(pluck(m, 1.6, .5), i * .24, .5) for i, m in enumerate((74, 70, 65, 62, 58, 50))], (drum(44, 1.2, .2), 1.2, .6)), "96k")
