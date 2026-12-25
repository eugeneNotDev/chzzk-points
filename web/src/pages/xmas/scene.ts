// 편지 트리 그림 계산 — 시안(팬보드 크리스마스 편지 트리 시안)의 값을 그대로 옮김.
// 좌표는 712×640 상자 기준이고, 화면에선 퍼센트로 바꿔서 크기에 맞게 늘고 줄어듦.
export const W = 712;
export const H = 640;

function makeRng(seed0: number) {
  let seed = seed0;
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const S = { sx: 0.88, sy: 0.84, ox: 28.6, oy: 2 };
const P = (x: number, y: number) => ({ x: x * S.sx + S.ox, y: y * S.sy + S.oy });
export const APEX = P(372, 138);

const BASE_PTS = [
  [300, 250], [345, 254], [255, 372], [325, 376], [205, 500], [300, 504], [170, 622],
  [444, 250], [399, 254], [489, 372], [419, 376], [539, 500], [444, 504], [574, 622],
  [270, 626], [372, 630], [474, 626], [372, 694],
  [372, 214], [392, 306], [352, 318], [372, 402], [318, 440], [426, 440], [268, 548], [372, 478], [476, 548], [332, 574], [414, 574], [372, 560],
];
const TIERS: [number, number, number][] = [[138, 254, 74], [206, 376, 120], [312, 504, 170], [430, 626, 206]];

export type Pt = { x: number; y: number };
export type Dot = { x: number; y: number; s: number; c: string; op: number; anim: string | null };

// 편지 순서대로 별이 놓일 자리. 30통까지는 시안 자리(섞은 순서), 그 뒤는 트리 안 아무 곳.
export function starSlots(n: number): Pt[] {
  const rng = makeRng(23);
  const pts = BASE_PTS.map(([x, y]) => P(x, y));
  const order = pts.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const out = order.map((i) => pts[i]);
  const extra = makeRng(77);
  while (out.length < n) {
    const k = Math.floor(extra() * TIERS.length);
    const [y0, y1, hw] = TIERS[k];
    const v = 0.35 + extra() * 0.65;
    const y = y0 + v * (y1 - y0);
    const x = 372 + (extra() * 2 - 1) * hw * v * 0.85;
    out.push(P(x, y));
  }
  return out.slice(0, n);
}

// 트리 몸통(빛 가루) — 편지가 많을수록 조금씩 밝아짐
export function treeDust(count: number): Dot[] {
  const rng = makeRng(101);
  const glowK = 0.5 + (0.5 * Math.min(count, 30)) / 30;
  const dust: Dot[] = [];
  const N = 720;
  const cols = ["#ffe9b8", "#ffe9b8", "#ffe9b8", "#fff7e6", "#ffffff", "#d8e4ff"];
  const addDot = (x: number, y: number, base: number) => {
    const q = P(x, y);
    const tw = rng() < 0.22;
    dust.push({
      x: q.x,
      y: q.y,
      s: rng() < 0.75 ? 1.5 : 2.4,
      c: cols[Math.floor(rng() * cols.length)],
      op: Math.min(1, base * glowK * (0.45 + rng() * 0.55)),
      anim: tw ? `${(2 + rng() * 3).toFixed(1)}s ease-in-out ${(-rng() * 5).toFixed(1)}s infinite` : null,
    });
  };
  TIERS.forEach(([y0, y1, hw], k) => {
    const n = Math.round((N * (0.12 + k * 0.08)) / 0.72);
    for (let i = 0; i < n; i++) {
      const v = Math.sqrt(rng());
      const y = y0 + v * (y1 - y0);
      const w = hw * v;
      const r = rng();
      const e = 1 - Math.pow(1 - r, 2.2);
      const sgn = rng() < 0.5 ? -1 : 1;
      addDot(372 + sgn * e * w, y + (rng() - 0.5) * 6, 0.35 + 0.65 * e * v);
    }
    for (let i = 0; i < Math.round(hw / 3); i++) {
      const f = rng() * 2 - 1;
      addDot(372 + f * hw * 0.98, y1 - Math.abs(f) * 4 - rng() * 6, 0.9);
    }
  });
  for (let i = 0; i < 26; i++) addDot(360 + rng() * 24, 632 + rng() * 52, 0.45);
  const gauss = () => (rng() + rng() + rng() - 1.5) / 1.5;
  for (let i = 0; i < 170; i++) {
    const gx = gauss();
    addDot(372 + gx * 250, 650 + Math.abs(gauss()) * 34 + Math.abs(gx) * 6, (0.55 - Math.abs(gx) * 0.4) * (0.6 + (0.4 * Math.min(count, 30)) / 30));
  }
  return dust;
}

export type SkyDot = { x: number; y: number; s: number; op: number; anim: string | null };
export function skyDots(n = 150, seed = 7): SkyDot[] {
  const rng = makeRng(seed);
  const sky: SkyDot[] = [];
  for (let i = 0; i < n; i++) {
    const s = rng() < 0.85 ? 1 : 2;
    const tw = rng() < 0.2;
    sky.push({ x: rng() * 100, y: rng() * 100, s, op: 0.15 + rng() * 0.55, anim: tw ? `${(2 + rng() * 4).toFixed(1)}s ease-in-out ${(-rng() * 5).toFixed(1)}s infinite` : null });
  }
  return sky;
}

export type Flake = { left: number; top: number; size: number; op: number; blur: number; dur: number; sway: number; delay: number };
export function snowFlakes(times = 1): Flake[] {
  const rng = makeRng(311);
  const out: Flake[] = [];
  const layers: [number, number, number, number, number, number][] = [
    [28, 1.6, 0.45, 0, 18, 26],
    [20, 2.8, 0.7, 0, 11, 16],
    [9, 6, 0.55, 1.4, 7, 10],
  ];
  layers.forEach(([n, sz, op, bl, d0, d1]) => {
    for (let i = 0; i < n * times; i++) {
      const dur = d0 + rng() * (d1 - d0);
      out.push({ left: rng() * 100, top: rng() * 100, size: sz * (0.8 + rng() * 0.5), op: op * (0.7 + rng() * 0.3), blur: bl, dur, sway: 2.5 + rng() * 2.5, delay: -rng() * dur });
    }
  });
  return out;
}

export type Meteor = { x: number; y: number; len: number; dur: number; delay: number };
export function meteors(): Meteor[] {
  const rng = makeRng(512);
  const out: Meteor[] = [];
  for (let i = 0; i < 7; i++) out.push({ x: 249 + rng() * 427, y: rng() * 226 - 20, len: 180 + rng() * 90, dur: 7 + rng() * 3, delay: i * 1.3 + rng() * 0.8 });
  return out;
}

// 별 하나의 크기·반짝임(편지 id로 고정 — 새로고침해도 같은 모양)
export function starLook(id: number) {
  const r = makeRng(id * 9973 + 17);
  const big = r();
  return { core: 3 + big * 2.5, ray: Math.round(16 + big * 20), delay: r() * 5, dur: 3 + r() * 3 };
}

export const pctX = (x: number) => `${((x / W) * 100).toFixed(3)}%`;
export const pctY = (y: number) => `${((y / H) * 100).toFixed(3)}%`;
