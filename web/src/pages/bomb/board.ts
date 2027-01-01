// 폭탄 돌리기 — 무대 뒤 전광판 그림(300×52 도트 기준). 글자는 Black Han Sans
import { PLAIN, plain } from "./font";
import { easeOut, back, hash, mk, mx, type RGB } from "./util";

export const LED_W = 300, LED_H = 52;
export const LED_FONT = "'Black Han Sans'";
export type Face = { name: string; sheet: HTMLCanvasElement | null; age: number; tick: number; u: number; spin: boolean };
export type BoardState = {
  t: number;
  ca: RGB; // 바탕색
  hot: number; tick: number; active: boolean;
  alive: number;
  dark: number; // 내 캐릭터를 가까이 볼 땐 어둡게
  show:
    | { k: "title"; age: number; sub: string | null }
    | { k: "count"; age: number; n: number }
    | { k: "ask"; age: number }
    | { k: "faces"; faces: Face[] }
    | { k: "boom"; age: number }
    | { k: "out"; names: string }
    | { k: "win"; age: number; name: string };
};
const WT: RGB = [244, 246, 255];
const SHOUT = 1.25; // "OO님에게 폭탄!"을 크게 띄우는 시간

export function createBoard(scale: number, dotted: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = LED_W * scale;
  canvas.height = LED_H * scale;
  const L = canvas.getContext("2d", { alpha: false })!;
  L.scale(scale, scale);
  // 전광판 점무늬
  const dots = document.createElement("canvas");
  dots.width = canvas.width;
  dots.height = canvas.height;
  {
    const g = dots.getContext("2d")!;
    g.fillStyle = "rgba(2,2,16,.28)";
    for (let y = scale - 1; y < dots.height; y += scale) g.fillRect(0, y, dots.width, 1);
    for (let x = scale - 1; x < dots.width; x += scale) g.fillRect(x, 0, 1, dots.height);
  }
  const font = (z: number, s: string) => (plain(s) ? `900 ${z * 0.98}px ${PLAIN}` : `400 ${z * 1.1}px ${LED_FONT}, sans-serif`);
  const text = (s: string, x: number, y: number, z: number, c: RGB, al: CanvasTextAlign = "left") => {
    L.font = font(z, s);
    L.textAlign = al;
    L.fillStyle = mk(c);
    L.fillText(s, x, y);
  };
  const wid = (s: string, z: number) => {
    L.font = font(z, s);
    return L.measureText(s).width;
  };
  const fit = (s: string, max: number, z: number) => {
    const w = wid(s, z);
    return w > max ? (z * max) / w : z;
  };
  // 그림자 달린 가운데 글자
  const big = (s: string, y: number, z: number, c: RGB, sh: RGB, max = LED_W - 20) => {
    const q = fit(s, max, Math.max(1, z));
    text(s, LED_W / 2 + 1, y + 1, q, sh, "center");
    text(s, LED_W / 2, y, q, c, "center");
  };
  const grad = (a: RGB, b: RGB) => {
    const q = L.createLinearGradient(0, 0, 0, LED_H);
    q.addColorStop(0, mk(a));
    q.addColorStop(1, mk(b));
    L.fillStyle = q;
    L.fillRect(0, 0, LED_W, LED_H);
  };

  function draw(s: BoardState) {
    const { t, show } = s, step = Math.floor(t * 60);
    L.textBaseline = "alphabetic";
    const rays = (c: RGB, a: number, sp = 1) => {
      L.fillStyle = mk(c, a);
      for (let i = 0; i < 14; i++) {
        const z = (i / 14) * 6.283 + t * 0.35 * sp;
        L.beginPath();
        L.moveTo(LED_W / 2, LED_H / 2 + 6);
        L.lineTo(LED_W / 2 + Math.cos(z) * 260, LED_H / 2 + Math.sin(z) * 260);
        L.lineTo(LED_W / 2 + Math.cos(z + 0.22) * 260, LED_H / 2 + Math.sin(z + 0.22) * 260);
        L.fill();
      }
    };
    const bg = mx(s.ca, [190, 24, 44], s.active ? s.hot * 0.7 * (0.6 + 0.4 * s.tick) : 0);
    grad(mx(bg, [6, 6, 24], 0.55), mx(bg, [6, 6, 24], 0.15));
    const count = (x: number, y: number) => {
      text("생존", x, y + 1, 14, [96, 210, 255], "center");
      text(String(s.alive), x, y + 27, 27, WT, "center");
    };
    if (show.k === "boom") {
      const inv = show.age < 0.13 || (show.age > 0.29 && show.age < 0.37);
      grad(inv ? [255, 222, 120] : [255, 96, 40], inv ? [255, 160, 60] : [180, 14, 40]);
      rays(inv ? [255, 244, 190] : [255, 190, 80], 0.5, 6);
      const j = show.age < 0.5 ? (step % 4 < 2 ? 1 : -1) : 0;
      L.save();
      L.translate(j, 0);
      big("펑!", 41, 40 + 8 * Math.exp(-show.age * 6), inv ? [200, 26, 40] : [255, 250, 226], [60, 6, 24]);
      L.restore();
    } else if (show.k === "win") {
      grad([255, 176, 50], [214, 84, 20]);
      rays([255, 226, 120], 0.45, 2);
      big("우승", 18, 15, [255, 252, 230], [90, 30, 10]);
      big(show.name, 45, 28 * back(show.age / 0.3), [255, 255, 255], [90, 30, 10]);
    } else if (show.k === "out") {
      grad([24, 10, 34], [84, 16, 40]);
      big(show.names, 24, 21, WT, [30, 8, 30]);
      big("탈락", 46, 19, [255, 110, 92], [30, 8, 30]);
    } else if (show.k === "title") {
      const u = back(show.age / 0.4);
      rays([90, 170, 255], 0.16);
      if (show.sub) {
        big("폭탄 돌리기", 32 + (1 - u) * 34, 32, WT, [6, 10, 50]);
        text(show.sub, LED_W / 2, 47, 11, [150, 226, 255], "center");
      } else big("폭탄 돌리기", 38 + (1 - u) * 34, 38, WT, [6, 10, 50]);
    } else if (show.k === "count") {
      grad([255, 90, 50], [170, 16, 44]);
      rays([255, 190, 90], 0.35, 5);
      big(`폭탄 ${show.n}개!`, 40, 38 * back(show.age / 0.3), WT, [70, 6, 24]);
    } else if (show.k === "ask") {
      rays([255, 230, 160], 0.12, 3);
      text("누가 받을까" + ".".repeat(1 + (Math.floor(show.age * 4) % 3)), LED_W / 2 - 72, 36, 26, WT);
    } else {
      const face = (f: Face, cx: number, sc: number) => {
        const j = (1 - back(f.age / 0.3)) * 26, k = (step >> 3) % 6;
        L.save();
        L.fillStyle = "rgba(255,240,210,.16)";
        L.beginPath();
        L.arc(cx, 26, 21, 0, 7);
        L.fill();
        L.beginPath();
        L.rect(cx - 22, 0, 44, LED_H);
        L.clip();
        L.imageSmoothingEnabled = false;
        if (f.sheet) L.drawImage(f.sheet, (18 + k) * 16, 0, 16, 27, Math.round(cx - 8 * sc), Math.round(LED_H - 26 * sc + j + 2), 16 * sc, 27 * sc);
        L.restore();
      };
      const half = (x0: number, x1: number, f: Face, wide: boolean, xe = x1, k = 0) => {
        const w = x1 - x0, shout = f.age < SHOUT, hit = f.age < 0.1;
        L.save();
        L.beginPath();
        L.rect(x0, 0, w, LED_H);
        L.clip();
        const q = L.createLinearGradient(0, 0, 0, LED_H);
        q.addColorStop(0, mk(hit ? [255, 250, 220] : shout ? [255, 104, 44] : mx([46, 16, 52], [170, 30, 44], f.tick * 0.8)));
        q.addColorStop(1, mk(hit ? [255, 210, 120] : shout ? [196, 18, 48] : mx([20, 8, 34], [104, 12, 38], f.tick * 0.8)));
        L.fillStyle = q;
        L.fillRect(x0, 0, w, LED_H);
        if (shout && !hit) {
          L.fillStyle = "rgba(255,214,120,.22)";
          for (let i = -1; i < 12; i++) {
            const X = x0 + ((((i * 26 + t * 90) % (w + 52)) + w + 52) % (w + 52)) - 26;
            L.beginPath();
            L.moveTo(X, 0);
            L.lineTo(X + 11, 0);
            L.lineTo(X - 7, LED_H);
            L.lineTo(X - 18, LED_H);
            L.fill();
          }
        }
        const fx = x0 + (wide ? 36 : 24);
        face(f, fx, 2);
        const tx = fx + (wide ? 30 : 21), mw = xe - tx - (wide ? 8 : 3), sl = (1 - easeOut(f.age / 0.22)) * 40, YL: RGB = [255, 232, 120];
        if (wide && shout) {
          const tail = "님에게 폭탄!", z = Math.min(33, (33 * mw) / (wid(f.name, 33) + wid(tail, 33))), w1 = wid(f.name, z), X = tx + (mw - w1 - wid(tail, z)) / 2 + sl;
          text(f.name, X + 1.2, 39.2, z, [90, 6, 26]);
          text(tail, X + w1 + 1.2, 39.2, z, [90, 6, 26]);
          text(f.name, X, 38, z, YL);
          text(tail, X + w1, 38, z, WT);
        } else {
          const z = fit(f.name, mw, wide ? 28 : 22);
          text(f.name, tx + sl + 1, wide ? 29 : 25, z, [70, 6, 26]);
          text(f.name, tx + sl, wide ? 28 : 24, z, shout ? YL : WT);
          if (shout) text("님에게 폭탄!", tx + sl * 1.4, 43, fit("님에게 폭탄!", mw, 16), WT);
          else if (f.spin) text("누가 받을까", tx, 43, fit("누가 받을까", mw, 14), [170, 178, 232]);
          else
            for (let i = 0; i < Math.floor(mw / 5); i++) {
              const hh = 2 + Math.round((3 + 9 * f.tick * hash(i + (step >> 2) + k * 9)) * (0.5 + 0.5 * f.u));
              L.fillStyle = mk(mx([255, 170, 90], [255, 64, 52], f.u));
              L.fillRect(tx + i * 5, 46 - hh, 4, hh);
            }
        }
        L.restore();
      };
      const [a, b] = show.faces;
      if (!a) count(LED_W / 2, 17);
      else if (!b) {
        if (a.age < SHOUT) half(0, LED_W, a, true);
        else {
          half(52, LED_W, a, true);
          count(26, 16);
        }
      } else {
        half(0, 136, a, false, 123);
        half(169, LED_W, b, false, LED_W - 3, 1);
        const slab = (x0: number, x1: number, c: string) => {
          L.fillStyle = c;
          L.beginPath();
          L.moveTo(x0, 0);
          L.lineTo(x1, 0);
          L.lineTo(x1 - 8, LED_H);
          L.lineTo(x0 - 8, LED_H);
          L.fill();
        };
        slab(132, 176, mk([10, 8, 34]));
        slab(131, 132.6, mk([255, 120, 80], 0.9));
        slab(175, 176.6, mk([255, 120, 80], 0.9));
        count(150, 16);
      }
    }
    if (dotted) L.drawImage(dots, 0, 0, LED_W, LED_H);
    if (s.dark > 0) {
      L.fillStyle = `rgba(4,5,18,${s.dark})`;
      L.fillRect(0, 0, LED_W, LED_H);
    }
  }
  return { canvas, draw };
}
