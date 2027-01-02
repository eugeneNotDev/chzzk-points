// 무궁화 꽃이 피었습니다 — 판의 진행을 화면으로 옮기고 조작을 받음. 그리기는 view.ts(3D)와 hud.ts(글자).
// 서버가 보낸 위치·일어난 일(lib/mugung.ts live)을 읽음. 내 네루는 누르는 즉시 움직이고 위치를 서버에 알림.
import { F, live, mugungState, send, serverNow, type Ev, type Row } from "../../lib/mugung";
import { highQuality, TOUCH } from "../bomb/settings";
import { back as spring, clamp, easeOut, hash, mix, smooth } from "../bomb/util";
import { DEFAULT_LOOK } from "../../lib/wolf";
import { Hud, type Button, type Common, type Feed, type RunnerHud, type ShooterHud } from "./hud";
import { Runner } from "./runner";
import { GOAL } from "./set";
import { getAim } from "./settings";
import * as snd from "./sound";
import { View, type Burst, type Pose } from "./view";

const EYE_Y = 2.4; // 술래 눈높이(game-server mugung/game.ts EYE와 같게)
const ZOOMS = [6.2, 9.2, 15]; // 조준경 배율(화각)
type Shot = Extract<Ev, { e: "shot" }>;
type Seen = { d: number; x: number; b: number; flags: number };

export class MugungEngine {
  private cv = document.createElement("canvas");
  private hc = document.createElement("canvas");
  private view: View;
  private hud: Hud;
  private ro: ResizeObserver;
  private raf = 0;
  private cw = 1;
  private ch = 1;
  private lastFrame = 0;
  private hq = highQuality();
  private delay = 0.12;
  private tier = 0; // 느린 기기에서 낮춘 해상도 단계
  private gaps: number[] = [];
  private before = 0; // 단계를 낮추기 전 프레임 간격
  private game = -1;
  private played = 0; // live.log에서 이미 소리 낸 개수
  // 네루
  private me: Runner | null = null;
  private keys: Record<Button, boolean> = { left: false, right: false, go: false, run: false };
  private touches = new Map<number, Button>();
  private sentAt = 0;
  private stepAt = 0;
  private follow = 0; // 구경하는 사람 번호
  private camZ = -GOAL - 100;
  private camX = 0;
  private lift = 0;
  private guiltAt = new Map<number, number>();
  // 술래
  private yaw = 0;
  private pitch = -0.03;
  private scoped = false;
  private ads = 0;
  private zoom = 1;
  private breath = 1;
  private holding = false;
  private hold = 0;
  private firedAt = -99;
  private pressAt = -99;
  private spaceAt = 0; // 스페이스를 누르고 있으면 누른 시각
  private chanting = false; // 꾹 눌러서 쭉 외치는 중(서버에 알린 상태)
  private aimSent = 0;
  private shutAt = -99; // 눈을 감은 시각(눈꺼풀)
  private openAt = -99;
  private wasPhase = "";
  private wasNear = false; // 겨눠지기 시작한 순간에만 소리

