// 늑대가 유리문을 부술 때의 그림 — 내리칠 때마다 1~6단계로 망가짐(좌표는 맵 도트 1칸 단위).
// 가로 문: 발톱 자국이 나고 유리 두 장이 조각나며 빠짐. 세로 문(위에서 본 얇은 유리벽): 막대가 토막 나 밀려나고 구멍이 뚫림.
// 모양은 문 번호로 정해져서 모두의 화면이 같고, 단계마다 한 번만 그려 두고 다시 씀.
type G = CanvasRenderingContext2D;
type Pt = [number, number];
export const BREAK_STAGES = 6;
export const DOOR_V = 13; // 세로 문 유리 두께(문틀은 양옆 2칸씩 더)

const LINE = "rgb(44,62,98)";
const CLAW = "rgb(20,26,48)";
const WHITE = "rgb(255,255,255)";
const FLY = ["rgb(236,248,255)", "rgb(178,218,240)", "rgb(134,184,218)"];

function rnd(seed: number) {
  let a = (seed * 9301 + 49297) % 233280;
  return () => (a = (a * 9301 + 49297) % 233280) / 233280;
}
function newCanvas(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}
function inside(p: Pt[], x: number, y: number) {
  let hit = false;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}
function eachOnLine(a: Pt, b: Pt, put: (x: number, y: number) => void) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))));
  for (let i = 0; i <= n; i++) put(Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n));
}
// 뾰족한 조각 하나 — 가로줄 단위로 칠해서 가벼움
function fillPiece(g: G, p: Pt[], col: string, edge: boolean) {
  const y0 = Math.floor(Math.min(...p.map((q) => q[1]))), y1 = Math.ceil(Math.max(...p.map((q) => q[1])));
  for (let y = y0; y <= y1; y++) {
    const xs: number[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if (a[1] > y + 0.5 !== b[1] > y + 0.5) xs.push(((b[0] - a[0]) * (y + 0.5 - a[1])) / (b[1] - a[1]) + a[0]);
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const l = Math.round(xs[i]), w = Math.max(1, Math.round(xs[i + 1]) - l);
      if (edge) {
        g.fillStyle = LINE;
        g.fillRect(l - 1, y, w + 2, 1);
      }
      if (!edge || (y > y0 && y < y1)) {
        g.fillStyle = col;
        g.fillRect(l, y, w, 1);
      }
    }
  }
}

// ---- 가로 문(64×64 문 그림 기준) ----
const PANES = [[4, 12, 24, 44], [36, 12, 24, 44]] as const;
function paneAt(x: number, y: number) {
  if (x >= 24 && x < 40 && y >= 36 && y < 48) return -1; // 손잡이
  return PANES.findIndex((p) => x >= p[0] && x < p[0] + p[2] && y >= p[1] && y < p[1] + p[3]);
}
type Edge = { a: Pt; b: Pt; s: number };
type Face = { p: Pt[]; t: number; drop: number };
type Pane = { pane: number; tint: number; edges: Edge[]; faces: Face[] };
type Claw = { s: number; p: [number, number, number][] };
type DoorH = { panes: Pane[]; claws: Claw[] };

