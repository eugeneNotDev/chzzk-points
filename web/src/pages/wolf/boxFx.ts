// 아이템 상자 그림과 여는 연출 — 맵 도트와 같은 크기의 점으로만 그림(매끈한 원·도형을 쓰면 도트 화면에서 겉돎).
// 닫힘 → 여는 동안 1px씩 덜컹거리며 뚜껑 틈으로 빛이 새고 바닥에 먼지 → 열리면 빛기둥·금빛 조각, 아이템이 떠올랐다가 연 사람에게 들어감.
import { FRAME_H, TILE } from "./sprites";

const HOT = [255, 242, 199], WARM = [255, 204, 107], DUST = [219, 199, 158];
const css = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const ease = (u: number) => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

const HOLD = 0.95; // 아이템이 떠 있는 시간(초)
const FLY = 0.38; // 연 사람에게 날아가는 시간
const END = 2.6; // 빛까지 다 사라지는 시간

type Dust = { at: number; side: number; sp: number; up: number; life: number; big: boolean };
export type BoxFx = {
  x: number; y: number; // 칸
  knockAt: number; // 마지막으로 덜컹거린 시각(ms)
  openAt: number; // 열린 시각(ms). -1 아직, -Infinity 예전에 열림
  by: number; // 연 사람 번호(받는 소리를 낸 뒤엔 -2)
  opener: number; // 아이템이 날아갈 사람
  icon: string | null;
  dust: Dust[];
  bits: { vx: number; vy: number; life: number; n: number }[];
  motes: { x: number; sp: number; delay: number; life: number; ph: number }[];
};
export function newBoxFx(x: number, y: number, opened: boolean): BoxFx {
  return { x, y, knockAt: -1e9, openAt: opened ? -Infinity : -1, by: -1, opener: -1, icon: null, dust: [], bits: [], motes: [] };
}

// 여는 중일 때 매 프레임 — 덜컹거릴 때가 됐으면 true(그때 소리를 냄). 열릴 때가 가까울수록 자주
export function boxKnock(b: BoxFx, now: number, prog: number) {
  if (now - b.knockAt < 620 - 420 * prog) return false;
  b.knockAt = now;
  b.dust = b.dust.filter((d) => now - d.at < d.life * 1000);
  for (let i = 0; i < 3 + Math.floor(5 * prog); i++) b.dust.push({ at: now, side: Math.random() < 0.5 ? -1 : 1, sp: rnd(6, 26), up: rnd(8, 26), life: rnd(0.25, 0.5), big: Math.random() < 0.4 });
  return true;
}

export function boxOpened(b: BoxFx, now: number, by: number, icon: string | null) {
  b.openAt = now;
  b.by = b.opener = by;
  b.icon = icon;
  b.bits = Array.from({ length: 34 }, () => ({ vx: rnd(-70, 70), vy: rnd(50, 130), life: rnd(0.35, 0.8), n: Math.random() < 0.33 ? 2 : 1 }));
  b.motes = Array.from({ length: 30 }, () => ({ x: rnd(-13, 13), sp: rnd(16, 60), delay: rnd(0, 1.2), life: rnd(0.6, 1.2), ph: rnd(0, 6) }));
}

const since = (b: BoxFx, now: number) => (b.openAt < 0 ? (b.openAt === -Infinity ? Infinity : -1) : (now - b.openAt) / 1000);

// 상자 자체 + 먼지 + 틈으로 새는 빛줄(캐릭터와 앞뒤를 맞춰 그림). prog < 0이면 안 여는 중
export function drawBox(g: CanvasRenderingContext2D, img: CanvasImageSource, b: BoxFx, now: number, prog: number) {
  const X = b.x * TILE, Y = (b.y - 1) * TILE;
  const s = since(b, now), u = (now - b.knockAt) / 1000;
  const shaking = s < 0 && prog >= 0 && u < 0.13;
  const jx = shaking ? (Math.floor(u * 45) % 2 ? 1 : -1) : 0, jy = shaking && u < 0.05 ? -1 : 0;
  const f = s >= 0 ? (s === Infinity ? 6 : Math.min(6, 1 + Math.floor(s * 15))) : shaking ? 1 : 0;
  g.drawImage(img, f * 32, 0, 32, 64, X + jx, Y + jy, 32, 64);
  const gx = X + 16, gy = Y + 34; // 뚜껑 틈
  for (const d of b.dust) {
    const q = (now - d.at) / 1000 / d.life;
    if (q < 0 || q >= 1) continue;
    const n = d.big && q < 0.5 ? 2 : 1;
    g.fillStyle = css(DUST, 0.75 * (1 - q));
    g.fillRect(Math.round(gx + d.side * (13 + d.sp * q)), Math.round(Y + 48 - d.up * q * (1 - q) * 2), n, n);
  }
  if (s < 0 && prog >= 0 && (f === 1 || prog > 0.35)) {
    const a = leakOf(u, prog) * (f === 1 ? 1 : 0.55);
    for (let i = -10; i <= 10; i++) {
      g.fillStyle = css(HOT, a * (1 - Math.abs(i) / 14));
      g.fillRect(gx + i + jx - 1, gy - 1 + jy, 1, 1);
    }
  }
}
const leakOf = (u: number, prog: number) => (0.25 + 0.75 * prog) * (0.35 + 0.65 * Math.exp(-Math.min(u, 9) * 7));

