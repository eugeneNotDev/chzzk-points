// 폭탄 돌리기 — 화면 그리기와 조작. 서버가 보낸 위치·일어난 일(lib/bomb.ts live)을 읽어서
// 3D 세트장(stage3d.ts) 위에 도트 캐릭터·폭발을 겹쳐 그림. 내 캐릭터는 누르는 즉시 움직이고 위치를 서버에 알림.
import { bombState, F, live, send, serverNow, type BombPlayer, type Ev, type Row } from "../../lib/bomb";
import { BOMBS, bombUrl, disc, fan, flat, glowOf, PEEL, ROW, sheetOf, topOf, washed } from "./art";
import { createBoard, LED_FONT, type BoardState } from "./board";
import { Hud, type Cap } from "./hud";
import { highQuality, TOUCH } from "./settings";
import * as snd from "./sound";
import { createStage, type Stage, type View } from "./stage3d";
import { clamp, easeOut, hash, mix, mk, mx, newCanvas, smooth, type RGB } from "./util";

const TAU = Math.PI * 2;
const THEMES: [RGB, RGB][] = [[[24, 70, 210], [30, 170, 230]], [[96, 36, 214], [226, 50, 170]], [[30, 96, 220], [90, 70, 240]], [[18, 120, 190], [60, 60, 230]]];
const CONFETTI: RGB[] = [[255, 96, 112], [255, 210, 74], [92, 216, 154], [92, 184, 255], [200, 140, 255], [255, 255, 255]];
const STICKS = ["rgb(131,214,255)", "rgb(255,131,191)", "rgb(255,224,131)", "rgb(161,255,206)"]; // 응원봉 색
const STAGE_X = 193; // 무대 한가운데의 화면 도트 x
type Pos = { x: number; y: number; dir: number; moving: boolean; flags: number };
type Trail = { t: number; x: number; y: number }[];
type Spin = { t: number; i: number }[];

// 누가 받을지 도는 조명 — 정해진 시각에서 거꾸로 세어서 점점 느려지며 멈추게. 모두가 같은 씨앗을 써서 같은 순서로 보임
function spinOf(draw: { s: number; l: number[]; picks: number[]; alive: number[]; seed: number; first: boolean }, k: number): Spin {
  const out: Spin = [{ t: draw.l[k], i: draw.picks[k] }];
  let x = draw.l[k], d = draw.first ? [0.52, 0.62][k] : [0.4, 0.46][k], prev = draw.picks[k], n = 0;
  while (x - d > draw.s) {
    x -= d;
    let id = prev;
    for (let q = 0; q < 40 && (id === prev || (draw.picks.includes(id) && out.length > 2)); q++) id = draw.alive[Math.floor(hash(draw.seed + k * 977 + n++) * draw.alive.length)];
    out.unshift({ t: x, i: id });
    prev = id;
    d = Math.max(0.075, d * (draw.first ? 0.845 : 0.8));
  }
  return out;
}

export class BombEngine {
  private stage: Stage;
  private board: ReturnType<typeof createBoard>;
  private gl = document.createElement("canvas");
  private cv = document.createElement("canvas");
  private g: CanvasRenderingContext2D;
  private crowd = newCanvas(4, 4);
  private crowdAt = -1;
  private aisle = [-1e9, 1e9]; // 왼쪽·오른쪽 객석 사이
  private seats: { x: number; y: number; k: number; row: number }[] = [];
  private one = newCanvas(16 * 24, 32); // 사람마다 한 칸씩 — 조명 입힌 캐릭터를 한 장에 모아 그림
  private smoothed = new Map<number, { x: number; y: number }>();
  private ticks = new Map<number, { at: number; u: number }>();
  private hud: Hud;
  private ro: ResizeObserver;
  private raf = 0;
  private hq = highQuality();
  private cw = 1;
  private ch = 1;
  private dpr = 1;
  private resized = false;
  private view: View = { ox: 0, oy: 0, vw: 480, vh: 270 };
  private delay = 0.12;
  private lastFrame = 0;
  // 기기가 못 따라오면 3D 해상도를 한 단계씩 낮춤(캐릭터·글자는 또렷하게 그대로)
  private tier = 0;
  private gaps: number[] = [];
  private before = 0; // 단계를 낮추기 전 프레임 간격
  private noGain = 0;
  private settled = false;
  private lastRaf = 0;
  private ledAt = -1;
  // 내 캐릭터
  private me: { x: number; y: number; dir: number; moving: boolean } | null = null;
  private vec = { x: 0, y: 0 };
  private keys = new Set<string>();
  private hist: Trail = [];
  private sentAt = 0;
  private sent = { x: -1, y: -1 };
  private dashAt = -99;
  private peelAt = -99;
  private peelSince = 0; // 바나나를 다시 던질 수 있게 된 때(안내는 잠깐만)
  private seenSnap = -1;
  private pointer: { x: number; y: number } | null = null;
  // 기억해 둘 것
  private game = -1;
  private last = new Map<number, Pos>();
  private trails = new Map<number, Trail>();
  private joinedAt = new Map<string, number>();
  private labels = new Map<string, HTMLCanvasElement>();
  private spins: { key: number; list: Spin[] } = { key: -1, list: [] };
  private played = 0;
  private heard = 0; // live.ticks 앞에서부터 이미 소리를 걸어 둔 개수
  private marks = new Set<string>();
  private born = performance.now();