// 유리 한 장을 충격점에서 뻗은 금으로 조각냄. st: 짧은 금 · 끝까지 · 고리 · 조각이 빠지기 시작하는 단계
function crackPane(i: number, fx: number, fy: number, st: readonly [number, number, number, number], seed: number): Pane {
  const P = PANES[i], r = rnd(seed), rays = 7;
  const cx = P[0] + P[2] * fx, cy = P[1] + P[3] * fy, turn = r() * 6.28;
  const V: Pt[][] = [];
  for (let k = 0; k < rays; k++) {
    const a = turn + ((k + (r() - 0.5) * 0.5) / rays) * 6.283, c = Math.cos(a), s = Math.sin(a);
    const far = Math.min(c > 0 ? (P[0] + P[2] + 1 - cx) / c : (P[0] - 1 - cx) / c, s > 0 ? (P[1] + P[3] + 1 - cy) / s : (P[1] - 1 - cy) / s);
    const w = (r() - 0.5) * 0.16, n = Math.min(far * 0.42, 5 + r() * 4), m = Math.min(far * 0.8, 13 + r() * 7);
    V.push([[cx, cy], [cx + c * n, cy + s * n], [cx + Math.cos(a + w) * m, cy + Math.sin(a + w) * m], [cx + c * far, cy + s * far]]);
  }
  const edges: Edge[] = [], faces: Face[] = [];
  for (let k = 0; k < rays; k++) {
    const v = V[k], n = V[(k + 1) % rays];
    edges.push({ a: v[0], b: v[1], s: st[0] }, { a: v[1], b: v[2], s: k % 2 ? st[0] : st[1] }, { a: v[2], b: v[3], s: st[1] }, { a: v[1], b: n[1], s: st[2] });
    const outer = r() < 0.62;
    if (outer) edges.push({ a: v[2], b: n[2], s: st[2] });
    const mx = (v[3][0] + n[3][0]) / 2, my = (v[3][1] + n[3][1]) / 2;
    faces.push({ p: [v[0], v[1], n[1]], t: r(), drop: st[3] });
    faces.push({ p: [v[1], v[2], n[2], n[1]], t: r(), drop: outer && r() < 0.6 ? Math.min(BREAK_STAGES, st[3] + (r() < 0.5 ? 0 : 1)) : 0 });
    faces.push({ p: [v[2], v[3], [mx + (mx - cx) * 0.8, my + (my - cy) * 0.8], n[3], n[2]], t: r(), drop: outer && r() < 0.3 ? Math.min(BREAK_STAGES, st[3] + 1) : 0 });
  }
  return { pane: i, tint: st[1], edges, faces };
}
const doorsH = new Map<number, DoorH>();
function doorH(k: number): DoorH {
  let o = doorsH.get(k);
  if (o) return o;
  const r = rnd(k + 5);
  const claws: Claw[] = [];
  // 발톱 세 줄 — 왼쪽 유리, 다음엔 오른쪽 유리를 반대 방향으로
  const swipe = (s: number, i: number, d: 1 | -1, fy: number) => {
    const P = PANES[i];
    for (let j = -1; j <= 1; j++) {
      const len = (j ? 15 : 19) + r() * 2, a = d > 0 ? 1.02 : 2.12;
      const ox = P[0] + P[2] * 0.5 + j * 8, oy = P[1] + P[3] * fy + j * d * 1.5;
      const p: Claw["p"] = [];
      for (let t = -1; t <= 1.01; t += 0.1) p.push([ox + Math.cos(a) * len * t + Math.sin((t + 1) * 1.57) * 3 * d, oy + Math.sin(a) * len * t, Math.max(0, 1 - t * t)]);
      claws.push({ s, p });
    }
  };
  const panes = [
    crackPane(0, 0.42 + r() * 0.2, 0.34 + r() * 0.14, [1, 2, 3, 5], k * 3 + 7),
    crackPane(1, 0.4 + r() * 0.2, 0.44 + r() * 0.14, [3, 4, 5, 6], k * 5 + 19),
  ];
  swipe(1, 0, 1, 0.44);
  swipe(3, 1, -1, 0.5);
  o = { panes, claws };
  doorsH.set(k, o);
  return o;
}
function paintH(o: DoorH, stage: number) {
  const W = 64, [c, g] = newCanvas(W, W), hole = new Uint8Array(W * W);
  const put = (x: number, y: number, p: number, col: string) => {
    const q = paneAt(x + 0.5, y + 0.5);
    if (q < 0 || (p >= 0 && p !== q) || hole[y * W + x]) return;
    g.fillStyle = col;
    g.fillRect(x, y, 1, 1);
  };
  // 조각마다 조금씩 다른 밝기, 빠진 조각은 뻥 뚫림
  for (const q of o.panes) {
    if (stage < q.tint) continue;
    const P = PANES[q.pane];
    for (let y = P[1]; y < P[1] + P[3]; y++)
      for (let x = P[0]; x < P[0] + P[2]; x++) {
        const f = q.faces.find((v) => inside(v.p, x + 0.5, y + 0.5));
        if (f?.drop && stage >= f.drop) hole[y * W + x] = 1;
        else put(x, y, q.pane, !f ? "rgba(170,212,238,0.6)" : f.t < 0.28 ? "rgba(255,255,255,0.62)" : f.t < 0.52 ? "rgba(196,230,248,0.66)" : f.t < 0.78 ? "rgba(150,200,230,0.62)" : "rgba(104,156,196,0.62)");
      }
  }
  for (const [dx, dy, col] of [[1, 1, "rgba(255,255,255,0.9)"], [0, 0, LINE]] as const)
    for (const q of o.panes) for (const e of q.edges) if (e.s <= stage) eachOnLine(e.a, e.b, (x, y) => put(x + dx, y + dy, q.pane, col));
  // 빠진 자리 — 남은 유리의 깨진 단면
  for (let y = 11; y < 57; y++)
    for (let x = 3; x < 61; x++) {
      const at = y * W + x;
      if (hole[at] || !(hole[at + 1] || hole[at - 1] || hole[at + W] || hole[at - W])) continue;
      put(x, y, -1, hole[at - W] || hole[at - 1] ? "rgb(240,250,255)" : LINE);
    }
  for (const pass of [0, 1])
    for (const q of o.claws) {
      if (q.s > stage) continue;
      for (let i = 1; i < q.p.length; i++) {
        const [x0, y0, t] = q.p[i - 1], [x1, y1] = q.p[i], w = t > 0.6 ? 3 : t > 0.25 ? 2 : 1;
        eachOnLine([x0, y0], [x1, y1], (x, y) => {
          if (pass) for (let h = 0; h < w; h++) put(x + h, y, -1, CLAW);
          else {
            put(x - 1, y, -1, WHITE);
            put(x + w, y, -1, WHITE);
          }
        });
      }
    }
  return c;
}

