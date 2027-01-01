// 옷장 상자를 여는 장면 — 게임 속 상자와 같은 그림·같은 도트 크기. 200×120칸에 그리고 화면에서 늘림.
// 덜컹거리다가 마지막 몇 번은 등급 색 빛이 먼저 새어 나옴 → 열리면 빛기둥과 함께 나온 옷을 입은 모습이 솟아오름.
import type { ItemPart, Tier } from "../../lib/wolfCloset";
import { WOLF_HTTP, type Look } from "../../lib/wolf";
import { dyeImage, hasHood, thumbUrl, type AnyPart } from "./sprites";

export const STAGE_W = 200;
export const STAGE_H = 120;
export const ROOM_URL = `${WOLF_HTTP}/maps/closet-room.png`; // 저택 맵의 옷장 방(200×126)
export const BOX_URL = `${WOLF_HTTP}/maps/box.png`;
export const OPEN_AT = [1.5, 1.7, 2.35]; // 등급마다 열리기까지(초)
export const REVEAL = 0.75; // 열리고 나서 이름이 뜨기까지
export const WAIT_AT = 0.45; // 서버 답을 기다리는 동안 멈춰 있는 시점(첫 덜컹 뒤)

const BX = 84, BY = 54; // 상자 그림(32×64) 왼쪽 위
const GX = BX + 16, GY = BY + 34; // 뚜껑 틈
const GLOW = [[214, 224, 240], [96, 164, 255], [255, 196, 84]];
const WARM = [255, 226, 176];
const KNOCKS = [0.12, 0.5, 0.82, 1.08, 1.28];
export const knocksOf = (tier: Tier) => [...KNOCKS, ...(tier ? [1.48] : []), ...(tier === 2 ? [1.64, 1.78, 1.9, 2.0, 2.09, 2.17, 2.24] : [])];

type Art = { room: HTMLImageElement; box: HTMLImageElement; parts: Record<AnyPart, HTMLImageElement> };
let art: Promise<Art> | null = null;
function image(src: string) {
  return new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => ok(i);
    i.onerror = () => no(new Error(src));
    i.src = src;
  });
}
export function loadStage() {
  art ??= (async () => {
    const names: AnyPart[] = ["body", "eyes", "outfit", "hair", "acc", "skin"];
    const [room, box, ...p] = await Promise.all([image(ROOM_URL), image(BOX_URL), ...names.map((n) => image(thumbUrl(n)))]);
    return { room, box, parts: Object.fromEntries(names.map((n, i) => [n, p[i]])) as Art["parts"] };
  })();
  art.catch(() => (art = null)); // 다음에 열 때 다시 시도
  return art;
}

const R = (i: number) => {
  const v = Math.sin(i * 71.3 + 5.1) * 43758.5;
  return v - Math.floor(v);
};
const ease = (u: number) => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;
const css = (c: number[], a: number) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const sheets = new Map<string, CanvasRenderingContext2D>();
function sheet(name: string, w: number, h: number) {
  let g = sheets.get(name);
  if (!g) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    sheets.set(name, (g = c.getContext("2d")!));
  }
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, w, h);
  return g;
}

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: number[], k: number) {
  if (k <= 0.01) return;
  const low = sheet("glow", STAGE_W, STAGE_H);
  const d = low.createRadialGradient(x, y, 0, x, y, r);
  for (let i = 0; i <= 8; i++) {
    const e = (Math.exp(-((i / 8) ** 2) * 3.6) - Math.exp(-3.6)) * k;
    d.addColorStop(i / 8, `rgb(${Math.min(255, Math.round(c[0] * e))},${Math.min(255, Math.round(c[1] * e))},${Math.min(255, Math.round(c[2] * e))})`);
  }
  low.fillStyle = d;
  low.fillRect(0, 0, STAGE_W, STAGE_H);
  g.globalCompositeOperation = "color-dodge";
  g.drawImage(low.canvas, 0, 0);
  g.globalCompositeOperation = "source-over";
}

