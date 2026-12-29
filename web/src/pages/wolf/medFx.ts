// 구급상자 연출 — 붕대가 아래부터 감기고 초록 십자가 떠오름. 끝나면 초록빛으로 번쩍. 서버가 알려 주는 진행에 맞춤
import { FRAME_H, TILE } from "./sprites";
export type Med = { by: number; to: number; t0: number; dur: number; done: boolean }; // by가 to를 치료(같으면 자기). done이면 t0 + dur이 끝난 순간
const R = (i: number) => {
  const v = Math.sin(i * 53.3 + 2.1) * 43758.5;
  return v - Math.floor(v);
};
export const medAt = (m: Med, now: number) => {
  const t = m.done ? (now - m.t0) / 1000 : Math.min(m.dur * 0.999, (now - m.t0) / 1000);
  return { ph: t < 0 ? "no" : t < m.dur ? "heal" : t < m.dur + 1.1 ? "done" : "no", t, u: Math.min(1, t / m.dur), a: t - m.dur };
};
let B: CanvasRenderingContext2D | null = null;
type Fr = { sx: number; sy: number };
// 몸을 감싸는 붕대 — 아래에서 위로 한 바퀴씩. 끝나면 초록빛으로 번쩍이고 사라짐
export function drawBandage(g: CanvasRenderingContext2D, sheet: CanvasImageSource, fr: Fr, x: number, y: number, m: Med, now: number) {
  const s = medAt(m, now);
  if (s.ph === "no" || s.a > 0.5) return;
  if (!B) {
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 64;
    B = c.getContext("2d", { willReadFrequently: true })!;
  }
  B.clearRect(0, 0, 32, 64);
  B.drawImage(sheet, fr.sx, fr.sy, 32, 64, 0, 0, 32, 64);
  const d = B.getImageData(0, 0, 32, 64),
    o = B.createImageData(32, 64),
    at = (px: number, py: number) => px >= 0 && px < 32 && py >= 0 && py < 64 && d.data[(py * 32 + px) * 4 + 3] > 100;
  const N = 5,
    prog = s.u * N;
  for (let j = 0; j < N; j++) {
    const k = Math.min(1, Math.max(0, prog - j));
    if (k <= 0) continue;
    const y0 = 55 - j * 4,
      dir = j % 2 ? -1 : 1;
    for (let i = 0; i < 32; i++) {
      const q = dir > 0 ? i : 31 - i;
      if (q > k * 32) continue;
      const yy = y0 - Math.round((i - 16) * 0.09 * dir);
      for (let r = 0; r < 3; r++) {
        if (!at(i, yy + r)) continue;
        const edge = !at(i - 1, yy + r) || !at(i + 1, yy + r);
        const c = edge ? [92, 92, 118] : r === 2 ? [198, 200, 216] : r === 0 ? [255, 255, 255] : [236, 238, 246];
        o.data.set([...c, 255], ((yy + r) * 32 + i) * 4);
      }
    }
  }
  B.putImageData(o, 0, 0);
  g.globalAlpha = s.a > 0 ? Math.max(0, 1 - s.a / 0.4) : 1;
  g.drawImage(B.canvas, x * TILE - 16, y * TILE - FRAME_H + 8);
  if (s.a > 0) {
    B.clearRect(0, 0, 32, 64);
    B.drawImage(sheet, fr.sx, fr.sy, 32, 64, 0, 0, 32, 64);
    B.globalCompositeOperation = "source-in";
    B.fillStyle = s.a < 0.08 ? "#f2fff8" : "#7dffc9";
    B.fillRect(0, 0, 32, 64);
    B.globalCompositeOperation = "source-over";
    g.globalAlpha = Math.max(0, 0.95 * (1 - s.a / 0.42));
    g.drawImage(B.canvas, x * TILE - 16, y * TILE - FRAME_H + 8);
  }
  g.globalAlpha = 1;
}
const plus = (g: CanvasRenderingContext2D, x: number, y: number, n: number, c: string, hi: string) => {
  // 외곽선 있는 도트 십자
  const w = n * 2 + 1;
  g.fillStyle = "#123a36";
  g.fillRect(x - n - 1, y - 1, w + 2, 3);
  g.fillRect(x - 1, y - n - 1, 3, w + 2);
  if (n > 2) {
    g.fillRect(x - n - 1, y - 2, w + 2, 5);
    g.fillRect(x - 2, y - n - 1, 5, w + 2);
  }
  g.fillStyle = c;
  if (n === 2) {
    g.fillRect(x - 2, y, 5, 1);
    g.fillRect(x, y - 2, 1, 5);
    g.fillStyle = hi;
    g.fillRect(x, y - 1, 1, 1);
  } else if (n > 1) {
    g.fillRect(x - n, y - 1, w, 3);
    g.fillRect(x - 1, y - n, 3, w);
    g.fillStyle = hi;
    g.fillRect(x - 1, y - n, 2, 1);
    g.fillRect(x - n, y - 1, n - 1, 1);
  } else {
    g.fillRect(x - 1, y, 3, 1);
    g.fillRect(x, y - 1, 1, 3);
  }
};
export function drawMedFx(g: CanvasRenderingContext2D, x: number, y: number, m: Med, now: number) {
  const s = medAt(m, now);
  if (s.ph === "no") return;
  const X = Math.round(x * TILE),
    Y = Math.round(y * TILE);
  const n = Math.floor(m.dur / 0.2);
  for (let i = 0; i < n; i++) {
    const st = i * 0.2 + 0.1,
      a = s.t - st,
      lf = 0.95 + 0.4 * R(i);
    if (a < 0 || a > lf) continue;
    const u = a / lf,
      sd = i % 2 ? 1 : -1;
    g.globalAlpha = Math.min(1, u * 6) * Math.min(1, 2.4 * (1 - u));
    plus(g, X + Math.round(sd * (13 + 7 * R(i + 5)) + 2 * Math.sin(a * 5 + i)), Math.round(Y + 2 - 40 * u * (0.7 + 0.3 * R(i + 3))), i % 3 === 0 ? 3 : i % 3 === 1 ? 2 : 1, "#3ee6a8", "#c9ffe8");
  }
  if (s.a > 0) {
    const t = s.a;
    for (let i = 0; i < 30; i++) {
      const lf = 0.35 + 0.4 * R(i + 31),
        u = t / lf;
      if (u >= 1) continue;
      const an = (i / 30) * 6.28 + 0.3 * R(i),
        d = 8 + (48 + 60 * R(i + 2)) * t * (1 - 0.45 * u),
        k = u < 0.5 && i % 3 === 0 ? 3 : u < 0.7 ? 2 : 1;
      g.globalAlpha = 1 - u;
      g.fillStyle = u < 0.25 ? "#f2fff8" : i % 2 ? "#3ee6a8" : "#9dffd8";
      g.fillRect(Math.round(X + Math.cos(an) * d), Math.round(Y - 14 + Math.sin(an) * d * 0.75), k, k);
    }
  }
  g.globalAlpha = 1;
}
