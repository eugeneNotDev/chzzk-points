// 무궁화 꽃이 피었습니다 — 배경음악과 효과음(public/assets/audio/mugung, scripts/make-mugung-sound.py로 만든 것).
// 음악: 대기실(lobby) → 외치는 동안(run, 눈을 뜨는 순간 뚝 끊김) → 눈을 뜬 동안(stare, 낮은 울림과 심장 소리)
import { getSettings, onSettings } from "../bomb/settings";

const FX = ["syl", "open", "shot", "bolt", "hit", "wrong", "fall", "step", "pass", "aimed", "close", "win", "lose", "dry"] as const;
export type Fx = (typeof FX)[number];
const LOOPS = { lobby: 0.7, run: 0.9, stare: 0.9 } as const;
export type Tune = keyof typeof LOOPS;
const PAD = 0.25; // 반복 곡은 앞뒤에 0.25초씩 여유가 있음 — 그 안쪽만 반복하면 이음새가 안 들림

let ctx: AudioContext | null = null;
let music: GainNode | null = null, effects: GainNode | null = null;
let silent = false, loading = false;
const buffers = new Map<string, AudioBuffer>();
let now: { key: Tune; src: AudioBufferSourceNode; gain: GainNode } | null = null;

function volumes() {
  if (!ctx) return;
  const s = getSettings();
  music!.gain.setTargetAtTime(silent ? 0 : s.bgm * 0.8, ctx.currentTime, 0.05);
  effects!.gain.setTargetAtTime(silent ? 0 : s.sfx, ctx.currentTime, 0.05);
}
onSettings(volumes);

// 브라우저는 한 번 누르기 전엔 소리를 막아서, 들어온 뒤 첫 클릭·키에서 켬(OBS는 바로 됨)
export function unlock() {
  if (!ctx) {
    if (!window.AudioContext) return;
    ctx = new AudioContext();
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -8;
    limit.ratio.value = 8;
    limit.connect(ctx.destination);
    music = ctx.createGain();
    effects = ctx.createGain();
    music.connect(limit);
    effects.connect(limit);
    volumes();
  }
  if (ctx.state === "suspended") void ctx.resume();
  if (loading) return;
  loading = true;
  for (const n of ["bgm-lobby", "bgm-run", "bgm-stare", ...FX])
    void fetch(`/assets/audio/mugung/${n}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ctx!.decodeAudioData(b))
      .then((b) => buffers.set(n, b))
      .catch(() => undefined);
}
export function setSilent(on: boolean) {
  silent = on;
  volumes();
}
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
export function stopMusic(fade = 0.25) {
  if (!now || !ctx) return;
  now.gain.gain.cancelScheduledValues(ctx.currentTime);
  now.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  now.src.stop(ctx.currentTime + fade * 2);
  now = null;
}
// 매 프레임 불러도 됨 — 바뀔 때만 갈아 끼움
export function setMusic(key: Tune | null) {
  if (!ctx || ctx.state !== "running" || now?.key === (key ?? undefined)) return;
  const b = key && buffers.get(`bgm-${key}`);
  if (key && !b) return;
  stopMusic(key === "stare" ? 0.05 : 0.4);
  if (!key || !b) return;
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = b;
  src.loop = true;
  src.loopStart = PAD;
  src.loopEnd = b.duration - PAD;
  gain.gain.value = LOOPS[key];
  src.connect(gain).connect(music!);
  src.start(ctx.currentTime + 0.01, PAD);
  now = { key, src, gain };
}