// 내 캐릭터가 나온 것만 갈아입은 모습(32×64)
export type Prize = { part: ItemPart; index: number; tier: Tier };
function drawWorn(g: CanvasRenderingContext2D, a: Art, me: Look, p: Prize, x: number, y: number) {
  const put = (part: AnyPart, i: number, dye = 0) => g.drawImage(dyeImage(a.parts[part], dye), (i % 20) * 32, Math.floor(i / 20) * 64, 32, 64, x, y, 32, 64);
  if (p.part === "skin") return put("skin", p.index);
  put("body", p.part === "body" ? p.index : me.body);
  put("eyes", p.part === "eyes" ? p.index : me.eyes);
  if (p.part === "outfit") put("outfit", p.index);
  else if (p.part === "hair" && hasHood(me)) put("outfit", 0);
  else put("outfit", me.outfit, me.oc);
  // 후드를 쓴 모습이면 머리는 안 그림(머리가 나왔을 땐 후드를 벗고 보여 줌)
  if (p.part === "hair") put("hair", p.index);
  else if (!hasHood(p.part === "outfit" ? { ...me, outfit: p.index } : me)) put("hair", me.hair, me.hc);
  if (p.part === "acc") put("acc", p.index);
}

// t: 누른 뒤 지난 시간(초, 음수면 대기) · prize: 나올 것(모르면 null) · many: 열 번 열기 — 가장 좋은 등급의 빛만 보여 주고 옷은 카드로
export function drawStage(g: CanvasRenderingContext2D, a: Art, me: Look, now: number, t: number, prize: Prize | null, many = false) {
  const tier = prize?.tier ?? 0, C = GLOW[tier], op = OPEN_AT[tier], busy = t >= 0, s = t - op;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = 1;
  if (busy && s >= 0 && s < 0.3) g.translate(Math.round(Math.sin(now / 12) * (tier === 2 ? 3 : tier) * (1 - s / 0.3)), 0);
  g.drawImage(a.room, 0, 0);

  // 방은 어둡게, 상자 쪽만 등불처럼
  const dark = 0.62 + 0.2 * (busy ? Math.min(1, t / 0.5) : 0) * (tier === 2 && s < 0 ? 1 : 0.5);
  const d = g.createRadialGradient(GX, GY - 4, 12, GX, GY - 4, 118);
  d.addColorStop(0, `rgba(10,8,30,${dark - 0.5})`);
  d.addColorStop(0.42, `rgba(10,8,30,${dark - 0.1})`);
  d.addColorStop(1, `rgba(8,6,24,${Math.min(0.95, dark + 0.24)})`);
  g.fillStyle = d;
  g.fillRect(-4, 0, STAGE_W + 8, STAGE_H);

  // 덜컹 — 뒤로 갈수록 세게, 빛도 점점 등급 색으로
  const kn = knocksOf(tier);
  const n = busy ? kn.filter((k) => t >= k).length : 0, u = n ? t - kn[n - 1] : 9;
  const hot = Math.max(0, Math.min(1, (n - 2) / 2)), L = WARM.map((w, i) => w + (C[i] - w) * hot);
  const knock = busy && s < 0 && u < 0.12;
  const jx = knock ? (Math.floor(u * 45) % 2 ? 1 : -1) * (n > 4 ? 2 : 1) : 0, jy = knock && u < 0.05 ? -(n > 3 ? 2 : 1) : 0;
  const f = busy && s >= 0 ? Math.min(6, 1 + Math.floor(s * 16)) : knock ? 1 : 0;
  g.fillStyle = "rgba(6,4,18,.45)";
  g.fillRect(BX + 1, BY + 47, 30, 3);
  g.fillRect(BX + 4, BY + 50, 24, 1);
  g.drawImage(a.box, f * 32, 0, 32, 64, BX + jx, BY + jy, 32, 64);
  // 바닥 먼지
  if (busy && s < 0)
    for (let k = 0; k < n; k++)
      for (let i = 0; i < 5 + k * 2; i++) {
        const q = (t - kn[k]) / (0.25 + 0.3 * R(i + k * 9));
        if (q >= 1) continue;
        g.fillStyle = `rgba(222,204,170,${0.75 * (1 - q)})`;
        g.fillRect(Math.round(GX + (i % 2 ? 1 : -1) * (14 + (8 + 22 * R(i + 40)) * q)), Math.round(BY + 48 - 52 * R(i + 7) * q * (1 - q)), i % 3 ? 1 : 2, i % 3 ? 1 : 2);
      }

  if (!busy) {
    // 기다리는 동안 은은한 반짝임
    glow(g, GX, GY, 46, [70, 52, 26], 0.9 + 0.25 * Math.sin(now / 900));
    const seed = Math.floor(now / 3500);
    for (let i = 0; i < 5; i++) {
      const q = ((now / 1000 + R(i) * 4) % (2.6 + R(i + 9))) / 0.9;
      if (q > 1) continue;
      const x = Math.round(BX + 2 + 28 * R(i + 3 + seed)), y = Math.round(BY + 19 + 26 * R(i + 20 + seed)), al = Math.sin(q * Math.PI);
      g.fillStyle = `rgba(255,246,214,${al})`;
      g.fillRect(x, y, 1, 1);
      if (al > 0.6) {
        g.fillRect(x - 1, y, 3, 1);
        g.fillRect(x, y - 1, 1, 3);
      }
    }
    return;
  }

  if (s < 0) {
    // 뚜껑 틈으로 새는 빛
    const pr = Math.min(1, t / op), leak = n ? (0.25 + 0.75 * pr) * (0.35 + 0.65 * Math.exp(-u * 7)) : 0;
    glow(g, GX, GY, 34 + 44 * pr, L.map((v) => v * 0.5), leak * 1.1);
    if (f === 1 || pr > 0.35)
      for (let i = -11; i <= 11; i++) {
        g.fillStyle = css(L.map((v) => v + (255 - v) * 0.5), leak * (1 - Math.abs(i) / 14));
        g.fillRect(GX + i + jx, GY - 1 + jy, 1, 1);
      }
    const h = Math.round(8 + 34 * pr);
    g.globalCompositeOperation = "lighter";
    for (let j = 1; j <= h; j++) {
      const w = Math.round(9 + j * 0.32);
      g.fillStyle = css(L, (1 - j / h) ** 1.6 * leak * 0.34);
      g.fillRect(GX - w, GY - j, w * 2, 1);
    }
    g.globalCompositeOperation = "source-over";
    // 특별: 빛 알갱이가 상자로 빨려듦
    if (tier === 2)
      for (let i = 0; i < 40; i++) {
        const q = (t - 1.1 - R(i) * 0.9) / 0.42;
        if (q < 0 || q > 1) continue;
        const an = R(i + 5) * 6.28, r = 74 * (1 - q * q), z = q < 0.5 ? 2 : 1;
        g.fillStyle = css(q > 0.6 ? [255, 246, 214] : C, 0.25 + 0.75 * q);
        g.fillRect(Math.round(GX + Math.cos(an) * r), Math.round(GY + Math.sin(an) * r * 0.7), z, z);
      }
    return;
  }

  // 열림 — 빛, (희귀·특별) 도는 빛살, 빛기둥, 조각
  const I = ease(s / 0.1) * (1 - 0.55 * ease((s - 0.2) / 0.9)), top = GY - 12;
  glow(g, GX, GY - 10, 92 + tier * 24, C.map((v) => v * 0.46), I * (0.9 + tier * 0.2));
  g.globalCompositeOperation = "lighter";
  if (tier) {
    const cy = 42, nR = tier === 2 ? 12 : 8, turn = now / (tier === 2 ? 2600 : 3600);
    for (let y = 0; y < STAGE_H; y++)
      for (let x = 8; x < STAGE_W - 8; x++) {
        const dx = x - GX, dy = y - cy, r = Math.hypot(dx, dy);
        if (r < 13 || r > 92) continue;
        const q = ((Math.atan2(dy, dx) + turn) / 6.2832 + 2) * nR, w = Math.abs((q % 1) - 0.5) * 2;
        if (w > 0.42) continue;
        const al = Math.round((1 - w / 0.42) * (1 - r / 92) * I * (tier === 2 ? 0.34 : 0.2) * 14) / 14;
        if (al < 0.03) continue;
        g.fillStyle = css(C, al);
        g.fillRect(x, y, 1, 1);
      }
  }
  const hh = 110 * ease(s / 0.3);
  for (let x = -34; x < 34; x++) {
    const y0 = Math.max(0, (Math.abs(x + 0.5) - 10) / 0.16), k = Math.max(0, 1 - Math.abs(x + 0.5) / 34) ** 1.2 * (0.82 + 0.18 * Math.sin(x * 0.9 + s * 3));
    for (let j = Math.floor(y0 / 3) * 3; j < hh; j += 3) {
      g.fillStyle = css(C, k * (1 - j / (hh + 1)) * I * 0.34);
      g.fillRect(GX + x, Math.round(top - j) - 3, 1, 3);
    }
  }
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < [40, 70, 130][tier]; i++) {
    const q = s / (0.5 + 0.9 * R(i + 11));
    if (q >= 1) continue;
    const vx = (R(i) - 0.5) * (150 + 60 * tier), vy = 60 + 110 * R(i + 60), z = R(i + 90) < 0.3 ? 2 : 1;
    g.fillStyle = css(q < 0.35 ? [255, 250, 232] : i % 4 === 0 ? [255, 255, 255] : C, (1 - q) ** 0.7);
    g.fillRect(Math.round(GX + vx * s * (1 - 0.3 * q)), Math.round(top - vy * s + 110 * s * s), z, z);
  }
  if (s > 0.6)
    for (let i = 0; i < 14 + tier * 10; i++) {
      const p = 1.4 + R(i) * 1.6, q = ((s + R(i + 4) * p) % p) / p;
      g.fillStyle = css([255, 250, 230], Math.sin(q * Math.PI) * 0.85);
      g.fillRect(Math.round(GX + (R(i + 8) - 0.5) * 92 + 3 * Math.sin(q * 6 + i)), Math.round(92 - 86 * q), 1, 1);
    }

  // 나온 모습 — 상자에서 솟아올라 떠 있음. 테두리는 등급 색
  if (prize && !many) {
    const up = ease(s / 0.5), over = Math.sin(Math.min(1, s / 0.62) * Math.PI) * 7, bob = s > 0.7 ? Math.round(Math.sin((s - 0.7) * 2.6) * 1.4) : 0;
    const k = Math.min(1, 0.35 + s / 0.28), w = Math.round(34 * k), h = Math.round(66 * k);
    const x = GX - Math.round(w / 2), y = Math.round(BY - 6 - 40 * up - over + bob) + Math.round((66 - h) * 0.8);
    const body = sheet("body", 34, 66), line = sheet("line", 34, 66);
    drawWorn(body, a, me, prize, 1, 1);
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) line.drawImage(body.canvas, ox, oy);
    line.globalCompositeOperation = "source-in";
    line.fillStyle = s < 0.25 ? "#fff" : css(C, 1);
    line.fillRect(0, 0, 34, 66);
    g.drawImage(line.canvas, x, y, w, h);
    g.drawImage(body.canvas, x, y, w, h);
    if (s < 0.24) {
      body.globalCompositeOperation = "source-in";
      body.fillStyle = "#fff";
      body.fillRect(0, 0, 34, 66);
      g.globalAlpha = 1 - s / 0.24;
      g.drawImage(body.canvas, x, y, w, h);
      g.globalAlpha = 1;
    }
  }
  if (s < 0.24) {
    g.fillStyle = css([255, 255, 255], (1 - s / 0.24) ** 2 * (tier === 2 ? 0.75 : 0.35));
    g.fillRect(-4, 0, STAGE_W + 8, STAGE_H);
  }
}
