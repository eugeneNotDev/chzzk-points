// 폭탄 돌리기 — 2D 그림 조각(폭탄, 바나나, 캐릭터 한 칸 꺼내기, 빛 번짐). 캐릭터는 늑대와 양떼 옷장의 모습을 그대로 씀.
import type { Look } from "../../lib/wolf";
import { characterSheet } from "../wolf/sprites";
import { hash, mk, newCanvas, type RGB } from "./util";

export const ROW = { idle: 0, walk: 1, hurt: 3 } as const;
// 캐릭터 그림은 2배로 저장돼 있어서 원래 도트 크기(한 칸 16×32)로 줄여 둠
const small = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const byLook = new WeakMap<Look, HTMLCanvasElement>();
export function sheetOf(look: Look): HTMLCanvasElement | null {
  const had = byLook.get(look);
  if (had) return had;
  const c = makeSheet(look);
  if (c) byLook.set(look, c);
  return c;
}
function makeSheet(look: Look): HTMLCanvasElement | null {
  const big = characterSheet(look, true);
  if (!big) return null;
  let c = small.get(big);
  if (!c) {
    const [n, g] = newCanvas(big.width / 2, big.height / 2);
    g.drawImage(big, 0, 0, n.width, n.height);
    small.set(big, (c = n));
  }
  return c;
}
// 한 가지 색으로만 칠한 모양(테두리·그림자·잔상)
const flats = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
export function flat(sheet: HTMLCanvasElement, color: string) {
  let m = flats.get(sheet);
  if (!m) flats.set(sheet, (m = new Map()));
  let c = m.get(color);
  if (!c) {
    const [n, g] = newCanvas(sheet.width, sheet.height);
    g.drawImage(sheet, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, n.width, n.height);
    m.set(color, (c = n));
  }
  return c;
}
// 색을 덮어 물들인 그림(유령·그을린 모습)
export function washed(sheet: HTMLCanvasElement, kind: "ghost" | "soot") {
  let m = flats.get(sheet);
  if (!m) flats.set(sheet, (m = new Map()));
  let c = m.get(kind);
  if (!c) {
    const [n, g] = newCanvas(sheet.width, sheet.height);
    g.drawImage(sheet, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = kind === "ghost" ? "rgba(150,212,255,.62)" : "rgba(28,24,34,.8)";
    g.fillRect(0, 0, n.width, n.height);
    m.set(kind, (c = n));
  }
  return c;
}
// 머리 꼭대기가 칸 위에서 몇 도트 아래인지 — 모자·귀 높이에 맞춰 폭탄을 띄움
const tops = new WeakMap<HTMLCanvasElement, number>();
export function topOf(sheet: HTMLCanvasElement) {
  let v = tops.get(sheet);
  if (v === undefined) {
    const [, g] = newCanvas(16, 32);
    g.drawImage(sheet, 18 * 16, 0, 16, 32, 0, 0, 16, 32);
    const d = g.getImageData(0, 0, 16, 32).data;
    v = 8;
    for (let i = 3; i < d.length; i += 4)
      if (d[i] > 100) {
        v = (i >> 2) >> 4;
        break;
      }
    tops.set(sheet, v);
  }
  return v;
}

function bombImage(lit: boolean, r: number) {
  const S = Math.ceil(r * 2 + 6), [c, g] = newCanvas(S, S + 6), cx = S / 2 - 0.5, cy = S / 2 + 4.5;
  const pal: RGB[] = lit ? [[255, 244, 206], [255, 176, 108], [250, 96, 66], [206, 40, 50], [140, 20, 48]] : [[222, 232, 255], [126, 136, 184], [74, 76, 120], [46, 45, 80], [28, 26, 50]];
  for (let y = 0; y < S + 6; y++)
    for (let x = 0; x < S; x++) {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
      if (d > r + 0.5) continue;
      if (d > r - 0.55) g.fillStyle = lit ? "#64102a" : "#12101f";
      else {
        const n = (dx * -0.62 + dy * -0.78) / r + Math.sqrt(Math.max(0, 1 - (d * d) / r / r)) * 0.35;
        let k = n > 0.78 ? 1 : n > 0.22 ? 2 : n > -0.36 ? 3 : 4;
        if (Math.hypot(dx + r * 0.38, dy + r * 0.42) < r * 0.2) k = 0;
        if (k === 4 && d > r - 2) k = 3;
        g.fillStyle = mk(pal[k]);
      }
      g.fillRect(x, y, 1, 1);
    }
  const X = Math.round(cx), t = Math.round(cy - r) - 2;
  const o = (x: number, y: number, w: number, h: number, f: string) => {
    g.fillStyle = f;
    g.fillRect(x, y, w, h);
  };
  o(X - 3, t, 7, 5, "#12101f");
  o(X - 2, t + 1, 5, 2, lit ? "#ffd9a0" : "#b9c0e4");
  o(X - 2, t + 3, 5, 1, lit ? "#d8764e" : "#6d729c");
  o(X, t - 1, 2, 1, "#8a6a4c");
  o(X + 1, t - 2, 2, 1, "#c69a68");
  o(X + 2, t - 3, 2, 1, "#8a6a4c");
  return c;
}
// 네 가지 크기 × [평소, 번쩍]
export const BOMBS = [5.6, 6.2, 6.8, 7.5].map((r) => [bombImage(false, r), bombImage(true, r)] as const);
export const bombUrl = (() => {
  const made: (string | undefined)[] = [];
  return (lit: boolean) => (made[+lit] ??= BOMBS[3][+lit].toDataURL());
})();

export const PEEL = (() => {
  const [c, g] = newCanvas(13, 9);
  const m = [".....KKK.....", "....KyhyK....", "....KyyyK....", "..KKyhyyKKK..", ".KyhyKyyKyhK.", "KyhyKKhyKKyyK", "KyyK.KyyK.KyK", ".KK..KoyK.KK.", "......KK....."];
  const p: Record<string, string> = { K: "#5a3a2a", y: "#ffd23e", h: "#fff09a", o: "#c98a2e" };
  m.forEach((r, y) =>
    [...r].forEach((q, x) => {
      if (!p[q]) return;
      g.fillStyle = p[q];
      g.fillRect(x, y, 1, 1);
    }),
  );
  return c;
})();

const glows = new Map<string, HTMLCanvasElement>();
export function glowOf(c: RGB) {
  const k = c.join();
  let v = glows.get(k);
  if (!v) {
    const [n, g] = newCanvas(64, 64), q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, mk(c, 1));
    q.addColorStop(0.4, mk(c, 0.4));
    q.addColorStop(1, mk(c, 0));
    g.fillStyle = q;
    g.fillRect(0, 0, 64, 64);
    glows.set(k, (v = n));
  }
  return v;
}