  constructor(private host: HTMLElement, private obs: boolean) {
    this.gl.className = this.cv.className = "bomb-layer";
    host.append(this.gl, this.cv);
    this.g = this.cv.getContext("2d")!;
    this.board = createBoard(this.hq ? 4 : 2, this.hq);
    this.stage = createStage(this.gl, this.board.canvas, this.hq);
    this.hud = new Hud(host, bombUrl, TOUCH);
    for (let r = 0; r < 9; r++)
      for (let i = 0; i < 12; i++)
        for (const s of [-1, 1]) {
          const q = r * 31 + i * 7 + (s > 0 ? 500 : 0), [x, y] = this.stage.proj3(s * (9.4 + i * 0.95 + (r & 1) * 0.47 + hash(q) * 0.16), -1 + 0.18 * i, -3.9 + r * 1.2);
          this.seats.push({ x, y, k: q, row: 0 });
        }
    for (let r = 0; r < 9; r++) for (let i = 0; i < 46; i++) this.seats.push({ x: -200 + i * 18 + hash(i + r * 50) * 7, y: 291 + r * 17, k: 2000 + i + r * 50, row: 1 });
    for (const q of this.seats) if (!q.row) this.aisle = q.x < STAGE_X ? [Math.max(this.aisle[0], q.x + 14), this.aisle[1]] : [this.aisle[0], Math.min(this.aisle[1], q.x - 14)];
    this.seats.sort((a, b) => a.row - b.row || a.y - b.y);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    void document.fonts.load(`400 40px ${LED_FONT}`, "폭탄돌리기누가받을까님에게개!펑우승탈락생존참가명0123456789");
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKey);
    window.addEventListener("blur", this.onBlur);
    host.addEventListener("pointermove", this.onMove);
    host.addEventListener("pointerdown", this.onDown);
    host.addEventListener("pointerleave", this.onLeave);
    this.hud.action.addEventListener("pointerdown", this.onAction);
    this.raf = requestAnimationFrame(this.frame);
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKey);
    window.removeEventListener("blur", this.onBlur);
    this.host.removeEventListener("pointermove", this.onMove);
    this.host.removeEventListener("pointerdown", this.onDown);
    this.host.removeEventListener("pointerleave", this.onLeave);
    this.stage.dispose();
    this.hud.dispose();
    this.gl.remove();
    this.cv.remove();
    snd.stopMusic();
  }
  private resize() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.cw = r.width;
    this.ch = r.height;
    this.hud.scale(r.width, r.height);
    // 너무 큰 화면은 2D·3D 모두 1920쯤까지만 그려서 늘림
    this.dpr = Math.min(window.devicePixelRatio || 1, this.hq ? 1.5 : 1.25, 2200 / r.width);
    this.resized = true;
  }
  // 크기를 바꾸면 그림이 지워져서, 다시 그리기 바로 전에 바꿈(까맣게 깜빡이지 않게)
  private applySize() {
    this.resized = false;
    const w = Math.round(this.cw * this.dpr), h = Math.round(this.ch * this.dpr);
    this.sizeStage();
    if (this.cv.width === w && this.cv.height === h) return;
    this.cv.width = w;
    this.cv.height = h;
    this.labels.clear();
  }
  private sizeStage() {
    const k = (this.hq ? [1, 0.8, 0.62, 0.48] : [0.8, 0.66, 0.54, 0.44])[this.tier], w = Math.min(this.cw * this.dpr, this.hq ? 1600 : 1000) * k;
    this.stage.resize(Math.round(w), Math.round((w * this.ch) / this.cw));
  }

  // ── 조작 ──
  setStick(v: { x: number; y: number } | null) {
    this.keys.clear();
    this.vec = v ?? { x: 0, y: 0 };
  }
  private onBlur = () => {
    this.keys.clear();
    this.vec = { x: 0, y: 0 };
  };
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.type === "keydown" && (t?.closest?.("input,textarea,select,[contenteditable],[role=dialog]") || e.ctrlKey || e.metaKey || e.altKey)) return;
    const M: Record<string, string> = { KeyW: "u", ArrowUp: "u", KeyS: "d", ArrowDown: "d", KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r" };
    const k = M[e.code], playing = this.canAct(), inGame = !!this.self()?.in && bombState().phase !== "lobby";
    // 판 중엔 뽑는 동안에도 스페이스·방향키로 페이지가 밀리지 않게
    if (e.code === "Space" && e.type === "keydown" && inGame) {
      e.preventDefault();
      if (!e.repeat && playing) this.dash();
      return;
    }
    if (!k) return;
    if (inGame) e.preventDefault();
    if (e.type === "keydown") this.keys.add(k);
    else this.keys.delete(k);
    this.vec = { x: Number(this.keys.has("r")) - Number(this.keys.has("l")), y: Number(this.keys.has("d")) - Number(this.keys.has("u")) };
    snd.unlock();
  };
  private onAction = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    snd.unlock();
    if (this.canAct()) this.dash();
  };
  private spot(e: PointerEvent) {
    const r = this.host.getBoundingClientRect(), v = this.view;
    return { x: v.ox + ((e.clientX - r.left) / r.width) * v.vw, y: v.oy + ((e.clientY - r.top) / r.height) * v.vh };
  }
  private onMove = (e: PointerEvent) => void (this.pointer = e.pointerType === "touch" ? null : this.spot(e));
  private onLeave = () => void (this.pointer = null);
  private onDown = (e: PointerEvent) => {
    snd.unlock();
    if (!this.isGhost() || (e.target as HTMLElement).closest("button")) return;
    const p = this.spot(e), w = this.stage.unproj(p.x, p.y), R = bombState().rules;
    if (!w || !R || serverNow() - this.peelAt < R.peelCooldown) return;
    if (w[0] < -6 || w[1] < -6 || w[0] > R.w + 6 || w[1] > R.h + 6) return;
    send({ t: "peel", x: Math.round(w[0]), y: Math.round(w[1]) });
  };
  private self(): BombPlayer | undefined {
    const s = bombState();
    return s.players.find((p) => p.id === s.myId);
  }
  private latest() {
    return live.snaps[live.snaps.length - 1];
  }
  private canAct() {
    const s = bombState(), me = this.self();
    return !!me?.in && (s.phase === "play" || s.phase === "break") && !!this.latest()?.p.some((r) => r[0] === me.i);
  }
  private isGhost() {
    const s = bombState(), me = this.self();
    return !!me?.in && (s.phase === "play" || s.phase === "break") && !this.latest()?.p.some((r) => r[0] === me.i) && live.snaps.length > 0;
  }
  private dash() {
    const R = bombState().rules, me = this.self(), t = serverNow(), row = this.latest()?.p.find((r) => r[0] === me?.i);
    if (!R || !row || t - this.dashAt < R.dashCooldown || row[4] & (F.stun | F.slip)) return;
    this.dashAt = t;
    send({ t: "dash" });
  }

  // 내 캐릭터 움직이기 — 서버(game.ts speedOf)와 같은 빠르기
  private drive(dt: number) {
    const s = bombState(), R = s.rules, me = this.self(), snap = this.latest(), row = me && snap?.p.find((r) => r[0] === me.i);
    if (!R || !me?.in || !snap || !row || s.phase === "lobby" || s.phase === "end") {
      this.me = null;
      this.hist = [];
      return;
    }
    const sx = row[1] / 10, sy = row[2] / 10, now = serverNow();
    if (!this.me || s.phase === "draw") {
      this.me = { x: sx, y: sy, dir: row[3], moving: false };
      this.hist = [];
      this.sent = { x: sx, y: sy };
      return;
    }
    const m = this.me, hold = snap.b.some((b) => b[1] === me.i);
    let v = row[4] & F.slip ? 0 : hold ? R.holdSpeed * (snap.p.length === 2 ? R.duelMul : 1) : R.speed;
    if (now - this.dashAt < R.dashSec) v *= R.dashMul;
    if (row[4] & F.stun) v *= 0.12;
    const l = Math.hypot(this.vec.x, this.vec.y), k = l > 1 ? 1 / l : l < 0.15 ? 0 : 1 / Math.max(l, 0.55);
    const dx = this.vec.x * k * v * dt, dy = this.vec.y * k * v * dt;
    m.x += dx;
    m.y += dy;
    let ring = s.ring;
    for (const e of live.log) if (e.e === "ring" && e.r > ring) ring = e.r;
    const ry = Math.min(ring, 2) * R.tile;
    const x0 = ring * R.tile + 8, y0 = ry + 14, x1 = R.w - ring * R.tile - 8, y1 = R.h - ry - 3, push = 110 * dt;
    if (m.x < x0) m.x = Math.min(x0, Math.max(m.x, sx - 20) + push);
    if (m.x > x1) m.x = Math.max(x1, Math.min(m.x, sx + 20) - push);
    if (m.y < y0) m.y = Math.min(y0, Math.max(m.y, sy - 20) + push);
    if (m.y > y1) m.y = Math.max(y1, Math.min(m.y, sy + 20) - push);
    // 서버가 본 위치와 어긋났으면(통신이 튀었거나 막힌 경우) 살살 맞춤
    this.hist.push({ t: now, x: m.x, y: m.y });
    while (this.hist.length && now - this.hist[0].t > 0.7) this.hist.shift();
    if (snap.at !== this.seenSnap) {
      this.seenSnap = snap.at;
      let best = this.hist[0], bd = 1e9;
      for (const h of this.hist) {
        const d = Math.hypot(h.x - sx, h.y - sy);
        if (d < bd) [bd, best] = [d, h];
      }
      if (bd > 5) {
        const q = bd > 45 ? 1 : 0.3, ex = (sx - best.x) * q, ey = (sy - best.y) * q;
        m.x += ex;
        m.y += ey;
        for (const h of this.hist) {
          h.x += ex;
          h.y += ey;
        }
      }
    }
    m.moving = Math.hypot(dx, dy) / dt > 12;
    if (m.moving) m.dir = Math.abs(dx) > Math.abs(dy) * (m.dir === 0 || m.dir === 2 ? 0.75 : 1.25) ? (dx > 0 ? 0 : 2) : dy < 0 ? 1 : 3;
    if (now - this.sentAt > 1 / 21 && Math.hypot(m.x - this.sent.x, m.y - this.sent.y) > 0.05) {
      this.sentAt = now;
      this.sent = { x: m.x, y: m.y };
      send({ t: "pos", x: Math.round(m.x * 10) / 10, y: Math.round(m.y * 10) / 10 });
    }
  }

  // rt 시각의 사람들 위치(받은 상태 두 개 사이를 이음)
  private sample(rt: number) {
    const S = live.snaps, out = new Map<number, Pos>();
    if (!S.length) return { pos: out, b: [] as [number, number][], pe: [] as [number, number, number, number][] };
    let i = S.length - 1;
    while (i > 0 && S[i].at > rt) i--;
    const a = S[i], b = S[Math.min(i + 1, S.length - 1)], u = b.at > a.at ? clamp((rt - a.at) / (b.at - a.at)) : 0;
    const put = (r: Row, q?: Row) => out.set(r[0], { x: (q ? mix(r[1], q[1], u) : r[1]) / 10, y: (q ? mix(r[2], q[2], u) : r[2]) / 10, dir: r[3], moving: !!(r[4] & F.moving), flags: r[4] });
    for (const r of a.p) put(r, b.p.find((q) => q[0] === r[0]));
    return { pos: out, b: a.b, pe: a.pe };
  }

  private label(name: string, color: string, px: number) {
    const key = `${name}|${color}|${px}`;
    let c = this.labels.get(key);
    if (!c) {
      const f = `800 ${px}px Pretendard, sans-serif`, [n, g] = newCanvas(4, 4);
      g.font = f;
      n.width = Math.ceil(g.measureText(name).width + px * 0.6);
      n.height = Math.ceil(px * 1.5);
      g.font = f;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = px * 0.26;
      g.strokeStyle = "rgba(5,6,22,.88)";
      g.strokeText(name, n.width / 2, n.height / 2);
      g.fillStyle = color;
      g.fillText(name, n.width / 2, n.height / 2);
      if (this.labels.size > 160) this.labels.clear();
      this.labels.set(key, (c = n));
    }
    return c;
  }
  private once(key: string, f: () => void) {
    if (this.marks.has(key)) return;
    this.marks.add(key);
    f();
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    this.watchSpeed(now);
    // 120Hz 화면에서도 60번만, 폰 대기실은 30번만 그림(뜨거워져서 느려지지 않게)
    const gap = !this.hq && bombState().phase === "lobby" ? 31 : 15;
    if (now - this.lastFrame < gap) return;
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000 || 0.016);
    this.lastFrame = now;
    if (this.resized) this.applySize();
    this.draw(now / 1000, dt);
  };
  private watchSpeed(now: number) {
    const gap = now - this.lastRaf;
    this.lastRaf = now;
    if (this.settled || gap > 1500 || (!this.hq && bombState().phase === "lobby")) return;
    this.gaps.push(gap);
    const use = this.gaps.slice(Math.min(10, this.gaps.length >> 2)), sum = use.reduce((a, b) => a + b, 0);
    if (this.gaps.length < 40 && (sum < 1500 || use.length < 5)) return; // 아주 느리면 마흔 번을 안 기다림
    const avg = sum / use.length;
    this.gaps = [];
    if (this.before && avg > this.before * 0.93) this.noGain++;
    else this.noGain = 0;
    // 낮춰도 안 빨라지면(절전 모드처럼 원래 30번만 그리는 기기) 화질만 나빠지니 되돌리고 그만둠
    if (this.noGain >= 2) {
      this.tier = Math.max(0, this.tier - 2);
      this.settled = true;
    } else if (avg > (this.obs ? 42 : 21) && this.tier < 3) {
      this.before = avg;
      this.tier++;
    } else {
      this.before = 0;
      return;
    }
    this.resized = true;
  }

  private draw(clock: number, dt: number) {
    const s = bombState(), R = s.rules, g = this.g, { proj } = this.stage;
    if (this.game !== live.game) {
      this.game = live.game;
      this.last.clear();
      this.trails.clear();
      this.marks.clear();
      this.ticks.clear();
      this.smoothed.clear();
      this.played = 0;
      this.heard = 0;
      this.dashAt = this.peelAt = -99;
    }
    this.drive(dt);
    this.delay += (clamp((live.clock.late + 62) / 1000, 0.1, 0.32) - this.delay) * Math.min(1, dt * 1.5);
    const rt = serverNow() - this.delay, lobby = s.phase === "lobby" || !live.clock.raws.length;
    const byIdx = new Map(s.players.map((p) => [p.i, p])), my = s.players.find((p) => p.id === s.myId), owner = s.players.find((p) => p.id === s.owner);
    const nameOf = (i: number) => byIdx.get(i)?.n ?? "?";
    const sheet = (i: number) => {
      const p = byIdx.get(i);
      return p ? sheetOf(p.look) : null;
    };

    // ── 지금까지 일어난 일 정리 ──
    const log: Ev[] = lobby ? [] : live.log;
    const booms: Extract<Ev, { e: "boom" }>[] = [], lastTick = this.ticks, lastGet = new Map<number, { at: number; e: "get" | "pass"; i: number; from: number }>();
    const rings: { r: number; at: number }[] = [];
    let win: { at: number; i: number } | null = null, slip: { at: number; i: number } | null = null, gave: { at: number; j: number } | null = null, outN = 0;
    for (const e of log) {
      if (e.e === "ring") rings.push(e);
      if (e.at > rt) continue;
      if (e.e === "boom") {
        booms.push(e);
        outN += e.out.length;
      } else if (e.e === "gone") outN++;
      else if (e.e === "get") lastGet.set(e.b, { at: e.at, e: "get", i: e.i, from: -1 });
      else if (e.e === "pass") {
        lastGet.set(e.b, { at: e.at, e: "pass", i: e.j, from: e.i });
        if (e.i === my?.i) gave = { at: e.at, j: e.j };
      } else if (e.e === "win") win = e;
      else if (e.e === "slip") slip = e;
      else if (e.e === "dash" && e.i === my?.i) this.dashAt = Math.max(this.dashAt, e.at);
      else if (e.e === "peel" && e.i === my?.i) this.peelAt = e.at;
    }
    while (live.ticks.length && live.ticks[0].at <= rt) {
      const k = live.ticks.shift()!;
      lastTick.set(k.b, k);
      this.heard = Math.max(0, this.heard - 1);
    }
    const lb = booms[booms.length - 1], ba = lb ? rt - lb.at : 99, wa = win ? rt - win.at : -1, won = wa >= 0;
    const aliveN = Math.max(1, s.players.filter((p) => p.in).length - outN);
    const draw = !lobby && s.draw && rt >= s.draw.t0 && rt < s.draw.t0 + s.draw.go ? s.draw : null, da = draw ? rt - draw.t0 : -1;
    if (s.draw && this.spins.key !== s.draw.t0) this.spins = { key: s.draw.t0, list: s.draw.picks.map((_, k) => spinOf(s.draw!, k)) };
    const spinNow = draw && da >= draw.s ? this.spins.list.map((q, k) => {
      let c = q[0];
      for (const j of q) if (j.t <= da) c = j;
      return { i: c.i, age: da - c.t, lock: da >= draw.l[k], since: da - draw.l[k] };
    }) : null;

    // ── 위치 ──
    const S = this.sample(rt), pos = S.pos;
    if (lobby) {
      pos.clear();
      const here = s.players.filter((p) => p.j);
      const per = here.length <= 7 ? Math.max(1, here.length) : Math.ceil(here.length / Math.ceil(here.length / 7));
      const gap = Math.min(70, 300 / per + 1);
      here.forEach((p, k) => {
        const row = Math.floor(k / per), rows = Math.ceil(here.length / per), inRow = row === rows - 1 ? here.length - per * (rows - 1) : per;
        pos.set(p.i, { x: 168 + ((k % per) - (inRow - 1) / 2) * gap, y: 104 + (row - (rows - 1) / 2) * 52 + 12, dir: 3, moving: false, flags: 0 });
        if (!this.joinedAt.has(p.id)) this.joinedAt.set(p.id, clock);
      });
      for (const id of this.joinedAt.keys()) if (!here.some((p) => p.id === id)) this.joinedAt.delete(id);
    } else if (this.me && my && pos.has(my.i) && s.phase !== "draw") pos.set(my.i, { ...this.me, flags: pos.get(my.i)!.flags });
    // 다른 사람은 살짝 부드럽게 따라가게 — 통신이 고르지 않은 사람이 뚝뚝 끊겨 보이지 않게
    if (!lobby && s.phase !== "draw")
      for (const [i, p] of pos) {
        if (i === my?.i && this.me) continue;
        const q = this.smoothed.get(i), k = 1 - Math.exp(-dt * 24);
        if (q && Math.hypot(p.x - q.x, p.y - q.y) < 60) {
          q.x += (p.x - q.x) * k;
          q.y += (p.y - q.y) * k;
          p.x = q.x;
          p.y = q.y;
        } else this.smoothed.set(i, { x: p.x, y: p.y });
      }
    else this.smoothed.clear();
    // 이미 탈락 처리된 사람은 늦게 온 상태에 남아 있어도 안 보임
    for (const b of booms) for (const i of b.out) pos.delete(i);
    for (const [i, p] of pos) {
      this.last.set(i, p);
      let tr = this.trails.get(i);
      if (!tr) this.trails.set(i, (tr = []));
      tr.push({ t: rt, x: p.x, y: p.y });
      while (tr.length && rt - tr[0].t > 0.5) tr.shift();
    }
    const was = (i: number, ago: number) => {
      const tr = this.trails.get(i);
      if (!tr?.length) return null;
      for (let k = tr.length - 1; k >= 0; k--) if (tr[k].t <= rt - ago) return tr[k];
      return tr[0];
    };
    const bombs = (lobby || won ? [] : S.b).map(([id, h]) => {
      const q = lastGet.get(id), tk = lastTick.get(id);
      return { id, h: q?.i ?? h, got: q, tick: tk ? rt - tk.at : 9, u: tk?.u ?? 0 };
    }).filter((b) => pos.has(b.h)).sort((a, b) => a.id - b.id);
    const active = bombs.length > 0, hot = active ? Math.max(...bombs.map((b) => b.u)) : 0, tk = active ? Math.min(...bombs.map((b) => b.tick)) : 9;
    const boomL = ba < 1 ? Math.exp(-ba * 3) : 0;
    const mine = my ? bombs.find((b) => b.h === my.i) : undefined;
    const meOut = my && !lobby ? booms.find((b) => b.out.includes(my.i)) : undefined, mo = meOut ? rt - meOut.at : 99;
    // 같이 터졌으면 out 순서대로(터진 사람이 가장 낮은 등수)
    const myPlace = meOut ? aliveN + booms.slice(booms.indexOf(meOut) + 1).reduce((n, b) => n + b.out.length, 0) + meOut.out.length - meOut.out.indexOf(my!.i) : 0;
    const ghostMe = !lobby && !won && !!my?.in && !pos.has(my.i) && this.last.size > 0;

    this.host.parentElement?.toggleAttribute("data-ghost", ghostMe || mo < 90);
    this.sounds(rt, log, draw, da, !!active, hot, lobby, won, pos);

    // ── 카메라 ──
    const a = this.cw / this.ch;
    const fit = (w: number, h: number) => (w / h < a ? { w: h * a, h } : { w, h: w / a });
    const top = this.stage.boardRect.y - 9; // 전광판 위쪽이 안 잘리게
    const wideBox = this.obs ? fit(480, 270) : a < 1 ? fit(384, 250) : fit(430, lobby ? 274 : 266);
    const cx = this.obs ? 240 : STAGE_X, cy = this.obs ? 135 : a < 1 ? (lobby ? top - 52 + wideBox.h / 2 : 150) : top + wideBox.h / 2;
    let vw = wideBox.w, fx = cx, fy = cy, near = 0, lying = 0;
    const follow = !this.obs && !lobby && !won && my && (pos.get(my.i) ?? (mo < 2 ? this.last.get(my.i) : undefined));
    if (follow) {
      // 뽑는 동안은 모두 무대 전체 → 폭탄이 떨어지면 내 캐릭터로
      let wide = 0;
      if (draw) wide = (draw.first ? 1 : smooth((da + 0.5) / 1)) * (1 - smooth((da - draw.go + 0.35) / 0.35) * 0.4);
      else if (s.draw && rt >= s.draw.t0 + s.draw.go) wide = 0.6 * (1 - smooth((rt - s.draw.t0 - s.draw.go) / 0.55));
      if (mo < 90) wide = Math.max(wide, smooth((mo - 0.9) / 1.1));
      near = 1 - wide;
      const [x, y] = proj(follow.x, follow.y), close = Math.max(a < 1 ? 205 : 250, Math.sqrt(300 * 168 * a));
      vw = mix(vw, close, near);
      fx = mix(fx, x, near);
      fy = mix(fy, y - 12, near);
    }
    if (draw?.first && da < 1.9) {
      const q = easeOut(da / 1.9);
      vw *= mix(0.6, 1, q);
      fy = mix(fy - 52, fy, q);
      fx = mix(STAGE_X, fx, q);
    }
    if (draw && spinNow) {
      const q = smooth((da - draw.s) / (draw.l[draw.l.length - 1] - draw.s)) * (1 - smooth((da - draw.go + 0.6) / 0.5));
      vw /= 1 + 0.13 * q;
      fx = mix(fx, STAGE_X + (this.obs ? 9 : 0), q * (1 - near));
      fy -= 8 * q * (1 - near);
      for (const c of spinNow) if (c.lock && c.since < 0.35) vw /= 1 + 0.035 * (1 - c.since / 0.35);
    }
    // 폰을 눕혔을 때 — 무대 전체가 항상 보이게 고정. 조이스틱·단추는 무대 양옆 객석 자리, 글자는 무대 위쪽 띠에 들어감
    if (TOUCH && !this.obs && !lobby && !won && my?.in && a > 1.45) {
      const k = draw ? Math.max(draw.first ? 0 : 1 - smooth(da / 0.6), smooth((da - draw.go + 0.5) / 0.5)) : 1;
      const y0 = proj(168, 0)[1] - 50, y1 = proj(168, 192)[1] + 9, x0 = proj(0, 192)[0], x1 = proj(336, 192)[0];
      // 양옆에 손가락 자리(화면 120px씩)가 남을 만큼만 키움
      const w = Math.max((y1 - y0) * a, ((x1 - x0) * this.cw) / Math.max(200, this.cw - 232));
      vw = mix(vw, w, k);
      fx = mix(fx, STAGE_X, k);
      fy = mix(fy, y1 - w / a / 2, k);
      near *= 1 - k;
      lying = k; // 전광판이 반쯤 잘리니 꺼 둠
    }
    if (won && win) {
      const p = pos.get(win.i);
      if (p) {
        const q = smooth(wa / 1.4) * 0.5, [x, y] = proj(p.x, p.y);
        vw *= 1 - 0.3 * q;
        fx = mix(fx, x, q * 0.7);
        fy = mix(fy, y - 46, q * 0.7);
      }
    }
    let shx = 0, shy = 0;
    if (lb && ba < 1.4) {
      const k = Math.exp(-ba * 3.2), step = Math.floor(clock * 60);
      vw /= 1 + k * (follow ? 0.04 : 0.1);
      if (!follow) {
        const [x, y] = proj(lb.x, lb.y);
        fx = mix(fx, x, k * 0.2);
        fy = mix(fy, y, k * 0.1);
      }
      if (ba < 0.6) {
        const q = (1 - ba / 0.6) ** 2 * (follow ? 2.4 : 5);
        shx = (hash(step) * 2 - 1) * q;
        shy = (hash(step + 50) * 2 - 1) * q;
      }
    }
    const vh = vw / a;
    if (won) {
      // 우승자 이름이 뜬 전광판이 잘리지 않게
      const b = this.stage.boardRect, lo = b.x + b.w + 9 - vw / 2, hi = b.x - 9 + vw / 2;
      fy = Math.min(fy, top + vh / 2);
      fx = lo < hi ? clamp(fx, lo, hi) : b.x + b.w / 2;
    }
    const v: View = { ox: fx - vw / 2 + shx, oy: fy - vh / 2 + shy, vw, vh };
    this.view = v;
    const Z = (this.cv.width / vw);

    // ── 전광판 ──
    const [ca, cb] = this.theme(rt);
    const seatShown = near < 0.97, dark = Math.max(0.9 * near, 0.88 * lying);
    if (seatShown && clock - this.ledAt > (this.hq ? 1 / 30 : 1 / 15)) {
      this.ledAt = clock;
      const face = (i: number) => ({ name: nameOf(i), sheet: sheet(i) });
      let show: BoardState["show"];
      if (lobby) show = { k: "title", age: (performance.now() - this.born) / 1000, sub: s.players.some((p) => p.j) ? `참가 ${s.players.filter((p) => p.j).length}명` : "참가자를 기다리고 있어요" };
      else if (won && win) show = { k: "win", age: wa, name: nameOf(win.i) };
      else if (ba < 0.85) show = { k: "boom", age: ba };
      else if (draw && da < draw.bd) show = { k: "title", age: da, sub: null };
      else if (draw && da < draw.q) show = { k: "count", age: da - draw.bd, n: draw.picks.length };
      else if (draw && da < draw.sp) show = { k: "ask", age: da - draw.q };
      else if (draw && spinNow) show = { k: "faces", faces: spinNow.map((c) => ({ ...face(c.i), age: c.lock ? Math.min(c.since, 0.9) : 9, tick: Math.exp(-c.age * 7) * 0.55, u: 0.2, spin: !c.lock })) };
      else if (lb && ba < (active ? 1.9 : 2.75)) show = { k: "out", names: lb.out.map(nameOf).join(", ") };
      else show = { k: "faces", faces: bombs.map((b) => ({ ...face(b.h), age: b.got ? rt - b.got.at + (b.got.e === "get" ? 0.5 : 0) : 9, tick: Math.exp(-b.tick * 8), u: b.u, spin: false })) };
      this.board.draw({ t: clock, ca, hot, tick: Math.exp(-tk * 6), active, alive: aliveN, dark, show });
      this.stage.ledChanged();
    }

    // ── 3D ──
    const darkK = draw && da >= draw.s ? clamp((da - draw.s) / 0.6) * (1 - clamp((da - draw.go + 0.5) / 0.4)) : 0;
    const spots = (spinNow ?? []).flatMap((c) => {
      const p = pos.get(c.i);
      return p ? [{ x: p.x, y: p.y, a: c.lock ? 1 + 0.5 * Math.exp(-c.since * 5) : 0.8 + 0.35 * Math.exp(-c.age * 9) }] : [];
    });
    const wp = win && pos.get(win.i), base = Math.max(0, lobby ? 0 : s.players.filter((p) => p.in).length <= 6 ? 1 : 0, ...rings.filter((q) => rt - q.at > 3).map((q) => q.r));
        this.stage.render({
      t: clock, view: v, ca, cb, led: seatShown, dim: draw?.first && da < 1.2 ? mix(0.35, 1, clamp((da - 0.3) / 0.6)) : 1, dark: darkK, hot, tick: Math.exp(-tk * 5), boom: boomL, active,
      bombs: bombs.slice(0, 2).map((b) => ({ ...pos.get(b.h)!, e: Math.exp(-b.tick * mix(4.5, 8, b.u)) })),
      booms: booms.slice(-2).map((b) => ({ x: b.x, y: b.y, age: rt - b.at })),
      spots, win: won && wp ? { x: wp.x, y: wp.y, k: clamp(wa * 3) } : null,
      bloom: this.tier < 2,
      base: lobby && !s.players.some((p) => p.in) ? 0 : base, falls: rings.filter((q) => rt >= q.at && rt - q.at <= 3).map((q) => ({ r: q.r, age: rt - q.at })),
    });

    // ── 2D ──
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    const cheer = ba < 1.6 || won;
    this.drawCrowd(clock, cheer, v);
    g.setTransform(Z, 0, 0, Z, -v.ox * Z, -v.oy * Z);
    // 전광판은 3D 해상도를 낮춰도 글자가 또렷하게 여기서 덮어 그림
    if (seatShown) {
      const b = this.stage.boardRect;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(this.board.canvas, b.x, b.y, b.w, b.h);
      g.imageSmoothingQuality = "low";
    }
    g.imageSmoothingEnabled = false;
    const glow = (x: number, y: number, r: number, c: RGB, k: number) => {
      if (k <= 0.01) return;
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = Math.min(1, k);
      g.imageSmoothingEnabled = true;
      g.drawImage(glowOf(c), x - r, y - r, r * 2, r * 2);
      g.imageSmoothingEnabled = false;
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    };
    const lights = bombs.map((b) => ({ ...pos.get(b.h)!, e: Math.exp(-b.tick * 6), big: false }));
    if (lb && ba < 0.8) lights.push({ x: lb.x, y: lb.y, dir: 3, moving: false, flags: 0, e: 3 * Math.exp(-ba * 4), big: true });
    const ghostSeat = (i: number) => {
      const gone = s.players.filter((p) => p.in && !pos.has(p.i)).sort((p, q) => p.i - q.i), k = gone.findIndex((p) => p.i === i), n = gone.length;
      return [STAGE_X + (this.obs && n > 9 ? -6 : 0) + (k - (n - 1) / 2) * Math.min(24, 320 / Math.max(n, 1)), 262] as const;
    };

    // 바나나
    for (const [, x, y, at] of lobby ? [] : S.pe) {
      const [X, Y] = proj(x, y), left = at - rt;
      if (left > 0) {
        const u = 1 - clamp(left / (R?.peelFlySec ?? 0.7)), by = log.find((e) => e.e === "peel" && Math.abs(e.at + (R?.peelFlySec ?? 0.7) - at) < 0.06), from = by && "i" in by ? ghostSeat(by.i) : ([STAGE_X, 262] as const);
        const px = mix(from[0], X, u), py = mix(from[1] - 14, Y, u) - Math.sin(u * Math.PI) * 60;
        glow(px, py, 12, [255, 220, 90], 0.4);
        g.save();
        g.translate(px, py);
        g.rotate((Math.floor(u * 11) * Math.PI) / 4);
        g.drawImage(PEEL, -6, -4);
        g.restore();
      } else {
        g.fillStyle = "rgba(2,3,14,.5)";
        g.fillRect(X - 6, Y + 2, 12, 2);
        g.drawImage(PEEL, X - 6, Y - 5);
      }
    }

    // 사람
    const order = [...pos].sort((p, q) => p[1].y - q[1].y);
    const frameOf = (i: number, p: Pos) => (won ? 18 + (Math.floor(clock * 15) % 6) : p.dir * 6 + (Math.floor(clock * (p.moving ? 10 : 7.5) + i * 2) % 6));
    const [sc, sg] = this.one;
    const shadows = flat;
    for (const [i, p] of order) {
      const sh = sheet(i), [X, Y] = proj(p.x, p.y);
      for (const [w, dy] of [[8, -2], [12, -1], [14, 0], [12, 1], [8, 2]]) {
        g.fillStyle = "rgba(2,3,14,.5)";
        g.fillRect(X - w / 2, Y + dy, w, 1);
      }
      if (!sh || !this.hq) continue;
      const fr = frameOf(i, p), ry = p.moving ? 32 : 0;
      if (!(p.flags & F.slip)) {
        g.globalAlpha = 0.16; // 바닥에 비친 모습
        g.save();
        g.translate(X - 8, Y + 2);
        g.scale(1, -0.55);
        g.drawImage(sh, fr * 16, ry + 12, 16, 18, 0, -18, 16, 18);
        g.restore();
      }
      for (const l of lights) {
        const dx = p.x - l.x, dy = (p.y - l.y) * 0.8, d = Math.hypot(dx, dy), far = l.big ? 200 : 96;
        if (d < 3 || d > far) continue;
        const ln = Math.min(26, 8 + d * 0.2), an = Math.atan2(dy, dx);
        g.save();
        g.globalAlpha = (1 - d / far) * (0.2 + 0.4 * clamp(l.e));
        g.translate(X, Y);
        g.transform(1, 0, (-Math.cos(an) * ln) / 22, (-Math.sin(an) * ln) / 22, 0, 0);
        g.drawImage(shadows(sh, "#04040e"), fr * 16, ry + 8, 16, 22, -8, -22, 16, 22);
        g.restore();
      }
      g.globalAlpha = 1;
    }
    // 무대 조명에 맞춰 어둡게, 폭탄 쪽은 붉게 — 한 장에 다 그려 두고 아래에서 잘라 붙임(가벼운 모드는 바로 그림)
    const slot = new Map<number, number>();
    if (this.hq) {
      sg.globalCompositeOperation = "source-over";
      sg.clearRect(0, 0, sc.width, 32);
      let n = 0;
      for (const [i, p] of order) {
        const sh = sheet(i);
        if (!sh || p.flags & F.slip || n >= 24) continue;
        const X = n * 16;
        slot.set(i, X);
        n++;
        sg.globalCompositeOperation = "source-over";
        sg.drawImage(sh, frameOf(i, p) * 16, (p.moving && !won ? ROW.walk : ROW.idle) * 32, 16, 32, X, 0, 16, 32);
        sg.globalCompositeOperation = "source-atop";
        const lit = darkK > 0 && spots.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 14);
        sg.fillStyle = `rgba(7,9,38,${won ? 0.05 : lit ? 0 : 0.14 + 0.54 * darkK})`;
        sg.fillRect(X, 0, 16, 32);
        for (const l of lights) {
          const dx = l.x - p.x, dy = l.y - p.y, d = Math.hypot(dx, dy), R0 = l.big ? 210 : 92;
          if (d > R0) continue;
          const k = (1 - d / R0) ** 1.4 * (0.25 + 0.6 * l.e), ux = (dx / (d || 1)) * 8;
          const q = d < 3 ? sg.createLinearGradient(0, 4, 0, 28) : sg.createLinearGradient(X + 8 + ux, 0, X + 8 - ux, 0);
          q.addColorStop(0, `rgba(255,${d < 3 ? 96 : 128},${d < 3 ? 48 : 64},${clamp(k * (d < 3 ? 0.42 : 1.1))})`);
          q.addColorStop(d < 3 ? 1 : 0.55, "rgba(255,80,45,0)");
          sg.fillStyle = q;
          sg.fillRect(X, 0, 16, 32);
        }
      }
    }
    const tags: { i: number; X: number; Y: number }[] = [];
    for (const [i, p] of order) {
      const sh = sheet(i), [X, Y] = proj(p.x, p.y), fr = frameOf(i, p), ry = (p.moving && !won ? ROW.walk : ROW.idle) * 32, hold = bombs.find((b) => b.h === i), id = byIdx.get(i);
      let jy = won ? -Math.abs(Math.sin(clock * 8)) * 9 : 0;
      if (lobby && id) {
        const q = clock - (this.joinedAt.get(id.id) ?? clock); // 참가하면 위에서 폴짝 내려옴
        jy -= q < 0.34 ? (1 - q / 0.34) ** 2 * 80 : Math.sin(clamp((q - 0.34) / 0.2) * Math.PI) * 5;
      }
      if (!sh) {
        glow(X, Y - 12, 12, [140, 170, 255], 0.25);
        tags.push({ i, X, Y });
        continue;
      }
      if (p.flags & F.dash) {
        for (let k = 3; k > 0; k--) {
          const q = was(i, k * 0.06);
          if (!q) continue;
          const [x, y] = proj(q.x, q.y);
          g.globalAlpha = 0.4 - 0.1 * k;
          g.drawImage(flat(sh, hold ? "#ff4634" : "#8fd0ff"), fr * 16, ry, 16, 32, x - 8, y - 30, 16, 32);
        }
        g.globalAlpha = 1;
      }
      if (p.moving)
        for (let k = 0; k < 3; k++) {
          const q = (clock * 3 + k / 3 + i * 0.37) % 1, w = was(i, q * 0.33);
          if (!w) continue;
          const [x, y] = proj(w.x, w.y);
          if (Math.hypot(x - X, y - Y) < 4) continue;
          g.globalAlpha = 0.34 * (1 - q);
          disc(g, x + hash(k + i) * 4 - 2, y - q * 3, 1.5 + q * (p.flags & F.dash ? 3 : 1.6), "#b9c8ff");
          g.globalAlpha = 1;
        }
      if (p.flags & F.slip) {
        const q = clamp(1 - ((slip && slip.i === i ? slip.at : rt) + 1 - rt), 0, 1);
        g.save();
        g.translate(X, Y - 8 - Math.sin(clamp(q / 0.45) * Math.PI) * 16);
        g.rotate((-Math.PI / 4) * Math.min(2, Math.floor(q * 9)));
        g.drawImage(sh, (6 + (Math.floor(q * 8) % 3)) * 16, ROW.hurt * 32, 16, 32, -8, -20, 16, 32);
        g.restore();
        if (q > 0.4)
          for (let k = 0; k < 3; k++) {
            const z = clock * 7 + k * 2.1;
            g.fillStyle = "#ffe27a";
            g.fillRect(X - 12 + Math.cos(z) * 8, Y - 17 + Math.sin(z) * 3, 2, 2);
          }
      } else {
        const edge = hold ? "#ff4634" : i === my?.i && !this.obs ? "#68e8ff" : i === owner?.i ? "#ffce54" : null, ey = Y + jy - 30;
        if (edge) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(flat(sh, edge), fr * 16, ry, 16, 32, X - 8 + dx, ey + dy, 16, 32);
        const at = slot.get(i);
        if (at !== undefined) g.drawImage(sc, at, 0, 16, 32, X - 8, ey, 16, 32);
        else {
          g.drawImage(sh, fr * 16, ry, 16, 32, X - 8, ey, 16, 32);
          if (darkK > 0.05 && !spots.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 14)) {
            g.globalAlpha = 0.62 * darkK;
            g.drawImage(flat(sh, "#070926"), fr * 16, ry, 16, 32, X - 8, ey, 16, 32);
            g.globalAlpha = 1;
          }
        }
        if (hold) {
          const e = Math.exp(-hold.tick * 9);
          if (e > 0.12) {
            g.globalAlpha = e * 0.55;
            g.drawImage(flat(sh, "#ff4634"), fr * 16, ry, 16, 32, X - 8, ey, 16, 32);
            g.globalAlpha = 1;
          }
        } else if (active) {
          const d = Math.min(99, ...lights.filter((l) => !l.big).map((l) => Math.hypot(l.x - p.x, l.y - p.y)));
          if (d < 58)
            for (let k = 0; k < 2; k++) {
              const q = (clock * 2.2 + k * 0.5 + i * 0.3) % 1, m = k ? 1 : -1; // 폭탄이 가까우면 식은땀
              g.fillStyle = mk([150, 220, 255], 1 - q);
              g.fillRect(X + m * (7 + q * 5), Y - 22 - Math.sin(q * 3.14) * 4 + q * 4, 1, 2);
            }
        }
        if (p.flags & F.immune && !hold)
          for (let k = 0; k < 20; k++) {
            if (k % 5 === 4) continue;
            const z = (k / 20) * TAU + clock * 3;
            g.fillStyle = "rgba(200,244,255,.75)";
            g.fillRect(X + Math.cos(z) * 10, Y + Math.sin(z) * 4.5, 2, 1);
          }
      }
      tags.push({ i, X, Y });
    }

    // 머리 위 폭탄
    const headOf = (i: number) => 44 - (sheet(i) ? topOf(sheet(i)!) : 8);
    const bombAt = (x: number, y: number, age: number, u: number, held: boolean, k: number) => {
      const lit = age < 0.085, im = BOMBS[Math.min(3, Math.floor(u * 2.6) + (age < 0.06 ? 1 : 0))][lit ? 1 : 0], top = y + 8 - im.height - (age < 0.05 ? 2 : age < 0.1 ? 1 : 0);
      glow(x, y, 26, [255, 90, 50], 0.08 + 0.55 * Math.exp(-age * 8));
      g.drawImage(im, x - im.width / 2, top);
      const fx0 = x + 3, fy0 = top + 1, step = Math.floor(clock * 60);
      glow(fx0, fy0, 9, [255, 190, 90], 0.7 + 0.3 * hash(step));
      if (held) {
        const yy = y + 7;
        g.fillStyle = "#12101f";
        for (let q = 0; q < 4; q++) g.fillRect(x - 5 + q, yy + q, 10 - q * 2, 1);
        g.fillRect(x - 5, yy - 1, 10, 1);
        g.fillRect(x - 1, yy + 4, 2, 1);
        g.fillStyle = lit ? "#fff3d8" : "#ff5a40";
        for (let q = 0; q < 3; q++) g.fillRect(x - 3 + q, yy + q, 6 - q * 2, 1);
      }
      g.fillStyle = "#fffbe0";
      g.fillRect(fx0 - 1, fy0 - 1, 2, 2);
      for (let q = 0; q < 6 + u * 8; q++) {
        const ph = clock * 3.1 + hash(q * 7 + k), l = ph % 1, z = hash(q * 13 + Math.floor(ph)) * TAU;
        g.fillStyle = l < 0.35 ? "#fffbe0" : l < 0.7 ? "#ffc860" : "#ff7a3c";
        g.fillRect(fx0 + Math.cos(z) * l * 13, fy0 + Math.sin(z) * l * 8 - l * 6 + l * l * 9, 1, 1);
      }
    };
    bombs.forEach((b, k) => {
      const p = pos.get(b.h)!;
      let [x, y] = proj(p.x, p.y);
      y -= headOf(b.h);
      const q = b.got && b.got.e === "pass" ? (rt - b.got.at) / 0.2 : 1, from = q < 1 && b.got ? (pos.get(b.got.from) ?? this.last.get(b.got.from)) : null;
      if (from) {
        const [fx1, fy1] = proj(from.x, from.y);
        x = mix(fx1, x, q);
        y = mix(fy1 - headOf(b.got!.from), y, q) - Math.sin(q * Math.PI) * 16;
      } else y += Math.sin(clock * 5 + k) * 1.2;
      bombAt(x, y, b.tick, b.u, !from, k);
      if (b.got && rt - b.got.at < 0.34) {
        const w = rt - b.got.at, [X, Y0] = proj(p.x, p.y), Y = Y0 - 40;
        for (let n = 0; n < 10; n++) {
          const z = (n / 10) * TAU + 0.3, r0 = 12 + easeOut(w / 0.3) * 16;
          g.fillStyle = n & 1 ? "#fffbe0" : "#ffb060";
          for (let r = 0; r < 8 * (1 - w / 0.34); r++) g.fillRect(X + Math.cos(z) * (r0 + r), Y + Math.sin(z) * (r0 + r), 1, 1);
        }
        glow(X, Y, 30 * (1 - w), [255, 200, 120], 0.5 * (1 - w / 0.34));
      }
    });
    // 뽑힌 사람에게 떨어지는 폭탄
    if (draw && draw.go - da < 0.42)
      draw.picks.forEach((i, k) => {
        const p = pos.get(i);
        if (!p) return;
        const [x, y0] = proj(p.x, p.y), y = y0 - headOf(i) - ((draw.go - da) / 0.42) ** 1.2 * 170, q = g.createLinearGradient(0, y - 46, 0, y);
        q.addColorStop(0, "rgba(255,200,120,0)");
        q.addColorStop(1, "rgba(255,220,150,.3)");
        g.fillStyle = q;
        g.fillRect(x - 5, y - 46, 10, 46);
        bombAt(x, y, 9, 0, false, k);
      });
    for (const b of booms) this.explosion(b, rt - b.at, glow, sheet, proj);

    // 유령 — 무대 앞에 둥둥
    for (const p of lobby || won ? [] : s.players.filter((q) => q.in && !pos.has(q.i))) {
      const out = booms.find((b) => b.out.includes(p.i)), q = out ? rt - out.at - 1.5 : 9, sh = sheet(p.i);
      if (q < 0 || !sh || near > 0.9) continue;
      const [x, y0] = ghostSeat(p.i), y = y0 - (1 - easeOut(q / 0.9)) * 200 + Math.sin(clock * 2.6 + p.i) * 2;
      glow(x, y - 12, 20, [120, 200, 255], 0.2);
      g.globalAlpha = 0.82;
      if (p.i === my?.i && !this.obs) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(flat(sh, "#68e8ff"), (6 + (Math.floor(clock * 7.5) % 6)) * 16, 0, 16, 32, x - 8 + dx, y - 30 + dy, 16, 32);
      g.drawImage(washed(sh, "ghost"), (6 + ((Math.floor(clock * 7.5) + p.i) % 6)) * 16, 0, 16, 32, x - 8, y - 30, 16, 32);
      g.globalAlpha = 1;
      if (p.i === my?.i && !this.obs) tags.push({ i: p.i, X: x, Y: y - 46 });
    }
    // 던질 자리 표시
    const peelReady = ghostMe && R && serverNow() - this.peelAt >= R.peelCooldown && mo > 2.6;
    if (peelReady && this.pointer && R) {
      const w = this.stage.unproj(this.pointer.x, this.pointer.y);
      if (w && w[0] > 0 && w[1] > 0 && w[0] < R.w && w[1] < R.h) {
        g.lineWidth = 1.6;
        g.strokeStyle = "#ffe06a";
        g.setLineDash([5, 3]);
        g.lineDashOffset = -clock * 14;
        g.beginPath();
        g.ellipse(this.pointer.x, this.pointer.y, 11, 8.6, 0, 0, TAU);
        g.stroke();
        g.setLineDash([]);
      }
    }
    if (won) this.confetti(wa, clock);
    for (let i = 0; i < (this.hq ? 46 : 16); i++) {
      const x = ((hash(i) * 420 + clock * (3 + hash(i + 1) * 5)) % 420) - 10, y = (hash(i + 2) * 250 - clock * (2 + hash(i + 3) * 4) + 1e5) % 250;
      g.fillStyle = mk([170, 200, 255], 0.1 + 0.22 * Math.max(0, Math.sin(clock * 1.4 + i)));
      g.fillRect(x, y, 1, 1);
    }

    // 이름
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = true;
    const unit = Math.sqrt((this.cv.width * this.cv.height) / (1920 * 1080)), zoom = Math.sqrt(480 / Math.min(480, vw));
    for (const q of tags) {
      const me = q.i === my?.i && !this.obs, own = q.i === owner?.i, hold = bombs.some((b) => b.h === q.i);
      const px = Math.round(Math.max(11 * this.dpr, (me ? 25 : own ? 23 : 21) * unit * zoom * (this.obs ? 1.1 : 1))), c = this.label(nameOf(q.i), hold ? "#ffb4a2" : me ? "#a6f2ff" : own ? "#ffd860" : "#dfe5ff", px);
      g.drawImage(c, Math.round((q.X - v.ox) * Z - c.width / 2), Math.round((q.Y + 4 - v.oy) * Z));
    }
    this.putHud({ rt, lobby, won, wa, draw: !!draw, da, bombs, booms, lb, ba, my, mine, mo, myPlace, aliveN, gave, slip, ghostMe, pos, nameOf, near, v, peelReady: !!peelReady });
  }

  // 판이 새로 뽑힐 때마다 바닥 색이 바뀜
  private theme(rt: number): [RGB, RGB] {
    const starts = live.log.filter((e, i, a) => e.e === "get" && e.at <= rt && !(i > 0 && a[i - 1].e === "get")).length, d = bombState().draw;
    const on = d && !d.first && rt >= d.t0 && rt < d.t0 + d.go, k = on ? starts : Math.max(0, starts - 1), u = on ? clamp((rt - d.t0) / 1.2) : 1, a = THEMES[Math.max(0, k - 1) % THEMES.length], b = THEMES[k % THEMES.length];
    return bombState().phase === "lobby" ? THEMES[0] : [mx(a[0], b[0], u), mx(a[1], b[1], u)];
  }

  // 객석은 카메라와 상관없이 한 장에 미리 그려 두고(초당 몇 번만) 매 프레임엔 붙이기만 함
  private drawCrowd(t: number, cheer: boolean, v: View) {
    const X0 = -210, Y0 = 56, CW = 850, CH = 388, [c, g] = this.crowd, k = 1, top = 262;
    // 무대 가까이만 보일 땐 객석이 화면에 없음
    if (v.ox > this.aisle[0] && v.ox + v.vw < this.aisle[1] && v.oy + v.vh < top) return;
    if (c.width !== Math.ceil(CW * k)) {
      c.width = Math.ceil(CW * k);
      c.height = Math.ceil(CH * k);
      this.crowdAt = -1;
    }
    const tick = Math.floor(t * (this.hq ? (cheer ? 20 : 10) : cheer ? 9 : 4));
    if (tick !== this.crowdAt) {
      this.crowdAt = tick;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k);
      g.imageSmoothingEnabled = false;
      const C: RGB[] = [[90, 200, 255], [255, 90, 170], [255, 214, 90], [130, 255, 190]];
      for (const s of this.seats) {
        // 화면 밖 자리는 건너뜀(카메라가 조금 움직여도 비지 않게 넉넉히)
        if (s.x < v.ox - 70 || s.x > v.ox + v.vw + 70 || s.y < v.oy - 40 || s.y > v.oy + v.vh + 70) continue;
        const r = hash(s.k), j = cheer ? Math.abs(Math.sin(t * 7 + r * 6)) * 4 : Math.max(0, Math.sin(t * 2.4 + r * 6)) * 1.3, x = Math.round(s.x), y = Math.round(s.y - j), sh = fan(s.k);
        // 양옆은 얼굴이 보이고, 앞줄은 뒷모습(옆모습은 귀만 보여서 양인지 모르겠음)
        const d = s.row ? 1 : 3, side = hash(s.k + 3) < 0.5 ? -1 : 1;
        if (sh) g.drawImage(sh, (d * 6 + (Math.floor(t * 5 + r * 6) % 6)) * 16, 0, 16, 32, x - 8, y - 24, 16, 32);
        if (r < (this.hq ? 0.42 : 0.66)) continue;
        const a = Math.sin(t * (cheer ? 9 : 3.2) + r * 6.28) * (cheer ? 0.7 : 0.45), x0 = x + 7 * side, y0 = y - 5, hx = x0 + Math.sin(a) * 9, hy = y0 - Math.cos(a) * 14, n = s.k % 4;
        // 들어 올린 손
        g.fillStyle = "#8d83ad";
        g.fillRect(Math.round(mix(x0, hx, 0.3)) - 1, Math.round(mix(y0, hy, 0.3)) - 1, 3, 3);
        g.globalAlpha = 0.28;
        g.drawImage(glowOf(C[n]), hx - 8, hy - 8, 16, 16);
        g.globalAlpha = 0.9;
        g.strokeStyle = STICKS[n];
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(mix(x0, hx, 0.42), mix(y0, hy, 0.42));
        g.lineTo(hx, hy);
        g.stroke();
        g.globalAlpha = 1;
      }
    }
    const G = this.g, s = this.cv.width / v.vw;
    G.setTransform(1, 0, 0, 1, 0, 0);
    G.imageSmoothingEnabled = false;
    G.drawImage(c, (X0 - v.ox) * s, (Y0 - v.oy) * s, CW * s, CH * s);
  }

  private explosion(e: Extract<Ev, { e: "boom" }>, a: number, glow: (x: number, y: number, r: number, c: RGB, k: number) => void, sheet: (i: number) => HTMLCanvasElement | null, proj: (x: number, y: number) => [number, number]) {
    if (a > 3.2) return;
    const g = this.g, [X, Yf] = proj(e.x, e.y), Y = Yf - 10;
    if (a < 0.12) {
      glow(X, Y, 110, [255, 130, 50], 0.7);
      for (let k = 0; k < 26; k++) {
        const z = (k / 26) * TAU + hash(k) * 0.2, l = 50 + hash(k * 3) * 60;
        g.save();
        g.translate(X, Y);
        g.scale(1, 0.85);
        g.rotate(z);
        g.fillStyle = "#fffbe8";
        g.fillRect(26, -0.8, l - 26, 1.6);
        g.restore();
      }
      disc(g, X, Y, 31, "#ffb050");
      disc(g, X, Y, 28, "#fffdf2");
    }
    if (a < 0.6) glow(X, Y, 100, [255, 110, 40], 0.45 * (1 - a / 0.6));
    if (a >= 0.1) {
      // 불덩이와 연기
      const pf: [number, number, number, number][] = [], b = a - 0.1;
      for (let i = 0; i < 34; i++) {
        const z = i * 2.399, core = i < 10, d = (core ? 7 : 23) * easeOut(b / 0.3) * (0.55 + hash(i) * 0.6), u = b / ((core ? 0.5 : 0.62) + hash(i + 20) * 0.75);
        if (u > 1) continue;
        pf.push([X + Math.cos(z) * d + Math.sin(b * 2 + i) * u * 4, Y + Math.sin(z) * d * 0.72 - u * (16 + hash(i + 5) * 20), (core ? 15 : 8 + hash(i + 2) * 5) * (u < 0.16 ? 0.55 + u * 2.8 : 1 - (u - 0.16) * 0.72), u]);
      }
      pf.sort((p, q) => q[3] - p[3]);
      const C: [number, string, string, string][] = [[0, "#fffbe6", "#ffe27a", "#ffa53a"], [0.14, "#fff0a0", "#ffb340", "#f0602c"], [0.3, "#ffc04a", "#ee5a2c", "#8e2a34"], [0.46, "#d8683c", "#6e3442", "#3c2438"], [0.62, "#7a6880", "#54465e", "#32293e"], [0.82, "#8a7c94", "#625670", "#443a50"]];
      for (const [x, y, r, u] of pf) {
        const c = C.filter((q) => q[0] <= u).pop()!;
        g.globalAlpha = u > 0.75 ? (1 - u) * 4 : 1;
        disc(g, x, y, r, c[3]);
        disc(g, x - r * 0.14, y - r * 0.16, r * 0.8, c[2]);
        disc(g, x - r * 0.26, y - r * 0.3, r * 0.45, c[1]);
      }
      g.globalAlpha = 1;
      // 양털 뭉치
      for (let i = 0; i < 34; i++) {
        const u = b / (1.5 + hash(i) * 1.2);
        if (u > 1 || b < 0.04) continue;
        const z = hash(i * 5 + e.b) * 6.28, dr = ((1 - Math.exp(-b * 3)) / 3) * (46 + hash(i * 3) * 96) * 1.6, x = X + Math.cos(z) * dr + Math.sin(b * 4 + i) * 3, gy = Yf + Math.sin(z) * dr * 0.72;
        const h = Math.max(0, (50 + hash(i + 7) * 80) * b - 62 * b * b + 14 - b * 6), r = (2.2 + hash(i + 3) * 3) * (u > 0.8 ? (1 - u) * 5 : 1), w = b < 0.35;
        if (r < 0.9) continue;
        g.fillStyle = "rgba(2,3,14,.35)";
        g.fillRect(x - r, gy, r * 2, 1);
        disc(g, x + 1, gy - h + 1.5, r, w ? "#e08a5a" : "#8f92c4");
        disc(g, x, gy - h, r, w ? "#ffd9a8" : "#d3d6f4");
        disc(g, x - r * 0.5, gy - h - r * 0.2, r * 0.6, "#ffffff");
        disc(g, x + r * 0.5, gy - h - r * 0.4, r * 0.5, w ? "#ffefd2" : "#f2f3ff");
      }
      for (let i = 0; i < 46; i++) {
        const u = b / (0.4 + hash(i + 4) * 0.9);
        if (u > 1) continue;
        const z = hash(i * 11 + 3) * 6.28, d = easeOut(u) * (90 + hash(i) * 230) * 0.5;
        g.fillStyle = u < 0.35 ? "#fffbe0" : u < 0.65 ? "#ffc050" : "#ff6a34";
        g.fillRect(X + Math.cos(z) * d, Y + Math.sin(z) * d * 0.75 - Math.sin(u * 3) * 14 + u * u * 30, u < 0.4 ? 2 : 1, 1);
      }
    }
    // 그을린 채 하늘로 날아감
    e.out.forEach((i, k) => {
      const p = this.last.get(i) ?? { x: e.x, y: e.y }, sh = sheet(i), [qx, qy] = proj(p.x, p.y);
      if (a < 0.1) {
        if (sh) g.drawImage(flat(sh, "#1e0e22"), 9 * 16, ROW.hurt * 32, 16, 32, qx - 8, qy - 30, 16, 32);
        return;
      }
      const b = a - 0.1, vx = (i === e.i ? (k ? -30 : 34) : (p.x - e.x) * 2.4) || 30, at = (q: number) => [qx + vx * q * 1.5, qy - 10 - 400 * q + 110 * q * q], [x, y] = at(b), top = this.view.oy;
      if (b < 1.2 && y > top - 24) {
        for (let n = 6; n > 0; n--) {
          if (b < n * 0.03) continue;
          const [xx, yy] = at(b - n * 0.03);
          g.globalAlpha = 0.75 - n * 0.09;
          disc(g, xx, yy, 3 + n * 0.6, n < 2 ? "#ffb050" : n < 4 ? "#7c6c86" : "#4c4258");
        }
        g.globalAlpha = 1;
        if (!sh) return;
        g.save();
        g.translate(x, y);
        g.rotate(((Math.floor(b * 20) * Math.PI) / 4) * (vx > 0 ? 1 : -1));
        g.drawImage(washed(sh, "soot"), 9 * 16, ROW.hurt * 32, 16, 32, -8, -18, 16, 32);
        g.restore();
      } else {
        const q = b - (qy + 14 - top) / 375;
        if (q <= 0 || q > 0.5) return;
        const xx = clamp(x, this.view.ox + 8, this.view.ox + this.view.vw - 8), l = Math.sin((q / 0.5) * 3.14) * 9;
        g.fillStyle = "#fffbe0";
        g.fillRect(xx - l, top + 6, l * 2 + 1, 1);
        g.fillRect(xx, top + 6 - l, 1, l * 2 + 1);
        g.fillRect(xx - 1, top + 5, 3, 3);
        glow(xx, top + 6, 18, [255, 240, 180], 0.6);
      }
    });
  }

  private confetti(q: number, t: number) {
    const g = this.g, v = this.view;
    for (let i = 0; i < (this.hq ? 260 : 110); i++) {
      const s = i & 1 ? 1 : -1, a = q - hash(i) * 0.9 - (i % 3) * 1.3;
      if (a < 0) continue;
      const x = (s < 0 ? v.ox : v.ox + v.vw) - s * (0.06 + hash(i + 2) * 0.62) * v.vw * (1 - Math.exp(-a * 2.4)), y = v.oy + v.vh - (1.1 + hash(i + 9)) * v.vh * a * Math.exp(-a * 1.15) * 1.25 + 16 * a * a;
      if (y > v.oy + v.vh) continue;
      const f = Math.floor(t * 10 + i) % 4;
      g.fillStyle = mk(mx(CONFETTI[i % 6], [0, 0, 20], f === 2 ? 0.35 : 0));
      g.fillRect(x + Math.sin(a * 6 + i) * 3, y, f === 1 ? 1 : 3, f === 3 ? 1 : 2);
    }
  }

  private putHud(o: {
    rt: number; lobby: boolean; won: boolean; wa: number; draw: boolean; da: number; aliveN: number; ba: number; mo: number; myPlace: number; near: number; v: View; ghostMe: boolean; peelReady: boolean;
    bombs: { id: number; h: number; got?: { at: number }; tick: number; u: number }[]; booms: Ev[]; lb?: Extract<Ev, { e: "boom" }>; my?: BombPlayer; mine?: { id: number; tick: number; got?: { at: number } };
    gave: { at: number; j: number } | null; slip: { at: number; i: number } | null; pos: Map<number, Pos>; nameOf: (i: number) => string;
  }) {
    const { rt, my, mine, nameOf, lb } = o, caps: Record<string, Cap | null> = { main: null, top: null, b0: null, b1: null }, H = this.hud, inPlay = !o.lobby && !o.won && !o.draw;
    if (this.obs) {
      // 방송 화면 — 폭탄마다 자리를 정해 두고 누가 들고 있는지
      const round = live.log.filter((e): e is Extract<Ev, { e: "get" }> => e.e === "get").slice(-2), pair = round.length === 2 && Math.abs(round[0].at - round[1].at) < 0.2;
      if (inPlay)
        for (const b of o.bombs) {
          const k = pair ? Math.max(0, round.findIndex((e) => e.b === b.id)) : 0;
          caps[`b${k}`] = { key: `${b.id}-${b.got?.at ?? 0}`, parts: [{ s: nameOf(b.h), z: 52, c: "gold" }, { s: "님 폭탄!", z: 52 }], tone: "red", at: pair ? (k ? "right" : "left") : "obs", bomb: true, tick: Math.exp(-b.tick * 9) };
        }
      H.setCaps(caps);
      H.setAlive(null);
      H.setChips([]);
      H.setArrows([]);
      H.setRed(0);
      H.setAction(null);
      return;
    }
    const t = (x?: { at: number } | null) => (x ? rt - x.at : 99);
    if (inPlay) {
      if (mine) caps.main = { key: `mine-${mine.id}-${mine.got?.at}`, parts: [{ s: "내가 폭탄!", z: 62 }, { s: "아무나 부딪혀서 넘기세요", z: 31, thin: true }], tone: "red", at: "bottom", bomb: true, tick: Math.exp(-mine.tick * 9) };
      else if (o.gave && t(o.gave) < 1.25 && my && o.pos.has(my.i)) caps.main = { key: `gave-${o.gave.at}`, parts: [{ s: nameOf(o.gave.j), z: 52, c: "gold" }, { s: "님에게 넘겼어요!", z: 52 }], tone: "cyan", at: "bottom" };
      if (o.mo > 0.55 && o.mo < 3.1) caps.main = { key: "dead", parts: [{ s: "탈락!", z: 104 }, { s: `${o.myPlace}등`, z: 60, c: "gold" }], tone: "red", at: "middle" };
      else if (lb && o.ba > 0.35 && o.ba < 2.3 && !(o.mo < 3.1)) caps.top = { key: `out-${lb.at}`, parts: [{ s: lb.out.map(nameOf).join(", "), z: 42 }, { s: "탈락", z: 42, c: "red" }], tone: "dark", at: "top", small: true };
      else if (o.slip && t(o.slip) < 1.9) caps.top = { key: `slip-${o.slip.at}`, parts: [{ s: nameOf(o.slip.i), z: 46, c: "brown" }, { s: "미끄러짐!", z: 46 }], tone: "yellow", at: "top", small: true };
      else if (o.peelReady && (this.peelSince ||= rt) && rt - this.peelSince < 5) caps.top = { key: "peel", parts: [{ s: `바닥을 ${TOUCH ? "누르면" : "클릭하면"} 바나나를 던져요`, z: 38 }], tone: "dark", at: "top", small: true };
    }
    if (!o.peelReady) this.peelSince = 0;
    H.setCaps(caps);
    H.setAlive(inPlay ? o.aliveN : null);
    H.setChips(inPlay && o.bombs.length ? o.bombs.map((b) => ({ key: `${b.id}-${b.h}-${b.got?.at ?? 0}`, name: nameOf(b.h), me: b.h === my?.i, tick: Math.exp(-b.tick * 8) })) : []);
    H.setRed(mine && inPlay ? 0.45 + 0.55 * Math.exp(-mine.tick * 6) : 0);
    // 화면 밖에 있는 폭탄 방향
    const arrows: { x: number; y: number; a: number; tick: number }[] = [], v = o.v, kx = this.cw / v.vw;
    if (inPlay && o.near > 0.9 && my && o.pos.has(my.i))
      for (const b of o.bombs) {
        if (b.h === my.i) continue;
        const p = o.pos.get(b.h)!, [px, py] = this.stage.proj(p.x, p.y), X = (px - v.ox) * kx, Y = (py - 20 - v.oy) * kx, m = Math.min(this.cw, this.ch) * 0.09;
        if (X > 8 && X < this.cw - 8 && Y > -10 && Y < this.ch + 8) continue;
        const x = clamp(X, m, this.cw - m), y = clamp(Y, this.ch * 0.2, this.ch * (TOUCH ? 0.62 : 0.76));
        arrows.push({ x, y, a: Math.atan2(Y - y, X - x), tick: Math.exp(-b.tick * 8) });
      }
    H.setArrows(arrows);
    const R = bombState().rules, now = serverNow();
    if (R && this.canAct() && inPlay) H.setAction("dash", clamp(1 - (now - this.dashAt) / R.dashCooldown), "", TOUCH ? "" : "Space");
    else if (R && o.ghostMe && inPlay && o.mo > 2.6) {
      const left = R.peelCooldown - (now - this.peelAt);
      H.setAction("peel", clamp(left / R.peelCooldown), left > 0 ? String(Math.ceil(left)) : "", "");
    } else H.setAction(null);
  }

  // ── 소리 ──
  private sounds(rt: number, log: Ev[], draw: { first: boolean; picks: number[]; t0: number; bd: number; q: number; s: number; l: number[]; go: number } | null, da: number, active: boolean, hot: number, lobby: boolean, won: boolean, pos: Map<number, Pos>) {
    const late = (at: number) => rt - at > 0.5; // 중간에 들어온 사람에게 지난 소리를 몰아 내지 않게
    const pan = (i: number) => ((pos.get(i) ?? this.last.get(i))?.x ?? 168) / 168 - 1;
    // 째깍은 미리 와서 제 시각에 딱 맞춰 냄
    for (; this.heard < live.ticks.length; this.heard++) {
      const e = live.ticks[this.heard];
      if (late(e.at)) continue;
      const h = live.snaps[live.snaps.length - 1]?.b.find((b) => b[0] === e.b)?.[1];
      snd.fx("tick", 0.2 + 0.35 * e.u + (h !== undefined && h === this.self()?.i ? 0.2 : 0), { rate: 1 + 0.7 * e.u, pan: h === undefined ? 0 : pan(h) * 0.6, delay: e.at - rt });
    }
    while (this.played < log.length) {
      const e = log[this.played];
      if (e.at > rt) break;
      this.played++;
      if (late(e.at)) continue;
      if (e.e === "pass") snd.fx("pass", 0.75, { pan: pan(e.j) * 0.6 });
      else if (e.e === "boom") {
        snd.fx("boom", 1, { pan: pan(e.i) * 0.4 });
        snd.duckMusic(0.85, 1.1);
      } else if (e.e === "dash") snd.fx("dash", 0.3, { pan: pan(e.i) * 0.6 });
      else if (e.e === "slip") snd.fx("slip", 0.7, { pan: pan(e.i) * 0.6 });
      else if (e.e === "peel") snd.fx("peel", 0.5);
      else if (e.e === "ring") {
        snd.fx("alarm", 0.5);
        snd.fx("fall", 0.7, { delay: 1.3 });
      } else if (e.e === "win") snd.fx("win", 0.9);
    }
    if (draw) {
      const k = `d${draw.t0}`;
      if (da >= draw.bd) this.once(`${k}c`, () => da < draw.bd + 0.5 && snd.fx("count", 0.8));
      if (da >= draw.s)
        this.spins.list.forEach((q, n) =>
          q.forEach((j, m) => {
            if (da < j.t) return;
            this.once(`${k}-${n}-${m}`, () => {
              if (da - j.t > 0.2) return;
              if (m === q.length - 1) snd.fx("lock", 0.75, { rate: n ? 1.12 : 1 });
              else snd.fx("roll", 0.3 + 0.4 * ((j.t - draw.s) / (draw.l[0] - draw.s)), { pan: n ? 0.3 : -0.3 });
            });
          }),
        );
      if (da >= draw.go - 0.44) this.once(`${k}g`, () => snd.fx("get", 0.9));
    }
    // 대기실 음악은 참가한 사람에게만(방송 화면은 소리를 켜 둔 경우에만 들림)
    if (lobby) snd.setMusic(this.obs || this.self()?.j ? "lobby" : null);
    else if (won) snd.setMusic("ready");
    else if (draw && da >= draw.s) snd.setMusic(`draw-${draw.first ? "a" : "b"}${draw.picks.length > 1 ? 2 : 1}`, 0, da - draw.s);
    else if (active) snd.setMusic("play", clamp((hot - 0.25) / 0.6));
    else snd.setMusic("ready");
  }
}
