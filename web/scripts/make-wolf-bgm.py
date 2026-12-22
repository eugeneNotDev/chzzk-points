# 늑대와 양떼 배경음악 만들기 — 직접 쓴 곡을 FluidR3 GM 악기(MIT 라이선스)로 연주. 결과: public/assets/audio/wolf/bgm-*.mp3
# 재생은 src/pages/wolf/bgm.ts
# 이어 붙인 자리가 안 들리게 두 번 연주해서 두 번째 바퀴만 잘라 냄(울림이 앞으로 이어짐).
#   apt install fluidsynth fluid-soundfont-gm ffmpeg · pip install mido numpy scipy
#   python scripts/make-wolf-bgm.py [출력 폴더]
import os, random, subprocess, sys, tempfile
import mido, numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SF = "/usr/share/sounds/sf2/FluidR3_GM.sf2"
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "public", "assets", "audio", "wolf")
SR = 44100
NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def n(s):
    k = NAMES[s[0]]
    for c in s[1:-1]:
        k += {"#": 1, "b": -1}[c]
    return k + 12 * (int(s[-1]) + 1)


class Song:
    def __init__(self, name, bpm, beats, swing=0.0, seed=3):
        self.name, self.bpm, self.beats, self.swing = name, bpm, beats, swing
        self.ev, self.ch, self.rnd = [], {}, random.Random(seed)

    def inst(self, key, prog, vol=90, pan=64, rev=60):
        ch = 9 if prog == "drum" else [c for c in range(16) if c != 9][len([v for v in self.ch.values() if v[0] != 9])]
        self.ch[key] = (ch, 0 if prog == "drum" else prog, vol, pan, rev)

    def play(self, key, t, dur, note, vel=80, human=True):
        if isinstance(note, str):
            note = n(note)
        f = t % 1
        if self.swing and abs(f - 0.5) < 0.01:
            t += self.swing
        if human:  # 사람이 치는 것처럼 아주 조금씩 다르게
            t += self.rnd.uniform(0, 0.012)
            vel += self.rnd.randint(-6, 6)
        self.ev.append((t, dur, self.ch[key][0], note, max(1, min(127, int(vel)))))

    def line(self, key, t, notes, vel=80, up=0, gate=0.95):
        for d, p in notes:
            if p:
                self.play(key, t, d * gate, n(p) + up, vel)
            t += d
        return t

    def render(self, peak, lufs, hp=0):
        tpb = 960
        mid = mido.MidiFile(ticks_per_beat=tpb)
        tr = mido.MidiTrack()
        mid.tracks.append(tr)
        tr.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(self.bpm)))
        for ch, prog, vol, pan, rev in self.ch.values():
            if ch != 9:
                tr.append(mido.Message("program_change", channel=ch, program=prog))
            for cc, v in ((7, vol), (10, pan), (91, rev)):
                tr.append(mido.Message("control_change", channel=ch, control=cc, value=v))
        raw = []
        for lap in range(3):
            for t, d, ch, note, v in self.ev:
                a = round((t + lap * self.beats) * tpb)
                raw += [(a, 1, ch, note, v), (a + max(30, round(d * tpb)), 0, ch, note, 0)]
        raw.sort()
        last = 0
        for a, on, ch, note, v in raw:
            tr.append(mido.Message("note_on" if on else "note_off", channel=ch, note=note, velocity=v, time=a - last))
            last = a
        with tempfile.TemporaryDirectory() as d:
            mid.save(d + "/a.mid")
            subprocess.run(["fluidsynth", "-ni", "-g", "0.5", "-r", str(SR), "-o", "synth.reverb.room-size=0.7", "-o", "synth.reverb.level=0.8", "-o", "synth.reverb.damp=0.35",
                            "-F", d + "/a.wav", SF, d + "/a.mid"], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            y = wavfile.read(d + "/a.wav")[1].astype(float) / 32768
            L = round(self.beats * 60 / self.bpm * SR)
            if hp:  # 심장 소리(저음) 자리를 비워 둠
                y = sosfilt(butter(2, hp, "hp", fs=SR, output="sos"), y, axis=0)
            y = y[L : 2 * L]
            seam = abs(y[0] - y[-1]).max()
            rms = np.sqrt((y**2).mean())
            y = np.tanh(y * (10 ** (lufs / 20) / rms) * 0.95)
            y *= min(1, 10 ** (peak / 20) / abs(y).max())
            wavfile.write(d + "/b.wav", SR, (y * 32767).astype(np.int16))
            os.makedirs(OUT, exist_ok=True)
            m = f"{OUT}/bgm-{self.name}.mp3"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", d + "/b.wav", "-b:a", "112k", m], check=True)
        print(f"{self.name}: {L / SR:.1f}초, 이음매 {seam:.4f}, 크기 {20 * np.log10(np.sqrt((y ** 2).mean())):.1f}dB, {os.path.getsize(m) // 1024}KB")


CH = {"Dm": ["D3", "F3", "A3"], "Gm": ["D3", "G3", "Bb3"], "Bb": ["D3", "F3", "Bb3"], "A7": ["C#3", "G3", "A3"], "F": ["C3", "F3", "A3"], "C": ["C3", "E3", "G3"],
      "E7": ["D3", "G#3", "B3"], "Eb": ["Eb3", "G3", "Bb3"]}
ROOT = {"Dm": "D2", "Gm": "G2", "Bb": "Bb1", "A7": "A1", "F": "F2", "C": "C2", "E7": "E2", "Eb": "Eb2"}
FIFTH = {"Dm": "A2", "Gm": "D2", "Bb": "F2", "A7": "E2", "F": "C2", "C": "G2", "E7": "B1", "Eb": "Bb1"}


# ── 대기실: 장난스럽고 살짝 으스스한 왈츠(오르골·피치카토·클라리넷)
def lobby():
    s = Song("lobby", 138, 96)
    s.inst("box", 10, 96, 74, 90); s.inst("cl", 71, 74, 50, 70); s.inst("piz", 45, 92, 46, 60); s.inst("bass", 32, 98, 64, 40)
    s.inst("glo", 9, 96, 96, 100); s.inst("str", 48, 66, 64, 90); s.inst("dr", "drum", 105, 64, 50)
    A = ["Dm", "Dm", "Gm", "Dm", "Bb", "Gm", "A7", "Dm"]
    B = ["F", "C", "Gm", "Dm", "Bb", "F", "E7", "A7"]
    ma = [[(1, "A4"), (1, "D5"), (1, "F5")], [(1.5, "F5"), (.5, "E5"), (1, "D5")], [(2, "Bb5"), (1, "G5")], [(2, "A5"), (1, "F5")],
          [(1, "D5"), (1, "F5"), (1, "Bb5")], [(.5, "A5"), (1.5, "G5"), (1, "D5")], [(1, "C#5"), (1, "E5"), (1, "G5")]]
    e1, e2 = [(1, "F5"), (1, "E5"), (1, "A4")], [(2, "D5"), (1, None)]
    mb = [[(1, "C5"), (1, "F5"), (1, "A5")], [(2, "G5"), (1, "E5")], [(1, "D5"), (1, "G5"), (1, "Bb5")], [(2, "A5"), (1, "F5")],
          [(1, "F5"), (.5, "G5"), (.5, "F5"), (1, "D5")], [(1, "C5"), (1, "F5"), (1, "A5")], [(2, "G#5"), (1, "B5")], [(1, "A5"), (1, "G5"), (1, "E5")]]
    form = [(A, ma + [e1]), (A, ma + [e2]), (B, mb), (A, ma + [e2])]
    for k, (ch, mel) in enumerate(form):
        for b in range(8):
            t, c = (k * 8 + b) * 3, ch[b]
            s.play("bass", t, .9, ROOT[c] if b % 2 == 0 else FIFTH[c], 86)
            for q in (1, 2):
                for p in CH[c]:
                    s.play("piz", t + q, .4, n(p) + 12, 62 if q == 1 else 54)
            s.line("cl" if k == 2 else "box", t, mel[b], 82)
            if k == 2:
                s.line("box", t, [(3, CH[c][1])], 50, up=24)
            if k == 3:
                s.line("cl", t, mel[b], 58, up=-12)
            if k in (1, 3) and b % 2:
                s.line("glo", t + 1.5, [(.5, CH[c][2]), (.5, CH[c][1]), (.5, CH[c][2])], 60, up=36)
            if k >= 2:
                for p in CH[c]:
                    s.play("str", t, 2.9, n(p) + 12, 56)
            s.play("dr", t + 1, .2, 42, 62); s.play("dr", t + 2, .2, 42, 50); s.play("dr", t, .2, 37, 44)
            if k and b == 7:
                s.play("dr", t + 2, .5, 81, 46)
    s.render(-3, -19)


# ── 게임 중: 살금살금 — 피치카토 베이스에 스윙, 빈자리가 많은 멜로디
def sneak():
    s = Song("play", 106, 96, swing=1 / 6)
    s.inst("bass", 32, 100, 60, 40); s.inst("piz", 45, 88, 44, 70); s.inst("bn", 70, 82, 74, 70); s.inst("mar", 12, 104, 90, 80)
    s.inst("vib", 11, 92, 36, 100); s.inst("dr", "drum", 112, 64, 60); s.inst("str", 44, 58, 64, 100)
    A = ["Dm", "Dm", "Bb", "A7"] * 2
    B = ["Gm", "Gm", "Dm", "Dm", "Eb", "Eb", "A7", "A7"]
    ma = [[(.5, "D4"), (.5, "F4"), (1, "A4"), (.5, "G#4"), (1.5, "A4")], [(2, None), (.5, "F4"), (.5, "E4"), (1, "D4")],
          [(.5, "D4"), (.5, "F4"), (1, "Bb4"), (.5, "A4"), (1.5, "F4")], [(1, None), (.5, "E4"), (.5, "G4"), (.5, "F4"), (.5, "E4"), (1, "C#4")],
          [(.5, "D4"), (.5, "F4"), (1, "A4"), (.5, "G#4"), (1.5, "A4")], [(1.5, None), (.5, "D5"), (.5, "C5"), (.5, "A4"), (1, "F4")],
          [(.5, "Bb4"), (.5, "A4"), (1, "G4"), (.5, "F4"), (1.5, "D4")], [(.5, "E4"), (.5, "C#4"), (1, "A3"), (2, None)]]
    mb = [[(1, None), (.5, "G5"), (.5, "Bb5"), (2, "A5")], [(1.5, None), (.5, "G5"), (.5, "F5"), (.5, "D5"), (1, None)],
          [(1, None), (.5, "F5"), (.5, "A5"), (2, "G#5")], [(1.5, None), (.5, "A5"), (.5, "F5"), (.5, "D5"), (1, None)],
          [(1, None), (.5, "G5"), (.5, "Bb5"), (2, "Eb5")], [(1.5, None), (.5, "G5"), (.5, "F5"), (.5, "Eb5"), (1, None)],
          [(1, None), (.5, "E5"), (.5, "G5"), (1, "C#5"), (1, "E5")], [(1, "A4"), (3, None)]]
    for k in range(3):
        ch = B if k == 1 else A
        for b in range(8):
            t, c = (k * 8 + b) * 4, ch[b]
            r, f5 = n(ROOT[c]) + 12, n(FIFTH[c]) + 12
            nx = n(ROOT[ch[(b + 1) % 8]]) + 12
            for q, p, v in ((0, r, 92), (1.5, f5, 70), (2, r, 80), (3, f5, 72), (3.5, nx - 1, 74)):
                s.play("bass", t + q, .42, p, v)
            for q in ((1, 3) if k != 1 else (1, 2.5)):
                for p in CH[c]:
                    s.play("piz", t + q, .3, n(p) + 12, 50)
            s.line("bn" if k != 1 else "mar", t, (mb if k == 1 else ma)[b], 80, gate=.7)
            if k == 2:
                s.line("mar", t, ma[b], 56, up=12, gate=.5)
            if b % 4 == 3:
                s.line("vib", t + 2, [(.5, CH[c][0]), (.5, CH[c][1]), (1, CH[c][2])], 56, up=24)
            for q in range(4):
                s.play("dr", t + q, .1, 42, 56); s.play("dr", t + q + .5, .1, 70, 60)
            s.play("dr", t + 1, .1, 37, 64); s.play("dr", t + 3, .1, 37, 70)
            if k == 1:
                for p in CH[c][:2]:
                    s.play("str", t, 3.9, n(p) + 12, 52)
    s.render(-4, -22, hp=70)


# ── 마지막 1분: 같은 멜로디가 빨라지며 쫓기는 느낌(짧게 끊는 현악·팀파니·금관)
def rage():
    s = Song("rage", 160, 128)
    s.inst("vc", 0, 92, 50, 40); s.inst("piz", 45, 96, 78, 50); s.inst("vn", 48, 84, 80, 70); s.inst("bass", 43, 92, 64, 40); s.inst("tim", 47, 96, 64, 60)
    s.inst("br", 61, 74, 74, 70); s.inst("tr", 44, 66, 60, 80); s.inst("dr", "drum", 108, 64, 50); s.inst("xy", 13, 98, 96, 60)
    P = ["Dm", "Dm", "Bb", "Bb", "Gm", "Gm", "A7", "A7"]
    Q = ["Dm", "Bb", "Gm", "A7", "Dm", "Eb", "E7", "A7"]
    mel = [[(1, "D5"), (1, "F5"), (2, "A5")], [(1, "G#5"), (1, "A5"), (2, "F5")], [(1, "D5"), (1, "F5"), (2, "Bb5")], [(1, "A5"), (1, "G5"), (2, "F5")],
           [(1, "G5"), (1, "Bb5"), (2, "D6")], [(1, "C6"), (1, "Bb5"), (2, "G5")], [(1, "A5"), (1, "G5"), (1, "E5"), (1, "C#5")], [(2, "E5"), (1, "G5"), (1, "C#5")]]
    mq = [[(1.5, "A5"), (.5, "A5"), (2, "F5")], [(1.5, "Bb5"), (.5, "A5"), (2, "F5")], [(1.5, "D6"), (.5, "C6"), (2, "Bb5")], [(1.5, "C#6"), (.5, "Bb5"), (2, "A5")],
          [(1.5, "D6"), (.5, "C6"), (2, "A5")], [(1.5, "Bb5"), (.5, "G5"), (2, "Eb5")], [(1, "G#5"), (1, "B5"), (2, "D6")], [(1, "C#6"), (1, "A5"), (1, "G5"), (1, "E5")]]
    for k in range(4):
        ch = Q if k == 2 else P
        for b in range(8):
            t, c = (k * 8 + b) * 4, ch[b]
            a, m, h = (n(p) for p in CH[c])
            r = n(ROOT[c]) + 12
            for i, p in enumerate((r, a, m, a, h, a, h - 1 if c == "Dm" else m, a)):
                s.play("vc", t + i / 2, .3, p, 92 if i % 4 == 0 else 72)
                s.play("piz", t + i / 2, .3, p + 12, 84 if i % 4 == 0 else 62)
            for q in (0, 1.5, 3):
                s.play("bass", t + q, .5, r - 12 if r > 40 else r, 86)
            s.play("tim", t, .5, 38 + (n(ROOT[c]) - 38) % 12, 84)
            if b % 2:
                for i in range(4):
                    s.play("tim", t + 3 + i / 4, .2, 45, 52 + i * 9)
            for i in range(8):
                s.play("dr", t + i / 2, .1, 42, 48 if i % 2 == 0 else 34)
            s.play("dr", t, .2, 41, 74); s.play("dr", t + 1, .1, 37, 66); s.play("dr", t + 2.5, .2, 41, 64); s.play("dr", t + 3, .1, 37, 70)
            if k == 0:
                for p in (m, h):
                    s.play("tr", t, 3.9, p + 12, 66)
                if b % 2:
                    s.line("xy", t + 2, [(.5, CH[c][2]), (.5, CH[c][1]), (.5, CH[c][2]), (.5, CH[c][0])], 64, up=24, gate=.5)
            else:
                M = (mq if k == 2 else mel)[b]
                s.line("vn", t, M, 88, gate=.85)
                s.line("br", t, M, 76 if k == 3 else 52, up=-12, gate=.8)
                if k == 2:
                    for q in (0, 1.5):
                        for p in (a, m, h):
                            s.play("br", t + q, .35, p + 12, 78)
    s.render(-3, -19, hp=60)


if __name__ == "__main__":
    lobby(); sneak(); rage()
