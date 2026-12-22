// 늑대와 양떼 배경음악 — scripts/make-wolf-bgm.py로 만든 곡(public/assets/audio/wolf/bgm-*.mp3)을 이어서 반복 재생.
// 대기실(참가한 사람만) → 게임 중 → 마지막 1분으로 부드럽게 넘어가고,
// 늑대가 가까우면 심장 소리와 겹치는 낮은 소리를 빼고 작아져서 심장 소리가 들리게 비켜 줌.
import { getSettings, onSettings } from "./settings";
import { audioContext, unlockSfx } from "./sfx";

export type BgmTrack = "lobby" | "play" | "rage";
const FADE = 0.5; // 곡이 바뀔 때 겹치는 빠르기(초, setTargetAtTime 시간 상수)
const LOW_CUT = 380; // 늑대가 가까울 때 이보다 낮은 소리를 뺌(Hz)

// 곡 한 바퀴의 정확한 길이(초) — mp3 앞뒤의 빈 부분을 안 잘라 주는 브라우저에서도 반복할 때 틈이 안 생기게
const LAP: Record<BgmTrack, number> = { lobby: 41.73914, play: 54.33961, rage: 48.00000 };
const MP3_HEAD = 1105 / 44100; // mp3 맨 앞에 붙는 빈 부분

let want: BgmTrack | null = null;
let near = 0;
let nearSent = -1;
let playing: { track: BgmTrack; src: AudioBufferSourceNode; gain: GainNode } | null = null;
let out: { cut: BiquadFilterNode; duck: GainNode; master: GainNode } | null = null;
const buffers = new Map<BgmTrack, Promise<AudioBuffer>>();
let previewTimer = 0;

function load(c: AudioContext, t: BgmTrack) {
  let p = buffers.get(t);
  if (!p) {
    p = fetch(`/assets/audio/wolf/bgm-${t}.mp3`)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.arrayBuffer();
      })
      .then((b) => c.decodeAudioData(b));
    p.catch(() => buffers.delete(t)); // 다음에 다시 시도
    buffers.set(t, p);
  }
  return p;
}

function output(c: AudioContext) {
  if (!out) {
    const cut = c.createBiquadFilter();
    cut.type = "highpass";
    cut.frequency.value = 10;
    cut.Q.value = -3; // 깎는 지점이 도드라지지 않게
    const duck = c.createGain();
    const master = c.createGain();
    master.gain.value = getSettings().bgm;
    cut.connect(duck).connect(master).connect(c.destination);
    out = { cut, duck, master };
  }
  return out;
}

function stop(c: AudioContext) {
  if (!playing) return;
  const { src, gain } = playing;
  playing = null;
  gain.gain.cancelScheduledValues(c.currentTime);
  gain.gain.setTargetAtTime(0, c.currentTime, FADE);
  src.stop(c.currentTime + FADE * 6);
}

async function apply() {
  const c = audioContext();
  if (!c) return;
  const t = getSettings().bgm > 0 ? want : null; // 꺼 두면 받지도 않음
  if (playing?.track === t) return;
  if (!t) return stop(c);
  let buf: AudioBuffer;
  try {
    buf = await load(c, t);
  } catch {
    return;
  }
  // 받는 동안 장면이 바뀌었으면 그만둠
  if (want !== t || getSettings().bgm <= 0 || playing?.track === t) return;
  stop(c);
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  if (buf.duration > LAP[t] + 0.01) {
    src.loopStart = MP3_HEAD;
    src.loopEnd = MP3_HEAD + LAP[t];
  }
  const gain = c.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(1, c.currentTime, FADE);
  src.connect(gain).connect(output(c).cut);
  src.start();
  playing = { track: t, src, gain };
  // 다음 곡을 미리 받아 둠(마지막 1분에 늦게 나오지 않게)
  if (t !== "rage") load(c, t === "lobby" ? "play" : "rage").catch(() => undefined);
}

export function setBgm(t: BgmTrack | null) {
  if (previewTimer) {
    if (!t) return; // 설정에서 미리 듣는 중
    clearTimeout(previewTimer);
    previewTimer = 0;
  }
  if (want === t) return;
  want = t;
  void apply();
}

// 화면을 나갈 때 — 미리 듣기까지 바로 끝냄
export function stopBgm() {
  clearTimeout(previewTimer);
  previewTimer = 0;
  setBgm(null);
}

// 늑대가 얼마나 가까운지(0 범위 밖 ~ 1 바로 옆). 범위에 들어온 순간 바로 비켜 주고, 가까울수록 더 작아짐
export function setBgmNear(k: number) {
  near = Math.max(0, Math.min(1, k));
  const c = out && audioContext();
  if (!c || !out) return;
  // 매 화면마다 부르니 눈에 띄게 달라졌을 때만
  if (near === nearSent || (near > 0 && nearSent > 0 && Math.abs(near - nearSent) < 0.03)) return;
  nearSent = near;
  const on = near > 0;
  const tc = on ? 0.2 : 0.6; // 비킬 땐 빨리, 돌아올 땐 천천히
  out.cut.frequency.setTargetAtTime(on ? LOW_CUT : 10, c.currentTime, tc);
  out.duck.gain.setTargetAtTime(on ? 0.6 - 0.3 * near : 1, c.currentTime, tc);
}

// 설정에서 크기를 바꿀 때 — 음악이 안 나오는 중이면 대기실 곡을 잠깐 들려줌
export function previewBgm() {
  if (want && !previewTimer) return;
  clearTimeout(previewTimer);
  want = "lobby";
  previewTimer = window.setTimeout(() => {
    previewTimer = 0;
    setBgm(null);
  }, 5000);
  void apply();
}

onSettings(() => {
  const c = out && audioContext();
  if (c && out) out.master.gain.setTargetAtTime(getSettings().bgm, c.currentTime, 0.05);
  if (want) void apply();
});

// 새로고침해서 들어온 사람은 처음 누를 때부터 소리가 남
const wake = () => {
  if (want) unlockSfx();
};
window.addEventListener("pointerdown", wake);
window.addEventListener("keydown", wake);
// 폰은 다른 앱으로 넘어가면 음악도 멈춤(PC는 다른 창을 보면서 기다릴 수 있게 그대로)
if (matchMedia("(pointer: coarse)").matches) {
  document.addEventListener("visibilitychange", () => {
    if (!playing) return;
    const c = audioContext();
    if (document.hidden) c?.suspend().catch(() => undefined);
    else c?.resume().catch(() => undefined);
  });
}
if (import.meta.env.DEV) Object.assign(window, { __bgm: () => ({ want, playing: playing?.track ?? null, len: playing?.src.buffer?.duration, near, cut: out?.cut.frequency.value, duck: out?.duck.gain.value, master: out?.master.gain.value, state: audioContext()?.state }) });