  constructor(private host: HTMLElement, private watch: boolean) {
    this.cv.className = this.hc.className = "mugung-layer";
    this.cv.style.imageRendering = "pixelated";
    host.append(this.cv, this.hc);
    this.view = new View(this.cv, this.hq);
    this.hud = new Hud(this.hc);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    void document.fonts.load('900 40px "Noto Serif KR"', "무궁화꽃이피었습니다멈춰!움직이면탈락통과네루승리유진").then(() => this.hud.fontsReady());
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKey);
    window.addEventListener("blur", this.release);
    host.addEventListener("pointerdown", this.onDown);
    host.addEventListener("pointerup", this.onUp);
    host.addEventListener("pointercancel", this.onUp);
    host.addEventListener("pointermove", this.onSlide);
    document.addEventListener("mousemove", this.onMouse);
    document.addEventListener("mouseup", this.onMouseUp);
    host.addEventListener("mousedown", this.onMouseDown);
    host.addEventListener("wheel", this.onWheel, { passive: false });
    host.addEventListener("contextmenu", this.onMenu);
    this.raf = requestAnimationFrame(this.frame);
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKey);
    window.removeEventListener("blur", this.release);
    this.host.removeEventListener("pointerdown", this.onDown);
    this.host.removeEventListener("pointerup", this.onUp);
    this.host.removeEventListener("pointercancel", this.onUp);
    this.host.removeEventListener("pointermove", this.onSlide);
    document.removeEventListener("mousemove", this.onMouse);
    document.removeEventListener("mouseup", this.onMouseUp);
    this.host.removeEventListener("mousedown", this.onMouseDown);
    this.host.removeEventListener("wheel", this.onWheel);
    this.host.removeEventListener("contextmenu", this.onMenu);
    this.unlock();
    this.view.dispose();
    this.cv.remove();
    this.hc.remove();
    snd.stopMusic();
  }
  private resize() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.cw = r.width;
    this.ch = r.height;
    this.view.resize(r.width, r.height, this.tier);
    this.hud.resize(r.width, r.height, TOUCH && !this.watch);
  }

  // ── 누가 무엇을 하는 중인지 ──
  private self() {
    const s = mugungState();
    return s.players.find((p) => p.id === s.myId);
  }
  get shooting() {
    const s = mugungState();
    return !this.watch && !!s.myId && s.myId === s.owner && !s.botShooter && s.phase !== "lobby" && s.phase !== "end";
  }
  private get snap() {
    return live.snaps[live.snaps.length - 1];
  }
  private myRow(): Row | undefined {
    const me = this.self();
    return me && this.snap?.p.find((r) => r[0] === me.i);
  }

  // ── 조작 ──
  lock() {
    if (TOUCH || document.pointerLockElement === this.host) return;
    try {
      void (this.host.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => undefined);
    } catch {
      /* 브라우저가 막으면 화면을 눌러서 시작 */
    }
  }
  private unlock() {
    if (document.pointerLockElement === this.host) document.exitPointerLock();
  }
  private release = () => {
    this.keys = { left: false, right: false, go: false, run: false };
    this.touches.clear();
    this.holding = false;
    this.spaceAt = 0;
    if (getAim().hold) this.scoped = false;
  };
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null, down = e.type === "keydown";
    if (down && (t?.closest?.("input,textarea,select,[contenteditable],[role=dialog]") || e.ctrlKey || e.metaKey || e.altKey)) return;
    const s = mugungState(), playing = s.phase !== "lobby" && s.phase !== "end";
    if (this.shooting) {
      if (e.code === "Space") {
        e.preventDefault();
        if (down && !e.repeat) {
          this.spaceAt = performance.now() / 1000;
          this.space();
        } else if (!down) this.spaceAt = 0;
      } else if (e.key === "Shift") this.holding = down;
      return;
    }
    const M: Record<string, Button> = { KeyW: "go", ArrowUp: "go", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", ShiftLeft: "run", ShiftRight: "run", Space: "run" };
    const k = M[e.code];
    if (!k) return;
    if (playing && this.myRow()) e.preventDefault(); // 판 중엔 방향키로 페이지가 밀리지 않게
    this.keys[k] = down;
    snd.unlock();
  };
  private space() {
    const s = this.snap;
    if (!s) return;
    if (s.ph === "shut") {
      this.pressAt = performance.now() / 1000;
      send({ t: "tap" });
    } else if (s.ph === "open") send({ t: "close" });
  }
  private at(e: PointerEvent): Button | null {
    const r = this.host.getBoundingClientRect();
    return this.hud.hit(e.clientX - r.left, e.clientY - r.top);
  }
  private onDown = (e: PointerEvent) => {
    snd.unlock();
    if ((e.target as HTMLElement).closest("button,a")) return;
    if (this.shooting) return;
    const r = this.myRow(), playing = r && !(r[4] & (F.out | F.pass));
    if (playing && e.pointerType === "touch") {
      const k = this.at(e);
      if (!k) return;
      this.touches.set(e.pointerId, k);
      this.syncTouch();
      try {
        this.host.setPointerCapture(e.pointerId);
      } catch {
        /* 벌써 손을 뗀 뒤 */
      }
    } else if (!playing) this.nextCam();
  };
  // 술래의 마우스 단추 — 오른쪽을 누른 채 왼쪽을 누르면 pointerdown은 안 오고 mousedown만 와서 따로 받음
  private onMouseDown = (e: MouseEvent) => {
    if (!this.shooting || TOUCH) return;
    if (document.pointerLockElement !== this.host) return this.lock();
    if (e.button === 2) this.scoped = getAim().hold ? true : !this.scoped;
    else if (e.button === 0) this.fire();
  };
  // 누른 채 옆 단추로 미끄러져도 따라감
  private onSlide = (e: PointerEvent) => {
    if (!this.touches.has(e.pointerId)) return;
    const k = this.at(e);
    if (!k || this.touches.get(e.pointerId) === k) return;
    this.touches.set(e.pointerId, k);
    this.syncTouch();
  };
  private onUp = (e: PointerEvent) => {
    if (this.touches.delete(e.pointerId)) this.syncTouch();
  };
  private syncTouch() {
    const on = [...this.touches.values()];
    for (const k of ["left", "right", "go", "run"] as const) this.keys[k] = on.includes(k);
  }
  private onMouse = (e: MouseEvent) => {
    if (!this.shooting || document.pointerLockElement !== this.host) return;
    const k = 0.0021 * getAim().sens * mix(1, ZOOMS[this.zoom] / 46, this.ads);
    this.yaw = clamp(this.yaw + e.movementX * k, -1.3, 1.3);
    this.pitch = clamp(this.pitch - e.movementY * k, -0.9, 0.4);
  };
  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 2 && getAim().hold) this.scoped = false;
  };
  private onWheel = (e: WheelEvent) => {
    if (!this.shooting) return;
    e.preventDefault();
    this.zoom = clamp(this.zoom + (e.deltaY > 0 ? 1 : -1), 0, ZOOMS.length - 1);
  };
  private onMenu = (e: Event) => {
    if (mugungState().phase !== "lobby") e.preventDefault();
  };
  private nextCam() {
    const a = (this.snap?.p ?? []).filter((r) => !(r[4] & (F.out | F.pass))).sort((p, q) => p[1] - q[1]);
    if (a.length) this.follow = a[(a.findIndex((r) => r[0] === this.follow) + 1) % a.length][0];
  }
  private sway(t: number): [number, number] {
    const k = (1 - 0.88 * this.hold) * (ZOOMS[this.zoom] / 9.2) ** 0.5;
    return [(Math.sin(t * 1.15) * 0.0026 + Math.sin(t * 2.7) * 0.0008) * k, (Math.sin(t * 1.9 + 1) * 0.0022 + Math.sin(t * 3.7) * 0.0006) * k];
  }
  // 십자선에 걸린 사람 — 겹쳐 있으면 앞사람
  private target(pos: Map<number, Seen>, t: number) {
    const [sx, sy] = this.ads > 0.9 ? this.sway(t) : [0, 0], yaw = this.yaw + sx, pitch = this.pitch + sy;
    let best: { i: number; d: number } | null = null;
    for (const [i, p] of pos) {
      if (p.flags & (F.out | F.pass)) continue;
      const far = Math.hypot(p.x, p.d + GOAL), side = Math.abs(Math.atan2(p.x, p.d + GOAL) - yaw) * far, y = EYE_Y + Math.tan(pitch) * far;
      if (side < 0.5 && y > -0.05 && y < 1.85 && (!best || p.d < best.d)) best = { i, d: p.d };
    }
    return { hit: best, yaw, pitch };
  }
  private fire() {
    const s = this.snap, R = mugungState().rules, t = performance.now() / 1000;
    if (!s || !R || s.ph !== "open" || serverNow() - s.s < R.aimLock) return;
    if (t - this.firedAt < R.bolt) return snd.fx("dry", 0.5);
    const a = this.target(this.sample(serverNow() - this.delay), t);
    this.firedAt = t;
    send({ t: "shot", i: a.hit?.i ?? 0, y: a.yaw, p: a.pitch });
    snd.fx("shot");
    snd.fx("bolt", 0.7, { delay: 0.42 });
  }

  // ── 위치 ── rt 시각의 사람들(받은 상태 두 개 사이를 이음)
  private sample(rt: number) {
    const S = live.snaps, out = new Map<number, Seen>();
    if (!S.length) return out;
    let i = S.length - 1;
    while (i > 0 && S[i].at > rt) i--;
    const a = S[i], b = S[Math.min(i + 1, S.length - 1)], u = b.at > a.at ? clamp((rt - a.at) / (b.at - a.at)) : 0;
    for (const r of a.p) {
      const q = b.p.find((x) => x[0] === r[0]) ?? r;
      out.set(r[0], { d: mix(r[1], q[1], u) / 100, x: mix(r[2], q[2], u) / 100, b: mix(r[3], q[3], u) / 100, flags: r[4] });
    }
    return out;
  }
  // 내 네루 — 서버와 어긋나면 서버 쪽으로 맞춤
  private drive(dt: number, now: number) {
    const s = mugungState(), R = s.rules, r = this.myRow(), snap = this.snap;
    if (!R || !r || !snap || r[4] & (F.out | F.pass) || s.phase === "lobby" || s.phase === "end") return void (this.me = null);
    const sd = r[1] / 100, sx = r[2] / 100;
    if (!this.me || snap.ph === "intro") this.me = new Runner(sx, sd);
    if (snap.ph !== "shut" && snap.ph !== "open") return;
    const m = this.me, open = snap.ph === "open", u = open ? now - live.openSeen : 0;
    if (m.step(dt, this.keys, R, open, u)) {
      send({ t: "fall" });
      snd.fx("fall");
    }
    if (Math.hypot(m.d - sd, m.x - sx) > 2.2) {
      m.d = sd;
      m.x = sx;
    }
    if (m.moving && now - this.stepAt > (m.v > R.walk + 0.3 ? 0.19 : 0.3)) {
      this.stepAt = now;
      snd.fx("step", m.v > R.walk + 0.3 ? 0.5 : 0.28, { rate: 0.9 + Math.random() * 0.25 });
    }
    if (now - this.sentAt > 1 / 21) {
      this.sentAt = now;
      send({ t: "pos", d: Math.round(m.d * 1000) / 1000, x: Math.round(m.x * 1000) / 1000, b: Math.round(m.b * 100) / 100, u: Math.round(m.movedAt * 1000) / 1000, r: m.v > R.walk + 0.3 });
    }
  }

  // ── 매 프레임 ──
  private frame = (ms: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const gap = !this.hq && mugungState().phase === "lobby" ? 31 : 15;
    if (ms - this.lastFrame < gap) return;
    const dt = Math.min(0.1, (ms - this.lastFrame) / 1000 || 0.016);
    this.watchSpeed(ms - this.lastFrame);
    this.lastFrame = ms;
    this.draw(performance.now() / 1000, dt);
  };

  // 판이 도는 동안 계속 느리면 도트를 더 굵게 그림. 낮춰도 안 빨라지면(원래 30번만 그리는 기기) 되돌리고 그만둠
  private watchSpeed(gap: number) {
    if (gap > 1500 || this.before < 0 || ["lobby", "end"].includes(mugungState().phase)) return;
    this.gaps.push(gap);
    if (this.gaps.length < 60) return;
    const avg = this.gaps.slice(10).reduce((a, b) => a + b, 0) / 50;
    this.gaps = [];
    if (this.before && avg > this.before * 0.93) {
      this.tier = 0;
      this.before = -1;
    } else if (avg > (this.watch ? 42 : 24) && this.tier < 2) {
      this.before = avg;
      this.tier++;
    } else return void (this.before = 0);
    this.resize();
  }

  private draw(now: number, dt: number) {
    const s = mugungState(), R = s.rules;
    if (this.game !== live.game) {
      this.game = live.game;
      this.played = 0;
      this.me = null;
      this.follow = 0;
      this.guiltAt.clear();
      this.yaw = 0;
      this.pitch = -0.03;
      this.scoped = false;
      this.ads = 0;
      this.breath = 1;
      this.firedAt = this.shutAt = this.openAt = -99;
      this.wasPhase = "";
      this.spaceAt = 0;
      this.chanting = false;
    }
    this.drive(dt, now);
    this.delay += (clamp((live.clock.late + 62) / 1000, 0.1, 0.32) - this.delay) * Math.min(1, dt * 1.5);
    const snap = this.snap, lobby = s.phase === "lobby" || !snap || !R, rt = serverNow() - this.delay;
    if (lobby || s.phase === "end") {
      this.unlock();
      this.stage(now, lobby);
      this.hud.clear();
      snd.setMusic("lobby");
      this.sounds(rt, false);
      return;
    }
    const st = serverNow(), ph = snap.ph, u = Math.max(0, st - snap.s);
    if (ph !== this.wasPhase) {
      if (ph === "shut") this.shutAt = now;
      if (ph === "open") this.openAt = now;
      this.wasPhase = ph;
    }
    const pos = this.sample(rt), mine = this.self()?.i ?? -1;
    if (this.me && pos.has(mine)) pos.set(mine, { ...pos.get(mine)!, d: this.me.d, x: this.me.x, b: this.me.b });
    const log = live.log, past = log.filter((e) => e.at <= rt + (this.shooting ? this.delay : 0));
    const shots = past.filter((e): e is Shot => e.e === "shot"), last = shots[shots.length - 1];
    for (const [i, p] of pos) {
      if (p.flags & F.guilty) {
        if (!this.guiltAt.has(i)) this.guiltAt.set(i, now);
      } else this.guiltAt.delete(i);
    }
    const syl: number[] = [];
    for (const e of log) {
      if (e.e === "shut") syl.length = 0;
      if (e.e === "syl") syl.push(Math.max(0, st - e.at));
    }
    const name = (i: number) => s.players.find((p) => p.i === i)?.n ?? "네루", rows = snap.p, owner = s.botShooter ? "봇 술래" : (s.players.find((p) => p.id === s.owner)?.n ?? "유진");
    const feed: Feed[] = past.flatMap((e): Feed[] => {
      const age = rt - e.at;
      if (age > 3.5) return [];
      if (e.e === "shot") return e.ok === 2 ? [{ age, name: "", tag: "총알이 빗나갔어요", sub: "", tone: "plain" }] : [{ age, name: name(e.i), tag: e.ok ? "탈락" : "무사", sub: e.ok ? `멈춰 뒤에 ${e.s.toFixed(1)}초 움직임` : `안 움직였어요 · 오발 ${e.s}번째`, tone: e.ok === (this.shooting ? 0 : 1) ? "bad" : "good" }];
      if (e.e === "pass") return [{ age, name: name(e.i), tag: `${e.n}등으로 통과`, sub: "", tone: this.shooting ? "bad" : "good" }];
      if (e.e === "gone") return [{ age, name: name(e.i), tag: "자리를 비워서 빠졌어요", sub: "", tone: "plain" }];
      return [];
    });
    const strikeShot = shots.filter((e) => e.ok === 0).pop();
    const common = {
      u, syl, feed, owner, left: rows.filter((r) => !(r[4] & (F.out | F.pass))).length, passed: rows.filter((r) => r[4] & F.pass).length, strikes: snap.k, strikeAge: strikeShot ? rt - strikeShot.at : 99,
      time: clamp(R.timeSec - (st - s.t0), 0, R.timeSec),
    };
    const bursts: Burst[] = [];
    for (const e of shots) {
      if (rt - e.at > 1.3) continue;
      const p = pos.get(e.i);
      if (p) bursts.push({ at: e.at, x: p.x, y: 1, z: -p.d - GOAL + 0.15, kind: e.ok ? "wool" : "spark", seed: e.i });
      else {
        const far = Math.min(110, EYE_Y / Math.max(0.02, Math.tan(-e.pitch)));
        bursts.push({ at: e.at, x: Math.sin(e.yaw) * far, y: 0.15, z: -Math.cos(e.yaw) * far, kind: "dirt", seed: 3 });
      }
    }
    for (const [i, at] of this.guiltAt) {
      const p = pos.get(i);
      if (p && now - at < 1.2) bursts.push({ at: rt - (now - at), x: p.x, y: 0.12, z: -p.d - GOAL + 0.2, kind: "dust", seed: i + 11 });
    }
    bursts.sort((a, b) => a.at - b.at);
    this.view.bursts(bursts, rt);
    this.view.place(
      s.players.filter((p) => pos.has(p.i)).map((p) => ({ id: p.i, look: p.look ?? DEFAULT_LOOK, p: this.pose(p.i, pos.get(p.i)!, now, rt, past, ph === "open", p.i === mine) })),
      this.shooting,
    );
    this.sounds(rt, this.shooting);
    snd.setMusic(ph === "shut" ? "run" : ph === "open" ? "stare" : ph === "intro" ? "lobby" : null);
    if (this.shooting) this.shooter(now, dt, common, pos, name, last, rt, ph);
    else this.runner(now, dt, common, pos, name, last, rt, ph, past, mine);
    const over = past.find((e): e is Extract<Ev, { e: "over" }> => e.e === "over");
    if (ph === "over" && over) {
      const n = common.passed, age = Math.max(0, rt - over.at);
      if (over.why === "strike") this.hud.over(age, "네루 승리", `${owner} 오발 3번, 남은 네루 모두 통과`, !this.shooting);
      else if (!n) this.hud.over(age, `${owner.slice(0, 2)} 승리`, over.why === "time" ? "시간이 끝날 때까지 아무도 못 들어왔어요" : "네루가 모두 탈락했어요", this.shooting);
      else this.hud.over(age, `${n}명 통과`, over.why === "time" ? "시간이 다 됐어요" : `${rows.length}명 가운데 ${n}명이 결승선을 넘었어요`, !this.shooting);
    }
  }

  // 한 사람의 자세
  private pose(i: number, p: Seen, now: number, rt: number, past: Ev[], open: boolean, mine: boolean): Pose {
    const ph = hash(i) * 6, z = -p.d - GOAL;
    const o: Pose = { x: p.x, z, y: 0, back: !this.shooting, anim: "idle", f: 0, rot: 0, wool: 0, show: true, lit: this.shooting ? 0.42 : 0.12 };
    const out = past.find((e) => (e.e === "shot" && e.ok === 1 && e.i === i) || (e.e === "gone" && e.i === i)), pass = past.find((e) => e.e === "pass" && e.i === i) as { at: number; n?: number } | undefined;
    if (p.flags & F.out && out) {
      const q = rt - out.at, w = clamp((q - 0.06) / 0.6);
      if (out.e === "gone") return { ...o, show: q < 0.3, wool: 0 };
      return { ...o, anim: "hurt", f: q < 0.1 ? 0 : 2, y: Math.sin(w * Math.PI) * 0.75, rot: (i % 2 ? 1 : -1) * w * 1.35, z: z - w * 0.8, show: q < 0.75, wool: q > 0.8 ? spring((q - 0.8) / 0.25) : 0 };
    }
    if (pass) {
      // 결승선을 넘으면 단상 옆에 서서 지켜봄
      const q = smooth((rt - pass.at) / 1.1), k = (pass.n ?? 1) - 1, side = k % 2 ? 1 : -1;
      return { ...o, x: mix(p.x, side * (3.3 + Math.floor(k / 2) * 1.05), q), z: mix(z, -1.5, q), back: q < 1, anim: q < 1 ? "walk" : "idle", f: Math.floor(rt * (q < 1 ? 11 : 6) + ph) % 6, y: q < 1 ? 0 : Math.abs(Math.sin(rt * 4 + ph)) * 0.16 };
    }
    const spared = past.find((e) => e.e === "shot" && e.ok === 0 && e.i === i && rt - e.at < 0.5);
    if (spared) return { ...o, anim: "hurt", f: rt - spared.at < 0.1 ? 0 : 2, y: Math.sin(clamp((rt - spared.at) / 0.42) * Math.PI) * 0.35 };
    if (p.flags & F.fallen || (mine && this.me?.fallT)) return { ...o, anim: "hurt", f: 2, rot: 1.25, y: 0.1 };
    const moving = mine && this.me ? this.me.moving : !!(p.flags & F.moving), g = this.guiltAt.get(i), ga = g ? now - g : 9;
    if (moving) o.anim = "walk";
    o.f = moving ? Math.floor(rt * 11 + ph) % 6 : open ? [1, 4, 1, 4, 0][i % 5] : Math.floor(rt * 5 + ph) % 6;
    // 늦게 멈춘 사람은 한동안 휘청거려서 술래가 알아볼 수 있게
    const stagger = ga < 1.7 ? Math.sin(ga * 15) * 0.3 * (1 - ga / 1.7) : 0;
    if (stagger) o.anim = "walk";
    // 화면 오른쪽으로 기울면 보는 쪽에서도 오른쪽으로
    o.rot = (open ? p.b * 0.24 : 0) * (this.shooting ? 1 : -1) + stagger;
    return o;
  }

  // ═══ 네루·구경·방송 화면 ═══
  private runner(now: number, dt: number, c: Common, pos: Map<number, Seen>, name: (i: number) => string, last: Shot | undefined, rt: number, ph: string, past: Ev[], mine: number) {
    const s = mugungState(), R = s.rules!, snap = this.snap!, open = ph === "open", { u } = c, v = this.view, tall = this.ch > this.cw;
    const my = pos.get(mine), playing = !!this.me;
    const ended = past.find((e): e is Extract<Ev, { i: number }> => "i" in e && e.i === mine && (e.e === "pass" || e.e === "gone" || (e.e === "shot" && e.ok === 1))), endAge = ended ? rt - ended.at : -1;
    // 내가 끝났으면 잠깐 뒤 앞선 사람을 따라감
    let who = playing || (my && endAge >= 0 && endAge < 3.4) ? mine : this.follow;
    if (who !== mine || !my) {
      const p = pos.get(who);
      if (!p || p.flags & (F.out | F.pass)) {
        const keep = p && past.some((e) => e.e !== "over" && "i" in e && e.i === who && (e.e === "pass" || e.e === "shot") && rt - e.at < 1.8);
        if (!keep) who = [...pos].filter(([, q]) => !(q.flags & (F.out | F.pass))).sort((a, b) => a[1].d - b[1].d)[0]?.[0] ?? who;
      }
      this.follow = who;
    }
    const f = pos.get(who) ?? { d: 50, x: 0, b: 0, flags: 0 }, k = Math.min(1, dt * (who === mine && playing ? 18 : 5));
    this.camZ += (-f.d - GOAL - this.camZ) * (Math.abs(-f.d - GOAL - this.camZ) > 30 ? 1 : k);
    this.camX += (f.x - this.camX) * k;
    const A = this.aimPoint(snap.a), shotQ = last ? rt - last.at : 9, hitMe = last?.i === mine && shotQ < 0.35;
    // 카메라 — 등 뒤. 시작 때는 단상에서 출발선까지 100m를 훑어 감
    const sweep = ph === "intro" ? smooth((u - 1.1) / 3.9) : 1, pull = ended && endAge < 3.4 && ended.e !== "pass" ? easeOut(endAge / 2.4) : 0, jolt = shotQ < 0.35 ? Math.exp(-shotQ * 12) * (hitMe ? 0.12 : 0.03) : 0;
    const run = playing && this.me!.v > R.walk + 0.3, back = (tall ? 7.4 : 6) + pull * 1.1, cz = this.camZ - back;
    v.cam.position.set(this.camX * 0.8 * sweep + Math.sin(now * 140) * jolt, mix(5.4, (tall ? 3.7 : 3.15) + pull, sweep) + (run ? Math.abs(Math.sin(now * 11)) * 0.04 : 0) + Math.cos(now * 170) * jolt, mix(-13, cz, sweep));
    // 눈을 뜨면 아래에 검은 띠가 내려와서 그만큼 내 캐릭터를 위로 올려 보여 줌
    this.lift += ((open && !this.watch ? 1 : 0) - this.lift) * Math.min(1, dt * 9);
    v.cam.lookAt(this.camX * 0.6 * sweep, mix(3.6, tall ? 0.7 - this.lift * 0.5 : 0.1 - this.lift * 1.5, sweep), mix(0, this.camZ + 12, sweep));
    const fov = (tall ? 58 : 46) + (run ? 1.8 : 0);
    if (Math.abs(v.cam.fov - fov) > 0.01) {
      v.cam.fov += (fov - v.cam.fov) * Math.min(1, dt * 8);
      v.cam.updateProjectionMatrix();
    }
    v.cam.updateMatrixWorld(true);
    // 단상의 술래
    const op = now - this.openAt, dusk = open ? smooth(op / 0.25) : ph === "shut" ? 1 - smooth((now - this.shutAt) / 0.3) : 0;
    const on = open ? smooth((op - 0.42) / 0.12) * (op < 0.62 && Math.sin(op * 90) > 0.3 ? 0.4 : 1) : 0;
    const ow = s.players.find((p) => p.id === s.owner)?.look ?? DEFAULT_LOOK;
    v.tagger(ow, { front: open || ph === "intro" || ph === "over", rise: open ? smooth((op - 0.12) / 0.42) : 0, aim: A, on, kick: shotQ < 0.6 ? Math.exp(-shotQ * 8) : 0, f: Math.floor(now * 5) % 6, t: now });
    v.light(this.camZ + 10, dusk);
    v.board(snap.n, open);
    const row = this.myRow(), moved = !!row && !!(row[4] & F.guilty), grace = open && op < R.grace + 0.05, near = open && my && playing && snap.a[2] ? clamp(1 - Math.hypot(A[0] - my.x, (-A[2] - GOAL - my.d) * 0.3) / 1.6) : 0;
    if (near > 0.6 && !this.wasNear) snd.fx("aimed", 0.6);
    if (near > 0.6 || near < 0.2) this.wasNear = near > 0.6;
    if (playing && open) v.foot(this.me!.x, -this.me!.d - GOAL, grace ? 1 + 1.1 * (1 - op / R.grace) : 1 + (moved ? 0.07 * Math.sin(now * 12) : 0), grace ? 0xffc65a : moved ? 0xff3a48 : 0x7dffc4);
    else v.foot(0, 0, 1, null);
    v.flare((near > 0.2 ? near * (1.1 + 0.35 * Math.sin(now * 21)) * (0.42 + (my?.d ?? 0) * 0.03) : 0) + (shotQ < 0.09 ? 1.5 + f.d * 0.1 : 0), shotQ < 0.09);
    v.drawRunner({ red: dusk * 0.62, warn: near > 0.1 ? near * (0.42 + 0.5 * Math.max(0, Math.sin(now * 8.4)) ** 6) : 0, flash: hitMe && shotQ < 0.16 ? 0.8 * (1 - shotQ / 0.16) : 0, dim: ended && endAge > 0.75 && endAge < 4.6 ? 0.35 : ph === "over" ? 0.3 : 0 });

    const at = (x: number, y: number, z: number) => v.spotOn(x, y, z), foot = my && at(my.x, 0, -my.d - GOAL), mid = my && at(my.x, 1.02, -my.d - GOAL);
    const names: RunnerHud["names"] = [];
    for (const [i, p] of pos) {
      if ((i === mine && playing) || p.flags & (F.out | F.pass) || ph === "intro") continue;
      const z = -p.d - GOAL, far = z - v.cam.position.z;
      if (far < 3.5 || far > 24) continue;
      const q = at(p.x, 1.78, z);
      if (q && q[0] > 0.03 && q[0] < 0.97) names.push({ x: q[0], y: q[1], n: name(i) });
    }
    const st = past.filter((e) => e.e === "open").length;
    this.hud.runner(
      {
        ...c, phase: ph as RunnerHud["phase"], cam: pos.has(who) ? { name: name(who), d: f.d, alive: !(f.flags & F.out) } : null, mine: who === mine, near, grace, moved: !!moved, fallen: !!this.me?.fallT, b: this.me?.b ?? 0, keys: this.keys,
        me: foot && mid && playing ? [mid[0], mid[1], foot[1] - mid[1] + (foot[1] - mid[1])] : null,
        others: [...pos].filter(([i]) => i !== who).map(([, p]) => ({ d: p.d, out: !!(p.flags & F.out) })), dist: R.dist,
        end: ended && my ? { age: endAge, kind: ended.e === "pass" ? "pass" : ended.e === "gone" ? "gone" : "out", sec: ended.e === "shot" ? ended.s : 0, d: my.d, place: ended.e === "pass" ? (ended.n ?? 1) : 0, stops: Math.max(0, st - (ended.e === "shot" ? 1 : 0)), time: Math.max(0, Math.round(ended.at - s.t0)) } : null,
        names, touch: TOUCH, watch: this.watch, spectate: !playing,
      },
      dt,
      { strikes: R.strikes, balance: R.balanceFrom },
    );
  }
  // 술래가 겨누는 땅 위의 점
  private aimPoint(a: [number, number, number]): [number, number, number] {
    const far = clamp((EYE_Y - 0.85) / Math.max(0.004, Math.tan(-a[1])), 4, 108);
    return [Math.sin(a[0]) * far, 0.85, -Math.cos(a[0]) * far];
  }

  // ═══ 술래(유진) 화면 ═══
  private shooter(now: number, dt: number, c: Common, pos: Map<number, Seen>, name: (i: number) => string, last: Shot | undefined, rt: number, ph: string) {
    const R = mugungState().rules!, snap = this.snap!, open = ph === "open", op = now - this.openAt, sh = now - this.shutAt, v = this.view;
    // 스페이스를 0.3초 넘게 누르고 있으면 쭉 외침 — 톡 누르면 한 글자
    const long = this.spaceAt > 0 && now - this.spaceAt > 0.3;
    if (long !== this.chanting) send({ t: "hold", on: (this.chanting = long) });
    if (long) this.pressAt = now;
    const want = open && this.scoped && op > 0.25;
    this.ads = clamp(this.ads + dt * (want ? 1 / 0.34 : -1 / 0.24));
    this.breath = clamp(this.breath + dt * (this.holding && this.ads > 0.9 && this.breath > 0 ? -0.3 : 0.22));
    if (this.breath <= 0) this.holding = false;
    this.hold += ((this.holding && this.ads > 0.9 ? 1 : 0) - this.hold) * Math.min(1, dt * 9);
    if (open && now - this.aimSent > 1 / 15) {
      this.aimSent = now;
      send({ t: "aim", y: Math.round(this.yaw * 1e4) / 1e4, p: Math.round(this.pitch * 1e4) / 1e4, s: this.ads > 0.6 });
    }
    // 눈꺼풀: 감을 땐 묵직하게, 뜰 땐 한 번 파르르
    let eye = 1, blur = 0, expo = 1, dark = 0, after = 0;
    if (ph === "shut") {
      eye = 1 - smooth(sh / 0.32) ** 1.25;
      blur = clamp(sh / 0.32) ** 2 * 13;
      dark = smooth((sh - 0.28) / 0.12);
      after = 0.42 * Math.exp(-Math.max(0, sh - 0.3) * 1.25);
    } else if (open) {
      eye = op < 0.1 ? 0.34 * smooth(op / 0.1) : op < 0.18 ? mix(0.34, 0.14, smooth((op - 0.1) / 0.08)) : mix(0.14, 1, smooth((op - 0.18) / 0.34));
      blur = 13 * (1 - smooth((op - 0.1) / 0.6));
      expo = 1 + 0.5 * (1 - smooth((op - 0.1) / 0.8));
    }
    const { syl, u } = c, pulse = syl.length ? Math.exp(-syl[syl.length - 1] * 5.5) : 0;
    const q = now - this.firedAt, kick = q < 0.8 ? Math.exp(-q * 6.5) * easeOut(q / 0.03) : 0, [sx, sy] = this.sway(now);
    const lastQ = last ? rt + this.delay - last.at : 9, wrong = last?.ok === 0 && lastQ > 0.1 && lastQ < 1.6 ? Math.exp(-(lastQ - 0.1) * 1.8) * (0.75 + 0.25 * Math.cos(lastQ * 16)) : 0;
    v.light(Math.max(-96, -(EYE_Y - 0.85) / Math.max(0.016, Math.tan(-this.pitch))), 0);
    v.drawShooter(
      now, { open: eye, blur, expo, dark, after, pulse },
      { on: this.ads, yaw: this.yaw, pitch: this.pitch, fov: ZOOMS[this.zoom], kick, hold: this.hold, bolt: q > 0.42 && q < 1.3 ? q - 0.42 : -1, swayX: sx, swayY: sy },
      { flash: q < 0.07 ? 0.75 * (1 - q / 0.07) : 0, warn: wrong, lower: ph === "over" ? smooth(u / 0.6) : 0, enter: ph === "intro" ? 1 - easeOut((u - 0.4) / 0.9) : 0 },
    );
    const hit = this.target(pos, now).hit;
    this.hud.shooter(
      {
        ...c, phase: ph as ShooterHud["phase"], eye, openLeft: open ? 1 - u / R.openSec : 1, canClose: open && u > R.openMin, canFire: open && u > R.aimLock && q > R.bolt, on: this.ads, kick, hold: this.hold, breath: this.breath,
        zoom: [8, 5, 3][this.zoom], target: hit ? { name: name(hit.i), dist: hit.d } : null,
        steps: ph === "shut" ? snap.p.filter((r) => r[4] & F.moving && !(r[4] & (F.out | F.pass))).map((r) => ({ x: clamp(r[2] / 100 / 8.2, -1, 1), near: 1.25 - r[1] / 4200, ph: hash(r[0]) * 6 })) : [],
        locked: document.pointerLockElement === this.host, press: now - this.pressAt, radius: v.lensRadius / v.h, touch: TOUCH,
      },
      now, { strikes: R.strikes, syllables: R.syllables },
    );
  }

  // ═══ 대기실과 결과 ═══ 단상 앞에서 마주 본 장면
  private stage(now: number, lobby: boolean) {
    const s = mugungState(), v = this.view, tall = this.ch > this.cw, r = s.result;
    const ownerP = s.players.find((p) => p.id === s.owner), list: { id: number; look: typeof DEFAULT_LOOK; p: Pose }[] = [];
    const put = (id: number, look: typeof DEFAULT_LOOK, x: number, z: number, jump: number, wool = false) =>
      list.push({ id, look, p: { x, z, y: jump ? Math.abs(Math.sin(now * 5 + id)) * jump : 0, back: false, anim: "idle", f: Math.floor(now * 5 + hash(id) * 6) % 6, rot: 0, wool: wool ? 1 : 0, show: !wool, lit: 0.16 } });
    const line = <X,>(a: X[], per: number, gap: number, z0: number, f: (q: X, x: number, z: number) => void) =>
      a.forEach((q, i) => {
        const row = Math.floor(i / per), n = Math.min(per, a.length - row * per);
        f(q, ((i % per) - (n - 1) / 2) * gap + (row & 1 ? gap / 2 : 0), z0 - row * 1.35);
      });
    const per = tall ? 5 : lobby ? 9 : 6, gap = tall ? 1.15 : 1.32;
    if (lobby) line(s.players.filter((p) => p.j && p.id !== s.owner), per, gap, -3.1, (p, x, z) => put(p.i, p.look ?? DEFAULT_LOOK, x, z, 0));
    else if (r) {
      // 통과한 네루는 앞에 나란히, 탈락한 네루는 털뭉치로
      line(r.players.filter((p) => p.pass), per, gap, -3.4, (p, x, z) => put(r.players.indexOf(p) + 1, p.look ?? DEFAULT_LOOK, x, z, 0.28));
      r.players.filter((p) => !p.pass).forEach((p, i) => put(r.players.indexOf(p) + 1, p.look ?? DEFAULT_LOOK, (hash(i * 3 + 1) - 0.5) * (tall ? 6 : 13), -2 - hash(i + 40) * 1.2 - (r.players.some((q) => q.pass) ? 0 : 2.2), 0, true));
    }
    v.place(list, false);
    v.bursts([], 0);
    const far = tall ? 14.5 : 11.5, side = lobby || tall ? 0 : 2.9; // 결과 땐 순위표 자리를 왼쪽에 비움
    v.cam.position.set(Math.sin(now * 0.16) * 0.9 + side, 2.5, -far);
    v.cam.lookAt(side, lobby ? (tall ? 1.1 : 1.35) : tall ? 0.4 : 2, 0);
    v.cam.fov = tall ? 52 : 44;
    v.cam.updateProjectionMatrix();
    v.cam.updateMatrixWorld(true);
    const win = r?.winner === "shooter" && !lobby;
    v.tagger(lobby && !ownerP?.j ? null : (ownerP?.look ?? DEFAULT_LOOK), { front: true, rise: 0, aim: [0, 1, -40], on: 0, kick: win ? Math.abs(Math.sin(now * 4)) * 0.3 : 0, f: Math.floor(now * 5) % 6, t: now });
    v.foot(0, 0, 1, null);
    v.flare(0, false);
    v.light(-14, 0);
    v.board(0, false);
    v.drawRunner({ red: 0, warn: 0, flash: 0, dim: 0 });
  }

  // ── 소리 ── 일어난 일을 그 시각에 한 번씩
  private sounds(rt: number, shooter: boolean) {
    const log = live.log, mine = this.self()?.i;
    while (this.played < log.length && log[this.played].at <= rt + (shooter || ["syl", "open", "shut"].includes(log[this.played].e) ? this.delay : 0)) {
      const e = log[this.played++];
      if (rt - e.at > 1) continue;
      if (e.e === "syl") snd.fx("syl", 0.8, { rate: [1, 1.122, 1.26, 1, 1.122, 1, 1.122, 1.26, 1.122, 1][e.n - 1] ?? 1 });
      else if (e.e === "open") snd.fx("open");
      else if (e.e === "shut") snd.fx("close", 0.5);
      else if (e.e === "shot") {
        if (!shooter) snd.fx("shot", 0.75);
        if (e.ok === 1) snd.fx("hit", e.i === mine ? 1 : 0.7, { delay: 0.05 });
        else if (e.ok === 0) snd.fx("wrong", 0.8, { delay: 0.1 });
      } else if (e.e === "fall" && e.i !== mine) snd.fx("fall", 0.35);
      else if (e.e === "pass") snd.fx("pass", e.i === mine ? 1 : 0.5);
      else if (e.e === "over") snd.fx(mugungState().players.some((p) => p.in) && (e.why === "strike" || this.snap?.p.some((r) => r[4] & F.pass)) ? "win" : "lose", 0.9);
    }
  }
}
