// 폭탄 돌리기 — 하는 법. 규칙마다 게임에서 쓰는 그림(캐릭터·폭탄·바나나)으로 짧은 장면을 되풀이해 보여 줌.
import { useEffect, useRef } from "react";
import { DEFAULT_LOOK, savedLook, type Look } from "../../lib/wolf";
import { useBomb } from "../../lib/bomb";
import { BOMBS, disc, flat, glowOf, PEEL, ROW, sheetOf, washed } from "./art";
import { TOUCH } from "./settings";
import { clamp, easeOut, hash, mix, mk, mx, smooth, type RGB } from "./util";
import styles from "./Bomb.module.css";

const W = 96, H = 72, K = 5; // 96×72 도트 장면을 5배로 그림
const A: Look = { ...DEFAULT_LOOK, hair: 32, outfit: 7 }, B: Look = { ...DEFAULT_LOOK, body: 1, hair: 55, outfit: 38 }, C: Look = { ...DEFAULT_LOOK, body: 2, hair: 101, outfit: 69 };
type G = CanvasRenderingContext2D;
type Who = { dir?: number; walk?: boolean; bomb?: number | null; edge?: string; kind?: "ghost"; slip?: number };

// 진짜 무대처럼 뒤로 갈수록 좁아지는 바닥(가로 7칸 × 세로 4칸)
const HY = 20; // 바닥 뒤쪽 끝
const px = (x: number, y: number) => W / 2 + (x - 3.5) * mix(13.2, 17.4, y / 4);
const py = (y: number) => HY + y * 12 + y * y * 0.55;
function floor(g: G, t: number, state: (x: number, y: number) => number = () => 0) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#160f3a");
  sky.addColorStop(0.27, "#0a0b26");
  sky.addColorStop(1, "#05060f");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const quad = (x0: number, y0: number, x1: number, y1: number) => {
    g.beginPath();
    g.moveTo(px(x0, y0), py(y0));
    g.lineTo(px(x1, y0), py(y0));
    g.lineTo(px(x1, y1), py(y1));
    g.lineTo(px(x0, y1), py(y1));
    g.closePath();
  };
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 7; x++) {
      const s = state(x, y); // 0 평소 · 1 빨갛게 깜빡 · 2 떨어짐
      if (s === 2) continue;
      const w = 0.5 + 0.5 * Math.sin(x * 0.8 + y * 0.9 - t * 1.1 + Math.sin(y * 1.7 + t * 0.6)), sweep = Math.max(0, Math.sin(x * 0.62 + y * 0.35 - t * 1.5)) ** 6;
      const hue: RGB = s ? [235, 40, 52] : mx([24, 70, 210], [30, 170, 230], w), lit = s ? 0.95 : 0.3 + 0.28 * w + 0.4 * sweep;
      const cx = px(x + 0.5, y + 0.5), cy = py(y + 0.5), q = g.createRadialGradient(cx, cy, 1, cx, cy, 11);
      q.addColorStop(0, mk(mx([4, 6, 20], hue, Math.min(1, lit * 1.1))));
      q.addColorStop(1, mk(mx([4, 6, 20], hue, lit * 0.66)));
      g.fillStyle = q;
      quad(x + 0.025, y + 0.03, x + 0.975, y + 0.97);
      g.fill();
      g.lineWidth = 0.3;
      g.strokeStyle = mk(mx(hue, [255, 255, 255], 0.25), 0.4);
      quad(x + 0.07, y + 0.08, x + 0.93, y + 0.92);
      g.stroke();
    }
  // 무대 뒤 네온과 위에서 내려오는 빛
  g.fillStyle = "#66ccff";
  g.fillRect(px(0, 0), HY - 1.6, px(7, 0) - px(0, 0), 0.7);
  glow(g, W / 2, HY - 1, 46, [70, 110, 255], 0.2);
  g.globalCompositeOperation = "lighter";
  for (const [x0, x1, c] of [[14, 34, [70, 130, 255]], [82, 62, [255, 80, 170]]] as const) {
    const q = g.createLinearGradient(x0, 0, x1, 62);
    q.addColorStop(0, mk(c as unknown as RGB, 0.34));
    q.addColorStop(1, mk(c as unknown as RGB, 0));
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(x0 - 1, 0);
    g.lineTo(x0 + 1, 0);
    g.lineTo(x1 + 13 + Math.sin(t) * 4, 62);
    g.lineTo(x1 - 13 + Math.sin(t) * 4, 62);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
}
const glow = (g: G, x: number, y: number, r: number, c: RGB, a: number) => {
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = clamp(a);
  g.imageSmoothingEnabled = true;
  g.drawImage(glowOf(c), x - r, y - r, r * 2, r * 2);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
};
// beat: 째깍 뒤 지난 시간(초)
function bomb(g: G, x: number, y: number, beat: number, t: number) {
  const im = BOMBS[1][beat < 0.09 ? 1 : 0];
  glow(g, x, y, 18, [255, 90, 50], 0.15 + 0.6 * Math.exp(-beat * 8));
  g.drawImage(im, Math.round(x - im.width / 2), Math.round(y - im.height / 2));
  glow(g, x + 3, y - im.height / 2 + 1, 6, [255, 200, 100], 0.7 + 0.3 * Math.sin(t * 40));
}
function who(g: G, look: Look, x: number, y: number, t: number, o: Who = {}) {
  const base = sheetOf(look), X = Math.round(x) - 8, Y = Math.round(y) - 30;
  if (!base) return;
  const sh = o.kind ? washed(base, o.kind) : base, fr = (o.dir ?? 3) * 6 + (Math.floor(t * (o.walk ? 10 : 7)) % 6), ry = (o.walk ? ROW.walk : ROW.idle) * 32;
  if (!o.kind) {
    g.fillStyle = "rgba(2,3,14,.45)";
    g.fillRect(X + 2, Y + 29, 12, 3);
  }
  if (o.slip !== undefined) {
    g.save();
    g.translate(Math.round(x), Math.round(y) - 8 - Math.sin(clamp(o.slip / 0.45) * Math.PI) * 12);
    g.rotate((-Math.PI / 4) * Math.min(2, Math.floor(o.slip * 9)));
    g.drawImage(sh, (6 + (Math.floor(o.slip * 8) % 3)) * 16, ROW.hurt * 32, 16, 32, -8, -20, 16, 32);
    g.restore();
    return;
  }
  const edge = o.edge ?? (o.bomb != null ? "#ff4634" : null);
  if (edge) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(flat(base, edge), fr * 16, ry, 16, 32, X + a, Y + b, 16, 32);
  g.globalAlpha = o.kind ? 0.85 : 1;
  g.drawImage(sh, fr * 16, ry, 16, 32, X, Y, 16, 32);
  g.globalAlpha = 1;
  if (o.bomb != null) bomb(g, x, y - 34 + Math.sin(t * 5), o.bomb, t);
}
const ring = (g: G, x: number, y: number, k: number) => {
  g.fillStyle = `rgba(200,20,40,${0.45 + 0.3 * k})`;
  g.beginPath();
  g.ellipse(x, y - 1, 17, 12, 0, 0, 7);
  g.fill();
  g.lineWidth = 0.8;
  g.strokeStyle = mk(mx([255, 110, 80], [255, 240, 200], k));
  g.stroke();
};

