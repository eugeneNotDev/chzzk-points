// 무궁화 꽃이 피었습니다 — 판정 전부. 술래(주인)가 눈을 감고 외치는 동안 네루가 달리고, 눈을 뜬 뒤 움직인 네루를 술래가 저격함.
// 시간은 tick이 더해 가는 초(this.t)만 씀(테스트에서 그대로 돌려 볼 수 있게).
import { BOT_NAMES, botLook, DEFAULT_LOOK, type Look, type Stats } from "../party";
import { MUGUNG as R } from "./rules";

// shut: 눈 감고 외치는 중 · open: 눈 뜨고 겨누는 중 · over: 승부가 난 직후
export type Phase = "lobby" | "intro" | "shut" | "open" | "over" | "end";
// 왜 끝났는지 — all: 모두 통과하거나 탈락 · strike: 오발 3번 · time: 시간 끝
export type Why = "all" | "strike" | "time";
export type Ev =
  | { e: "intro" | "shut" | "open"; at: number }
  | { e: "syl"; at: number; n: number }
  | { e: "shot"; at: number; i: number; ok: 0 | 1 | 2; s: number; yaw: number; pitch: number } // ok 1 탈락 · 0 오발 · 2 빗나감. s: 움직인 시간 또는 몇 번째 오발
  | { e: "fall" | "pass" | "gone"; at: number; i: number; n?: number }
  | { e: "over"; at: number; why: Why };
// 업적용 기록
export type Tally = { dist: number; stops: number; sprint: number; aimed: number; bait: number; lucky: number; save: number; near: number; first: number; start: number; pass: number; sec: number; win: number };
type Player = {
  idx: number; id: string; name: string; look: Look; joined: boolean; bot: boolean; connected: boolean; awayAt: number;
  in: boolean; out: boolean; done: number; // done: 통과한 시각(0이면 아직)
  d: number; x: number; b: number; moving: boolean; movedAt: number; budget: number; acted: boolean;
  guilt: number; moved: number; fallAt: number; bait: boolean; aim: number; edge: boolean; place: number; st: Tally;
  ai: { go: number; run: number; walk: number; x: number; late: number; slip: number; v: number };
};
export type Result = {
  why: Why; practice: boolean; winner: "shooter" | "runner"; sec: number;
  players: { id: string; name: string; place: number; bot: boolean; look: Look; reward: number; pass: boolean; left: number; sec: number }[];
};
const tally = (): Tally => ({ dist: 0, stops: 0, sprint: 0, aimed: 0, bait: 0, lucky: 0, save: 0, near: 0, first: 0, start: 0, pass: 0, sec: 0, win: 0 });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
// 총구(결승선 뒤 단상)에서 본 방향 — 화면 engine.ts와 같은 식
export const EYE = { back: 3.7, y: 2.4 };
export const angleTo = (x: number, d: number, h = 0.85): [number, number] => [Math.atan2(x, d + EYE.back), Math.atan2(h - EYE.y, Math.hypot(x, d + EYE.back))];

