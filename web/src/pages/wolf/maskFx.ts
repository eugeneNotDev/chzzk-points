// 늑대 스킬 "양의 탈" 연출 — 머리부터 양털이 감싸 내려오며 다른 플레이어 모습으로 바뀌고, 벗을 땐 가운데가 갈라졌다가 탈이 조각나 날아감.
// 캐릭터 그림(32×64)의 점 단위로 섞어서 맵 도트와 크기가 맞음
import { FRAME_H, FRAME_W, TILE } from "./sprites";
export type Mask = { w: number; as: number; on: number; off: number; shook: boolean }; // w 늑대, as 흉내 내는 사람, on 쓰기 시작·off 벗기 시작(ms, 아직이면 Infinity)
export const ON = 0.6,
  OFF = 0.5; // 서버 maskOnSec·maskOffSec과 같게
const R = (i: number) => {
  const v = Math.sin(i * 91.7 + 1.3) * 43758.5;
  return v - Math.floor(v);
};
export function maskAt(m: Mask, now: number) {
  if (now < m.on) return { ph: "no", u: 0 };
  const a = (now - m.on) / 1000 / ON;
  if (a < 1) return { ph: "on", u: a };
  if (now < m.off) return { ph: "worn", u: 0 };
  const b = (now - m.off) / 1000 / OFF;
  return b < 1 ? { ph: "off", u: b } : { ph: "done", u: (b - 1) * OFF };
}
const mk = () => {
  const c = document.createElement("canvas");
  c.width = FRAME_W;
  c.height = FRAME_H;
  return c.getContext("2d", { willReadFrequently: true })!;
};
let A: CanvasRenderingContext2D, B: CanvasRenderingContext2D, C: CanvasRenderingContext2D;
type Fr = { sx: number; sy: number };
const CREAM = [
  [255, 251, 240],
  [240, 228, 208],
  [214, 196, 172],
];
// 탈을 쓰는 중: 머리부터 아래로 모습이 바뀌고 경계에 양털 빛 도트 줄
export function turnFrame(wolf: CanvasImageSource, sheep: CanvasImageSource, fr: Fr, u: number, now: number) {
  A ??= mk();
  B ??= mk();
  C ??= mk();
  for (const [g, s] of [
    [A, wolf],
    [B, sheep],
  ] as const) {
    g.clearRect(0, 0, 32, 64);
    g.drawImage(s, fr.sx, fr.sy, 32, 64, 0, 0, 32, 64);
  }
  const a = A.getImageData(0, 0, 32, 64),
    b = B.getImageData(0, 0, 32, 64),
    o = C.createImageData(32, 64),
    line = 2 + 66 * u,
    seed = Math.floor(now / 40);
  for (let x = 0; x < 32; x++) {
    const l = line + Math.round((R(x + seed * 7) - 0.5) * 5 + Math.sin(x * 0.7 + now / 60) * 1.5);
    for (let y = 0; y < 64; y++) {
      const p = (y * 32 + x) * 4,
        s = y < l ? b : a;
      for (let k = 0; k < 4; k++) o.data[p + k] = s.data[p + k];
      const d = l - y;
      if ((a.data[p + 3] > 100 || b.data[p + 3] > 100) && d >= -1 && d < 5) {
        const c = CREAM[d < 1 ? 0 : d < 3 ? 1 : 2];
        if (d < 3 || R(p + seed) < 0.5) o.data.set([c[0], c[1], c[2], 255], p);
      }
    }
  }
  C.putImageData(o, 0, 0);
  return C.canvas;
}
// 쓰는 동안 몸 둘레로 도는 양털 도트
export function drawWool(g: CanvasRenderingContext2D, x: number, y: number, m: Mask, now: number) {
  const t = (now - m.on) / 1000;
  if (t < 0 || t > ON + 0.5) return;
  const X = x * TILE,
    Y = y * TILE + 6;
  for (let i = 0; i < 46; i++) {
    const st = (i / 46) * ON * 0.95,
      a = t - st,
      lf = 0.28 + R(i) * 0.3;
    if (a < 0 || a > lf) continue;
    const u = a / lf,
      an = R(i + 9) * 6.28 + a * 5,
      r = 9 + 13 * u,
      hy = 46 * (1 - st / ON);
    const n = u < 0.35 ? 4 : u < 0.7 ? 3 : 1;
    const px = Math.round(X + Math.cos(an) * r),
      py = Math.round(Y - hy + Math.sin(an) * 5 + 10 * u * u);
    g.globalAlpha = Math.min(1, 1.6 * (1 - u));
    g.fillStyle = "#cdb99c";
    g.fillRect(px, py + 1, n, n);
    g.fillStyle = i % 3 ? "#fffaf0" : "#efe2cd";
    g.fillRect(px, py, n, n);
  }
  g.globalAlpha = 1;
}
// 벗는 중 앞부분: 탈이 부들거리며 가운데가 붉게 갈라짐. 뒷부분: 탈이 조각나 날아감
export const SPLIT = 0.55;
export function crackFrame(sheep: CanvasImageSource, fr: Fr, u: number, now: number) {
  A ??= mk();
  C ??= mk();
  A.clearRect(0, 0, 32, 64);
  A.drawImage(sheep, fr.sx, fr.sy, 32, 64, 0, 0, 32, 64);
  const a = A.getImageData(0, 0, 32, 64);
  let top = 64;
  for (let i = 3; i < a.data.length; i += 4)
    if (a.data[i] > 100) {
      top = Math.floor(i / 4 / 32);
      break;
    }
  const k = Math.min(1, u / SPLIT),
    len = (60 - top) * Math.min(1, k * 1.25);
  const put = (x: number, y: number, c: number[]) => {
    const p = (y * 32 + x) * 4;
    if (x >= 0 && x < 32 && y >= 0 && y < 64 && a.data[p + 3] > 100) a.data.set([...c, 255], p);
  };
  const DARK = [44, 8, 26],
    pulse = 0.5 + 0.5 * Math.sin(now / 45),
    RED = [255, Math.round(40 + 50 * pulse), Math.round(62 + 30 * pulse)];
  const path: number[] = [];
  let cx = 15,
    go = 1,
    left = 4;
  for (let y = top; y < 62; y++) {
    path.push(cx);
    cx += go * (y % 2);
    if (--left <= 0) {
      left = 3 + Math.floor(R(y) * 4);
      go = -go;
    }
    cx = Math.max(11, Math.min(20, cx));
  }
  // 옆으로 뻗는 잔금
  for (const [at, dir, n] of [
    [0.28, 1, 8],
    [0.46, -1, 9],
    [0.66, 1, 7],
  ]) {
    const y0 = Math.floor(path.length * at),
      grow = Math.floor(n * Math.max(0, Math.min(1, (k * 1.25 - at) * 3)));
    let y = top + y0;
    for (let q = 0; q < grow; q++) {
      if (q % 3 === 1) y += dir;
      put(path[y0] + dir * (2 + q), y, q > grow - 3 ? RED : DARK);
      if (q < grow - 3) put(path[y0] + dir * (2 + q), y + 1, RED);
    }
  }
  for (let q = 0; q < len && q < path.length; q++) {
    const taper = Math.sin(Math.min(1, q / Math.max(1, len) + 0.12) * Math.PI),
      w = Math.round(k * 2.4 * Math.max(0, taper) + 0.2 * R(q));
    for (let x = -w - 1; x <= w + 1; x++) put(path[q] + x, top + q, Math.abs(x) > w ? RED : DARK);
  }
  C.putImageData(a, 0, 0);
  return C.canvas;
}
let bits: { x: number; y: number; c: string }[] = [],
  bitKey = "";
