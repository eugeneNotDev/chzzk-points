// 폭탄 돌리기 — 판정 전부. 시간은 tick이 더해 가는 초(this.t)만 씀(테스트에서 그대로 돌려 볼 수 있게).
import { BOT_NAMES, botLook, DEFAULT_LOOK, type Look, type Stats } from "../party";
import { BOMB as R, drawPlan, ringRect, tickTimes, type DrawPlan } from "./rules";

export type Phase = "lobby" | "draw" | "play" | "break" | "end";
export type Player = {
  idx: number; id: string; name: string; look: Look; joined: boolean; bot: boolean; connected: boolean; awayAt: number;
  in: boolean; alive: boolean; x: number; y: number; dir: number; moving: boolean;
  want: { x: number; y: number } | null; budget: number; acted: boolean;
  immune: number; lock: number; stun: number; slip: number; slipSafe: number; dash: number; dashAt: number; peelAt: number; place: number;
  ai: { w: number; side: number; target: number; vx: number; vy: number };
  st: Tally; gotAt: number; gaveAt: number; peelBy: number; slipAt: number;
};
// 업적용 기록 — 넘긴 횟수·받은 횟수·받고 2초 안에 넘긴 횟수·넘긴 폭탄이 3초 안에 터진 횟수·바나나로 미끄러뜨린 횟수·미끄러뜨린 사람이 5초 안에 터진 횟수·내가 미끄러진 횟수·휘말려 탈락·맨 처음 탈락
export type Tally = { pass: number; get: number; quick: number; hot: number; peel: number; trap: number; slip: number; caught: number; first: number };
const tally = (): Tally => ({ pass: 0, get: 0, quick: 0, hot: 0, peel: 0, trap: 0, slip: 0, caught: 0, first: 0 });
type Bomb = { id: number; h: number; from: number; t0: number; fuse: number; ticks: number[]; next: number };
type Peel = { id: number; by: number; x: number; y: number; at: number };
// at: 그 일이 일어나는 시각(서버 초) — 화면은 이 시각에 맞춰 보여 줌
export type Ev =
  | { e: "pass"; at: number; b: number; i: number; j: number }
  | { e: "get"; at: number; b: number; i: number }
  | { e: "boom"; at: number; b: number; i: number; x: number; y: number; out: number[] }
  | { e: "tick"; at: number; b: number; u: number }
  | { e: "dash"; at: number; i: number }
  | { e: "slip"; at: number; i: number }
  | { e: "peel"; at: number; i: number; x: number; y: number }
  | { e: "ring"; at: number; r: number }
  | { e: "gone"; at: number; i: number }
  | { e: "win"; at: number; i: number };