export class MugungGame {
  t = 0;
  phase: Phase = "lobby";
  players = new Map<string, Player>();
  result: Result | null = null;
  practice = false;
  noReward = ""; // 주인 아이디(술래) — 주인은 늘 술래. 네루 쪽 연습에서만 달림
  aim: [number, number, number] = [0, -0.03, 0]; // 술래가 겨누는 방향 [좌우, 위아래, 조준경]
  syl = 0;
  strikes = 0;
  since = 0; // 지금 단계가 시작된 시각
  private botShooter = false;
  private ownerAway = 0;
  private events: Ev[] = [];
  private nextIdx = 1;
  private sylAt = 0;
  private queued = 0;
  private holding = false;
  private startAt = 0;
  private shotAt = -99;
  private passed = 0;
  private outs = 0;
  private why: Why = "all";
  private botAim = { next: 0, target: -1, gap: 0.4, shut: 4 };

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
      idx: this.nextIdx++, id, name, look: { ...DEFAULT_LOOK }, joined: false, bot, connected: true, awayAt: 0, in: false, out: false, done: 0,
      d: R.dist, x: 0, b: 0, moving: false, movedAt: -9, budget: 0, acted: false, guilt: 0, moved: 0, fallAt: -9, bait: false, aim: 0, edge: false, place: 0, st: tally(),
      ai: { go: 0, run: 0, walk: 0, x: 0, late: 0, slip: 0, v: 0 },
    };
    this.players.set(id, p);
    return p;
  }
  disconnect(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = false;
    if (this.isShooter(id)) this.holding = false;
    p.awayAt = this.t;
    p.moving = false;
    if (!this.running && !p.joined) this.players.delete(id);
  }
  setJoined(id: string, on: boolean) {
    const p = this.players.get(id);
    if (!p || (this.running && p.in)) return;
    if (on && !p.joined && id !== this.noReward && this.list((q) => q.joined && q.id !== this.noReward).length >= R.maxPlayers) return;
    p.joined = on;
  }
  setLook(id: string, look: Look) {
    const p = this.players.get(id);
    if (p) p.look = look;
  }
  get running() {
    return this.phase !== "lobby" && this.phase !== "end";
  }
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
  list(f: (p: Player) => boolean) {
    return [...this.players.values()].filter(f);
  }
  // 아직 달리는 중인 네루
  get racing() {
    return this.list((p) => p.in && !p.out && !p.done);
  }

  // ── 시작·중단 ── role: 연습에서 주인이 맡을 쪽
  start(opt: { practice?: "shooter" | "runner"; by?: string } = {}): string | null {
    if (this.running) return "already";
    this.clearBots();
    const owner = this.players.get(this.noReward);
    if (owner) owner.joined = true;
    this.botShooter = opt.practice === "runner";
    if (opt.practice)
      for (let i = 0; this.list((p) => p.joined && p.connected && (this.botShooter || p !== owner)).length < 12; i++) {
        const used = new Set(this.list(() => true).map((p) => p.name));
        const b = this.join(`bot-${i}`, BOT_NAMES.find((n) => !used.has(n)) ?? `봇 ${i + 1}`, true);
        b.joined = true;
        b.look = botLook(i);
      }
    const run = this.list((p) => p.joined && p.connected && (this.botShooter || p !== owner));
    if (run.length < R.minPlayers) {
      this.clearBots();
      return "not_enough";
    }
    this.practice = !!opt.practice;
    for (const p of this.players.values()) {
      p.in = run.includes(p);
      p.out = p.moving = p.acted = p.bait = p.edge = false;
      p.done = p.place = p.b = p.budget = p.guilt = p.moved = p.aim = 0;
      p.movedAt = p.fallAt = -9;
      p.d = R.dist;
      p.st = tally();
    }
    // 출발선에 고르게 — 자리는 매번 섞음
    const order = run.map((p) => ({ p, k: this.rnd() })).sort((a, b) => a.k - b.k);
    order.forEach(({ p }, i) => (p.x = run.length === 1 ? 0 : clamp(((i + 0.5) / run.length - 0.5) * Math.min(R.half * 2, run.length * 1.5), -R.half, R.half)));
    this.events = [];
    this.result = null;
    this.strikes = this.passed = this.outs = this.syl = 0;
    this.shotAt = -99;
    this.holding = false;
    this.ownerAway = 0;
    this.aim = [0, -0.03, 0];
    this.startAt = this.t + R.introSec;
    this.to("intro");
    return null;
  }
  abort() {
    if (this.running || this.phase === "end") this.toLobby();
  }
  private toLobby() {
    this.phase = "lobby";
    this.practice = false;
    for (const p of this.players.values()) p.in = false;
    this.clearBots();
    for (const [id, p] of this.players) if (!p.connected && !p.joined) this.players.delete(id);
  }
  private clearBots() {
    for (const [id, p] of this.players) if (p.bot) this.players.delete(id);
  }
  private to(ph: "intro" | "shut" | "open") {
    this.phase = ph;
    this.since = this.t;
    this.events.push({ e: ph, at: this.t });
  }

  // ── 술래 조작 ──
  private isShooter(id: string) {
    return id === this.noReward && !this.botShooter;
  }
  // 한 글자 외치기(눈 감은 동안) — 미리 두 번까지 눌러 둘 수 있음
  tap(id: string) {
    if (this.isShooter(id) && this.phase === "shut") this.queued = Math.min(2, this.queued + 1);
  }
  // 꾹 누르고 있는 동안 가장 빠른 속도로 쭉 외침
  hold(id: string, on: boolean) {
    if (this.isShooter(id)) this.holding = on;
  }
  close(id: string) {
    if (this.isShooter(id) && this.phase === "open" && this.t - this.since >= R.openMin) this.shut();
  }
  look(id: string, yaw: number, pitch: number, scope: boolean) {
    if (this.isShooter(id) && Number.isFinite(yaw) && Number.isFinite(pitch)) this.aim = [clamp(yaw, -1.6, 1.6), clamp(pitch, -1.2, 0.6), scope ? 1 : 0];
  }
  shoot(id: string, yaw: number, pitch: number, target: number) {
    if (this.isShooter(id) && Number.isFinite(yaw) && Number.isFinite(pitch)) this.fire(clamp(yaw, -1.6, 1.6), clamp(pitch, -1.2, 0.6), target);
  }
  // target: 술래 화면에서 십자선에 걸린 사람(없으면 0) — 방향이 그 사람과 맞는지만 다시 확인
  private fire(yaw: number, pitch: number, target: number) {
    if (this.phase !== "open" || this.t - this.since < R.aimLock || this.t - this.shotAt < R.bolt - 0.12) return;
    this.shotAt = this.t;
    this.aim = [yaw, pitch, this.aim[2]];
    const p = this.racing.find((q) => q.idx === target);
    if (p) {
      const [y, v] = angleTo(p.x, p.d), far = Math.hypot(p.x, p.d + EYE.back);
      if (Math.abs(y - yaw) < 0.9 / far + 0.01 && Math.abs(v - pitch) < 1.5 / far + 0.01) {
        if (p.guilt) {
          this.events.push({ e: "shot", at: this.t, i: p.idx, ok: 1, s: Math.round(p.moved * 10) / 10, yaw, pitch });
          this.knock(p);
        } else {
          this.strikes++;
          if (!p.bait) p.st.bait++;
          p.bait = true;
          this.events.push({ e: "shot", at: this.t, i: p.idx, ok: 0, s: this.strikes, yaw, pitch });
          if (this.strikes >= R.strikes) this.over("strike");
        }
        return;
      }
    }
    this.events.push({ e: "shot", at: this.t, i: 0, ok: 2, s: 0, yaw, pitch });
  }
  private knock(p: Player) {
    p.out = true;
    p.moving = false;
    p.st.near = p.d <= 5 ? 1 : 0;
    p.st.start = p.d >= R.dist - 10 ? 1 : 0;
    p.st.first = this.outs++ ? 0 : 1;
    p.done = 0;
    p.place = 0;
  }

  // ── 네루 조작 ── u: 그 사람 화면에서 "멈춰!"를 본 뒤 마지막으로 움직인 시간. 인터넷이 느린 사람이 손해 보지 않게 그 시간으로 판정하되, 0.5초까지만 봐줌
  pos(id: string, d: number, x: number, b: number, u: number, run: boolean) {
    const p = this.players.get(id);
    if (!p?.in || p.out || p.done || ![d, x, b].every(Number.isFinite)) return;
    if (this.phase !== "shut" && this.phase !== "open") return;
    this.move(p, d, x, this.phase === "open" ? Math.max(Number.isFinite(u) ? u : 99, this.t - this.since - 0.5) : 0, run);
    if (this.phase === "open") this.tilt(p, clamp(b, -1, 1));
    else p.b = 0;
  }
  private tilt(p: Player, b: number) {
    p.b = b;
    if (Math.abs(b) > 0.8) p.edge = true;
    else if (p.edge && Math.abs(b) < 0.35) {
      p.edge = false;
      p.st.save++;
    }
  }
  private move(p: Player, d: number, x: number, u: number, run: boolean) {
    const nx = clamp(x, -R.half, R.half), nd = clamp(d, -0.01, R.dist), dist = Math.hypot(nd - p.d, nx - p.x);
    if (dist < 0.004) return void (p.moving = false);
    const go = Math.min(dist, p.budget), k = go / dist;
    if (go <= 0) return;
    p.budget -= go;
    const od = p.d;
    p.d += (nd - p.d) * k;
    p.x += (nx - p.x) * k;
    p.moving = true;
    p.acted = true;
    p.st.dist += Math.max(0, od - p.d);
    if (run) p.st.sprint = 1;
    if (this.phase === "open" && u > R.grace) this.caught(p, Math.min(0.1, this.t - p.movedAt));
    p.movedAt = this.t;
    if (p.d <= 0) this.finish(p);
  }
  private caught(p: Player, sec: number) {
    p.guilt ||= this.t;
    p.moved += Math.max(0.05, sec);
  }
  // 중심을 잃고 넘어짐
  fall(id: string) {
    const p = this.players.get(id);
    if (!p?.in || p.out || p.done || this.phase !== "open" || this.t - this.since < R.balanceFrom || this.t - p.fallAt < 1) return;
    p.fallAt = this.t;
    p.b = 0;
    this.caught(p, 0.6);
    this.events.push({ e: "fall", at: this.t, i: p.idx });
  }
  private finish(p: Player) {
    p.d = 0;
    p.done = this.t;
    p.moving = false;
    p.place = ++this.passed;
    p.st.pass = 1;
    p.st.win = p.place === 1 ? 1 : 0;
    p.st.sec = Math.round(this.t - this.startAt);
    this.events.push({ e: "pass", at: this.t, i: p.idx, n: p.place });
  }

  // ── 한 판의 흐름 ──
  tick(dt: number) {
    this.t += dt;
    if (this.phase === "lobby") return;
    const u = this.t - this.since;
    if (this.phase === "end") {
      if (u >= R.endSec) this.toLobby();
      return;
    }
    if (this.phase === "over") {
      if (u >= R.overSec) this.settle();
      return;
    }
    if (this.phase === "intro") {
      if (u >= R.introSec) this.shut();
      return;
    }
    const owner = this.players.get(this.noReward);
    for (const p of this.racing) p.budget = Math.min(p.budget + Math.hypot(R.run, R.side) * 1.08 * dt, 2.4);
    for (const p of this.racing) {
      if (p.bot) this.think(p, dt);
      else if (this.t - p.movedAt > 0.15) p.moving = false;
      if (!p.bot && ((!p.connected && this.t - p.awayAt > R.awayOutSec) || this.t - Math.max(p.movedAt, this.startAt) > R.idleOutSec)) {
        p.out = true;
        this.events.push({ e: "gone", at: this.t, i: p.idx });
      }
    }
    if (this.phase === "shut") {
      if (this.botShooter) this.chant();
      const gap = this.t - this.sylAt;
      if (((this.queued > 0 || this.holding) && gap >= R.sylMin) || gap >= R.sylMax) {
        this.queued = Math.max(0, this.queued - 1);
        this.sylAt = this.t;
        this.syl++;
        this.events.push({ e: "syl", at: this.t, n: this.syl });
        if (this.syl >= R.syllables) this.open();
      }
    } else {
      this.watchAim(dt);
      if (this.botShooter) this.snipe(u);
      if (this.phase === "open" && u >= (this.botShooter ? this.botAim.shut : R.openSec)) this.shut();
    }
    if (this.phase !== "shut" && this.phase !== "open") return;
    // 술래가 오래 끊기면 판을 접음(보상 없이 대기실로)
    this.ownerAway = this.botShooter || owner?.connected ? 0 : this.ownerAway + dt;
    if (this.ownerAway > 20) return this.toLobby();
    if (!this.racing.length) this.over("all");
    else if (this.t - this.startAt >= R.timeSec) this.over("time");
  }
  private shut() {
    // 들키지 않고 넘긴 것·잘 버틴 것 세기
    if (this.phase === "open")
      for (const p of this.racing) {
        if (p.guilt) p.st.lucky++;
        else p.st.stops++;
      }
    for (const p of this.players.values()) {
      p.guilt = p.moved = p.aim = p.b = 0;
      p.bait = p.edge = false;
      if (p.bot) this.plan(p);
    }
    this.syl = this.queued = 0;
    this.sylAt = this.t + 0.3;
    this.botAim.gap = 0.24 + this.rnd() * 0.5;
    this.to("shut");
  }
  private open() {
    this.botAim = { ...this.botAim, next: this.t + 1 + this.rnd() * 0.8, target: -1, shut: 3.2 + this.rnd() * 3 };
    this.to("open");
  }
  // 조준경에 잡힌 채 1초 가만히 버틴 횟수
  private watchAim(dt: number) {
    if (!this.aim[2]) return;
    for (const p of this.racing) {
      const [y, v] = angleTo(p.x, p.d), far = Math.hypot(p.x, p.d + EYE.back);
      const on = !p.guilt && Math.abs(y - this.aim[0]) < 0.5 / far + 0.003 && Math.abs(v - this.aim[1]) < 1.1 / far + 0.003;
      if (!on) p.aim = 0;
      else if (p.aim < 1 && (p.aim += dt) >= 1) p.st.aimed++;
    }
  }
  private over(why: Why) {
    if (this.phase === "over") return;
    this.why = why;
    // 오발 3번이면 남은 네루는 모두 통과 — 결승선에 가까운 순서로
    if (why === "strike") for (const p of this.racing.sort((a, b) => a.d - b.d)) {
      p.place = ++this.passed;
      p.done = this.t;
      p.st.pass = 1;
      p.st.win = p.place === 1 ? 1 : 0;
      p.st.sec = 999;
    }
    this.phase = "over";
    this.since = this.t;
    this.events.push({ e: "over", at: this.t, why });
  }
  private settle() {
    const all = this.list((p) => p.in);
    all.filter((p) => !p.done).sort((a, b) => a.d - b.d).forEach((p) => (p.place = ++this.passed));
    this.result = {
      why: this.why, practice: this.practice, winner: all.some((p) => p.done) ? "runner" : "shooter", sec: Math.round(this.t - R.overSec - this.startAt),
      players: all.sort((a, b) => a.place - b.place).map((p) => ({
        id: p.id, name: p.name, place: p.place, bot: p.bot, look: p.look, reward: this.rewardOf(p, all.length), pass: !!p.done, left: Math.round(p.d * 10) / 10, sec: p.done ? Math.round(p.done - this.startAt) : 0,
      })),
    };
    this.phase = "end";
    this.since = this.t;
  }
  // 연습 판·봇·주인, 한 번도 안 움직인 사람은 보상 없음
  private rewardOf(p: Player, n: number) {
    if (this.practice || p.bot || p.id === this.noReward || !p.acted) return 0;
    if (!p.done) return R.joinReward;
    return (p.place === 1 || n >= R.podiumFrom ? R.rewards[p.place - 1] : 0) || R.passReward;
  }
  statsOf(id: string): Stats {
    const p = this.players.get(id);
    return p ? { ...p.st, dist: Math.round(p.st.dist) } : {};
  }

  // ── 연습 상대(네루) ── 몇 글자까지 달리고 언제 멈출지 미리 정함
  private plan(p: Player) {
    const a = p.ai;
    a.go = 0.1 + this.rnd() * 0.45;
    a.run = 4 + Math.floor(this.rnd() * 5); // 이 글자까지 전력질주
    a.walk = Math.min(10, a.run + Math.floor(this.rnd() * 4)); // 이 글자까지 걷기
    a.late = this.rnd() < 0.12 ? 0.45 + this.rnd() * 0.5 : 0; // 가끔 늦게 멈춤
    a.slip = this.rnd() < 0.05 ? 1.6 + this.rnd() * 3.5 : 0; // 가끔 중심을 잃음
    a.x = clamp(p.x + (this.rnd() - 0.5) * 3, -R.half, R.half);
  }
  private think(p: Player, dt: number) {
    const u = this.t - this.since, a = p.ai;
    let v = 0;
    if (this.phase === "shut" && u > a.go) v = this.syl < a.run ? R.run : this.syl < a.walk || a.late ? R.walk : 0;
    if (this.phase === "open") {
      v = u < a.late ? R.walk : 0;
      p.b = u > R.balanceFrom ? clamp(Math.sin(this.t * 1.9 + p.idx * 2.1) * 0.35 + Math.sin(this.t * 4.3 + p.idx) * 0.16, -1, 1) : 0;
      if (a.slip && u > a.slip - 0.5) p.b = clamp((u - a.slip + 0.5) * 2, 0, 1);
      if (a.slip && u > a.slip) {
        a.slip = 0;
        this.fall(p.id);
      }
    }
    a.v += clamp(v - a.v, -dt * 13, dt * 16);
    if (a.v > 0.05) this.move(p, p.d - a.v * dt, p.x + clamp(a.x - p.x, -1, 1) * (this.phase === "shut" ? dt * 1.5 : 0), u, a.v > R.walk + 0.5);
    else p.moving = false;
  }
  // ── 연습 상대(술래) ──
  private chant() {
    const a = this.botAim;
    if (this.queued || this.t - this.sylAt < a.gap) return;
    this.queued = 1;
    // 느리게 하다가 갑자기 빨라지기도 함
    a.gap = this.syl === 4 && this.rnd() < 0.5 ? 0.22 : 0.22 + this.rnd() ** 1.6 * 0.75;
  }
  private snipe(u: number) {
    const a = this.botAim;
    let p = this.racing.find((q) => q.idx === a.target);
    if (!p || (!p.guilt && this.rnd() < 0.02)) {
      const bad = this.racing.filter((q) => q.guilt && this.t - q.guilt > 0.4), pool = bad.length ? bad : this.racing;
      p = pool[Math.floor(this.rnd() * pool.length)];
      if (!p) return;
      a.target = p.idx;
      a.next = Math.max(a.next, this.t + 0.7 + this.rnd() * 0.9);
    }
    const [y, v] = angleTo(p.x, p.d);
    this.aim = [this.aim[0] + (y - this.aim[0]) * 0.16, this.aim[1] + (v - this.aim[1]) * 0.16, u > 0.5 ? 1 : 0];
    if (this.t < a.next || (!p.guilt && this.rnd() > 0.0012)) return;
    const hit = this.rnd() < 0.78;
    this.fire(y + (hit ? 0 : 0.05), v, hit ? p.idx : 0);
    a.next = this.t + R.bolt + 0.3 + this.rnd() * 0.8;
    a.target = -1;
  }

  // ── 보내는 모양 ──
  roster() {
    return {
      t: "roster", ph: this.phase, practice: this.practice, bs: this.botShooter, t0: this.startAt, result: this.result,
      players: [...this.players.values()].map((p) => ({ i: p.idx, id: p.id, n: p.name, look: p.look, j: p.joined, c: p.connected, in: p.in, bot: p.bot })),
    };
  }
  // p: [번호, 남은 거리×100, 좌우×100, 기울기×100, 상태비트] — 1 움직이는 중 · 2 걸림 · 4 넘어짐 · 8 탈락 · 16 통과
  snapshot() {
    return {
      t: "s", ph: this.phase, at: this.t, s: this.since, n: this.syl, k: this.strikes, a: this.aim.map((v) => Math.round(v * 1e4) / 1e4),
      p: this.list((p) => p.in).map((p) => [
        p.idx, Math.round(p.d * 100), Math.round(p.x * 100), Math.round(p.b * 100),
        (p.moving ? 1 : 0) | (p.guilt ? 2 : 0) | (this.t - p.fallAt < 1.1 ? 4 : 0) | (p.out ? 8 : 0) | (p.done ? 16 : 0),
      ]),
      ev: this.events.splice(0),
    };
  }
}