export function drawShreds(g: CanvasRenderingContext2D, sheep: CanvasImageSource, fr: Fr, x: number, y: number, m: Mask, now: number) {
  const t = (now - m.off) / 1000 - OFF * SPLIT;
  if (t < 0 || t > 0.75) return;
  const key = m.off + "";
  if (key !== bitKey) {
    bitKey = key;
    bits = [];
    A ??= mk();
    A.clearRect(0, 0, 32, 64);
    A.drawImage(sheep, fr.sx, fr.sy, 32, 64, 0, 0, 32, 64);
    const d = A.getImageData(0, 0, 32, 64).data;
    for (let j = 0; j < 64; j += 2)
      for (let i = 0; i < 32; i += 2) {
        const p = (j * 32 + i) * 4;
        if (d[p + 3] > 100) bits.push({ x: i, y: j, c: `rgb(${d[p]},${d[p + 1]},${d[p + 2]})` });
      }
  }
  const X = Math.round(x * TILE) - 16,
    Y = Math.round(y * TILE) - FRAME_H + 8;
  bits.forEach((b, i) => {
    const s = b.x < 16 ? -1 : 1,
      q = Math.floor(b.y / 7) * 3 + (s > 0 ? 1 : 0),
      vx = s * (34 + 62 * R(q) + 26 * R(i)),
      vy = -(30 + 70 * R(q + 40) + 30 * R(i + 300)),
      lf = 0.42 + 0.32 * R(i + 77),
      u = t / lf;
    if (u >= 1) return;
    const tm = Math.max(0, t - 0.045),
      px = b.x + vx * tm * (1 - 0.35 * u),
      py = b.y + vy * tm + 260 * tm * tm,
      n = u < 0.6 ? 2 : 1;
    g.globalAlpha = Math.min(1, 2.2 * (1 - u));
    g.fillStyle = t < 0.06 ? "#fff6e4" : b.c;
    g.fillRect(Math.round(X + px), Math.round(Y + Math.min(py, 62)), t < 0.06 ? 2.5 : n, t < 0.06 ? 2.5 : n);
  });
  // 터지는 순간: 붉은 도트 불티 + 짧은 충격선
  for (let i = 0; i < 26; i++) {
    const lf = 0.2 + 0.3 * R(i + 5),
      u = t / lf;
    if (u >= 1) continue;
    const an = (i / 26) * 6.28 + R(i) * 0.4,
      d = 8 + (60 + 90 * R(i + 8)) * t * (1 - u * 0.4),
      n = R(i) < 0.4 && u < 0.6 ? 3 : 2;
    g.globalAlpha = 1 - u;
    g.fillStyle = u < 0.3 ? "#ffe0d0" : i % 2 ? "#ff4256" : "#ff8a6a";
    g.fillRect(Math.round(X + 16 + Math.cos(an) * d), Math.round(Y + 42 + Math.sin(an) * d * 0.8), n, n);
  }
  g.globalAlpha = 1;
}
