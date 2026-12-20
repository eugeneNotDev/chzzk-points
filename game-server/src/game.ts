// 늑대와 양떼 — 판정 로직(네트워크와 분리돼 있어서 node에서 바로 테스트 가능).
// 좌표 단위는 "칸"(타일 1개 = 1). 서버가 모든 위치·잡기·임무를 정하고, 화면은 받은 상태를 그리기만 함.
import { RULES } from "./rules";

export type MapData = {
  id: string;
  name: string;
  w: number;
  h: number;
  solid: string[]; // 줄마다 글자 하나가 한 칸: '#' 벽, '.' 바닥
  sheepSpawns: [number, number][];
  wolfSpawn: [number, number];
  tasks: { x: number; y: number; name: string }[];
  lockers: { x: number; y: number }[];
};

export type Look = { body: number; hair: number; outfit: number };
export type Phase = "lobby" | "release" | "play" | "end";

export type Player = {
  idx: number; // 상태 전송용 짧은 번호
  id: string; // 치지직 channelId
  name: string;
  look: Look;
  joined: boolean; // 대기실에서 "참가"를 눌렀는지(안 누르면 관전)
  role: "sheep" | "wolf" | null;
  x: number;
  y: number;
  dir: number; // 0 오른쪽, 1 위, 2 왼쪽, 3 아래 (그림 파일 순서)
  dx: number;
  dy: number;
  ghost: boolean;
  locker: number; // 숨어 있는 사물함 번호, 아니면 -1
  lockerSince: number;
  lockerUses: number;
  lockerReadyAt: number;
  acting: boolean; // 임무 키를 누르고 있는지
  taskIdx: number; // 지금 하고 있는 임무 지점, 없으면 -1
  taskProg: number; // 0~1
  doneTasks: Set<number>;
  taskCount: number; // 끝낸 임무 수(결과용)
  caughtAt: number | null; // 잡힌 시각(게임 시간 초)
  catchReadyAt: number;
  pingUntil: number; // 스킬 체크 실패로 위치가 드러나는 시각
  connected: boolean;
};

export type Result = {
  winner: "sheep" | "wolf";
  players: { id: string; name: string; role: "sheep" | "wolf"; survived: boolean; tasks: number }[];
};

export class Game {
  map: MapData;
  phase: Phase = "lobby";
  players = new Map<string, Player>();
  t = 0; // 판이 시작된 뒤 흐른 시간(초)
  timeLeft: number = RULES.gameSec;
  phaseUntil = 0;
  wolfId: string | null = null; // 늑대로 정해진 사람(기본은 주인)
  result: Result | null = null;
  events: unknown[] = []; // 이번 틱에 일어난 일(잡힘, 임무 완료 등) — 상태와 같이 보내고 비움
  private nextIdx = 1;

  constructor(map: MapData, readonly ownerId: string) {
    this.map = map;
    this.wolfId = ownerId;
  }

  solid(tx: number, ty: number) {
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return true;
    return this.map.solid[ty][tx] === "#";
  }

  join(id: string, name: string): Player {
    let p = this.players.get(id);
    if (p) {
      p.name = name;
      p.connected = true;
      return p;
    }
    p = {
      idx: this.nextIdx++, id, name, look: { body: 0, hair: 0, outfit: 0 }, joined: false, role: null,
      x: 0, y: 0, dir: 3, dx: 0, dy: 0, ghost: false, locker: -1, lockerSince: 0, lockerUses: 0, lockerReadyAt: 0,
      acting: false, taskIdx: -1, taskProg: 0, doneTasks: new Set(), taskCount: 0, caughtAt: null, catchReadyAt: 0,
      pingUntil: 0, connected: true,
    };
    this.players.set(id, p);
    return p;
  }

  // 연결이 끊김 — 대기실이면 명단에서 빼고, 게임 중이면 자리에 남겨둠(다시 들어오면 이어서)
  disconnect(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = false;
    p.dx = p.dy = 0;
    p.acting = false;
    if (this.phase === "lobby") this.players.delete(id);
  }

  setJoined(id: string, joined: boolean) {
    const p = this.players.get(id);
    if (!p || this.phase !== "lobby") return;
    if (joined && !p.joined && this.joinedCount() >= RULES.maxPlayers) return;
    p.joined = joined;
  }