// ---- 세로 문 ----
type Cut = { y: number; s: number; tilt: number; zig: number[] };
type DoorVB = { cuts: Cut[]; push: number[]; claws: { s: number; y: number; d: number }[] };
const GAPS = [{ s: 4, y: 20, h: 7 }, { s: 5, y: 40, h: 8 }, { s: 6, y: 28, h: 11 }];
const SEG = ["rgb(150,198,226)", "rgb(206,234,248)", "rgb(126,178,212)", "rgb(184,220,240)", "rgb(160,206,232)", "rgb(214,238,250)"];
const V_PAD = 12; // 밀려난 토막이 들어갈 좌우 여유
function doorV(k: number): DoorVB {
  const r = rnd(k * 7 + 3);
  const cuts = [14, 24, 33, 43, 52].map((y, i) => ({ y: y + (r() - 0.5) * 4, s: [4, 2, 3, 2, 5][i], zig: Array.from({ length: 7 }, () => (r() - 0.5) * 5), tilt: (r() - 0.5) * 6 }));
  const push = [0, 0.45, 0.8, 1, 0.75, 0.35].map((v) => v * (0.8 + r() * 0.4));
  const claws = ([[1, 24, 1], [3, 43, -1], [5, 33, 1]] as const).flatMap(([s, y, d]) => [-1, 0, 1].map((i) => ({ s, y: y + i * 5 + (r() - 0.5), d })));
  return { cuts, push, claws };
}
// 멀쩡한 세로 문(h: 지금 내려와 있는 길이) — x는 문 가운데
export function drawDoorV(g: G, x: number, top: number, h: number) {
  const l = x - (DOOR_V + 4) / 2;
  g.fillStyle = "rgb(70,70,94)";
  g.fillRect(l, top, DOOR_V + 4, h);
  g.fillStyle = "rgb(178,218,240)";
  g.fillRect(l + 2, top + 2, DOOR_V, Math.max(0, h - 4));
  g.fillStyle = "rgb(232,246,254)";
  g.fillRect(l + 3, top + 4, 2, Math.max(0, Math.round(h * 0.55) - 4));
  g.fillStyle = "rgb(86,89,114)";
  g.fillRect(l, top + h - 3, DOOR_V + 4, 3);
}
function paintV(o: DoorVB, stage: number, dir: number) {
  const fw = DOOR_V + 4, W = fw + V_PAD * 2, H = 64;
  const [c, g] = newCanvas(W, H), [base, bg] = newCanvas(fw, H);
  drawDoorV(bg, fw / 2, 0, H);
  const cuts = o.cuts.filter((q) => q.s <= stage);
  const cutY = (q: Cut, x: number) => {
    const t = (x / fw) * 6, i = Math.min(5, Math.floor(t));
    return Math.round(q.y + q.tilt * (x / fw - 0.5) + q.zig[i] + (q.zig[i + 1] - q.zig[i]) * (t - i));
  };
  const amt = Math.max(0, stage - 1);
  for (let x = 0; x < fw; x++) {
    const L = [0, ...cuts.map((q) => cutY(q, x)), H];
    for (let j = 0; j + 1 < L.length; j++) {
      const id = j ? o.cuts.indexOf(cuts[j - 1]) + 1 : 0, last = j + 2 === L.length;
      const dx = V_PAD + x + Math.round(o.push[id] * amt * dir * (j === 0 || last ? 0.35 : 1));
      for (let y = L[j]; y < L[j + 1]; y++) {
        const glass = x >= 2 && x < 2 + DOOR_V && y >= 2 && y < H - 3;
        if (glass && GAPS.some((q) => q.s <= stage && Math.abs(y - q.y - q.h / 2 + (((x * 37) % 5) - 2) * 0.7) < q.h / 2)) continue;
        const up = j > 0 && y === L[j], low = !last && y === L[j + 1] - 1;
        const col = up ? (glass ? WHITE : "rgb(40,42,62)") : low ? LINE : glass && cuts.length && !(x < 5 && y < 36) ? SEG[id] : null;
        if (col) {
          g.fillStyle = col;
          g.fillRect(dx, y, 1, 1);
        } else g.drawImage(base, x, y, 1, 1, dx, y, 1, 1);
      }
    }
  }
  const im = g.getImageData(0, 0, W, H).data;
  const has = (x: number, y: number) => x >= 0 && x < W && y >= 0 && y < H && im[(y * W + x) * 4 + 3] > 0;
  // 구멍 가장자리
  for (const q of GAPS)
    if (q.s <= stage)
      for (let y = q.y - 4; y < q.y + q.h + 4; y++)
        for (let x = 1; x < W - 1; x++)
          if (has(x, y) && (!has(x, y + 1) || !has(x, y - 1))) {
            g.fillStyle = has(x, y + 1) ? WHITE : LINE;
            g.fillRect(x, y, 1, 1);
          }
  // 발톱 자국 — 문틀까지 파고듦
  for (const q of o.claws) {
    if (q.s > stage) continue;
    for (let i = 0; i < fw; i++) {
      const y = Math.round(q.y + (i / fw - 0.5) * q.d * 9);
      const above = cuts.filter((z) => cutY(z, i) <= y);
      const id = above.length ? o.cuts.indexOf(above[above.length - 1]) + 1 : 0;
      const x = V_PAD + i + Math.round(o.push[id] * amt * dir), rim = i === 0 || i === fw - 1;
      if (!has(x, y)) continue;
      g.fillStyle = CLAW;
      g.fillRect(x, y, 1, rim ? 1 : 2);
      if (!rim && has(x, y - 1)) {
        g.fillStyle = WHITE;
        g.fillRect(x, y - 1, 1, 1);
      }
    }
  }
  return c;
}

