// 늑대 스킬 "갈고리" 연출 — 머리 위에서 돌리기(바닥 조준선) → 사슬이 출렁이며 날아감 → 걸리면 팽팽해지며 끌려옴 / 빗나가면 감아들임.
// 판정은 서버가 하고, 여기선 서버 소식(던짐·걸림·빗나감)을 받아 시간대로 그림. 맵 도트와 같은 크기의 점으로만 그림
import { TILE } from "./sprites";

export type HookRules = { wind: number; speed: number; range: number; stop: number; pull: number };
export type Hook = {
  w: number;
  dir: number;
  sx: number;
  sy: number;
  t0: number;
  r: HookRules;
  hit: { at: number; v: number; x: number; y: number } | null; // 걸린 시각·사람·그때 자리
  miss: { at: number; len: number } | null;
  heard: number; // 이미 낸 소리 단계(1 날아감)
};
const BACK = 0.4; // 빗나간 뒤 감아들이는 시간
const DX = [1, 0, -1, 0],
  DY = [0, -1, 0, 1];
const PAL: Record<string, string> = { O: "#191a2b", D: "#4a5170", M: "#7a83a3", L: "#b9c2dc", H: "#f4f6ff", R: "#ff3d55", r: "#a81e3a", P: "#ffb0ae" };
function pixels(rows: string[]) {
  const c = document.createElement("canvas");
  c.width = rows[0].length;
  c.height = rows.length;
  const g = c.getContext("2d")!;
  rows.forEach((s, y) =>
    [...s].forEach((k, x) => {
      if (!PAL[k]) return;
      g.fillStyle = PAL[k];
      g.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}
const LINK_A = [".OOOOO.", "OHLLLMO", "OLO.OMO", "OMMMDDO", ".OOOOO."];
const LINK_B = ["OOOOOO", "HLLLMD", "OOOOOO"];
const OPEN = [
  "......OOOOO.....",
  "....OOHLLLLOO...",
  "...OHLLMMMLLLO..",
  "..OHLMOOOOOMLLO.",
  ".OLLMO.....OMLLO",
  "OOLMDO......OMLO",
  "OHRRMDO......OO.",
  "ORPRrDO.........",
  "OMRrMDO......OO.",
  "OOMMDO......OMLO",
  ".OMMDO.....OMMLO",
  "..OMMDOOOOOMMMO.",
  "...ODMMMMMMMDO..",
  "....OODDDDDOO...",
  "......OOOOO.....",
];
const SHUT = [
  "................",
  ".....OOOOO......",
  "...OOHLLLLOO....",
  "..OHLLMMMLLLO...",
  ".OLLMOOOOOMLLO..",
  "OOLMDO...OOMLLO.",
  "OHRRMDO...OOMLO.",
  "ORPRrDO....OOO..",
  "OMRrMDO...OOMLO.",
  "OOMMDO...OOMMLO.",
  ".OMMDOOOOOMMMO..",
  "..ODMMMMMMMDO...",
  "...OODDDDDOO....",
  ".....OOOOO......",
  "................",
];
let sprites: { a: HTMLCanvasElement; b: HTMLCanvasElement; open: HTMLCanvasElement; shut: HTMLCanvasElement } | null = null;
const sp = () => (sprites ??= { a: pixels(LINK_A), b: pixels(LINK_B), open: pixels(OPEN), shut: pixels(SHUT) });
const rnd = (i: number) => {
  const v = Math.sin(i * 127.1 + 3.7) * 43758.5;
  return v - Math.floor(v);
};

export type HookState = { ph: "wind" | "fly" | "stop" | "pull" | "back" | "end"; d: number; u: number }; // d: 갈고리 끝까지 거리(칸), u: 단계 진행 0~1
export function hookAt(h: Hook, now: number): HookState {
  const t = (now - h.t0) / 1000;
  if (h.hit) {
    const a = (now - h.hit.at) / 1000,
      far = (h.hit.x - h.sx) * DX[h.dir] + (h.hit.y - h.sy) * DY[h.dir];
    if (a < h.r.stop) return { ph: "stop", d: far, u: a / h.r.stop };
    const u = (a - h.r.stop) / h.r.pull;
    return u < 1 ? { ph: "pull", d: far + (Math.min(1, far) - far) * pullK(u), u } : { ph: "end", d: Math.min(1, far), u: 1 };
  }
  if (h.miss) {
    const a = (now - h.miss.at) / 1000;
    if (a < h.r.stop) return { ph: "stop", d: h.miss.len, u: a / h.r.stop };
    const u = (a - h.r.stop) / BACK;
    return u < 1 ? { ph: "back", d: h.miss.len * (1 - u * u), u } : { ph: "end", d: 0, u: 1 };
  }
  if (t < h.r.wind) return { ph: "wind", d: 0, u: Math.max(0, t / h.r.wind) };
  const d = (t - h.r.wind) * h.r.speed;
  if (d > h.r.range + h.r.speed * 0.8) return { ph: "end", d: 0, u: 1 }; // 결과 소식을 못 받음
  return { ph: "fly", d: Math.min(h.r.range, d), u: Math.min(1, d / h.r.range) };
}
const pullK = (u: number) => u * 0.45 + u * u * 0.55; // 서버(tickHook)와 같은 식
// 걸린 사람이 지금 있어야 할 자리(끌려오는 동안만). 끝난 뒤엔 서버 위치를 따름
export function victimAt(h: Hook, now: number) {
  if (!h.hit) return null;
  const s = hookAt(h, now);
  if (s.ph !== "stop" && s.ph !== "pull") return null;
  const k = s.ph === "stop" ? 0 : pullK(s.u),
    near = Math.min(1, (h.hit.x - h.sx) * DX[h.dir] + (h.hit.y - h.sy) * DY[h.dir]);
  return { x: h.hit.x + (h.sx + DX[h.dir] * near - h.hit.x) * k, y: h.hit.y + (h.sy + DY[h.dir] * near - h.hit.y) * k };
}
// 다 끝나서 치워도 되는지(불꽃·먼지까지)
export const hookGone = (h: Hook, now: number) => hookAt(h, now).ph === "end" && now - (h.hit?.at ?? h.miss?.at ?? h.t0) > 1200;

// 바닥 조준선(준비하는 동안) — 네루가 보고 피할 수 있게. 벽·닫힌 문까지만(len 칸)
export function drawAim(g: CanvasRenderingContext2D, h: Hook, now: number, len: number) {
  const s = hookAt(h, now);
  if (s.ph !== "wind") return;
  g.save();
  g.translate(Math.round(h.sx * TILE), Math.round(h.sy * TILE + 3));
  g.rotate([0, -Math.PI / 2, Math.PI, Math.PI / 2][h.dir]);
  const L = len * TILE,
    head = (1 - (1 - Math.min(1, s.u * 2.4)) ** 3) * L;
  for (let x = 18; x < head; x++) {
    const a = 0.1 + 0.3 * s.u,
      f = Math.min(1, (L - x) / 26);
    g.fillStyle = `rgba(255,70,90,${a * f * 0.55})`;
    g.fillRect(x, -11, 1, 22); // 판정 폭(hookWidth)에 가깝게
    if ((((x - now / 7) % 16) + 16) % 16 >= 9) continue;
    g.fillStyle = `rgba(255,120,130,${a * f * 1.6})`;
    g.fillRect(x, -12, 1, 1);
    g.fillRect(x, 11, 1, 1);
  }
  g.restore();
}

// 준비하는 동안 머리 위에서 갈고리를 돌림(점점 빨라짐)
export function drawSpin(g: CanvasRenderingContext2D, h: Hook, now: number) {
  const s = hookAt(h, now);
  if (s.ph !== "wind") return;
  const t = (now - h.t0) / 1000,
    X = Math.round(h.sx * TILE),
    Y = Math.round(h.sy * TILE - 47),
    sg = h.dir === 2 ? -1 : 1;
  const at = (q: number) => {
    const an = sg * (q * 13 + q * q * 15),
      r = 13 + 7 * s.u;
    return [Math.round(Math.cos(an) * r), Math.round(Math.sin(an) * r * 0.42)];
  };
  for (let k = 14; k > 0; k--) {
    if (t - k * 0.009 < 0) continue;
    const [x, y] = at(t - k * 0.009);
    g.globalAlpha = 0.5 * (1 - k / 15);
    g.fillStyle = k < 6 ? "#ffb0ae" : "#ff5a6b";
    g.fillRect(X + x - 1, Y + y - 1, 3, 3);
  }
  g.globalAlpha = 1;
  const [x, y] = at(t);
  for (let k = 1; k < 7; k++) {
    const px = Math.round((x * k) / 7),
      py = Math.round((y * k) / 7);
    g.fillStyle = "#191a2b";
    g.fillRect(X + px - 2, Y + py - 2, 4, 4);
    g.fillStyle = k % 2 ? "#b9c2dc" : "#7a83a3";
    g.fillRect(X + px - 1, Y + py - 1, 2, 2);
  }
  g.save();
  g.translate(X + x, Y + y);
  if (x < 0) g.scale(-1, 1);
  g.drawImage(sp().shut, -6, -7);
  g.restore();
}

// 사슬과 갈고리
export function drawHook(g: CanvasRenderingContext2D, h: Hook, now: number) {
  const s = hookAt(h, now);
  if (s.ph === "wind" || s.ph === "end") return;
  const { a, b, open, shut } = sp();
  g.save();
  g.translate(Math.round(h.sx * TILE), Math.round(h.sy * TILE - 11));
  if (h.dir === 2) g.scale(-1, 1);
  else if (h.dir === 1) g.rotate(-Math.PI / 2);
  else if (h.dir === 3) g.rotate(Math.PI / 2);
  const D = s.d * TILE - (h.hit ? 9 : 4),
    x0 = 9;
  // 날아갈 땐 뒤가 출렁이고, 걸리면 팽팽하게 떨림
  const amp = s.ph === "fly" ? 5 * (1 - s.u * 0.5) : s.ph === "stop" ? 3.2 * (1 - s.u) : s.ph === "back" ? 4 * (1 - s.u) : 0.9 * (1 - s.u);
  const tight = s.ph === "stop" || s.ph === "pull";
  const wave = (x: number) => Math.round(Math.sin(Math.min(1, Math.max(0, (x - x0) / Math.max(1, D - x0))) * Math.PI) * amp * Math.sin(x * (tight ? 0.16 : 0.085) - now / (s.ph === "stop" ? 9 : 26)));
  for (let pass = 0; pass < 2; pass++)
    for (let k = 0, x = D - 15; x > x0 - 6; k++, x -= 5) {
      if ((k % 2 === 1) !== (pass === 0)) continue;
      const im = k % 2 ? a : b;
      g.globalAlpha = x < x0 ? 0.5 : 1;
      g.drawImage(im, Math.round(x), wave(x) - (im.height >> 1));
    }
  g.globalAlpha = 1;
  if (s.ph === "fly")
    for (let i = 0; i < 9; i++) {
      const l = Math.min(D - 24, 8 + rnd(i + Math.floor(now / 33)) * 26); // 늑대 뒤로 삐져나오지 않게
      if (l < 3) continue;
      g.fillStyle = `rgba(255,${120 + i * 10},${130 + i * 8},.55)`;
      g.fillRect(Math.max(x0, Math.round(D - 14 - l - rnd(i) * 14)), Math.round((rnd(i * 7 + Math.floor(now / 50)) - 0.5) * 20), Math.round(l), 1);
    }
  g.drawImage(h.hit || s.ph === "back" ? shut : open, Math.round(D - 9), -7 + (s.ph === "stop" ? Math.round(Math.sin(now / 8) * 2 * (1 - s.u)) : 0));
  g.restore();
}

// 닿은 순간 도트 불꽃 + 끌려오는 동안 바닥 먼지·끌린 자국
export function drawHookBits(g: CanvasRenderingContext2D, h: Hook, now: number) {
  const at = h.hit?.at ?? h.miss?.at;
  if (at === undefined) return;
  const t = (now - at) / 1000;
  if (t > 1.1) return;
  const ex = h.hit ? h.hit.x : h.sx + DX[h.dir] * h.miss!.len,
    ey = h.hit ? h.hit.y : h.sy + DY[h.dir] * h.miss!.len;
  const cx = ex * TILE - DX[h.dir] * (h.hit ? 5 : 0),
    cy = ey * TILE - 11;
  for (let i = 0; i < 26; i++) {
    const lf = 0.18 + rnd(i + 90) * 0.3,
      u = t / lf;
    if (u >= 1) continue;
    const an = h.hit ? rnd(i) * 6.28 : Math.atan2(-DY[h.dir], -DX[h.dir]) + (rnd(i) - 0.5) * 2.4;
    const d = (50 + rnd(i + 50) * 110) * t * (1 - u * 0.4),
      n = rnd(i + 20) < 0.35 && u < 0.5 ? 2 : 1;
    g.globalAlpha = (1 - u) ** 0.6;
    g.fillStyle = u < 0.35 ? "#fff6dc" : i % 3 ? "#ffcf6b" : "#ff6a5e";
    g.fillRect(Math.round(cx + Math.cos(an) * d), Math.round(cy + Math.sin(an) * d * 0.8 + 60 * t * t), n, n);
  }
  if (t < 0.12) {
    g.globalAlpha = 1 - t / 0.12;
    g.fillStyle = "#fffaf0";
    const r = Math.round(6 + 90 * t),
      hf = Math.round(r / 2);
    for (const [x, y, w, k] of [
      [-r, 0, r * 2, 1],
      [0, -r, 1, r * 2],
      [-3, -3, 7, 7],
      [-hf, -1, r, 3],
      [-1, -hf, 3, r],
    ])
      g.fillRect(Math.round(cx + x), Math.round(cy + y), w, k);
  }
  if (h.hit && t > h.r.stop) {
    const far = (h.hit.x - h.sx) * DX[h.dir] + (h.hit.y - h.sy) * DY[h.dir],
      cur = hookAt(h, now).d;
    const fade = Math.max(0, 1 - Math.max(0, t - h.r.stop - h.r.pull) / 0.5);
    g.globalAlpha = 0.3 * fade;
    g.fillStyle = "#2a2436";
    for (let k = 0; k < (far - cur) * TILE; k++) {
      if (rnd(k) < 0.25) continue;
      const p = far * TILE - k,
        x = Math.round(h.sx * TILE + DX[h.dir] * p),
        y = Math.round(h.sy * TILE + DY[h.dir] * p + 6);
      g.fillRect(DX[h.dir] ? x : x - 5, DX[h.dir] ? y - 2 : y, 1, 1);
      g.fillRect(DX[h.dir] ? x : x + 4, DX[h.dir] ? y + 2 : y, 1, 1);
    }
    for (let i = 0; i < 34; i++) {
      const b = h.r.stop + (i / 34) * h.r.pull,
        a = t - b,
        lf = 0.32 + rnd(i) * 0.25;
      if (a < 0 || a > lf) continue;
      const u = a / lf,
        v = victimAt(h, h.hit.at + b * 1000) ?? h.hit,
        n = u < 0.4 ? 3 : u < 0.75 ? 2 : 1;
      g.globalAlpha = 0.75 * (1 - u);
      g.fillStyle = i % 3 ? "#dcd3c2" : "#a89c8c";
      g.fillRect(Math.round(v.x * TILE + DX[h.dir] * (5 + 14 * u) + (rnd(i + 5) - 0.5) * 14), Math.round(v.y * TILE + 7 - 13 * u * (0.4 + rnd(i + 9)) + DY[h.dir] * 6), n, n);
    }
  }
  g.globalAlpha = 1;
}