  setLook(id: string, look: Look) {
    const p = this.players.get(id);
    if (p) p.look = look;
  }

  joinedCount() {
    let n = 0;
    for (const p of this.players.values()) if (p.joined) n++;
    return n;
  }

  setWolf(id: string) {
    if (this.phase === "lobby" && this.players.get(id)?.joined) this.wolfId = id;
  }

  input(id: string, dx: number, dy: number) {
    const p = this.players.get(id);
    if (!p || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    p.dx = dx;
    p.dy = dy;
  }

  act(id: string, on: boolean) {
    const p = this.players.get(id);
    if (p) p.acting = on;
  }

  // 스킬 체크 결과(화면이 판정해서 보냄). 실패면 늑대에게 위치가 잠깐 보이고 진행도가 깎임.
  skill(id: string, ok: boolean) {
    const p = this.players.get(id);
    if (!p || p.role !== "sheep" || p.taskIdx < 0 || ok) return;
    p.taskProg = Math.max(0, p.taskProg - RULES.skillFailLoss);
    if (!p.ghost) p.pingUntil = this.t + RULES.skillFailPingSec;
    this.events.push({ e: "fail", i: p.idx });
  }

  // 사물함 들어가기/나오기(네루) · 사물함 열기(늑대)
  locker(id: string) {
    const p = this.players.get(id);
    if (!p || this.phase !== "play" || p.ghost) return;
    if (p.role === "sheep") {
      if (p.locker >= 0) return this.leaveLocker(p);
      if (p.lockerUses >= RULES.lockerUses || this.t < p.lockerReadyAt) return;
      const li = this.nearLocker(p);
      if (li < 0 || this.lockerTaken(li)) return;
      p.locker = li;
      p.lockerSince = this.t;
      p.lockerUses++;
      p.taskIdx = -1;
      p.taskProg = 0;
      const l = this.map.lockers[li];
      p.x = l.x + 0.5;
      p.y = l.y + 0.5;
    } else if (p.role === "wolf" && this.t >= p.catchReadyAt) {
      const li = this.nearLocker(p);
      if (li < 0) return;
      const hidden = [...this.players.values()].find((s) => s.locker === li);
      p.catchReadyAt = this.t + RULES.catchCooldownSec;
      if (hidden) {
        this.leaveLocker(hidden);
        this.catchSheep(p, hidden);
      } else this.events.push({ e: "empty", l: li });
    }
  }

  private leaveLocker(p: Player) {
    const l = this.map.lockers[p.locker];
    p.locker = -1;
    p.lockerReadyAt = this.t + RULES.lockerCooldownSec;
    // 사물함 앞 빈칸으로 나옴
    for (const [ox, oy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      if (!this.solid(l.x + ox, l.y + oy)) {
        p.x = l.x + ox + 0.5;
        p.y = l.y + oy + 0.5;
        return;
      }
    }
  }

  private nearLocker(p: Player) {
    let best = -1;
    let bd: number = RULES.lockerDist;
    this.map.lockers.forEach((l, i) => {
      const d = Math.hypot(l.x + 0.5 - p.x, l.y + 0.5 - p.y);
      if (d <= bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  private lockerTaken(li: number) {
    for (const p of this.players.values()) if (p.locker === li) return true;
    return false;
  }

  // practice: 늑대 없이 참가자 전원이 네루로 — 혼자서 임무·사물함·스킬 체크를 시험해 볼 때(시간이 다 가면 끝)
  start(practice = false): string | null {
    if (this.phase !== "lobby") return "already";
    const joined = [...this.players.values()].filter((p) => p.joined && p.connected);
    if (practice) {
      if (joined.length < 1) return "not_enough";
    } else {
      if (!this.wolfId || !joined.some((p) => p.id === this.wolfId)) return "no_wolf";
      if (joined.length < 2) return "not_enough";
    }
    // 참가 안 한 사람은 관전자로 남음
    const spawns = [...this.map.sheepSpawns].sort(() => Math.random() - 0.5);
    let si = 0;
    for (const p of this.players.values()) {
      Object.assign(p, {
        role: null, ghost: false, locker: -1, lockerUses: 0, lockerReadyAt: 0, acting: false, taskIdx: -1, taskProg: 0,
        taskCount: 0, caughtAt: null, catchReadyAt: 0, pingUntil: 0, dx: 0, dy: 0, dir: 3,
      });
      p.doneTasks = new Set();
      if (!p.joined) continue;
      if (!practice && p.id === this.wolfId) {
        p.role = "wolf";
        [p.x, p.y] = [this.map.wolfSpawn[0] + 0.5, this.map.wolfSpawn[1] + 0.5];
      } else {
        p.role = "sheep";
        const s = spawns[si++ % spawns.length];
        // 같은 자리에 여럿이면 살짝 흩어서 세움
        p.x = s[0] + 0.5 + (Math.random() - 0.5) * 0.4;
        p.y = s[1] + 0.5 + (Math.random() - 0.5) * 0.4;
      }
    }
    this.t = 0;
    this.timeLeft = RULES.gameSec;
    this.result = null;
    this.phase = "release";
    this.phaseUntil = RULES.releaseSec;
    this.events.push({ e: "start" });
    return null;
  }

  // 관리자가 판을 중간에 끝냄(대기실로)
  abort() {
    if (this.phase === "lobby") return;
    this.phase = "lobby";
    for (const [id, p] of this.players) {
      p.role = null;
      if (!p.connected) this.players.delete(id);
    }
    this.result = null;
  }

  tick(dt: number) {
    if (this.phase === "lobby") return;
    this.t += dt;
    if (this.phase === "end") {
      if (this.t >= this.phaseUntil) this.abort();
      return;
    }
    if (this.phase === "release" && this.t >= this.phaseUntil) {
      this.phase = "play";
      this.events.push({ e: "hunt" });
    }
    if (this.phase === "play") this.timeLeft -= dt;
    const rage = this.phase === "play" && this.timeLeft <= RULES.rageSec;

    for (const p of this.players.values()) {
      if (!p.role) continue;
      if (p.locker >= 0) {
        if (this.t - p.lockerSince >= RULES.lockerMaxSec) this.leaveLocker(p);
        continue;
      }
      if (p.role === "wolf" && this.phase === "release") continue;
      const speed = p.role === "wolf" ? (rage ? RULES.wolfRageSpeed : RULES.wolfSpeed) : p.ghost ? RULES.ghostSpeed : RULES.sheepSpeed;
      const moving = p.dx !== 0 || p.dy !== 0;
      if (moving) {
        // 임무 중에 움직이면 임무가 끊김
        if (p.taskIdx >= 0) {
          p.taskIdx = -1;
          p.taskProg = 0;
        }
        this.move(p, p.dx * speed * dt, p.dy * speed * dt);
        p.dir = Math.abs(p.dx) >= Math.abs(p.dy) ? (p.dx > 0 ? 0 : 2) : p.dy < 0 ? 1 : 3;
      }
      if (p.role === "sheep") this.doTask(p, moving, dt);
    }

    if (this.phase === "play") {
      // 잡기 — 늑대 근처의 살아있는 네루(사물함 밖)
      const wolf = [...this.players.values()].find((p) => p.role === "wolf");
      if (wolf && this.t >= wolf.catchReadyAt) {
        for (const s of this.players.values()) {
          if (s.role !== "sheep" || s.ghost || s.locker >= 0) continue;
          if (Math.hypot(s.x - wolf.x, s.y - wolf.y) <= RULES.catchDist) {
            this.catchSheep(wolf, s);
            break;
          }
        }
      }
      const alive = [...this.players.values()].filter((p) => p.role === "sheep" && !p.ghost);
      if (alive.length === 0) this.finish("wolf");
      else if (this.timeLeft <= 0) this.finish("sheep");
    }
  }

  private catchSheep(wolf: Player, s: Player) {
    s.ghost = true;
    s.caughtAt = this.t;
    s.taskIdx = -1;
    s.taskProg = 0;
    s.pingUntil = 0;
    wolf.catchReadyAt = this.t + RULES.catchCooldownSec;
    this.events.push({ e: "catch", i: s.idx });
  }

  private doTask(p: Player, moving: boolean, dt: number) {
    if (this.phase !== "play" || !p.acting || moving) {
      if (!p.acting && p.taskIdx >= 0) {
        p.taskIdx = -1;
        p.taskProg = 0;
      }
      return;
    }
    if (p.taskIdx < 0) {
      // 가장 가까운, 아직 안 끝낸 임무 지점
      let best = -1;
      let bd: number = RULES.taskDist;
      this.map.tasks.forEach((tk, i) => {
        if (p.doneTasks.has(i)) return;
        const d = Math.hypot(tk.x + 0.5 - p.x, tk.y + 0.5 - p.y);
        if (d <= bd) {
          bd = d;
          best = i;
        }
      });
      if (best < 0) return;
      p.taskIdx = best;
      p.taskProg = 0;
    }
    p.taskProg += dt / RULES.taskSec;
    if (p.taskProg >= 1) {
      p.doneTasks.add(p.taskIdx);
      p.taskCount++;
      const cut = p.ghost ? RULES.ghostTaskCutSec : RULES.taskCutSec;
      this.timeLeft = Math.max(0, this.timeLeft - cut);
      this.events.push({ e: "task", i: p.idx, k: p.taskIdx, cut });
      p.taskIdx = -1;
      p.taskProg = 0;
      p.acting = false;
    }
  }

  // 벽에 막히면 미끄러지듯(축마다 따로) 움직임
  private move(p: Player, mx: number, my: number) {
    if (p.ghost) {
      // 유령은 벽을 통과하지만 지도 밖으로는 못 나감
      p.x = Math.min(this.map.w - 0.5, Math.max(0.5, p.x + mx));
      p.y = Math.min(this.map.h - 0.5, Math.max(0.5, p.y + my));
      return;
    }
    const r = RULES.radius;
    const blocked = (x: number, y: number) =>
      this.solid(Math.floor(x - r), Math.floor(y - r)) || this.solid(Math.floor(x + r), Math.floor(y - r)) ||
      this.solid(Math.floor(x - r), Math.floor(y + r)) || this.solid(Math.floor(x + r), Math.floor(y + r));
    if (!blocked(p.x + mx, p.y)) p.x += mx;
    if (!blocked(p.x, p.y + my)) p.y += my;
  }

  private finish(winner: "sheep" | "wolf") {
    this.phase = "end";
    this.phaseUntil = this.t + RULES.endShowSec;
    this.result = {
      winner,
      players: [...this.players.values()]
        .filter((p) => p.role)
        .map((p) => ({ id: p.id, name: p.name, role: p.role!, survived: p.role === "wolf" || !p.ghost, tasks: p.taskCount })),
    };
    this.events.push({ e: "end", winner });
  }

  // 화면으로 보내는 상태. 위치는 소수 둘째 자리까지(×100 정수)로 줄여서 보냄.
  // 각 줄: [번호, x, y, 방향, 상태비트, 임무진행(0~100)]
  //   상태비트: 1 움직이는 중, 2 유령, 4 사물함 안, 8 늑대, 16 위치 드러남(스킬 실패), 32 임무 중
  snapshot() {
    const rows: number[][] = [];
    for (const p of this.players.values()) {
      if (!p.role) continue;
      const flags =
        (p.dx || p.dy ? 1 : 0) | (p.ghost ? 2 : 0) | (p.locker >= 0 ? 4 : 0) | (p.role === "wolf" ? 8 : 0) |
        (this.t < p.pingUntil ? 16 : 0) | (p.taskIdx >= 0 ? 32 : 0);
      rows.push([p.idx, Math.round(p.x * 100), Math.round(p.y * 100), p.dir, flags, Math.round(p.taskProg * 100)]);
    }
    return { t: "s", ph: this.phase, tl: Math.max(0, Math.round(this.timeLeft * 10) / 10), pu: Math.round((this.phaseUntil - this.t) * 10) / 10, p: rows, ev: this.events.splice(0) };
  }

  // 대기실·명단 정보(사람이 들어오고 나갈 때나 외형이 바뀔 때만 보냄)
  roster() {
    return {
      t: "roster",
      ph: this.phase,
      map: this.map.id,
      wolf: this.wolfId,
      players: [...this.players.values()].map((p) => ({ i: p.idx, id: p.id, n: p.name, look: p.look, j: p.joined, r: p.role, c: p.connected })),
      result: this.result,
    };
  }

  // 각자 자기 것만 알면 되는 정보(끝낸 임무, 남은 사물함 횟수)
  privateState(id: string) {
    const p = this.players.get(id);
    if (!p) return null;
    return { t: "me", done: [...p.doneTasks], lockers: RULES.lockerUses - p.lockerUses };
  }
}