// 빛을 맵 도트 크기로 뭉개 그리는 작은 판(160×176, 상자 뚜껑 틈이 (80, 120))
const LW = 160, LH = 176, LX = 80, LY = 120;
let low: CanvasRenderingContext2D | null = null;
function lowCtx() {
  if (!low) {
    const c = document.createElement("canvas");
    c.width = LW;
    c.height = LH;
    low = c.getContext("2d")!;
  }
  low.setTransform(1, 0, 0, 1, 0, 0);
  low.globalCompositeOperation = "source-over";
  low.globalAlpha = 1;
  low.clearRect(0, 0, LW, LH);
  return low;
}
// 바닥·벽을 따뜻하게 밝히는 빛(원래 색에 곱해지듯 밝아짐)
function glow(g: CanvasRenderingContext2D, gx: number, gy: number, r: number, k: number) {
  const l = lowCtx();
  const grd = l.createRadialGradient(LX, LY, 0, LX, LY, r);
  for (let i = 0; i <= 8; i++) {
    const e = Math.exp(-((i / 8) ** 2) * 3.6) - Math.exp(-3.6);
    grd.addColorStop(i / 8, `rgb(${Math.round(118 * k * e)},${Math.round(84 * k * e)},${Math.round(28 * k * e)})`);
  }
  l.fillStyle = grd;
  l.fillRect(0, 0, LW, LH);
  g.globalCompositeOperation = "color-dodge";
  g.drawImage(l.canvas, gx - LX, gy - LY);
  g.globalCompositeOperation = "source-over";
}

// 빛·금빛 조각·아이템 — 어둠을 덮은 뒤 그 위에. alpha: 시야 가장자리에서 흐려지는 정도, to: 연 사람의 가슴 자리(px, 없으면 제자리)
export function drawBoxFx(g: CanvasRenderingContext2D, b: BoxFx, now: number, prog: number, alpha: number, to: { x: number; y: number } | null) {
  const s = since(b, now);
  if (s === Infinity || s > END || alpha <= 0) return;
  const gx = b.x * TILE + 16, gy = (b.y - 1) * TILE + 34;
  if (s < 0) {
    if (prog < 0) return;
    const leak = leakOf((now - b.knockAt) / 1000, prog);
    glow(g, gx, gy, 38 + 30 * prog, leak * 0.75 * alpha);
    // 틈 위로 퍼지는 짧은 빛살
    const h = Math.round(10 + 26 * prog);
    for (let j = 1; j <= h; j++) {
      const m = (1 - j / h) ** 1.6 * leak * 0.4 * alpha, w = Math.round(9 + j * 0.3);
      g.fillStyle = css(WARM, m * 0.6);
      g.fillRect(gx - w, gy - j, w * 2, 1);
      g.fillStyle = css(WARM, m * 0.6);
      g.fillRect(gx - Math.round(w * 0.6), gy - j, Math.round(w * 0.6) * 2, 1);
    }
    return;
  }
  const out = Math.max(0, 1 - Math.max(0, s - HOLD - FLY) / (END - HOLD - FLY));
  glow(g, gx, gy - 8, 78, ease(s / 0.18) * (1 - 0.62 * ease((s - 0.25) / 1.1)) * out * alpha);
  // 빛기둥 — 가로줄마다 폭이 조금씩 넓어지고 세로결이 흐름
  const top = gy - 12;
  const I = ease(s / 0.12) * (1 - 0.7 * ease((s - 0.2) / 1)) * out * alpha;
  const hh = 95 * ease(s / 0.35);
  g.globalCompositeOperation = "lighter";
  if (I > 0.01)
    for (let dx = -26; dx < 26; dx++) {
      const sh = 0.82 + 0.18 * Math.sin(dx * 0.9 + s * 3);
      const y0 = Math.max(0, (Math.abs(dx + 0.5) - 9) / 0.2); // 이 세로줄은 이 높이부터 빛기둥 안
      const k = Math.max(0, 1 - Math.abs(dx + 0.5) / 28) ** 1.2;
      for (let j = Math.floor(y0 / 4) * 4; j < hh; j += 4) {
        g.fillStyle = css(WARM, k * (1 - j / hh) * I * 0.42 * sh);
        g.fillRect(gx + dx, Math.round(top - j) - 4, 1, 4);
      }
    }
  g.globalCompositeOperation = "source-over";
  for (const p of b.bits) {
    const u = s / p.life;
    if (u >= 1) continue;
    g.fillStyle = css(u < 0.4 ? HOT : WARM, (1 - u) ** 0.7 * alpha);
    g.fillRect(Math.round(gx + p.vx * s), Math.round(top - p.vy * s + 120 * s * s), p.n, p.n);
  }
  for (const m of b.motes) {
    const u = (s - m.delay) / m.life;
    if (u <= 0 || u >= 1) continue;
    g.fillStyle = css(HOT, Math.sin(u * Math.PI) * 0.9 * alpha);
    g.fillRect(Math.round(gx + m.x + 3 * Math.sin(u * 6 + m.ph)), Math.round(top + 6 - m.sp * u), 1, 1);
  }
  const fl = Math.min(1, Math.max(0, (s - HOLD) / FLY)), q = fl * fl;
  const tx = to ? to.x : gx, ty = to ? to.y : gy - 24;
  if (b.icon && fl < 1) {
    const im = pixelIcon(b.icon);
    const ix = gx + (tx - gx) * q;
    const iy0 = gy - 2 - 37 * ease(s / 0.42) - 6 * Math.sin(Math.min(1, s / 0.6) * Math.PI) - (s > 0.6 ? 1.5 * Math.sin(s * 3.2) : 0);
    const iy = iy0 + (ty - iy0) * q - 14 * Math.sin(fl * Math.PI);
    const w = fl > 0.45 ? Math.max(6, Math.round(ICON * (1 - (fl - 0.45) * 1.2))) : ICON;
    g.globalAlpha = alpha;
    g.drawImage(im.icon, Math.round(ix - w / 2), Math.round(iy - w / 2), w, w);
    if (s < 0.22) {
      g.globalAlpha = alpha * (1 - s / 0.22);
      g.drawImage(im.flash, Math.round(ix - w / 2), Math.round(iy - w / 2), w, w);
    }
    g.globalAlpha = 1;
  }
  // 받은 순간 — 점들이 사방으로 톡 튐
  const u = (s - HOLD - FLY) / 0.45;
  if (b.icon && u > 0 && u < 1)
    for (let i = 0; i < 10; i++) {
      const an = (i * Math.PI) / 5, r = 5 + 16 * ease(u), n = u < 0.4 ? 2 : 1;
      g.fillStyle = css(HOT, (1 - u) * alpha);
      g.fillRect(Math.round(tx + Math.cos(an) * r), Math.round(ty + Math.sin(an) * r), n, n);
    }
}
// 연 사람의 가슴 높이(px) — 발 위치에서
export const chestY = (y: number) => y * TILE + 8 - FRAME_H * 0.42;