// ---- 단계 그림(한 번만 그려 둠) ----
const cache = new Map<string, HTMLCanvasElement>();
function memo(key: string, make: () => HTMLCanvasElement) {
  let c = cache.get(key);
  if (!c) cache.set(key, (c = make()));
  return c;
}
const stageH = (k: number, s: number) => memo(`h${k}.${s}`, () => paintH(doorH(k), s));
const stageV = (k: number, s: number, dir: number) => memo(`v${k}.${s}.${dir}`, () => paintV(doorV(k), s, dir));

// since: 마지막으로 내리친 뒤 지난 시간(ms) — 새로 생긴 금이 하얗게 번쩍
export function drawBreakH(g: G, k: number, stage: number, x: number, y: number, since: number) {
  g.drawImage(stageH(k, stage), x, y);
  if (since >= 100) return;
  const flash = memo(`hf${k}.${stage}`, () => {
    const [c, q] = newCanvas(64, 64);
    q.drawImage(stageH(k, stage), 0, 0);
    const a = q.getImageData(0, 0, 64, 64), b = stageH(k, stage - 1).getContext("2d")!.getImageData(0, 0, 64, 64);
    for (let i = 0; i < a.data.length; i += 4) {
      const diff = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 3] - b.data[i + 3]);
      a.data[i + 3] = diff > 40 && a.data[i + 3] ? 230 : 0;
      a.data[i] = a.data[i + 1] = a.data[i + 2] = 255;
    }
    q.putImageData(a, 0, 0);
    return c;
  });
  g.globalAlpha = 1 - since / 100;
  g.drawImage(flash, x, y);
  g.globalAlpha = 1;
}
// x: 문 가운데, dir: 밀려나는 쪽(1 오른쪽)
export function drawBreakV(g: G, k: number, stage: number, x: number, top: number, dir: number, since: number) {
  const c = stageV(k, stage, dir), l = Math.floor(x - c.width / 2);
  g.drawImage(c, l, top);
  if (since >= 70) return;
  const white = memo(`vf${k}.${stage}.${dir}`, () => {
    const [w, q] = newCanvas(c.width, c.height);
    q.drawImage(c, 0, 0);
    q.globalCompositeOperation = "source-in";
    q.fillStyle = WHITE;
    q.fillRect(0, 0, w.width, w.height);
    return w;
  });
  g.globalAlpha = 0.65 * (1 - since / 70);
  g.drawImage(white, l, top);
  g.globalAlpha = 1;
}

