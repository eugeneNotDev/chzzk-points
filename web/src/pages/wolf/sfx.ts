// 늑대와 양떼 효과음 — scripts/make-wolf-sfx.py로 만든 소리(public/assets/audio/wolf)를 Web Audio로 재생.
// 크기는 상점 알림음과 비슷하게 파일에서 맞춰 둠. 설정의 효과음 크기를 곱해서 냄.
import { getSettings } from "./settings";

const NAMES = ["skill-warn", "skill-ok", "skill-fail", "task-start", "task-done", "caught", "hunt", "heartbeat", "locker-in", "locker-out", "sprint", "board-drop", "board-break", "door-open", "item-get", "item-use", "spray", "charm", "swing", "locker-search", "trap-set", "trap-snap", "lights-out", "signal", "wound", "box-knock", "box-open", "hook-spin", "hook-throw", "hook-hit", "mask-on", "mask-off", "bandage", "heal"] as const;
export type SfxName = (typeof NAMES)[number];

let ctx: AudioContext | null = null;
const buffers = new Map<SfxName, AudioBuffer>();
let loading: Promise<void> | null = null;

function ensure() {
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
  }
  if (!loading) {
    const c = ctx;
    loading = Promise.all(
      NAMES.map(async (n) => {
        // 소리 파일은 public/ 이라 사이트 맨 앞(/assets/…)에만 있음 — 베타(/beta/)에서도 같은 주소로 받음
        const res = await fetch(`/assets/audio/wolf/${n}.mp3`);
        buffers.set(n, await c.decodeAudioData(await res.arrayBuffer()));
      }),
    ).then(
      () => undefined,
      () => {
        loading = null; // 다음에 다시 시도
      },
    );
  }
  return ctx;
}

// 브라우저는 사용자가 한 번 누르거나 쳐야 소리를 냄 — 게임 화면에서 처음 입력이 들어올 때 깨움
export function unlockSfx() {
  const c = ensure();
  if (c && c.state === "suspended") c.resume().catch(() => undefined);
}

// 배경음악(bgm.ts)도 같은 장치를 씀
export function audioContext() {
  return ensure();
}

// 방송용 관전 화면은 소리를 안 냄(방송 PC의 게임 화면 소리와 겹치지 않게)
let silent = false;
export function setSfxSilent(on: boolean) {
  silent = on;
}

// 늑대가 가까우면 심장 소리가 묻히지 않게 다른 효과음을 줄임(0 그대로 ~ 1 가장 많이 줄임)
let duck = 0;
export function setSfxDuck(k: number) {
  duck = Math.max(0, Math.min(1, k));
}

export function playSfx(name: SfxName, volume = 1) {
  if (silent) return;
  const st = getSettings();
  const v = volume * st.sfx * (name === "heartbeat" ? st.heartbeat : 1 - 0.6 * duck);
  if (v <= 0) return;
  const c = ensure();
  const buf = buffers.get(name);
  if (!c || !buf || c.state !== "running") return;
  const src = c.createBufferSource();
  src.buffer = buf;
  if (name === "box-knock") src.playbackRate.value = 0.9 + Math.random() * 0.2; // 덜컹덜컹 되풀이될 때 똑같이 안 들리게
  const gain = c.createGain();
  gain.gain.value = Math.max(0, Math.min(1, v));
  src.connect(gain).connect(c.destination);
  src.start();
}