const SCENES: { title: string; text: string; loop: number; draw: (g: G, t: number, me: Look) => void }[] = [
  {
    title: "부딪혀서 넘기기", text: "머리 위에 폭탄이 뜨면 아무나 부딪히세요. 방금 넘겨준 사람에겐 바로 못 돌려줘요.", loop: 3.4,
    draw(g, t, me) {
      const hit = 1.1, u = clamp(t / hit), beat = (t % 0.5) / 1;
      const ax = t < hit ? mix(12, 50, u) : mix(50, -14, smooth((t - hit - 0.15) / 1.3)), bx = t < hit + 0.5 ? 66 : mix(66, 112, smooth((t - hit - 0.5) / 1.6));
      floor(g, t);
      const f = clamp((t - hit) / 0.2), gone = t >= hit;
      ring(g, gone ? bx : ax, 62, Math.exp(-beat * 8));
      who(g, B, bx, 62, t, { dir: gone && t > hit + 0.5 ? 0 : 2, walk: t > hit + 0.5, bomb: f >= 1 ? beat : null });
      who(g, me, ax, 62, t, { dir: gone ? 2 : 0, walk: t < hit || t > hit + 0.15, bomb: gone ? null : beat });
      if (gone && f < 1) bomb(g, mix(50, 66, f), 28 - Math.sin(f * 3.14) * 12, 9, t);
    },
  },
  {
    title: "터지면 탈락", text: "15~30초 사이에 터져요. 째깍이 빨라지면 위험하고, 옆 사람도 같이 휘말려요.", loop: 4,
    draw(g, t) {
      const at = 2.2, gap = mix(0.42, 0.1, clamp(t / at)), beat = t % gap;
      floor(g, t);
      if (t < at) {
        ring(g, 48, 58, Math.exp(-beat * 9));
        who(g, C, 48, 58, t, { bomb: beat });
        return;
      }
      const a = t - at;
      g.fillStyle = `rgba(8,6,14,${0.8 * clamp(2 - a)})`;
      g.beginPath();
      g.ellipse(48, 56, 15, 9, 0, 0, 7);
      g.fill();
      glow(g, 48, 46, 60, [255, 130, 50], 1 - a);
      for (let i = 0; i < 20; i++) {
        const z = i * 2.4, d = 20 * easeOut(a / 0.3) * (0.4 + hash(i) * 0.7), u = a / (0.5 + hash(i + 9) * 0.6);
        if (u > 1) continue;
        const c = u < 0.2 ? "#fff0a0" : u < 0.42 ? "#ffa53a" : u < 0.62 ? "#d8503c" : "#5a4864";
        disc(g, 48 + Math.cos(z) * d, 48 + Math.sin(z) * d * 0.75 - u * 14, 9 * (1 - u * 0.75), c);
      }
      for (let i = 0; i < 16; i++) {
        const z = hash(i * 5) * 6.28, d = easeOut(a / 1.2) * (22 + hash(i) * 30), r = 2.6 * clamp(3 - a * 1.9);
        if (r < 0.8) continue;
        disc(g, 48 + Math.cos(z) * d + 1, 50 + Math.sin(z) * d * 0.6 - Math.sin(clamp(a / 1.2) * 3.14) * 16 + 1, r, "#8f92c4");
        disc(g, 48 + Math.cos(z) * d, 50 + Math.sin(z) * d * 0.6 - Math.sin(clamp(a / 1.2) * 3.14) * 16, r, "#f2f3ff");
      }
      const sh = sheetOf(C);
      if (sh && a < 0.5) {
        g.save();
        g.translate(48 + a * 60, 44 - a * 210);
        g.rotate((Math.floor(a * 20) * Math.PI) / 4);
        g.drawImage(washed(sh, "soot"), 9 * 16, ROW.hurt * 32, 16, 32, -8, -16, 16, 32);
        g.restore();
      }
    },
  },
  {
    title: "많으면 폭탄 두 개", text: "8명 이상 남아 있는 동안은 폭탄 두 개가 같이 돌아요.", loop: 3.2,
    draw(g, t) {
      const k = Math.sin((t / 3.2) * Math.PI * 2), x1 = 22 + k * 8, x2 = 74 - k * 8, b1 = t % 0.5, b2 = (t + 0.2) % 0.34, d = Math.cos((t / 3.2) * Math.PI * 2) > 0;
      floor(g, t);
      ring(g, x1, 62, Math.exp(-b1 * 9));
      ring(g, x2, 62, Math.exp(-b2 * 9));
      who(g, A, x1, 62, t, { dir: d ? 0 : 2, walk: true, bomb: b1 });
      who(g, B, x2, 62, t, { dir: d ? 2 : 0, walk: true, bomb: b2 });
    },
  },
  {
    title: "좁아지는 무대", text: "5명, 3명이 남을 때마다 가장자리 바닥이 깜빡이다 떨어져요.", loop: 4,
    draw(g, t, me) {
      const edge = (x: number, y: number) => x === 0 || x === 6 || y === 0 || y === 3;
      floor(g, t, (x, y) => (!edge(x, y) || t < 0.7 ? 0 : t < 2 + hash(x * 7 + y) * 0.4 ? (Math.floor((t - 0.7) * 7) % 2 ? 0 : 1) : 2));
      const u = smooth((t - 0.9) / 0.8);
      who(g, me, mix(10, 36, u), 48, t, { dir: u > 0 && u < 1 ? 0 : 3, walk: u > 0 && u < 1 });
      who(g, B, mix(86, 60, u), 48, t, { dir: u > 0 && u < 1 ? 2 : 3, walk: u > 0 && u < 1 });
    },
  },
  {
    title: "유령의 바나나", text: "탈락해도 30초마다 바나나 껍질을 던져서 남은 사람을 미끄러뜨릴 수 있어요.", loop: 4,
    draw(g, t) {
      floor(g, t);
      const thr = clamp((t - 0.4) / 0.7), walk = clamp((t - 0.9) / 1.3), x = mix(104, 50, walk), slip = t - 2.2;
      if (t > 0.4 && slip < 0) {
        if (thr >= 1) g.fillStyle = "rgba(2,3,14,.45)", g.fillRect(40, 63, 13, 2);
        g.drawImage(PEEL, Math.round(mix(14, 40, thr)), Math.round(mix(34, 56, thr) - Math.sin(thr * 3.14) * 24));
      }
      who(g, A, 15, 52 + Math.sin(t * 2.6) * 2, t, { dir: 0, kind: "ghost" });
      if (slip < 0) who(g, C, x, 62, t, { dir: 2, walk: t > 0.9 });
      else if (slip < 1) who(g, C, 48 - slip * 4, 64, t, { slip });
      else who(g, C, 44, 62, t, { dir: 3 });
    },
  },
];