export type Draw = DrawPlan & { t0: number; first: boolean; picks: number[]; alive: number[]; seed: number };
export type Result = { winner: string | null; practice: boolean; players: { id: string; name: string; place: number; bot: boolean; look: Look; reward: number }[] };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class BombGame {
  t = 0;
  phase: Phase = "lobby";
  players = new Map<string, Player>();
  bombs: Bomb[] = [];
  peels: Peel[] = [];
  ring = 0;
  draw: Draw | null = null;
  result: Result | null = null;
  practice = false;
  events: Ev[] = [];
  private nextIdx = 1;
  private nextId = 1;
  private until = 0; // 지금 단계가 끝나는 시각
  private booms = 0;

  constructor(public rnd: () => number = Math.random) {}

  // ── 드나들기 ──
  join(id: string, name: string, bot = false): Player {
    let p = this.players.get(id);
    if (p) {
      p.name = name;
      p.connected = true;
      return p;
    }
    p = {
      idx: this.nextIdx++, id, name, look: { ...DEFAULT_LOOK }, joined: false, bot, connected: true, awayAt: 0, in: false, alive: false, x: R.w / 2, y: R.h / 2, dir: 3, moving: false,
      want: null, budget: 0, acted: false, immune: 0, lock: 0, stun: 0, slip: 0, slipSafe: 0, dash: 0, dashAt: -99, peelAt: -99, place: 0, ai: { w: this.rnd() * 6.28, side: this.rnd() < 0.5 ? 1 : -1, target: -1, vx: 0, vy: 0 },
      st: tally(), gotAt: -99, gaveAt: -99, peelBy: -1, slipAt: -99,
    };
    this.players.set(id, p);
    return p;
  }
  disconnect(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = false;
    p.awayAt = this.t;
    p.want = null;
    p.moving = false;
    if (!this.running && !p.joined) this.players.delete(id);
  }
  setJoined(id: string, on: boolean) {
    const p = this.players.get(id);
    if (!p || (this.running && p.in)) return;
    if (on && !p.joined && [...this.players.values()].filter((q) => q.joined).length >= R.maxPlayers) return;
    p.joined = on;
  }
  setLook(id: string, look: Look) {
    const p = this.players.get(id);
    if (p) p.look = look;
  }
  get running() {
    return this.phase !== "lobby" && this.phase !== "end";
  }
  // 대기실에서 오래 자리 비운 사람 정리 — 명단이 바뀌었으면 true
  prune() {
    if (this.running) return false;
    let hit = false;
    for (const [id, p] of this.players)
      if (!p.bot && !p.connected && this.t - p.awayAt > R.awayKeepSec) {
        this.players.delete(id);
        hit = true;
      }
    return hit;
  }
  isLive(ownerId: string) {
    if (this.running) return !this.practice;
    const o = this.players.get(ownerId);
    return !!o?.joined && o.connected;
  }

  // ── 시작·중단 ──
  start(opt: { practice?: boolean; by?: string } = {}): string | null {
    if (this.running) return "already";
    this.clearBots();
    if (opt.practice) {
      const me = opt.by ? this.players.get(opt.by) : null;
      if (me) me.joined = true;
      for (let i = 0; this.list((p) => p.joined).length < 10; i++) {
        const used = new Set(this.list(() => true).map((p) => p.name));
        const b = this.join(`bot-${i}`, BOT_NAMES.find((n) => !used.has(n)) ?? `봇 ${i + 1}`, true);
        b.joined = true;
        b.look = botLook(i);
      }
    }
    const joined = this.list((p) => p.joined && p.connected);
    if (joined.length < R.minPlayers) {
      this.clearBots();
      return "not_enough";
    }
    this.practice = !!opt.practice;
    for (const p of this.players.values()) {
      p.in = p.alive = joined.includes(p);
      p.place = 0;
      p.acted = false;
      p.immune = p.lock = p.stun = p.slip = p.slipSafe = p.dash = 0;
      p.dashAt = p.peelAt = p.gotAt = p.gaveAt = p.slipAt = -99;
      p.st = tally();
      p.peelBy = -1;
      p.want = null;
      p.moving = false;
      p.dir = 3;
    }
    this.ring = joined.length <= 6 ? 1 : 0;
    this.placeAll(joined);
    this.bombs = [];
    this.peels = [];
    this.result = null;
    this.booms = 0;
    this.startDraw(true);
    return null;
  }
  abort() {
    if (!this.running && this.phase !== "end") return;
    this.toLobby();
  }
  private toLobby() {
    this.phase = "lobby";
    this.bombs = [];
    this.peels = [];
    this.draw = null;
    this.practice = false;
    for (const p of this.players.values()) p.in = p.alive = false;
    this.clearBots();
    for (const [id, p] of this.players) if (!p.connected && !p.joined) this.players.delete(id);
  }
  private clearBots() {
    for (const [id, p] of this.players) if (p.bot) this.players.delete(id);
  }
  // 서로 겹치지 않게 흩어 세움
  private placeAll(ps: Player[]) {
    const [x0, y0, x1, y1] = this.bounds();
    for (const p of ps) {
      p.x = x0 + 8 + this.rnd() * (x1 - x0 - 16);
      p.y = y0 + 6 + this.rnd() * (y1 - y0 - 12);
    }
    for (let k = 0; k < 80; k++)
      for (const a of ps)
        for (const b of ps) {
          const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1;
          if (a === b || d > 46) continue;
          a.x = clamp(a.x + (dx / d) * 2, x0, x1);
          a.y = clamp(a.y + (dy / d) * 2, y0, y1);
        }
  }

  // ── 한 판의 흐름 ──
  list(f: (p: Player) => boolean) {
    return [...this.players.values()].filter(f);
  }
  get alive() {
    return this.list((p) => p.in && p.alive);
  }
  // 발이 설 수 있는 범위(무대 끝에서 조금 안쪽)
  bounds(): [number, number, number, number] {
    const [a, b, c, d] = ringRect(this.ring);
    return [a + 8, b + 14, c - 8, d - 3];
  }
  private startDraw(first: boolean) {
    const al = this.alive, n = al.length >= R.twoBombsFrom ? 2 : 1;
    const pool = al.map((p) => p.idx);
    const picks: number[] = [];
    while (picks.length < n) picks.push(...pool.splice(Math.floor(this.rnd() * pool.length), 1));
    const plan = drawPlan(first, n);
    this.draw = { ...plan, t0: this.t, first, picks, alive: al.map((p) => p.idx), seed: Math.floor(this.rnd() * 1e6) };
    for (const p of al) {
      p.moving = false;
      p.want = null;
      p.slip = p.dash = 0;
      p.ai.vx = p.ai.vy = 0;
    }
    this.phase = "draw";
    this.until = this.t + plan.go;
  }
  private startPlay() {
    const d = this.draw!;
    const fuse = () => R.fuseMin + this.rnd() * (R.fuseMax - R.fuseMin);
    const fs = [fuse(), fuse()];
    // 둘이 거의 같이 터지면 어수선해서 2.5초는 벌림
    if (Math.abs(fs[0] - fs[1]) < 2.5) fs[1] = fs[0] + 2.5 <= R.fuseMax ? fs[0] + 2.5 : fs[0] - 2.5;
    d.picks.forEach((idx, k) => {
      let p = this.byIdx(idx);
      // 뽑는 사이 나간 사람이면 다른 사람에게
      if (!p?.alive) p = this.alive.find((q) => !this.bombs.some((b) => b.h === q.idx));
      if (!p) return;
      const b: Bomb = { id: this.nextId++, h: p.idx, from: -1, t0: this.t, fuse: fs[k], ticks: tickTimes(fs[k]), next: 0 };
      this.bombs.push(b);
      p.gotAt = this.t;
      p.st.get++;
      this.events.push({ e: "get", at: this.t, b: b.id, i: p.idx });
    });
    this.phase = "play";
  }
  byIdx(i: number) {
    for (const p of this.players.values()) if (p.idx === i) return p;
    return undefined;
  }
  bombOf(p: Player) {
    return this.bombs.find((b) => b.h === p.idx);
  }
  speedOf(p: Player) {
    if (p.slip > this.t) return 0;
    let v: number = R.speed;
    if (this.bombOf(p)) v = R.holdSpeed * (this.alive.length === 2 ? R.duelMul : 1);
    if (p.dash > this.t) v *= R.dashMul;
    if (p.stun > this.t) v *= 0.12;
    return v;
  }
  private canMove() {
    return this.phase === "play" || this.phase === "break";
  }

  pos(id: string, x: number, y: number) {
    const p = this.players.get(id);
    if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
    p.want = { x, y };
  }
  useDash(id: string) {
    const p = this.players.get(id);
    if (!p?.alive || !this.canMove() || this.t - p.dashAt < R.dashCooldown || p.slip > this.t || p.stun > this.t) return;
    p.dashAt = this.t;
    p.dash = this.t + R.dashSec;
    this.events.push({ e: "dash", at: this.t, i: p.idx });
  }
  // 유령이 던지는 바나나 껍질
  throwPeel(id: string, x: number, y: number) {
    const p = this.players.get(id);
    if (!p?.in || p.alive || !this.canMove() || this.t - p.peelAt < R.peelCooldown || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const [x0, y0, x1, y1] = this.bounds();
    const q = { id: this.nextId++, by: p.idx, x: clamp(x, x0, x1), y: clamp(y, y0, y1), at: this.t + R.peelFlySec };
    p.peelAt = this.t;
    this.peels.push(q);
    this.events.push({ e: "peel", at: this.t, i: p.idx, x: q.x, y: q.y });
  }

  tick(dt: number) {
    this.t += dt;
    if (this.phase === "lobby") return;
    if (this.phase === "end") {
      if (this.t >= this.until) this.toLobby();
      return;
    }
    if (this.phase === "draw") {
      if (this.t >= this.until) this.startPlay();
      this.dropAway();
      return;
    }
    for (const p of this.alive) this.move(p, dt);
    if (this.phase === "play") {
      this.passes();
      this.tickBombs();
    }
    this.slips();
    this.dropAway();
    if (this.phase === "play" && !this.bombs.length) this.afterBombs();
    else if (this.phase === "break" && this.t >= this.until) {
      if (this.alive.length <= 1) this.finish();
      else this.startDraw(false);
    }
  }

  private move(p: Player, dt: number) {
    const [x0, y0, x1, y1] = this.bounds();
    if (p.bot) this.think(p, dt);
    else {
      // 화면이 먼저 움직이고 위치를 보냄 — 갈 수 있는 만큼만 받아들임(통신이 몰려 와도 괜찮게 조금 모아 둠)
      const v = this.speedOf(p);
      p.budget = Math.min(p.budget + v * 1.12 * dt, Math.max(v, 30) * 0.35);
      const ox = p.x, oy = p.y;
      if (p.want) {
        const dx = p.want.x - p.x, dy = p.want.y - p.y, d = Math.hypot(dx, dy);
        const go = Math.min(d, p.budget);
        if (d > 0.01 && go > 0) {
          p.x += (dx / d) * go;
          p.y += (dy / d) * go;
          p.budget -= go;
          p.acted = true;
        }
      }
      this.face(p, p.x - ox, p.y - oy, dt);
    }
    // 무대가 줄어들 때 안쪽으로 밀려 들어옴
    const push = 110 * dt;
    if (p.x < x0) p.x = Math.min(x0, p.x + push);
    if (p.x > x1) p.x = Math.max(x1, p.x - push);
    if (p.y < y0) p.y = Math.min(y0, p.y + push);
    if (p.y > y1) p.y = Math.max(y1, p.y - push);
  }
  private face(p: Player, dx: number, dy: number, dt: number) {
    const v = Math.hypot(dx, dy) / dt;
    p.moving = v > 12;
    if (v <= 14) return;
    const h = Math.abs(dx) > Math.abs(dy) * (p.dir === 0 || p.dir === 2 ? 0.75 : 1.25);
    p.dir = h ? (dx > 0 ? 0 : 2) : dy < 0 ? 1 : 3;
  }

  private passes() {
    for (const b of this.bombs) {
      const a = this.byIdx(b.h)!;
      if (a.stun > this.t || a.lock > this.t || a.slip > this.t) continue;
      let best: Player | null = null, bd: number = R.touch;
      for (const q of this.alive) {
        if (q === a || q.immune > this.t || this.bombOf(q)) continue;
        const d = Math.hypot(q.x - a.x, q.y - a.y);
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
      if (!best) continue;
      b.h = best.idx;
      b.from = a.idx;
      a.st.pass++;
      if (this.t - a.gotAt < 2) a.st.quick++;
      a.gaveAt = best.gotAt = this.t;
      best.st.get++;
      a.immune = this.t + R.immuneSec;
      best.stun = this.t + R.stunSec;
      best.lock = this.t + R.holdLockSec;
      best.dash = 0;
      best.ai.target = -1;
      this.events.push({ e: "pass", at: this.t, b: b.id, i: a.idx, j: best.idx });
    }
  }
  private tickBombs() {
    for (const b of [...this.bombs]) {
      // 째깍은 0.3초 앞까지 미리 알려서 화면이 제때 소리 내게
      while (b.next < b.ticks.length && b.t0 + b.ticks[b.next] <= this.t + 0.3) {
        const k = b.ticks[b.next++];
        this.events.push({ e: "tick", at: b.t0 + k, b: b.id, u: Math.round((k / b.fuse) * 20) / 20 });
      }
      if (this.t < b.t0 + b.fuse || !this.bombs.includes(b)) continue;
      const h = this.byIdx(b.h)!;
      this.bombs = this.bombs.filter((q) => q !== b);
      const near = this.alive.filter((q) => q !== h && Math.hypot(q.x - h.x, q.y - h.y) < R.blast);
      // 모두 같이 터지면 우승자가 없으니 가장 먼 사람은 살림
      if (near.length === this.alive.length - 1) {
        near.sort((p, q) => Math.hypot(p.x - h.x, p.y - h.y) - Math.hypot(q.x - h.x, q.y - h.y));
        near.pop();
      }
      // 공동 등수는 없음 — 터진 사람이 가장 낮고, 휘말린 사람은 폭탄에서 먼 순서로 높음
      const dist = (p: Player) => Math.hypot(p.x - h.x, p.y - h.y);
      const out = [h, ...near.sort((p, q) => dist(p) - dist(q))];
      const giver = this.byIdx(b.from), thrower = this.byIdx(h.peelBy);
      if (giver && this.t - giver.gaveAt < 3) giver.st.hot++;
      if (thrower && this.t - h.slipAt < 5) thrower.st.trap++;
      if (!this.booms) h.st.first = 1;
      for (const p of near) p.st.caught = 1;
      for (const p of out) this.kill(p, this.alive.length);
      this.booms++;
      this.events.push({ e: "boom", at: this.t, b: b.id, i: h.idx, x: h.x, y: h.y, out: out.map((p) => p.idx) });
      // 휘말린 사람이 다른 폭탄을 들고 있었으면 그 폭탄은 가까운 사람에게
      for (const o of this.bombs) if (out.some((p) => p.idx === o.h)) this.handOver(o);
      if (this.alive.length <= 1) this.bombs = [];
    }
  }
  private kill(p: Player, place: number) {
    p.alive = false;
    p.moving = false;
    p.place = place;
    p.peelAt = this.t - R.peelCooldown + 4; // 유령이 되고 조금 뒤부터
  }
  private handOver(b: Bomb) {
    const from = this.byIdx(b.h);
    const q = this.alive.filter((p) => !this.bombOf(p)).sort((a, c) => Math.hypot(a.x - (from?.x ?? 0), a.y - (from?.y ?? 0)) - Math.hypot(c.x - (from?.x ?? 0), c.y - (from?.y ?? 0)))[0];
    if (!q) {
      this.bombs = this.bombs.filter((x) => x !== b);
      return;
    }
    this.events.push({ e: "pass", at: this.t, b: b.id, i: b.h, j: q.idx });
    b.h = q.idx;
    b.from = -1;
    q.gotAt = this.t;
    q.st.get++;
    q.stun = this.t + R.stunSec;
    q.lock = this.t + R.holdLockSec;
  }
  private slips() {
    this.peels = this.peels.filter((q) => this.t < q.at + R.peelLifeSec);
    const [x0, y0, x1, y1] = this.bounds();
    for (const q of [...this.peels]) {
      if (q.x < x0 - 1 || q.x > x1 + 1 || q.y < y0 - 1 || q.y > y1 + 1) {
        this.peels = this.peels.filter((x) => x !== q);
        continue;
      }
      if (this.t < q.at) continue;
      const p = this.alive.find((a) => a.slipSafe <= this.t && Math.hypot(a.x - q.x, a.y - q.y) < R.peelDist);
      if (!p) continue;
      p.slip = this.t + R.slipSec;
      p.slipAt = this.t;
      p.peelBy = q.by;
      p.st.slip++;
      const by = this.byIdx(q.by);
      if (by) by.st.peel++;
      p.slipSafe = this.t + R.slipSec + 1.5;
      p.dash = 0;
      this.peels = this.peels.filter((x) => x !== q);
      this.events.push({ e: "slip", at: this.t, i: p.idx });
    }
  }
  // 판 도중 오래 끊긴 사람은 빠짐
  private dropAway() {
    for (const p of this.alive) {
      if (p.connected || p.bot || this.t - p.awayAt < R.awayOutSec) continue;
      const b = this.bombOf(p);
      this.kill(p, this.alive.length);
      this.events.push({ e: "gone", at: this.t, i: p.idx });
      if (b) this.handOver(b);
      if (this.alive.length <= 1) this.bombs = [];
      if (this.alive.length <= 1 && this.phase === "draw") {
        this.phase = "play";
        this.draw = null;
      }
    }
  }
  private afterBombs() {
    this.phase = "break";
    this.draw = null;
    const n = this.alive.length;
    this.until = this.t + (n <= 1 ? 1.9 : R.breakSec);
    const r = n <= 1 ? this.ring : n <= R.ring3At ? 3 : n <= R.ring1At ? 1 : 0;
    if (r > this.ring) {
      this.ring = r;
      this.events.push({ e: "ring", at: this.t + 0.5, r });
    }
  }
  private finish() {
    const w = this.alive[0];
    if (w) {
      w.place = 1;
      this.events.push({ e: "win", at: this.t, i: w.idx });
    }
    this.result = {
      winner: w?.id ?? null, practice: this.practice,
      players: this.list((p) => p.in).sort((a, b) => a.place - b.place).map((p) => ({ id: p.id, name: p.name, place: p.place, bot: p.bot, look: p.look, reward: this.rewardOf(p) })),
    };
    this.phase = "end";
    this.until = this.t + R.endSec;
  }

  // 연습 판·봇·주인, 한 번도 안 움직인 사람은 보상 없음
  noReward = "";
  private rewardOf(p: Player) {
    if (this.practice || p.bot || p.id === this.noReward || !p.acted) return 0;
    const podium = this.list((q) => q.in).length >= R.podiumFrom || p.place === 1;
    return (podium && R.rewards[p.place - 1]) || R.joinReward;
  }

  statsOf(id: string): Stats {
    const p = this.players.get(id);
    return p ? { ...p.st, n: this.list((q) => q.in).length } : {};
  }

  // ── 연습 상대 ──
  private think(p: Player, dt: number) {
    const [x0, y0, x1, y1] = this.bounds(), a = p.ai;
    let ax = 0, ay = 0, sp = this.speedOf(p) * 0.94;
    if (this.bombOf(p)) {
      let best: Player | null = null, bd = 1e9;
      for (const q of this.alive) {
        if (q === p || this.bombOf(q) || q.immune > this.t) continue;
        const d = Math.hypot(q.x - p.x, q.y - p.y) * (q.idx === a.target ? 0.72 : 1);
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
      a.target = best?.idx ?? -1;
      if (best) {
        const dx = best.x - p.x, dy = best.y - p.y, d = Math.hypot(dx, dy) || 1;
        ax = dx / d;
        ay = dy / d;
        if (bd < 70 && bd > 26 && this.rnd() < 0.06) this.useDash(p.id);
      }
    } else {
      let near = 1e9;
      for (const q of this.alive) {
        if (q === p) continue;
        const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
        if (this.bombOf(q)) {
          near = Math.min(near, d);
          if (d < 130) {
            const k = ((130 - d) / 130) * 3.1 * (p.immune > this.t ? 0.45 : 1), s = a.side * (d < 60 ? 0.45 : 0.15) * k;
            ax += (dx / d) * k - (dy / d) * s;
            ay += (dy / d) * k + (dx / d) * s;
          }
        } else if (d < 46) {
          const k = ((46 - d) / 46) * 1.9;
          ax += (dx / d) * k;
          ay += (dy / d) * k;
        }
      }
      a.w += (this.rnd() - 0.5) * 0.7;
      const ww = near > 130 ? 0.55 : 0.2, e = 30;
      ax += Math.cos(a.w) * ww + Math.max(0, (x0 + e - p.x) / e) * 1.9 - Math.max(0, (p.x - x1 + e) / e) * 1.9 + (((x0 + x1) / 2 - p.x) / 200) * 0.9;
      ay += Math.sin(a.w) * ww + Math.max(0, (y0 + e - p.y) / e) * 1.9 - Math.max(0, (p.y - y1 + e) / e) * 1.9 + (((y0 + y1) / 2 - p.y) / 100) * 1.5;
      const m = Math.hypot(ax, ay);
      if (m > 1) {
        ax /= m;
        ay /= m;
      }
      if (near > 130) sp *= 0.62;
      if (near < 44 && this.rnd() < 0.05) this.useDash(p.id);
    }
    const k = Math.min(1, 9 * dt);
    a.vx += (ax * sp - a.vx) * k;
    a.vy += (ay * sp - a.vy) * k;
    p.x = clamp(p.x + a.vx * dt, Math.min(p.x, x0), Math.max(p.x, x1));
    p.y = clamp(p.y + a.vy * dt, Math.min(p.y, y0), Math.max(p.y, y1));
    this.face(p, a.vx * dt, a.vy * dt, dt);
  }

  // ── 보내는 모양 ──
  roster() {
    return {
      t: "roster", ph: this.phase, practice: this.practice, ring: this.ring, draw: this.draw, result: this.result,
      players: [...this.players.values()].map((p) => ({ i: p.idx, id: p.id, n: p.name, look: p.look, j: p.joined, c: p.connected, in: p.in, al: p.alive, pl: p.place, bot: p.bot })),
    };
  }
  // p: [번호, x×10, y×10, 방향, 상태비트] · b: [폭탄 번호, 든 사람] · pe: [번호, x, y, 내려앉는 시각]
  snapshot() {
    const t = this.t;
    return {
      t: "s", ph: this.phase, at: t,
      p: this.list((p) => p.in && p.alive).map((p) => [
        p.idx, Math.round(p.x * 10), Math.round(p.y * 10), p.dir,
        (p.moving ? 1 : 0) | (p.stun > t ? 2 : 0) | (p.slip > t ? 4 : 0) | (p.immune > t ? 8 : 0) | (p.dash > t ? 16 : 0),
      ]),
      b: this.bombs.map((b) => [b.id, b.h]),
      pe: this.peels.map((q) => [q.id, Math.round(q.x), Math.round(q.y), q.at]),
      ev: this.events.splice(0),
    };
  }
}