export function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) {
  g.fillStyle = c;
  const X = Math.round(x), Y = Math.round(y);
  for (let j = -Math.ceil(r); j <= r; j++) {
    const w = Math.round(Math.sqrt(Math.max(0, r * r - j * j)));
    if (w) g.fillRect(X - w, Y + j, w * 2, 1);
  }
}

// 객석 — 어두운 양 머리 윤곽(네루들). 몇 가지를 섞어 씀
const FANS = [0, 1, 2, 3].map((v) => {
  const [c, g] = newCanvas(20, 22);
  const ink = (light: string, dark: string, up: number) => {
    const d = (x: number, y: number, r: number, f: string) => disc(g, x, y - up, r, f);
    for (const [x, y, r] of [[10, 8, 6], [5, 9, 4], [15, 9, 4], [7, 5, 4], [13, 5, 4], [10, 20, 8]]) d(x, y, r + (v & 1 ? 0.4 : 0), light);
    d(10, 11, 4.4, dark);
    if (v < 2) {
      d(3, 11, 2, dark);
      d(17, 11, 2, dark);
    } else {
      d(4, 4, 2, dark);
      d(16, 4, 2, dark);
    }
  };
  ink("#2a3054", "#11142a", 0.9);
  ink("#191d38", "#0b0d1e", 0);
  return c;
});
export const fan = (k: number) => FANS[Math.floor(hash(k) * FANS.length) % FANS.length];