// 이모지를 맵 도트 크기로 뭉개고 색 수를 줄인 뒤 진한 외곽선을 두름(한 번 만들어 두고 씀)
const ICON = 26;
const icons = new Map<string, { icon: HTMLCanvasElement; flash: HTMLCanvasElement }>();
function pixelIcon(ch: string) {
  const old = icons.get(ch);
  if (old) return old;
  const mk = (n: number) => {
    const c = document.createElement("canvas");
    c.width = c.height = n;
    return c;
  };
  const IN = ICON - 4, K = 4; // K배로 크게 그린 뒤 K×K칸씩 평균
  const big = mk(IN * K), bg = big.getContext("2d", { willReadFrequently: true })!;
  bg.font = `${Math.round(IN * K * 0.8)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  bg.textAlign = "center";
  bg.textBaseline = "middle";
  bg.fillText(ch, (IN * K) / 2, (IN * K) / 2 + K);
  const src = bg.getImageData(0, 0, IN * K, IN * K).data;
  const icon = mk(ICON), ig = icon.getContext("2d")!, out = ig.createImageData(ICON, ICON);
  const on = new Uint8Array(ICON * ICON);
  for (let y = 0; y < IN; y++)
    for (let x = 0; x < IN; x++) {
      let r = 0, gr = 0, bl = 0, a = 0;
      for (let j = 0; j < K; j++)
        for (let i = 0; i < K; i++) {
          const p = ((y * K + j) * IN * K + x * K + i) * 4;
          r += src[p] * src[p + 3];
          gr += src[p + 1] * src[p + 3];
          bl += src[p + 2] * src[p + 3];
          a += src[p + 3];
        }
      if (a < 120 * K * K) continue;
      const o = (y + 2) * ICON + x + 2, st = (v: number) => Math.min(255, Math.round(v / a / 28) * 28);
      on[o] = 1;
      out.data.set([st(r), st(gr), st(bl), 255], o * 4);
    }
  for (let y = 0; y < ICON; y++)
    for (let x = 0; x < ICON; x++) {
      const o = y * ICON + x;
      if (!on[o] && ((x > 0 && on[o - 1]) || (x < ICON - 1 && on[o + 1]) || (y > 0 && on[o - ICON]) || (y < ICON - 1 && on[o + ICON]))) out.data.set([38, 34, 58, 255], o * 4);
    }
  ig.putImageData(out, 0, 0);
  const flash = mk(ICON), fg = flash.getContext("2d")!;
  fg.drawImage(icon, 0, 0);
  fg.globalCompositeOperation = "source-in";
  fg.fillStyle = css(HOT, 1);
  fg.fillRect(0, 0, ICON, ICON);
  const r = { icon, flash };
  icons.set(ch, r);
  return r;
}