// ---- 튀는 조각·할퀸 흔적 ----
export type BreakFx =
  | { kind: "claw"; at: number; x: number; y: number; dir: number; tilt: number }
  | { kind: "spray"; at: number; x: number; y: number; dir: number; seed: number; n: number; big: boolean }
  | { kind: "fall"; at: number; k: number; x: number; y: number; stage: number }; // 가로 문에서 빠지는 조각(stage 7 = 남은 것 전부)
const FX_MS = { claw: 170, spray: 500, fall: 550 };
export const breakFxDone = (f: BreakFx, now: number) => now - f.at > FX_MS[f.kind];

const PIECES: Pt[][] = [
  [[-1, -0.5], [1.1, -0.25], [0.1, 0.55], [-0.5, 0.4]],
  [[-1.2, 0.3], [-0.1, -0.7], [1.2, 0.1], [0.2, 0.35]],
  [[-0.5, -1.1], [0.6, -0.3], [0.35, 1.2], [-0.4, 0.2]],
];
// 작은 도화지에 도트로 그린 뒤 한 번에 옮김 — 바로 그리면 화면 배율 때문에 줄 사이에 틈이 생김
const FX_SIZE = 200;
let sheet: [HTMLCanvasElement, G] | null = null;
export function drawBreakFx(out: G, f: BreakFx, now: number) {
  const ms = now - f.at;
  if (ms < 0 || breakFxDone(f, now)) return;
  const [c, g] = (sheet ??= newCanvas(FX_SIZE, FX_SIZE));
  const ox = Math.floor(f.x) - (f.kind === "fall" ? 68 : 100), oy = Math.floor(f.y) - (f.kind === "fall" ? 60 : 100);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, FX_SIZE, FX_SIZE);
  g.setTransform(1, 0, 0, 1, -ox, -oy);
  out.globalAlpha = paintFx(g, f, ms);
  out.drawImage(c, ox, oy);
  out.globalAlpha = 1;
}
function paintFx(g: G, f: BreakFx, ms: number): number {
  const u = ms / 1000;
  if (f.kind === "claw") {
    // 문보다 넓게 지나가는 발톱 세 줄
    const shown = Math.min(1, ms / 70);
    g.fillStyle = WHITE;
    for (let j = -1; j <= 1; j++)
      for (let i = -20; i <= 20 && (i + 20) / 40 <= shown; i++) {
        const w = (1 - (i / 20) ** 2) * 3;
        if (w > 0.4) g.fillRect(Math.round(f.x + i * f.dir), Math.round(f.y + j * 6 + i * 0.42 * f.tilt - w / 2), 1, Math.max(1, Math.round(w)));
      }
    return ms < 70 ? 1 : 1 - (ms - 70) / 100;
  }
  if (f.kind === "spray") {
    const r = rnd(f.seed), ease = 1 - Math.exp(-u * 5);
    for (let i = 0; i < f.n; i++) {
      const d = r() < 0.72 ? f.dir : -f.dir, v = (40 + r() * 95) * d, vy = (r() - 0.5) * 70, z = -60 - r() * 50;
      const s = f.big ? 2 + r() * 4 : 1.4 + r() * 2.4, y0 = f.y + (r() - 0.5) * (f.big ? 56 : 14), q = r(), a = q * 6 + u * 8 * d;
      const x = Math.round(f.x + v * ease * 0.35), y = Math.round(y0 + vy * ease * 0.3 + Math.min(0, z * u + 230 * u * u));
      const p = PIECES[i % 3].map(([px, py]): Pt => [x + (px * Math.cos(a) - py * Math.sin(a)) * s, y + (px * Math.sin(a) + py * Math.cos(a)) * s]);
      fillPiece(g, p, FLY[q < 0.4 ? 0 : q < 0.75 ? 1 : 2], s > 2);
    }
    return Math.min(1, (0.5 - u) / 0.15);
  }
  for (const o of doorH(f.k).panes) {
    const [px, py, pw, ph] = PANES[o.pane];
    const cx = (x: number) => Math.max(px, Math.min(px + pw, x)), cy = (y: number) => Math.max(py, Math.min(py + ph, y));
    for (const q of o.faces) {
      if (f.stage > BREAK_STAGES ? q.drop : q.drop !== f.stage) continue;
      const mx = cx(q.p.reduce((s, v) => s + v[0], 0) / q.p.length), my = cy(q.p.reduce((s, v) => s + v[1], 0) / q.p.length);
      const dx = (q.t - 0.5) * 40 * u, dy = -14 * u + 230 * u * u, a = (q.t - 0.5) * 5 * u;
      const p = q.p.map((v): Pt => {
        const x = (cx(v[0]) - mx) * 0.86, y = (cy(v[1]) - my) * 0.86;
        return [f.x + mx + dx + x * Math.cos(a) - y * Math.sin(a), f.y + my + dy + x * Math.sin(a) + y * Math.cos(a)];
      });
      fillPiece(g, p, FLY[q.t < 0.4 ? 0 : q.t < 0.75 ? 1 : 2], true);
    }
  }
  return Math.min(1, (0.55 - u) / 0.18);
}
