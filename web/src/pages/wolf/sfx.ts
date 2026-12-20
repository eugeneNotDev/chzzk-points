// 늑대와 양떼 효과음 — scripts/make-wolf-sfx.py로 만든 소리(public/assets/audio/wolf)를 Web Audio로 재생.
// 크기는 상점 알림음과 비슷하게 파일에서 맞춰 둠. 음소거는 기기마다 기억.
const NAMES = ["skill-warn", "skill-ok", "skill-fail", "task-start", "task-done", "caught", "hunt", "heartbeat"] as const;
export type SfxName = (typeof NAMES)[number];

const MUTE_KEY = "chzzk_points_wolf_mute";
let ctx: AudioContext | null = null;
const buffers = new Map<SfxName, AudioBuffer>();
let loading: Promise<void> | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
})();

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

export function playSfx(name: SfxName, volume = 1) {
  if (muted) return;
  const c = ensure();
  const buf = buffers.get(name);
  if (!c || !buf || c.state !== "running") return;
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  gain.gain.value = Math.max(0, Math.min(1, volume));
  src.connect(gain).connect(c.destination);
  src.start();
}

export function isMuted() {
  return muted;
}
export function setMuted(on: boolean) {
  muted = on;
  try {
    localStorage.setItem(MUTE_KEY, on ? "1" : "0");
  } catch {
    /* 무시 */
  }
}