function Scene({ i }: { i: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!, s = SCENES[i], still = matchMedia("(prefers-reduced-motion: reduce)").matches, born = performance.now();
    let on = true, n = 0, me = savedLook();
    // 화면에 보일 때만 움직임
    const io = new IntersectionObserver(([e]) => (on = e.isIntersecting));
    io.observe(c);
    const paint = () => {
      if (!on) return;
      if (n++ % 24 === 0) me = savedLook(); // 옷장에서 갈아입으면 따라 바뀌게
      g.setTransform(K, 0, 0, K, 0, 0);
      g.imageSmoothingEnabled = false;
      s.draw(g, still ? 0.8 : ((performance.now() - born) / 1000) % s.loop, me);
    };
    paint();
    const id = setInterval(paint, 1000 / 24);
    return () => {
      clearInterval(id);
      io.disconnect();
    };
  }, [i]);
  return <canvas ref={ref} width={W * K} height={H * K} aria-hidden="true" />;
}

export function HowTo() {
  const rules = useBomb().rules, r = rules?.rewards ?? [300, 200, 100], join = rules?.joinReward ?? 50;
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h3>하는 법</h3>
        <div className={styles.keys}>
          {(TOUCH ? [[["조이스틱"], "움직이기"], [["대시 버튼"], "대시"], [["바닥 누르기"], "바나나"]] as const : [[["W", "A", "S", "D"], "움직이기 (방향키도 돼요)"], [["Space"], "대시"], [["바닥 클릭"], "바나나"]] as const).map(([k, label]) => (
            <span key={label}>
              {k.map((x) => (
                <kbd key={x}>{x}</kbd>
              ))}
              {label}
            </span>
          ))}
        </div>
      </div>
      <ul className={styles.how}>
        {SCENES.map((s, i) => (
          <li key={s.title}>
            <Scene i={i} />
            <b>{s.title}</b>
            <p>{s.text}</p>
          </li>
        ))}
      </ul>
      <div className={styles.prize}>
        <b>보상</b>
        {r.map((v, i) => (
          <span key={i} data-place={i + 1}>
            {i + 1}등 <em>{v}P</em>
          </span>
        ))}
        <span>
          참가 <em>{join}P</em>
        </span>
        <small>5명보다 적은 판은 1등만 등수 보상이 있어요. 한 번도 안 움직이면 못 받아요.</small>
      </div>
    </section>
  );
}
