// 유진의 편지를 열 때의 연출 — 트리에 걸린 별마다 빛줄기가 올라와 꼭대기 별로 모이고, 켜지면서 금빛이 터져 트리 위로 내림.
// 캔버스에 시간으로 그려서 "애니메이션 끄기" 설정의 영향을 받지 않음
import { useEffect, useRef } from "react";
import { STAR_COLORS } from "../../lib/xmas";

const W = 1920, H = 1080;
const GATHER = 2300; // 빛이 모이는 시간
type P = { x0: number; y0: number; cx: number; cy: number; t0: number; d: number; s: number; c: string };
type S = { x: number; y: number; vx: number; vy: number; t0: number; d: number; s: number; tw: number };

export function OwnerLight({ colors, wait, onIgnite }: { colors: Map<number, number>; wait: number; onIgnite: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cb = useRef(onIgnite);
  cb.current = onIgnite;
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    // 부드러운 빛 점(색마다 한 번만 만들어 둠)
    const dots = new Map<string, HTMLCanvasElement>();
    const dot = (c: string) => {
      let d = dots.get(c);
      if (!d) {
        d = document.createElement("canvas");
        d.width = d.height = 64;
        const x = d.getContext("2d")!;
        const r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, "#fff");
        r.addColorStop(0.16, c);
        r.addColorStop(0.42, `${c}44`);
        r.addColorStop(1, `${c}00`);
        x.fillStyle = r;
        x.fillRect(0, 0, 64, 64);
        dots.set(c, d);
      }
      return d;
    };
    let raf = 0, begin = 0, ax = 0, ay = 0, lit = 0, lastFall = 0, last = 0;
    let ps: P[] = [];
    let ss: S[] = [];
    const put = (c: string, x: number, y: number, size: number, a: number) => {
      g.globalAlpha = Math.max(0, Math.min(1, a));
      g.drawImage(dot(c), x - size / 2, y - size / 2, size, size);
    };
    // 트리가 아직 비켜나는 중이어도 어긋나지 않게 꼭대기 위치를 매번 다시 잼(빛줄기는 꼭대기 기준 거리로 들고 있음)
    const apexEl = document.querySelector("[data-star='0']");
    const track = () => {
      const z = window.innerHeight / H;
      const b = apexEl?.getBoundingClientRect();
      if (!b) return;
      ax = b.left / z;
      ay = b.top / z;
    };
    const setup = (now: number) => {
      const z = window.innerHeight / H;
      document.querySelectorAll<HTMLElement>("[data-star]").forEach((el, i) => {
        const id = Number(el.dataset.star);
        if (!id) return;
        const b = el.getBoundingClientRect();
        const x0 = (b.left + b.width / 2) / z - ax, y0 = (b.top + b.height / 2) / z - ay;
        const c = (STAR_COLORS[colors.get(id) ?? 0] ?? STAR_COLORS[0])[1];
        const side = x0 < 0 ? -1 : 1;
        for (let j = 0; j < 46; j++)
          ps.push({ x0, y0, cx: x0 + side * (40 + Math.random() * 70), cy: y0 * (0.25 + Math.random() * 0.25), t0: now + (i % 7) * 60 + j * 22 + Math.random() * 40, d: 900 + Math.random() * 260, s: 7 + Math.random() * 13, c });
      });
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!begin) begin = now + wait;
      if (now < begin) return;
      track();
      if (!ps.length && !lit) setup(now);
      const dt = Math.min(50, now - (last || now)) / 1000;
      last = now;
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      const t = now - begin;
      // 모이는 빛줄기
      ps = ps.filter((p) => now < p.t0 + p.d);
      for (const p of ps) {
        const k = (now - p.t0) / p.d;
        if (k <= 0) continue;
        const e = k * k * (3 - 2 * k), u = 1 - e;
        put(p.c, ax + u * u * p.x0 + 2 * u * e * p.cx, ay + u * u * p.y0 + 2 * u * e * p.cy, p.s * (1.25 - 0.5 * e), Math.min(1, k * 6) * 0.85);
      }
      // 꼭대기 별이 점점 밝아짐
      const charge = Math.min(1, Math.max(0, (t - 700) / (GATHER - 700)));
      if (!lit && charge > 0) put("#fff1bf", ax, ay, 60 + 240 * charge ** 2 + Math.sin(now / 45) * 10 * charge, charge * 0.9);
      if (!lit && t >= GATHER) {
        lit = now;
        cb.current();
        for (let i = 0; i < 190; i++) {
          const a = Math.random() * Math.PI * 2, v = 120 + Math.random() ** 2 * 760;
          ss.push({ x: ax, y: ay, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.85, t0: now, d: 900 + Math.random() * 1500, s: 6 + Math.random() * 13, tw: Math.random() * 6 });
        }
      }
      if (lit) {
        const q = (now - lit) / 1000;
        // 터지는 빛 + 십자 광선 + 번지는 고리
        const f = Math.exp(-q * 3.2);
        put("#fff1bf", ax, ay, 420 + 900 * (1 - f), f);
        const hold = 0.34 + 0.05 * Math.sin(now / 620);
        put("#ffdf8a", ax, ay, 330, hold);
        const len = 130 + 620 * f + 16 * Math.sin(now / 480);
        for (const [w, h] of [[len * 2, 5 + 10 * f], [4 + 9 * f, len * 1.7]]) {
          g.globalAlpha = 0.55 + 0.45 * f;
          g.drawImage(dot("#fff1bf"), ax - w / 2, ay - h / 2, w, h);
        }
        const r = 1 - (1 - Math.min(1, q / 1.1)) ** 3;
        if (r < 1) {
          g.globalAlpha = (1 - r) * 0.55;
          g.strokeStyle = "#ffe9ae";
          g.lineWidth = 2 + 14 * (1 - r);
          g.beginPath();
          g.arc(ax, ay, 40 + 520 * r, 0, Math.PI * 2);
          g.stroke();
        }
        // 금빛 가루가 트리를 따라 계속 내림
        if (now - lastFall > 55) {
          lastFall = now;
          ss.push({ x: ax + (Math.random() - 0.5) * 30, y: ay + Math.random() * 20, vx: (Math.random() - 0.5) * 88, vy: 60 + Math.random() * 60, t0: now, d: 5200 + Math.random() * 2600, s: 5 + Math.random() * 8, tw: Math.random() * 6 });
        }
      }
      ss = ss.filter((s) => now < s.t0 + s.d);
      for (const s of ss) {
        const k = (now - s.t0) / s.d;
        const burst = s.d < 2500;
        if (burst) {
          s.vx *= Math.exp(-2.4 * dt);
          s.vy = s.vy * Math.exp(-2.4 * dt) + 150 * dt;
        }
        s.x += (s.vx + (burst ? 0 : Math.sin(now / 700 + s.tw) * 14)) * dt;
        s.y += s.vy * dt;
        put("#ffe08a", s.x, s.y, s.s * (burst ? 1.5 - k : 1), (burst ? 1 - k : Math.min(1, k * 8) * (1 - k)) * (0.55 + 0.45 * Math.sin(now / 90 + s.tw * 9)));
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={W} height={H} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, zIndex: 2, pointerEvents: "none" }} />;
}
