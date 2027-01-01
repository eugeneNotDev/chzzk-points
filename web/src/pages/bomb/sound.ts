// 폭탄 돌리기 — 배경음악과 효과음(public/assets/audio/bomb, scripts/make-bomb-sound.py로 만든 것).
// 음악: 참가한 사람의 대기실(lobby) → 대기·탈락 뒤(ready) → 뽑는 동안(draw, 한 번만) → 폭탄이 도는 동안(play 위에 다급할수록 rush가 겹침)
import { getSettings, onSettings } from "./settings";

const FX = ["tick", "pass", "get", "boom", "dash", "slip", "roll", "lock", "count", "alarm", "fall", "win", "peel"] as const;
export type Fx = (typeof FX)[number];
const LAP = (32 * 4 * 60) / 132 / 4; // 반복 조각 한 바퀴(초)
const LOBBY = (24 * 4 * 60) / 132; // 대기실 곡 한 바퀴
const FROM = 0.2; // 조각 앞뒤에 0.25초씩 여유가 있어서 이 안쪽만 반복하면 이음새가 안 들림

let ctx: AudioContext | null = null;
let music: GainNode | null = null, duck: GainNode | null = null, effects: GainNode | null = null;
let silent = false;
const buffers = new Map<string, AudioBuffer>();
let loading = false;

function volumes() {
  if (!ctx) return;
  const s = getSettings();
  music!.gain.setTargetAtTime(silent ? 0 : s.bgm * 0.8, ctx.currentTime, 0.05);
  effects!.gain.setTargetAtTime(silent ? 0 : s.sfx, ctx.currentTime, 0.05);
}
onSettings(volumes);

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext;
  if (!AC) return null;
  ctx = new AC();
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -8;
  limit.ratio.value = 8;
  limit.connect(ctx.destination);
  music = ctx.createGain();
  duck = ctx.createGain();
  effects = ctx.createGain();
  music.connect(duck).connect(limit);
  effects.connect(limit);
  volumes();
  return ctx;
}
function loadAll() {
  if (loading || !ctx) return;
  loading = true;
  for (const n of ["bgm-lobby", ...FX, "bgm-ready", "bgm-play", "bgm-rush", "bgm-draw-a1", "bgm-draw-a2", "bgm-draw-b1", "bgm-draw-b2"])
    void fetch(`/assets/audio/bomb/${n}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ctx!.decodeAudioData(b))
      .then((b) => buffers.set(n, b))
      .catch(() => undefined);
}
// 브라우저는 한 번 누르기 전엔 소리를 막아서, 들어온 뒤 첫 클릭·키에서 켬(OBS는 바로 됨)
export function unlock() {
  const c = ensure();
  if (c?.state === "suspended") void c.resume();
  loadAll();
}
export function setSilent(on: boolean) {
  silent = on;
  volumes();
}

// delay: 몇 초 뒤에 낼지, rate: 음 높이
export function fx(name: Fx, vol = 1, { pan = 0, rate = 1, delay = 0 } = {}) {
  const b = buffers.get(name);
  if (!ctx || !b || silent || ctx.state !== "running") return;
  const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
  s.buffer = b;
  s.playbackRate.value = rate;
  g.gain.value = vol;
  p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
  s.connect(g).connect(p).connect(effects!);
  s.start(ctx.currentTime + Math.max(0, delay));
}

type Layer = { src: AudioBufferSourceNode; gain: GainNode };
let now: { key: string; layers: Layer[] } | null = null;
function layer(name: string, loop: boolean, at: number, vol: number, offset = 0): Layer | null {
  const b = buffers.get(name);
  if (!b || !ctx) return null;
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = b;
  if (loop) {
    src.loop = true;
    src.loopStart = FROM;
    src.loopEnd = FROM + (name === "bgm-lobby" ? LOBBY : LAP);
  }
  gain.gain.value = vol;
  src.connect(gain).connect(music!);
  src.start(at, loop ? FROM + 0.05 : offset);
  return { src, gain };
}
export function stopMusic(fade = 0.25) {
  if (!now || !ctx) return;
  for (const l of now.layers) {
    l.gain.gain.cancelScheduledValues(ctx.currentTime);
    l.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    l.src.stop(ctx.currentTime + fade * 2);
  }
  now = null;
}
// 매 프레임 불러도 됨 — 바뀔 때만 갈아 끼움. offset: 뽑기 음악을 중간부터 틀 때(초)
export function setMusic(key: "lobby" | "ready" | "play" | `draw-${"a" | "b"}${1 | 2}` | null, rush = 0, offset = 0) {
  if (!ctx || ctx.state !== "running") return;
  if (now?.key !== key) {
    if (key && !buffers.has(`bgm-${key}`)) return;
    stopMusic(key === "play" ? 0.06 : 0.35);
    if (!key) return;
    const at = ctx.currentTime + 0.01;
    const ls = key === "play" ? [layer("bgm-play", true, at, 1), layer("bgm-rush", true, at, 0)] : [layer(`bgm-${key}`, key === "ready" || key === "lobby", at, key === "lobby" ? 0.7 : key === "ready" ? 0.8 : 1, offset)];
    now = { key, layers: ls.filter((l): l is Layer => !!l) };
  }
  if (key === "play" && now && now.layers.length === 2) {
    now.layers[0].gain.gain.setTargetAtTime(Math.sqrt(1 - rush), ctx.currentTime, 0.2);
    now.layers[1].gain.gain.setTargetAtTime(Math.sqrt(rush), ctx.currentTime, 0.2);
  }
}
// 폭발 때 음악이 잠깐 비켜 줌
export function duckMusic(deep: number, sec: number) {
  if (!ctx) return;
  const g = duck!.gain, t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(1 - deep, t);
  g.linearRampToValueAtTime(1, t + sec);
}
