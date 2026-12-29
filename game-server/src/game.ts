// 늑대와 양떼 — 판정 로직(네트워크와 분리돼 있어서 node에서 바로 테스트 가능).
// 좌표 단위는 "칸"(타일 1개 = 1). 서버가 모든 위치·잡기·임무를 정하고, 화면은 받은 상태를 그리기만 함.
import { RULES, RULES2 } from "./rules";
import { emptyStats, QUEST_GOALS, type Quest, type QuestId, type Stats } from "./quests";

export type MapData = {
  id: string;
  name: string;
  w: number;
  h: number;
  solid: string[]; // 줄마다 글자 하나가 한 칸: '#' 벽·가구, '.' 바닥 (시야·나올 자리 찾기용)
  walls?: string[]; // 벽만(이동 판정용)
  rects?: number[][]; // 가구가 실제로 막는 네모 [x0,y0,x1,y1](칸 단위)
  sheepSpawns: [number, number][];
  wolfSpawn: [number, number];
  tasks: { x: number; y: number; name: string; box?: [number, number, number, number] }[];
  lockers: { x: number; y: number }[];
  boards?: { tiles: [number, number][] }[]; // 문(출입구 두 칸) — 닫히면 아무도 못 지나감(유령 빼고)
};

// acc·skin -1 = 없음. skin(스페셜 외형)이 있으면 그것만 통째로 입음. oc·hc·ac: 옷·머리·액세서리 물들이기(0 원래 색, 1~ DYES 순서)
export type Look = { body: number; eyes: number; outfit: number; hair: number; acc: number; skin: number; oc: number; hc: number; ac: number };
export type Phase = "lobby" | "release" | "play" | "end";
// 이동 — 가로·세로를 따로 움직이고, 모서리에 살짝(0.45칸 안) 걸리면 비켜 갈 수 있는 쪽으로 돌려 줌.
// hit(x, y): 그 자리에 섰을 때 벽·가구·닫힌 문에 닿는지. 서버(game-server/src/game.ts)와 화면(web/src/pages/wolf/GameCanvas.tsx)이 똑같아야 함.
export function slide(p: { x: number; y: number }, mx: number, my: number, hit: (x: number, y: number) => boolean) {
  const axis = (m: number, other: number, at: (a: number, b: number) => boolean, go: (a: number, b: number) => void) => {
    if (!m) return;
    if (!at(m, 0)) return go(m, 0);
    // 벽에 딱 붙을 때까지 조금씩
    if (!at(m / 2, 0)) return go(m / 2, 0);
    if (Math.abs(other) > Math.abs(m)) return;
    const first = other < 0 ? -1 : 1;
    for (let d = 0.05; d <= 0.451; d += 0.05) {
      for (const s of [first, -first]) {
        if (at(0, s * d) || at(m, s * d)) continue;
        const step = Math.min(d, Math.abs(m));
        if (!at(0, s * step)) go(0, s * step);
        return;
      }
    }
  };
  axis(mx, my, (a, b) => hit(p.x + a, p.y + b), (a, b) => { p.x += a; p.y += b; });
  axis(my, mx, (a, b) => hit(p.x + b, p.y + a), (a, b) => { p.y += a; p.x += b; });
}

// 캐릭터(가로세로 2r 네모)가 벽 칸이나 가구에 닿는지. 가구는 칸이 아니라 그림이 실제로 차지하는 네모(rects)로 봄
export function makeHit(m: { w: number; h: number; solid: string[]; walls?: string[]; rects?: number[][] }) {
  const grid = m.walls ?? m.solid;
  const near = new Map<number, number[][]>();
  for (const q of m.rects ?? [])
    for (let ty = Math.floor(q[1]); ty <= Math.floor(q[3]); ty++)
      for (let tx = Math.floor(q[0]); tx <= Math.floor(q[2]); tx++) {
        const k = ty * m.w + tx;
        near.set(k, [...(near.get(k) ?? []), q]);
      }
  return (x: number, y: number, r: number, extra?: (tx: number, ty: number) => boolean) => {
    for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++)
      for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
        if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h || grid[ty][tx] === "#") return true;
        if (extra?.(tx, ty)) return true;
        for (const q of near.get(ty * m.w + tx) ?? []) if (x + r > q[0] && x - r < q[2] && y + r > q[1] && y - r < q[3]) return true;
      }
    return false;
  };
}

// 늑대 연습 때 세워 두는 가만히 있는 양(접속 없음)
export const DUMMY_ID = "__dummy";
// 늑대 연습 판의 연습용 양들(첫째는 DUMMY_ID)
export const DUMMY_IDS = Array.from({ length: RULES.practiceDummies }, (_, i) => (i === 0 ? DUMMY_ID : `${DUMMY_ID}${i + 1}`));
const DUMMY_LOOKS = [
  { body: 2, eyes: 1, outfit: 12, hair: 30, acc: -1 },
  { body: 4, eyes: 3, outfit: 40, hair: 77, acc: -1 },
  { body: 1, eyes: 5, outfit: 95, hair: 140, acc: -1 },
];

// 점 (px,py)에서 선분 (ax,ay)-(bx,by)까지 거리 — 한 틱 사이에 지나온 길로 덫을 밟았는지 봄
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const k = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - dx * k, py - ay - dy * k);
}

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
  trapUntil: number; // 덫에 걸려 있으면 혼자 빠져나오는 시각(0 = 안 걸림)
  rescueIdx: number; // 풀어 주고 있는 사람 번호(-1 없음)
  rescueProg: number; // 풀어 주는 진행(초)
  dx: number;
  dy: number;
  // 화면이 보낸 내 위치(먼저 움직인 위치). 서버가 속도·벽을 검사하고 받아들임
  want: { x: number; y: number } | null;
  mids: { x: number; y: number }[]; // 한 틱에 위치가 여러 개 몰려 오면 그 사이 것들(순서대로 따라가야 모서리에서 안 걸림)
  wantAt: number; // 마지막으로 위치를 보낸 시각(이게 최근이면 서버가 직접 움직이지 않음)
  budget: number; // 이동 허용량(칸) — 속도만큼 쌓이고 움직인 만큼 줄어듦
  ghost: boolean;
  locker: number; // 숨어 있는 사물함 번호, 아니면 -1
  lockerSince: number;
  lockerUses: number;
  lockerReadyAt: number;
  acting: boolean; // 임무를 시작했는지(E 한 번 → 끝나거나 움직이거나 다시 누를 때까지)
  taskIdx: number; // 지금 하고 있는 임무 지점, 없으면 -1
  partial: Map<number, number>; // 하다 만 임무의 진행도(다시 하면 이어서)
  taskProg: number; // 0~1
  doneTasks: Set<number>;
  taskCount: number; // 끝낸 임무 수(결과용)
  caughtAt: number | null; // 잡힌 시각(게임 시간 초)
  catchReadyAt: number;
  pingUntil: number; // 스킬 체크 실패로 위치가 드러나는 시각
  hurt: boolean; // 한 대 맞은 상태
  sprintUntil: number; // 질주가 끝나는 시각(판 시간 t 기준)
  hurtRunUntil: number; // 부상당해 빨라진 시간이 끝나는 시각
  disarm: { x: number; y: number } | null; // 해체 중인 덫
  med: number; // 치료하는 상대 번호(자기 자신 포함, -1 없음)
  medProg: number; // 치료한 시간(초)
  heldUntil: number; // 갈고리에 걸려 못 움직이는 시각까지
  box: number; // 열고 있는 상자 번호(-1 없음)
  disarmProg: number; // 해체한 시간(초)
  doorAt: number; // 유령: 문을 다시 여닫을 수 있는 시각
  sprintReadyAt: number; // 질주를 다시 쓸 수 있는 시각
  stunUntil: number; // 늑대: 닫히는 문에 부딪혀 못 움직이는 시각까지
  stunImmuneUntil: number; // 늑대: 이 시각까지는 문에 부딪혀도 안 멈춤
  breakBoard: number; // 늑대: 부수는 중인 문 번호(-1 없음)
  breakUntil: number;
  item: ItemKind | null; // 들고 있는 아이템(네루)
  slowUntil: number; // 늑대: 소화기 맞아서 느리고 앞이 안 보이는 시각까지
  lightN: number; // 유령: 불 끄기까지 끝낸 임무 수
  lights: boolean; // 유령: 불 끄기를 쓸 수 있는지
  quest: Quest | null; // 이번 판 퀘스트(플레이어만)
  stats: Stats; // 업적용 이번 판 기록
  lockerNear: boolean; // 숨어 있는 동안 늑대가 바로 앞까지 왔는지
  xrayUntil: number; // 네루: 투시 안경으로 늑대가 보이는 시각까지
  connected: boolean;
  awayAt: number; // 연결이 끊긴 시각(ms, Date.now). 연결돼 있으면 0
  trail: [number, number][]; // 최근 몇 틱 위치(늑대 화면은 조금 늦게 보이므로 잡기 판정 때 같이 봄)
};

export const ITEMS = ["ext", "drink", "xray", "med", "charm"] as const;
export type ItemKind = (typeof ITEMS)[number];
export const SKILLS = ["trap", "hook", "mask"] as const; // 늑대 스킬
export type SkillKind = (typeof SKILLS)[number];
const DIRX = [1, 0, -1, 0], DIRY = [0, -1, 0, 1];

export type Result = {
  at: number; // 끝난 시각(ms) — 화면이 새 결과인지 구분
  winner: "sheep" | "wolf";
  map: string; // 이번 판 맵 id(전적용)
  practice: boolean;
  // reward: 네루가 이겼을 때 받는 포인트(살아남음 300 · 유령 150 + 임무 하나당 30). 연습 판·늑대 승리면 0.
  players: { id: string; name: string; role: "sheep" | "wolf"; survived: boolean; tasks: number; reward: number; quest: QuestId | null; bonus: number; stats: Stats }[];
};

// 임무까지 거리 — 앞 칸 한 점(taskDist 안) 또는 물건이 막는 칸 네모(boxDist 안). 둘 다 멀면 Infinity.
// 화면(GameCanvas)도 같은 식으로 "E 임무" 안내를 띄움.
export function taskReach(tk: { x: number; y: number; box?: [number, number, number, number] }, x: number, y: number, dist: number, boxDist: number) {
  const pd = Math.hypot(tk.x + 0.5 - x, tk.y + 0.5 - y);
  let best = pd <= dist ? pd : Infinity;
  if (tk.box) {
    const [x0, y0, x1, y1] = tk.box;
    const bd = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
    if (bd <= boxDist) best = Math.min(best, bd);
  }
  return best;
}

export class Game {
  maps: MapData[]; // 판마다 이 중 하나를 무작위로 고름
  map: MapData; // 이번(또는 마지막) 판의 맵
  phase: Phase = "lobby";
  players = new Map<string, Player>();
  t = 0; // 판이 시작된 뒤 흐른 시간(초)
  timeLeft: number = RULES.gameSec;
  phaseUntil = 0;
  ghostCut = 0; // 이번 판에 유령 임무로 줄어든 시간 합계
  sheepCut = 0; // 이번 판에 살아있는 네루 임무로 줄어든 시간 합계
  cutPerTask: number = RULES.taskCutSec; // 이번 판 1인당 임무 차감(판 시작 때 인원으로 정함)
  nextReveal = 0;
  traps: { x: number; y: number; at: number; by: number }[] = []; // 덫(at: 깔린 시각부터 작동, by: 걸린 사람 번호, 없으면 -1)
  private emoteAt = new Map<Player, number>(); // 마지막 이모티콘 시각
  private movedAt = new Map<Player, number>(); // 마지막으로 실제로 움직인 시각(바라보는 방향용) // 마지막 1분 위치 공개 다음 시각
  wolfId: string | null = null; // 늑대로 정해진 사람(기본은 주인)
  result: Result | null = null;
  practice = false;
  totalSec: number = RULES.gameSec; // 이번 판 전체 시간(사람 수에 따라 다름)
  guardSec: number = RULES.guardSec; // 1대 규칙: 풀려난 뒤 이 시간 동안 한 대 버팀(테스트에서 끔)
  hits: 1 | 2 = 1; // 몇 대 맞으면 잡히는지(관리자가 대기실에서 고름, 다음 판에도 유지)
  R: { gameSec: number; taskSec: number; wolfSpeed: number; taskReward: number; taskRewardMax: number } = RULES;
  autoJoined = false; // 연습 때문에 주인을 자동으로 참가시켰는지 — 끝나면 되돌림
  boxes: { x: number; y: number; prog: number; open: boolean }[] = []; // 아이템 상자(칸 좌표). 칸 하나를 막음
  boxCount: number | null = null; // 시험용: 상자 수를 직접 정함(null이면 인원수로)
  private boxAt = new Map<number, number>();
  private boxSpots = new Map<string, [number, number][]>();
  boards: number[] = []; // 문 상태: 0 열림, 1 닫힘(유령 빼고 다 막힘), 2 부서짐(계속 열림), 3 이번 판엔 문이 없음(뚫린 통로)
  doorMax: number = RULES.doorMax;
  private doorReadyAt: number[] = []; // 문마다 다시 여닫을 수 있는 시각
  private boardAt = new Map<number, number>(); // 칸(y*w+x) → 문 번호
  events: unknown[] = []; // 이번 틱에 일어난 일(잡힘, 임무 완료 등) — 상태와 같이 보내고 비움
  private nextIdx = 1;
  wolfSkill: SkillKind = "trap"; // 이번 판 늑대 스킬
  nextSkill: SkillKind | null = null; // 정해 두면 다음 판은 이걸로(시험용)
  private lastSkill: SkillKind | null = null; // 직전 판 스킬 — 연달아 안 나오게
  // 날아가는 갈고리. at: 이 단계가 시작된 시각, len: 끝까지 간 거리, vx·vy: 걸린 사람이 있던 자리
  hook: { w: Player; dir: number; sx: number; sy: number; st: "wind" | "fly" | "pull"; at: number; d: number; v: Player | null; vx: number; vy: number; aim: Player[] } | null = null; // aim: 던질 때 조준선 안에 있던 사람들(피하면 업적)
  mask: { as: number; off: number } | null = null; // 양의 탈: 흉내 내는 사람 번호, 다 벗는 시각(0 쓰고 있음)
  private fakeReadyAt = 0; // 유령 전체 가짜 신호 쿨타임
  private lightsReadyAt = 0; // 유령 전체 불 끄기 쿨타임
  lightsUntil = 0; // 늑대 시야가 좁아져 있는 시각까지
  private charmGiven = false; // 이번 판에 부적이 나왔는지

  constructor(map: MapData | MapData[], readonly ownerId: string) {
    this.maps = Array.isArray(map) ? map : [map];
    this.map = this.maps[0];
    this.wolfId = ownerId;
  }

  solid(tx: number, ty: number) {
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return true;
    return this.map.solid[ty][tx] === "#";
  }

  // 그 사람에게 막힌 칸인지 — 닫힌 문은 유령 빼고 다 막힘
  hitFor(p: Player, x: number, y: number, r: number) {
    if (this.hitMap !== this.map) {
      this.hitMap = this.map;
      this.hit = makeHit(this.map);
    }
    return this.hit(x, y, r, (tx, ty) => this.blockedAt(tx, ty));
  }
  // 벽·가구에 겹쳐 있으면(숨는 곳에서 나올 때, 문에 밀릴 때) 가장 가까운 빈자리로
  private unstick(p: Player) {
    const r = RULES.radius - 0.06;
    if (p.ghost || p.locker >= 0 || !this.hitFor(p, p.x, p.y, r)) return;
    for (let d = 0.1; d <= 1.6; d += 0.1)
      for (let i = 0; i < 16; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 8;
        const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
        if (this.hitFor(p, x, y, RULES.radius)) continue;
        p.x = x;
        p.y = y;
        p.want = null;
        return;
      }
  }
  private hitMap: MapData | null = null;
  private hit: ReturnType<typeof makeHit> = () => false;

  solidFor(p: Player, tx: number, ty: number) {
    if (this.solid(tx, ty)) return true;
    if (p.ghost) return false;
    return this.blockedAt(tx, ty);
  }

  // 닫힌 문이나 상자가 막고 있는 칸인지
  private blockedAt(tx: number, ty: number) {
    return this.doorClosedAt(tx, ty) || this.boxAt.has(ty * this.map.w + tx);
  }

  doorClosedAt(tx: number, ty: number) {
    const b = this.boardAt.get(ty * this.map.w + tx);
    return b !== undefined && this.boards[b] === 1;
  }

  // 두 점 사이에 닫힌 문이 있는지 — 문 너머로는 못 잡음
  private doorBetween(ax: number, ay: number, bx: number, by: number) {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1) + 1;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      if (this.doorClosedAt(Math.floor(ax + (bx - ax) * f), Math.floor(ay + (by - ay) * f))) return true;
    }
    return false;
  }

  boardCenter(k: number) {
    const t = this.map.boards![k].tiles;
    return { x: t.reduce((a, c) => a + c[0] + 0.5, 0) / t.length, y: t.reduce((a, c) => a + c[1] + 0.5, 0) / t.length };
  }

  private nearBoard(p: Player, states: number[]) {
    let best = -1;
    let bd: number = RULES.boardDist;
    this.boards.forEach((st, k) => {
      if (!states.includes(st)) return;
      const c = this.boardCenter(k);
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d <= bd) {
        bd = d;
        best = k;
      }
    });
    return best;
  }

  // 문 — 네루: 열린 문을 닫고 닫힌 문을 엶(닫을 때 문 자리에 늑대가 있으면 부딪혀서 잠깐 못 움직이고, 사람은 가까운 쪽으로 밀려남).
  // 늑대: 닫힌 문을 부숨(그동안 제자리). 부서진 문은 계속 열려 있음. 임무보다 먼저 봄(문은 출입구에만 있어서 임무 자리와 안 겹침)
  private boardAct(p: Player) {
    if (this.phase !== "play" || p.locker >= 0) return false;
    if (p.role === "sheep") {
      const k = this.nearBoard(p, [0, 1]);
      if (k < 0) return false;
      if (this.t < (this.doorReadyAt[k] ?? 0) || (p.ghost && this.t < p.doorAt)) return true;
      this.doorReadyAt[k] = this.t + RULES.doorCooldown;
      if (this.boards[k] === 1) {
        // 늑대가 부수기 시작한 문은 못 엶(열었다 닫았다로 늑대를 묶어 두지 못하게)
        if ([...this.players.values()].some((w) => w.breakBoard === k)) return true;
        this.boards[k] = 0;
        if (p.ghost) p.doorAt = this.t + RULES.ghostDoorCooldown;
        this.events.push({ e: "board", k, s: 0 });
        return true;
      }
      this.boards[k] = 1;
      if (p.ghost) p.doorAt = this.t + RULES.ghostDoorCooldown;
      this.questAdd(p, "door3");
      const r = RULES.radius;
      const tiles = this.map.boards![k].tiles;
      const horiz = tiles[0][1] === tiles[1][1];
      const [tx, ty] = tiles[0];
      for (const w of this.players.values()) {
        if (w.ghost) continue;
        const on = tiles.some(([x, y]) => w.x + r > x && w.x - r < x + 1 && w.y + r > y && w.y - r < y + 1);
        if (!on) continue;
        // 문 칸 밖으로 밀어냄 — 안 그러면 막힌 칸 속에 갇힘.
        // 움직이던 중이면 가던 쪽으로(서버 위치는 화면보다 조금 늦어서, 이미 문을 빠져나간 사람을 가까운 쪽=뒤로 되돌리던 문제),
        // 화면이 방금 보낸 위치가 있으면 그 쪽, 둘 다 없으면 가까운 쪽
        const want = w.want && this.t - w.wantAt < 0.5 ? w.want : null;
        if (horiz) {
          const fy = w.dy !== 0 ? w.y + w.dy : want ? want.y : w.y;
          w.y = fy < ty + 0.5 ? ty - r - 0.01 : ty + 1 + r + 0.01;
        } else {
          const fx = w.dx !== 0 ? w.x + w.dx : want ? want.x : w.x;
          w.x = fx < tx + 0.5 ? tx - r - 0.01 : tx + 1 + r + 0.01;
        }
        w.want = null;
        if (w.role === "wolf" && !p.ghost && this.t >= w.stunImmuneUntil) {
          w.stunUntil = this.t + RULES.boardStunSec;
          w.stunImmuneUntil = w.stunUntil + RULES.boardStunImmuneSec;
          this.cancelHook();
          this.unmask(w);
          this.events.push({ e: "stun", i: w.idx });
          p.stats.stun++;
          this.questAdd(p, "stun1");
        }
      }
      this.events.push({ e: "board", k, s: 1 });
      return true;
    }
    if (p.role === "wolf") {
      if (this.t < p.stunUntil || p.breakBoard >= 0) return true;
      const k = this.nearBoard(p, [1]);
      if (k < 0) return false;
      p.breakBoard = k;
      p.breakUntil = this.t + RULES.boardBreakSec;
      p.dx = p.dy = 0;
      this.events.push({ e: "breaking", i: p.idx, k });
      return true;
    }
    return false;
  }

  join(id: string, name: string): Player {
    let p = this.players.get(id);
    if (p) {
      p.name = name;
      p.connected = true;
      p.awayAt = 0;
      return p;
    }
    p = {
      idx: this.nextIdx++, id, name, look: { body: 0, eyes: 0, outfit: 0, hair: 0, acc: -1, skin: -1, oc: 0, hc: 0, ac: 0 }, joined: false, role: null,
      x: 0, y: 0, dir: 3, dx: 0, dy: 0, trapUntil: 0, rescueIdx: -1, rescueProg: 0, disarm: null, disarmProg: 0, med: -1, medProg: 0, heldUntil: 0, box: -1, doorAt: 0, hurt: false, ghost: false, locker: -1, lockerSince: 0, lockerUses: 0, lockerReadyAt: 0,
      acting: false, taskIdx: -1, taskProg: 0, partial: new Map(), doneTasks: new Set(), want: null, mids: [], wantAt: -99, budget: 0, taskCount: 0, caughtAt: null, catchReadyAt: 0,
      pingUntil: 0, sprintUntil: 0, hurtRunUntil: 0, sprintReadyAt: 0, stunUntil: 0, stunImmuneUntil: 0, breakBoard: -1, breakUntil: 0, item: null, slowUntil: 0, xrayUntil: 0, lightN: 0, lights: false, quest: null, stats: emptyStats(), lockerNear: false, connected: true, awayAt: 0, trail: [],
    };
    this.players.set(id, p);
    return p;
  }

  // 연결이 끊김 — 게임 중이면 자리에 남겨둠(다시 들어오면 이어서).
  // 대기실에서 참가해 둔 사람은 awayKeepSec 동안 명단에 남겨둠(폰에서 채팅하러 앱을 바꾸면 브라우저가 연결을 끊음), 참가 안 한 사람은 바로 뺌
  disconnect(id: string, now = Date.now()) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = false;
    p.awayAt = now;
    p.dx = p.dy = 0;
    p.acting = false;
    if (this.phase === "lobby" && !p.joined) this.players.delete(id);
  }

  // 대기실에서 오래 자리 비운 사람 정리 — 바뀌었으면 true(명단 다시 보내기)
  pruneAway(now = Date.now()) {
    if (this.phase !== "lobby") return false;
    let changed = false;
    for (const [id, p] of this.players) {
      if (!p.connected && now - p.awayAt > RULES.awayKeepSec * 1000) {
        this.players.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  setJoined(id: string, joined: boolean) {
    const p = this.players.get(id);
    // 판이 진행 중이어도 그 판에 없는 사람(늦게 온 사람)은 다음 판을 미리 신청할 수 있음
    if (!p || (this.phase !== "lobby" && p.role)) return;
    if (joined && !p.joined && this.joinedCount() >= RULES.maxPlayers) return;
    p.joined = joined;
  }

  setLook(id: string, look: Look) {
    const p = this.players.get(id);
    if (p) p.look = look;
  }

  // 메뉴에 "진행 중"을 띄울지 — 대기실이면 주인이 참가를 눌렀을 때, 판이면 연습이 아니고 보고 있는 사람이 있을 때
  isLive(ownerId: string, anyone: boolean) {
    if (this.phase === "lobby") return !!this.players.get(ownerId)?.joined;
    return anyone && !this.practice;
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

  // 화면이 보낸 위치(먼저 움직인 결과) — 다음 틱에 검사해서 반영
  pos(id: string, x: number, y: number) {
    const p = this.players.get(id);
    if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
    // 인터넷이 잠깐 밀리면 위치가 한꺼번에 몰려 옴 — 마지막 것만 보면 모서리를 가로지른 걸로 보여 거절되고, 화면이 뒤로 끌려감
    if (!p.want) p.mids = [];
    else if (p.mids.length < 12) p.mids.push(p.want);
    p.want = { x, y };
    p.wantAt = this.t;
  }

  // 임무 시작(on) / 그만두기(off). 시작은 가까운 임무가 있을 때만
  // kind: 화면 안내에 뜬 것(통합 키 하나로 여러 일을 하니까, 안내와 실제가 어긋나지 않게 화면이 고른 걸 같이 보냄). 없으면 아래 순서대로
  // x, y: 늑대가 공격을 누른 순간 화면 속 자기 위치 — 위치는 초당 20번만 오고 다음 틱에 반영돼서, 쫓아가며 때리면
  // 서버가 아는 위치가 화면보다 뒤처져 헛손질이 됐음. 평소 이동과 똑같이 검사(속도·벽)하고 먼저 반영한 뒤 판정
  act(id: string, on: boolean, kind?: string, x?: number, y?: number) {
    const p = this.players.get(id);
    if (!p) return;
    if (!on) return this.stopTask(p);
    if (this.t < p.heldUntil) return;
    if (p.med >= 0) this.stopTask(p); // 치료하다 다른 걸 시작하면 치료는 그만
    // 못 움직이는 중(멈춤·덫·사물함)이 아니면 화면 속 위치부터 반영 — 임무도 서버 위치가 늦으면 "멀다"고 안 시작됐음
    if (p.role === "wolf" ? this.wolfReady(p) : p.role && p.locker < 0 && p.trapUntil <= 0 && (this.phase === "play" || this.phase === "release")) {
      this.flushPos(p);
      if (Number.isFinite(x) && Number.isFinite(y)) this.acceptPos(p, x!, y!);
    }
    // 늑대: E = 휘두르기. 닿는 거리에 네루가 있으면 잡고, 없으면 닫힌 문 부수기, 그것도 아니면 헛손질
    if (p.role === "wolf") {
      if (this.mask) return this.unmask(p); // 탈을 쓴 동안은 공격 대신 벗기
      if (this.wolfStrike(p)) return;
      if (this.boardAct(p)) return;
      this.wolfSwing(p, false);
      return;
    }
    if (kind === "board" && p.role === "sheep" && p.taskIdx < 0) {
      this.boardAct(p);
      return;
    }
    // 덫에 걸린 동료 옆이면 풀어 주기가 먼저
    if (p.role === "sheep" && !p.ghost && this.phase === "play" && p.locker < 0 && p.trapUntil <= 0 && p.taskIdx < 0) {
      const tg = [...this.players.values()].find((q) => q !== p && q.trapUntil > 0 && Math.hypot(q.x - p.x, q.y - p.y) <= RULES.trapRescueDist);
      if (tg) {
        p.rescueIdx = tg.idx;
        p.rescueProg = 0;
        p.disarm = null;
        return;
      }
      // 안 걸린 덫 옆이면 해체(임무보다 먼저 — 덫을 두고 임무하러 다가가면 걸리니까)
      if (kind !== "task") {
        const tr = this.nearTrap(p);
        if (tr) {
          if (p.disarm !== tr) p.disarmProg = 0;
          p.disarm = tr;
          return;
        }
      }
    }
    // 상자 열기
    if (p.role === "sheep" && !p.ghost && this.phase === "play" && p.locker < 0 && p.trapUntil <= 0 && p.taskIdx < 0 && kind !== "task") {
      const k = this.nearBox(p);
      if (k >= 0) {
        p.box = k;
        const b = this.boxes[k], dx = b.x + 0.5 - p.x, dy = b.y + 0.5 - p.y;
        p.dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy < 0 ? 1 : 3;
        return;
      }
    }
    // 임무에 닿는 자리면 임무가 먼저(화면 안내도 임무를 먼저 보여줌) — 문 옆 임무에서 E를 누르면 문만 여닫히던 문제
    const taskFirst = p.role === "sheep" && this.phase === "play" && p.locker < 0 && p.taskIdx < 0 && this.nearTask(p) >= 0;
    if (p.taskIdx < 0 && !taskFirst && this.boardAct(p)) return;
    if (p.role !== "sheep" || this.phase !== "play" || p.locker >= 0 || p.taskIdx >= 0) return;
    const best = this.nearTask(p);
    if (best < 0) return;
    p.acting = true;
    p.taskIdx = best;
    p.taskProg = p.partial.get(best) ?? 0;
  }

  // 열 수 있는 가장 가까운 상자 — 이미 열렸거나 다른 사람이 열고 있으면 안 됨
  private nearBox(p: Player) {
    let best = -1;
    let bd: number = RULES.boxDist;
    this.boxes.forEach((b, k) => {
      if (b.open) return;
      const d = Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y);
      if (d > bd || [...this.players.values()].some((q) => q !== p && q.box === k)) return;
      bd = d;
      best = k;
    });
    return best;
  }

  // 상자를 놓아도 되는 칸 — 바로 위가 벽(가구 말고)이고 앞이 트여 있어서 길을 안 막는 자리. 문·임무·숨는 곳 옆은 뺌
  private boxPlaces() {
    const m = this.map;
    const id = m.id ?? "";
    let r = this.boxSpots.get(id);
    if (r) return r;
    r = [];
    const at = (x: number, y: number) => m.solid[y]?.[x] ?? "#";
    const doors = (m.boards ?? []).flatMap((b) => b.tiles);
    const things = [...m.tasks, ...m.lockers].map((q) => [q.x, q.y]);
    const near = (l: number[][], x: number, y: number) => l.some(([a, b]) => Math.abs(a - x) <= 2 && Math.abs(b - y) <= 2);
    // 걸어서 갈 수 있는 칸만(늑대 시작 자리에서 이어진 곳)
    const seen = new Set<number>([m.wolfSpawn[1] * m.w + m.wolfSpawn[0]]);
    for (const k of seen) {
      const x = k % m.w, y = Math.floor(k / m.w);
      for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (at(a, b) === ".") seen.add(b * m.w + a);
    }
    for (let y = 1; y < m.h - 2; y++)
      for (let x = 1; x < m.w - 1; x++) {
        if (at(x, y) !== "." || (m.walls ?? m.solid)[y - 1][x] !== "#" || !seen.has(y * m.w + x)) continue;
        if (at(x - 1, y + 1) !== "." || at(x, y + 1) !== "." || at(x + 1, y + 1) !== "." || (at(x - 1, y) !== "." && at(x + 1, y) !== ".")) continue;
        if (near(doors, x, y) || near(things, x, y) || near([m.wolfSpawn], x, y) || m.sheepSpawns.some(([a, b]) => a === x && b === y)) continue;
        // 가구 네모(칸보다 작게 막는 것)와 겹치는 자리도 뺌
        if ((m.rects ?? []).some((q) => q[0] < x + 1 && q[2] > x && q[1] < y + 1 && q[3] > y)) continue;
        r.push([x, y]);
      }
    this.boxSpots.set(id, r);
    return r;
  }

  private placeBoxes(sheepN: number) {
    this.boxes = [];
    this.boxAt.clear();
    const want = this.boxCount ?? (this.practice ? 6 : Math.max(RULES.boxMin, Math.min(RULES.boxMax, Math.round(sheepN / RULES.boxPer))));
    const pool = this.boxPlaces().map((q) => ({ q, r: Math.random() })).sort((a, b) => a.r - b.r).map((o) => o.q);
    // 서로 멀리 떨어뜨려 놓고, 자리가 모자라면 간격을 줄임
    for (let gap = 12; gap >= 3 && this.boxes.length < want; gap -= 3)
      for (const [x, y] of pool) {
        if (this.boxes.length >= want) break;
        if (this.boxes.some((b) => Math.hypot(b.x - x, b.y - y) < gap)) continue;
        this.boxAt.set(y * this.map.w + x, this.boxes.length);
        this.boxes.push({ x, y, prog: 0, open: false });
      }
  }

  // 해체할 수 있는(작동 중이고 아무도 안 걸린) 가장 가까운 덫 — 벽·닫힌 문 너머는 안 됨
  private nearTrap(p: Player) {
    let best: (typeof this.traps)[number] | null = null;
    let bd: number = RULES.trapDisarmDist;
    for (const t of this.traps) {
      if (t.by >= 0 || this.t < t.at) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d <= bd && this.lineClear(p.x, p.y, t.x, t.y)) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  private wolfReady(p: Player) {
    return this.phase === "play" && this.t >= p.catchReadyAt && this.t >= p.stunUntil && p.breakBoard < 0;
  }

  // 닿는 거리(문 너머 제외)에서 가장 가까운 네루를 잡음
  private wolfStrike(w: Player) {
    if (!this.wolfReady(w)) return false;
    let best: Player | null = null;
    let bd = 1;
    for (const s of this.players.values()) {
      if (s.role !== "sheep" || s.ghost || s.locker >= 0) continue;
      // 캐릭터 그림이 세로로 길어서 위아래로는 더 멀리까지 닿게(타원) — 가로 catchDist, 세로 catchDistY.
      // 늑대 화면엔 상대가 조금 늦게 보이므로 지금 위치와 최근 몇 틱 위치 중 가장 가까운 걸로 봄
      let d = Infinity;
      for (const [sx, sy] of [[s.x, s.y] as [number, number], ...s.trail]) {
        d = Math.min(d, Math.hypot((sx - w.x) / RULES.catchDist, (sy - w.y) / RULES.catchDistY));
      }
      if (d <= bd && !this.doorBetween(w.x, w.y, s.x, s.y)) {
        bd = d;
        best = s;
      }
    }
    if (!best) return false;
    // 잡는 쪽을 바라봄
    const dx = best.x - w.x, dy = best.y - w.y;
    w.dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy < 0 ? 1 : 3;
    this.wolfSwing(w, true);
    this.catchSheep(w, best);
    return true;
  }

  // 휘두르는 모습(화면에 발톱 자국) — 헛손질이면 때렸을 때와 똑같이 잠깐 멈춤
  private wolfSwing(w: Player, hit: boolean) {
    if (!hit) {
      if (!this.wolfReady(w)) return;
      w.catchReadyAt = w.stunUntil = this.t + RULES.whiffStunSec;
      w.want = null;
    }
    this.events.push({ e: "swing", i: w.idx, d: w.dir, hit });
    // 가까이서 헛손질을 피한 플레이어
    if (!hit)
      for (const s of this.players.values())
        if (s.role === "sheep" && !s.ghost && s.locker < 0 && Math.hypot(s.x - w.x, s.y - w.y) <= RULES.dodgeDist && this.lineClear(w.x, w.y, s.x, s.y)) s.stats.dodge++;
  }

  // 하던 임무를 멈춤 — 진행도는 기억해 둠
  private stopTask(p: Player) {
    p.rescueIdx = -1;
    p.rescueProg = 0;
    p.disarm = null;
    p.disarmProg = 0;
    p.box = -1;
    p.med = -1;
    p.medProg = 0;
    if (p.taskIdx >= 0 && p.taskProg > 0) p.partial.set(p.taskIdx, p.taskProg);
    p.acting = false;
    p.taskIdx = -1;
    p.taskProg = 0;
  }

  private nearTask(p: Player) {
    let best = -1;
    let bd = Infinity;
    this.map.tasks.forEach((tk, i) => {
      if (p.doneTasks.has(i)) return;
      const d = taskReach(tk, p.x, p.y, RULES.taskDist, RULES.taskBoxDist);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  // 스킬 체크 결과(화면이 판정해서 보냄). 실패면 늑대에게 위치가 잠깐 보이고 진행도가 깎임.
  skill(id: string, ok: boolean) {
    const p = this.players.get(id);
    if (!p || p.role !== "sheep" || p.taskIdx < 0) return;
    if (ok) {
      this.questAdd(p, "combo6");
      p.taskProg = Math.min(0.999, p.taskProg + RULES.skillOkBonus);
      return;
    }
    p.taskProg = Math.max(0, p.taskProg - RULES.skillFailLoss);
    this.questReset(p, "combo6");
    this.questReset(p, "clean3");
    if (!p.ghost) p.pingUntil = this.t + RULES.skillFailPingSec;
    this.events.push({ e: "fail", i: p.idx });
  }

  // 사물함 들어가기/나오기(네루) · 사물함 열기(늑대)
  // 질주 — 살아 있는 네루만, 사물함 밖에서, 쿨타임이 지났을 때
  // 이모티콘(소통) — 머리 위 말풍선. 3초에 한 번
  emote(id: string, k: number) {
    const p = this.players.get(id);
    if (!p || !p.role || p.locker >= 0 || !Number.isInteger(k) || k < 0 || k >= RULES.emoteCount) return;
    if (this.phase !== "release" && this.phase !== "play") return;
    if (this.t < (this.emoteAt.get(p) ?? -99) + RULES.emoteCooldownSec) return;
    this.emoteAt.set(p, this.t);
    this.events.push({ e: "emote", i: p.idx, k });
  }

  // d·x·y: 늑대 스킬(갈고리)을 누른 순간 화면에서 바라보던 방향과 내 위치
  sprint(id: string, d?: number, x?: number, y?: number) {
    const p = this.players.get(id);
    if (p?.role === "wolf") {
      if (this.wolfSkill === "trap") return this.placeTrap(p);
      if (this.wolfSkill === "mask") return this.mask ? this.unmask(p) : this.wearMask(p);
      return this.throwHook(p, d, x, y);
    }
    if (p?.ghost) return this.fakeSignal(p);
    if (!p || p.role !== "sheep" || p.ghost || p.locker >= 0 || this.t < p.heldUntil) return;
    if (this.phase !== "release" && this.phase !== "play") return;
    if (this.t < p.sprintReadyAt) return;
    p.sprintUntil = this.t + RULES.sprintSec;
    p.sprintReadyAt = this.t + RULES.sprintCooldown;
    this.events.push({ e: "sprint", i: p.idx });
  }

  // 유령 "가짜 신호" — 질주 키
  private fakeSignal(p: Player) {
    // 마지막 1분엔 못 씀 — 진짜 위치 공개와 똑같은 표시라 "한 명 남았는데 두 개가 찍힌다"로 보였음
    if (this.phase !== "play" || this.timeLeft <= RULES.rageSec || this.t < p.sprintReadyAt || this.t < this.fakeReadyAt) return;
    p.sprintReadyAt = this.t + RULES.fakeCooldown;
    this.fakeReadyAt = this.t + RULES.fakeShared;
    p.pingUntil = this.t + RULES.fakeSec;
    this.events.push({ e: "fake", i: p.idx });
  }

  // 유령 "불 끄기" — 아이템 키
  private lightsOut(p: Player) {
    if (this.phase !== "play" || !p.lights || this.t < this.lightsReadyAt) return;
    p.lights = false;
    this.lightsReadyAt = this.t + RULES.lightsShared;
    this.lightsUntil = this.t + RULES.lightsSec;
    this.events.push({ e: "lights", i: p.idx });
  }

  // 늑대 스킬 "덫 놓기" — 질주 키. 발밑에 덫(모두에게 보임). 까는 1초 동안 제자리
  private placeTrap(w: Player) {
    if (this.phase !== "play" || this.t < w.sprintReadyAt || this.t < w.stunUntil || w.breakBoard >= 0) return;
    // 다 깔려 있으면 가장 오래된 덫 자리를 옮기는 셈 — 사람이 걸려 있는 덫은 안 건드림
    const oldest = this.traps.findIndex((t) => t.by < 0);
    if (this.traps.length >= RULES.trapMax && oldest < 0) return;
    // 문 칸·벽 칸 위엔 못 깖
    const tx = Math.floor(w.x), ty = Math.floor(w.y);
    if (this.solid(tx, ty) || this.boardAt.has(ty * this.map.w + tx)) return;
    if (this.traps.length >= RULES.trapMax) this.traps.splice(oldest, 1);
    w.sprintReadyAt = this.t + RULES.trapCooldown;
    w.stunUntil = this.t + RULES.trapPlaceSec;
    w.want = null;
    this.traps.push({ x: w.x, y: w.y, at: this.t + RULES.trapPlaceSec, by: -1 });
    this.events.push({ e: "trap", i: w.idx, x: Math.round(w.x * 100), y: Math.round(w.y * 100) });
  }

  // 늑대 스킬 "갈고리" — 준비하는 동안 방향·자리가 고정돼서 조준선을 보고 피할 수 있음
  private throwHook(w: Player, d?: number, x?: number, y?: number) {
    if (this.phase !== "play" || this.hook || this.t < w.sprintReadyAt || !this.wolfReady(w)) return;
    this.flushPos(w);
    if (Number.isFinite(x) && Number.isFinite(y)) this.acceptPos(w, x!, y!);
    if (d !== undefined && Number.isInteger(d) && d >= 0 && d <= 3) w.dir = d;
    w.sprintReadyAt = this.t + RULES.hookCooldown;
    w.want = null;
    w.stunUntil = this.t + RULES.hookWindSec + 0.1; // 날아가는 동안엔 틱마다 늘림
    this.hook = { w, dir: w.dir, sx: w.x, sy: w.y, st: "wind", at: this.t, d: 0, v: null, vx: 0, vy: 0, aim: [] };
    this.hook.aim = [...this.players.values()].filter((s) => this.inHookLine(s) && this.lineClear(w.x, w.y, s.x, s.y));
    this.events.push({ e: "hook", i: w.idx, d: w.dir, x: Math.round(w.x * 100), y: Math.round(w.y * 100) });
  }

  // 지금 갈고리 조준선 안에 서 있는지(벽은 안 봄)
  private inHookLine(s: Player) {
    const h = this.hook;
    if (!h || s.role !== "sheep" || s.ghost || s.locker >= 0) return false;
    const dx = DIRX[h.dir], dy = DIRY[h.dir];
    const along = (s.x - h.sx) * dx + (s.y - h.sy) * dy, side = Math.abs((s.x - h.sx) * dy) + Math.abs((s.y - h.sy) * dx);
    return along >= 0.2 && along <= RULES.hookRange && side <= RULES.hookWidth;
  }

  // 갈고리가 지나간 뒤 — 조준선 안에 있다가 옆으로 비킨 사람
  private noteHookDodge() {
    for (const s of this.hook?.aim ?? []) if (this.players.has(s.id) && !s.ghost && s.locker < 0 && s !== this.hook!.v && !this.inHookLine(s)) s.stats.hookDodge++;
  }

  // 소화기를 맞거나 문에 부딪히면 던지다 만 갈고리는 없어짐(끌려오던 사람은 풀려남)
  private cancelHook() {
    const h = this.hook;
    if (!h) return;
    if (h.v) h.v.heldUntil = this.t;
    this.hook = null;
    this.events.push({ e: "hookoff" });
  }

  private tickHook(dt: number) {
    const h = this.hook;
    if (!h) return;
    if (this.phase !== "play") return this.cancelHook();
    const dx = DIRX[h.dir], dy = DIRY[h.dir];
    if (h.st === "wind") {
      if (this.t < h.at + RULES.hookWindSec) return;
      h.st = "fly";
      h.at += RULES.hookWindSec;
      dt = this.t - h.at;
    }
    if (h.st === "fly") {
      h.w.stunUntil = Math.max(h.w.stunUntil, this.t + 0.2);
      const to = Math.min(RULES.hookRange, h.d + RULES.hookSpeed * dt);
      // 0.1칸씩 나아가며 막히는 곳과 걸리는 사람을 봄
      while (h.d < to - 1e-6) {
        const d = Math.min(to, h.d + 0.1);
        const tx = Math.floor(h.sx + dx * d), ty = Math.floor(h.sy + dy * d);
        if (this.solid(tx, ty) || this.blockedAt(tx, ty)) return this.missHook();
        h.d = d;
        let best: Player | null = null, bs: number = RULES.hookWidth;
        for (const s of this.players.values()) {
          if (s.role !== "sheep" || s.ghost || s.locker >= 0) continue;
          const along = (s.x - h.sx) * dx + (s.y - h.sy) * dy, side = Math.abs((s.x - h.sx) * dy) + Math.abs((s.y - h.sy) * dx);
          if (along < 0.2 || along > d + 0.25 || along < d - 0.35 || side > bs) continue;
          best = s;
          bs = side;
        }
        if (!best) continue;
        const v = best;
        h.v = v;
        h.vx = v.x;
        h.vy = v.y;
        h.st = "pull";
        h.at = this.t;
        this.noteHookDodge();
        v.stats.hooked++;
        this.stopTask(v);
        v.want = null;
        v.sprintUntil = v.hurtRunUntil = 0;
        v.heldUntil = this.t + RULES.hookStopSec + RULES.hookPullSec + RULES.hookHoldSec;
        h.w.stunUntil = this.t + RULES.hookStopSec + RULES.hookPullSec;
        this.events.push({ e: "hookhit", v: v.idx, x: Math.round(v.x * 100), y: Math.round(v.y * 100) });
        return;
      }
      if (h.d >= RULES.hookRange - 1e-6) this.missHook();
      return;
    }
    // 끌어오기 — 늑대 바로 앞(1칸)까지. 이미 그보다 가까우면 제자리
    const v = h.v!;
    if (v.ghost || !this.players.has(v.id)) {
      this.hook = null;
      return;
    }
    const u = Math.max(0, Math.min(1, (this.t - h.at - RULES.hookStopSec) / RULES.hookPullSec)), k = u * 0.45 + u * u * 0.55;
    const far = (h.vx - h.sx) * dx + (h.vy - h.sy) * dy, near = Math.min(1, far);
    v.x = h.vx + (h.sx + dx * near - h.vx) * k;
    v.y = h.vy + (h.sy + dy * near - h.vy) * k;
    v.dir = (h.dir + 2) % 4;
    if (u >= 1) {
      this.unstick(v);
      this.hook = null;
    }
  }

  private missHook() {
    const h = this.hook!;
    this.noteHookDodge();
    h.w.stunUntil = this.t + RULES.hookMissSec;
    this.events.push({ e: "hookmiss", d: Math.round(h.d * 100) });
    this.hook = null;
  }

  // 늑대 스킬 "양의 탈" — 살아있는 플레이어 한 명을 무작위로 흉내 냄
  private wearMask(w: Player) {
    if (this.phase !== "play" || this.timeLeft <= RULES.rageSec || this.t < w.sprintReadyAt || !this.wolfReady(w)) return;
    const pool = [...this.players.values()].filter((s) => s.role === "sheep" && !s.ghost);
    if (!pool.length) return;
    const as = pool[Math.floor(Math.random() * pool.length)];
    as.stats.copied++;
    this.mask = { as: as.idx, off: 0 };
    w.stunUntil = this.t + RULES.maskOnSec;
    w.want = null;
    this.events.push({ e: "mask", i: w.idx, as: this.mask.as });
  }

  // 벗기 시작 — 다 벗어야 공격할 수 있고, 그때부터 다시 쓰기 시간을 셈
  private unmask(w: Player) {
    if (!this.mask || this.mask.off) return;
    this.mask.off = this.t + RULES.maskOffSec;
    this.events.push({ e: "unmask", i: w.idx, as: this.mask.as });
  }

  private freeTrapped(s: Player, by: number) {
    const k = this.traps.findIndex((t) => t.by === s.idx);
    if (k >= 0) this.traps.splice(k, 1);
    s.trapUntil = 0;
    this.events.push({ e: "freed", i: s.idx, by });
  }

  locker(id: string) {
    const p = this.players.get(id);
    if (!p || this.phase !== "play" || p.ghost || this.t < p.heldUntil) return;
    if (p.role === "wolf" && this.mask) return this.unmask(p);
    if (p.role === "sheep") {
      if (p.locker >= 0) return this.leaveLocker(p, false);
      if (p.lockerUses >= RULES.lockerUses || this.t < p.lockerReadyAt) return;
      const li = this.nearLocker(p);
      if (li < 0 || this.lockerTaken(li)) return;
      p.locker = li;
      p.lockerSince = this.t;
      this.events.push({ e: "hide", i: p.idx, l: li });
      p.lockerUses++;
      p.lockerNear = false;
      p.stats.hide++;
      this.questAdd(p, "hide2");
      this.questFail(p, "nohide");
      this.stopTask(p);
      const l = this.map.lockers[li];
      p.x = l.x + 0.5;
      p.y = l.y + 0.5;
    } else if (p.role === "wolf" && this.t >= p.catchReadyAt && this.t >= p.stunUntil && p.breakBoard < 0) {
      const li = this.nearLocker(p);
      if (li < 0) return;
      const hidden = [...this.players.values()].find((s) => s.locker === li);
      p.catchReadyAt = this.t + RULES.catchCooldownSec;
      this.events.push({ e: "search", i: p.idx, l: li, found: !!hidden }); // 화면: 여는 소리·흔들림
      if (hidden) {
        this.leaveLocker(hidden, hidden.item === "charm");
        this.catchSheep(p, hidden);
      } else this.events.push({ e: "empty", l: li });
    }
  }

  // forced: 오래 숨어 있어서 튕겨 나옴(화면이 쿵 소리·흔들림으로 보여줌)
  private leaveLocker(p: Player, forced: boolean) {
    const li = p.locker;
    const l = this.map.lockers[li];
    this.events.push({ e: "out", i: p.idx, l: li, forced });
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
  // 연습은 둘 다 참가를 안 눌러도 주인이 자동으로 들어가고, 끝나면 원래대로(참가 안 한 상태로) 돌아감
  // wolfPractice: 주인이 늑대, 제자리에 가만히 서 있는 연습용 양 하나를 세워 둠 — 잡기·사물함 열기 시험용(보상 없음)
  start(practice = false, wolfPractice = false): string | null {
    if (this.phase !== "lobby") return "already";
    if (practice || wolfPractice) {
      practice = true;
      const o = this.players.get(this.ownerId);
      if (!o?.connected) return "not_enough";
      this.autoJoined = !o.joined;
      o.joined = true;
    }
    if (wolfPractice) {
      this.wolfId = this.ownerId;
      DUMMY_IDS.forEach((did, i) => {
        const d = this.join(did, `연습용 양 ${i + 1}`);
        d.look = { ...DUMMY_LOOKS[i % DUMMY_LOOKS.length], skin: -1, oc: 0, hc: 0, ac: 0 };
        d.joined = true;
      });
    }
    // 잠깐 자리 비운 사람(awayJoinSec 안)도 넣음 — 돌아오면 이어서. 그보다 오래 비웠으면 이번 판에서 빼고 명단에서도 정리
    const now = Date.now();
    for (const [id, p] of this.players) if (!p.connected && now - p.awayAt > RULES.awayJoinSec * 1000) this.players.delete(id);
    const joined = [...this.players.values()].filter((p) => p.joined);
    if (practice && !wolfPractice) {
      if (joined.length < 1) return "not_enough";
    } else {
      if (!this.wolfId || !joined.some((p) => p.id === this.wolfId)) return "no_wolf";
      if (joined.length < 2) return "not_enough";
    }
    // 맵은 판마다 무작위
    this.map = this.maps[Math.floor(Math.random() * this.maps.length)];
    // 참가 안 한 사람은 관전자로 남음
    const spawns = [...this.map.sheepSpawns].sort(() => Math.random() - 0.5);
    let si = 0;
    for (const p of this.players.values()) {
      Object.assign(p, {
        role: null, ghost: false, locker: -1, lockerUses: 0, lockerReadyAt: 0, acting: false, taskIdx: -1, taskProg: 0,
        taskCount: 0, caughtAt: null, catchReadyAt: 0, pingUntil: 0, sprintUntil: 0, hurtRunUntil: 0, sprintReadyAt: 0, stunUntil: 0, stunImmuneUntil: 0, breakBoard: -1, breakUntil: 0, item: null, slowUntil: 0, xrayUntil: 0, dx: 0, dy: 0, dir: 3, trapUntil: 0, rescueIdx: -1, rescueProg: 0, disarm: null, disarmProg: 0, med: -1, medProg: 0, heldUntil: 0, box: -1, doorAt: 0, hurt: false,
        quest: null, stats: emptyStats(), lockerNear: false, lightN: 0, lights: false,
      });
      p.doneTasks = new Set();
      p.partial = new Map();
      p.want = null; // 지난 판에서 보낸 위치·시각이 남아 있지 않게
      p.wantAt = -99;
      p.budget = 0;
      p.trail = [];
      if (!p.joined) continue;
      if ((!practice || wolfPractice) && p.id === this.wolfId) {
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
    this.practice = practice;
    // 퀘스트 — 서로 다르게 하나씩(사람이 퀘스트 수보다 많으면 다시 돌아가며)
    const ids = (Object.keys(QUEST_GOALS) as QuestId[]).map((id) => ({ id, r: Math.random() })).sort((a, b) => a.r - b.r);
    let qi = 0;
    for (const p of this.players.values()) if (p.role === "sheep") p.quest = { id: ids[qi++ % ids.length].id, n: 0, st: "on" };
    this.boards = (this.map.boards ?? []).map(() => 0);
    // 문은 판마다 무작위로 doorMax개만
    const order = this.boards.map((_, k) => ({ k, r: Math.random() })).sort((a, b) => a.r - b.r);
    for (const { k } of order.slice(this.doorMax)) this.boards[k] = 3;
    this.doorReadyAt = this.boards.map(() => 0);
    this.charmGiven = false;
    this.hook = null;
    this.mask = null;
    // 늑대 스킬 — 직전 판과 다른 것 중 무작위(연습 판은 덫으로 시작해서 화면에서 바꿔 봄)
    const kinds = SKILLS.filter((k) => k !== this.lastSkill);
    this.wolfSkill = this.nextSkill ?? (practice ? "trap" : kinds[Math.floor(Math.random() * kinds.length)]);
    if (!practice) this.lastSkill = this.wolfSkill;
    this.boardAt.clear();
    (this.map.boards ?? []).forEach((b, k) => b.tiles.forEach(([x, y]) => this.boardAt.set(y * this.map.w + x, k)));
    this.t = 0;
    // 사람 수에 따라 기본 시간을 늘리거나 줄임(연습은 기본 그대로)
    const sheepN = [...this.players.values()].filter((q) => q.role === "sheep").length;
    this.totalSec = this.R.gameSec + (practice ? 0 : Math.max(-RULES.timeSwingSec, Math.min(RULES.timeSwingSec, (sheepN - RULES.basePlayers) * RULES.perPlayerSec)));
    this.timeLeft = this.totalSec;
    this.placeBoxes(sheepN);
    this.ghostCut = 0;
    this.sheepCut = 0;
    {
      // 인원수에 따라 임무 하나당 차감 — 사람이 많으면 임무도 많이 끝나니까 하나당 덜 깎음
      const n = [...this.players.values()].filter((q) => q.role === "sheep").length;
      this.cutPerTask = Math.round(Math.min(RULES.taskCutSec, Math.max(RULES.taskCutMin, RULES.taskCutBudget / Math.max(1, n))) * 10) / 10;
    }
    this.nextReveal = 0;
    this.fakeReadyAt = this.lightsReadyAt = this.lightsUntil = 0;
    this.movedAt.clear();
    this.emoteAt.clear();
    this.traps = [];
    this.result = null;
    this.phase = "release";
    this.phaseUntil = RULES.releaseSec;
    this.events.push({ e: "start" });
    return null;
  }

  setHits(n: number) {
    if (this.phase !== "lobby" || (n !== 1 && n !== 2)) return;
    this.hits = n;
    this.R = n === 2 ? { ...RULES, ...RULES2 } : RULES;
  }

  // 지금 처음 맞으면 부상만 입는 때인지
  guarding() {
    return this.hits === 2 ? this.timeLeft > RULES.rageSec : this.t < RULES.releaseSec + this.guardSec;
  }

  // 대기실로 돌아감(결과 시간이 끝났거나 관리자가 중간에 끝냄). 결과는 다음 판을 시작할 때까지 남겨 둠
  abort() {
    if (this.phase === "lobby") return;
    this.phase = "lobby";
    if (this.autoJoined) {
      this.autoJoined = false;
      const o = this.players.get(this.ownerId);
      if (o) o.joined = false;
    }
    for (const did of DUMMY_IDS) this.players.delete(did);
    for (const [id, p] of this.players) {
      p.role = null;
      if (!p.connected) this.players.delete(id);
    }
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
    for (const p of this.players.values()) {
      p.trail.unshift([p.x, p.y]);
      if (p.trail.length > RULES.catchLagTicks) p.trail.length = RULES.catchLagTicks;
    }
    const rage = this.phase === "play" && this.timeLeft <= RULES.rageSec;
    // 양의 탈 — 마지막 1분엔 저절로 벗겨짐
    if (this.mask) {
      const w = [...this.players.values()].find((p) => p.role === "wolf");
      if (!w) this.mask = null;
      else {
        if (rage) this.unmask(w);
        if (this.mask.off && this.t >= this.mask.off) {
          this.mask = null;
          w.sprintReadyAt = this.t + RULES.maskCooldown;
        }
      }
    }
    // 마지막 1분: 몇 초마다 살아있는 플레이어 위치를 늑대에게 잠깐 보여줌(끝까지 숨기만 하는 걸 막음)
    if (rage && this.t >= this.nextReveal) {
      this.nextReveal = this.t + RULES.rageRevealEvery;
      for (const s of this.players.values()) {
        if (s.role !== "sheep") continue;
        s.pingUntil = s.ghost ? 0 : Math.max(s.pingUntil, this.t + RULES.rageRevealSec); // 1분 직전에 쓴 가짜 신호도 여기서 지움
      }
      this.events.push({ e: "reveal" });
    }
    // 마지막 1분엔 숨어도 소용없음 — 숨는 곳에 들어가 있는 동안 계속 늑대에게 보임(공개 사이사이에 숨어서 버티던 것)
    if (rage) for (const s of this.players.values()) if (s.role === "sheep" && !s.ghost && s.locker >= 0) s.pingUntil = Math.max(s.pingUntil, this.t + 0.3);

    for (const p of this.players.values()) {
      if (!p.role) continue;
      // 덫에 걸린 네루 — 제자리. 시간이 다 되면 혼자 빠져나옴
      if (p.trapUntil > 0) {
        if (this.phase !== "play" || p.ghost || this.t >= p.trapUntil) this.freeTrapped(p, -1);
        else {
          p.want = null;
          p.budget = 0;
          continue;
        }
      }
      // 갈고리에 걸려 끌려가는 중 — 제자리(자리는 tickHook이 옮김)
      if (this.t < p.heldUntil) {
        if (p.ghost) p.heldUntil = 0;
        else {
          p.want = null;
          p.budget = 0;
          continue;
        }
      }
      // 구급상자로 치료 중 — 움직이거나 멀어지면 그만(처음부터 다시, 구급상자는 안 없어짐)
      if (p.med >= 0) {
        const tg = [...this.players.values()].find((q) => q.idx === p.med);
        if (!tg || !tg.hurt || tg.ghost || tg.locker >= 0 || p.ghost || p.locker >= 0 || p.item !== "med" || this.phase !== "play" || !this.guarding() || p.dx !== 0 || p.dy !== 0 || Math.hypot(tg.x - p.x, tg.y - p.y) > RULES.medDist + 0.2) {
          p.med = -1;
          p.medProg = 0;
        } else if ((p.medProg += dt) >= RULES.medSec) {
          tg.hurt = false;
          if (tg !== p) p.stats.heal++;
          p.item = null;
          p.med = -1;
          p.medProg = 0;
          this.questAdd(p, "item1");
          this.events.push({ e: "heal", i: p.idx, to: tg.idx });
        }
      }
      // 다른 플레이어 덫 풀어 주는 중 — 움직이거나 멀어지면 그만
      if (p.rescueIdx >= 0) {
        const tg = [...this.players.values()].find((q) => q.idx === p.rescueIdx);
        const moving0 = p.dx !== 0 || p.dy !== 0;
        if (!tg || tg.trapUntil <= 0 || p.ghost || p.trapUntil > 0 || moving0 || Math.hypot(tg.x - p.x, tg.y - p.y) > RULES.trapRescueDist) {
          p.rescueIdx = -1;
          p.rescueProg = 0;
        } else {
          p.rescueProg += dt;
          if (p.rescueProg >= RULES.trapRescueSec) {
            this.freeTrapped(tg, p.idx);
            p.stats.free++;
            p.rescueIdx = -1;
            p.rescueProg = 0;
          }
        }
      }
      // 덫 해체 중 — 움직이거나 멀어지거나 남이 먼저 걸리면 그만(처음부터 다시)
      if (p.disarm) {
        const tr = p.disarm;
        const k = this.traps.findIndex((q) => q === tr);
        if (k < 0 || this.traps[k].by >= 0 || p.ghost || p.locker >= 0 || p.dx !== 0 || p.dy !== 0 || Math.hypot(tr.x - p.x, tr.y - p.y) > RULES.trapDisarmDist + 0.1) {
          p.disarm = null;
          p.disarmProg = 0;
        } else if ((p.disarmProg += dt) >= RULES.trapDisarmSec) {
          this.traps.splice(k, 1);
          p.disarm = null;
          p.disarmProg = 0;
          this.events.push({ e: "disarm", i: p.idx, x: Math.round(tr.x * 100), y: Math.round(tr.y * 100) });
        }
      }
      // 상자 여는 중 — 움직이거나 멀어지면 멈춤(진행한 만큼은 상자에 남음)
      if (p.box >= 0) {
        const b = this.boxes[p.box];
        if (!b || b.open || p.ghost || p.locker >= 0 || p.trapUntil > 0 || p.taskIdx >= 0 || this.phase !== "play" || p.dx !== 0 || p.dy !== 0 || Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) > RULES.boxDist + 0.1) p.box = -1;
        else if ((b.prog += dt / RULES.boxSec) >= 1) {
          b.open = true;
          p.stats.box++;
          const ev = { e: "box", i: p.idx, k: p.box, it: null as ItemKind | null };
          this.events.push(ev); // "got"보다 먼저 — 화면에서 아이템이 날아온 뒤에 받는 소리를 내려고
          this.giveItem(p);
          ev.it = p.item;
          p.box = -1;
        }
      }
      if (p.locker >= 0) {
        p.want = null;
        if (this.t - p.lockerSince >= RULES.lockerMaxSec) this.leaveLocker(p, true);
        continue;
      }
      if (p.role === "wolf" && this.phase === "release") {
        p.want = null;
        continue;
      }
      // 문에 부딪혔거나 부수는 중이면 제자리
      if (p.role === "wolf" && (this.t < p.stunUntil || p.breakBoard >= 0)) {
        p.want = null;
        p.budget = 0;
        // 부수는 사이 네루가 문을 열었으면 부술 게 없음 — 바로 풀려남
        if (p.breakBoard >= 0 && this.boards[p.breakBoard] !== 1) p.breakBoard = -1;
        else if (p.breakBoard >= 0 && this.t >= p.breakUntil) {
          this.boards[p.breakBoard] = 2;
          this.events.push({ e: "board", k: p.breakBoard, s: 2 });
          p.breakBoard = -1;
        }
        if (this.t < p.stunUntil || p.breakBoard >= 0) continue;
      }
      const sprinting = p.role === "sheep" && !p.ghost && this.t < p.sprintUntil;
      const speed =
        p.role === "wolf"
          ? (rage ? RULES.wolfRageSpeed : this.R.wolfSpeed) * (this.t < p.slowUntil ? RULES.extSlowMul : 1)
          : p.ghost ? RULES.ghostSpeed : RULES.sheepSpeed * (this.t < p.hurtRunUntil ? RULES.hurtMul : sprinting ? RULES.sprintMul : 1);
      const moving = p.dx !== 0 || p.dy !== 0;
      if (moving && p.taskIdx >= 0) this.stopTask(p); // 임무 중에 움직이면 임무가 멈춤(진행도는 기억)
      // 이동 허용량: 속도의 1.3배까지 쌓임(전송이 몰려 와도 받아들이게), 최대 1초어치
      p.budget = Math.min(p.budget + speed * dt * 1.3, speed);
      this.unstick(p);
      const ox = p.x, oy = p.y;
      if (this.t - p.wantAt < 0.5) {
        // 화면이 보낸 위치를 씀 — 너무 멀리 뛰었거나 벽을 지나가면 무시(그 화면은 서버 위치로 되돌아감)
        if (p.want) {
          this.flushPos(p);
        }
      } else if (moving) {
        // 위치를 안 보내는 화면(예전 화면 등) — 서버가 직접 움직임
        this.move(p, p.dx * speed * dt, p.dy * speed * dt);
      }
      // 바라보는 방향 — 실제로 움직인 쪽 기준(벽에 비스듬히 밀며 옆으로 미끄러질 때 등을 보이며 뒷걸음질하던 문제).
      // 거의 안 움직였으면(벽에 막힘) 누르는 쪽
      if (moving) {
        const mx = p.x - ox, my = p.y - oy;
        // 화면이 위치를 보내는 틱 사이엔 안 움직인 걸로 보이니까, 0.3초 안에 움직였으면 그 방향을 유지
        if (Math.hypot(mx, my) > 0.01) {
          this.movedAt.set(p, this.t);
          p.dir = Math.abs(mx) >= Math.abs(my) ? (mx > 0 ? 0 : 2) : my < 0 ? 1 : 3;
        } else if (this.t - (this.movedAt.get(p) ?? -1) > 0.3) {
          p.dir = Math.abs(p.dx) >= Math.abs(p.dy) ? (p.dx > 0 ? 0 : 2) : p.dy < 0 ? 1 : 3;
        }
      }
      if (p.role === "sheep") this.doTask(p, moving, dt);
      if (p.role === "sheep" && !p.ghost && p.trapUntil <= 0 && this.phase === "play") {
        const tr = this.traps.find((t) => t.by < 0 && this.t >= t.at && segDist(t.x, t.y, ox, oy, p.x, p.y) <= RULES.trapRadius);
        if (tr) {
          tr.by = p.idx;
          p.trapUntil = this.t + RULES.trapEscapeSec;
          p.x = tr.x;
          p.y = tr.y;
          p.want = null;
          this.stopTask(p);
          p.rescueIdx = -1;
          p.disarm = null;
          p.disarmProg = 0;
          p.sprintUntil = p.hurtRunUntil = 0;
          p.pingUntil = Math.max(p.pingUntil, this.t + 3); // 늑대에게 위치 알림
          p.stats.trapped++;
          this.events.push({ e: "trapped", i: p.idx });
        }
      }
    }

    this.tickHook(dt);
    if (this.phase === "play") {
      const w0 = [...this.players.values()].find((p) => p.role === "wolf");
      if (w0) {
        const range = rage ? RULES.dangerRangeRage : RULES.dangerRange;
        for (const s of this.players.values()) {
          if (s.role !== "sheep" || s.ghost) continue;
          const d = Math.hypot(w0.x - s.x, w0.y - s.y);
          if (d < range) this.questAdd(s, "near15", dt);
          // 숨은 곳 바로 앞까지 왔다가 그냥 가 버림
          if (s.locker >= 0) {
            if (d <= RULES.blindNear) s.lockerNear = true;
            else if (s.lockerNear && d >= RULES.blindFar) s.stats.blind = true;
          }
        }
      }
      // 잡기는 늑대가 E를 눌러야 함(act → wolfStrike)
      const alive = [...this.players.values()].filter((p) => p.role === "sheep" && !p.ghost);
      if (alive.length === 0 && w0) this.finish("wolf"); // 늑대 없는 연습 판(유령 체험)은 안 끝남
      else if (this.timeLeft <= 0) this.finish("sheep");
    }
  }

  // ── 퀘스트 진행 ── 지금 받은 퀘스트가 그것일 때만 바뀜
  private questAdd(p: Player, id: QuestId, n = 1) {
    const q = p.quest;
    if (!q || q.id !== id || q.st !== "on" || p.ghost) return;
    q.n += n;
    if (q.n < QUEST_GOALS[id] - 1e-6) return;
    q.n = QUEST_GOALS[id];
    q.st = "done";
    this.events.push({ e: "quest", i: p.idx });
  }
  private questReset(p: Player, id: QuestId) {
    if (p.quest?.id === id && p.quest.st === "on") p.quest.n = 0;
  }
  private questFail(p: Player, id?: QuestId) {
    if (p.quest?.st === "on" && (!id || p.quest.id === id)) p.quest.st = "fail";
  }

  private catchSheep(wolf: Player, s: Player) {
    // 부적이 있으면(부상으로 버틸 수 없을 때만) 대신 깨지고 늑대가 튕겨서 잠깐 못 움직임
    const trapped = s.trapUntil > 0; // 덫에 걸린 채로 맞으면 부상 없이 바로 잡힘
    if (s.item === "charm" && (s.hurt || trapped || !this.guarding())) {
      s.stats.charm++;
      s.item = null;
      wolf.stunUntil = this.t + RULES.charmStunSec;
      wolf.want = null;
      wolf.catchReadyAt = this.t + RULES.charmStunSec + RULES.catchCooldownSec;
      this.events.push({ e: "charm", i: s.idx, w: wolf.idx });
      return;
    }
    if (s.trapUntil > 0) {
      const k = this.traps.findIndex((t) => t.by === s.idx);
      if (k >= 0) this.traps.splice(k, 1);
      s.trapUntil = 0;
    }
    if (!s.hurt && !trapped && this.guarding()) {
      s.hurt = true;
      this.stopTask(s);
      s.hurtRunUntil = this.t + RULES.hurtRunSec;
      s.sprintUntil = Math.max(s.sprintUntil, s.hurtRunUntil);
      s.pingUntil = Math.max(s.pingUntil, this.t + RULES.hurtPingSec);
      wolf.stunUntil = this.t + RULES.hurtStunSec;
      wolf.want = null;
      wolf.catchReadyAt = this.t + RULES.hurtStunSec;
      this.events.push({ e: "hurt", i: s.idx, w: wolf.idx });
      return;
    }
    s.item = null;
    s.ghost = true;
    s.caughtAt = this.t;
    s.sprintReadyAt = this.t + 3; // 유령이 되자마자 실수로 가짜 신호를 쓰지 않게
    this.questFail(s);
    this.stopTask(s);
    s.pingUntil = 0;
    wolf.catchReadyAt = this.t + RULES.catchCooldownSec;
    this.events.push({ e: "catch", i: s.idx });
  }

  private doTask(p: Player, moving: boolean, dt: number) {
    if (p.taskIdx < 0) return;
    if (this.phase !== "play" || !p.acting || moving) return this.stopTask(p);
    p.taskProg += dt / (this.R.taskSec * (p.ghost ? RULES.ghostTaskSlow : 1));
    if (p.taskProg >= 1) {
      p.doneTasks.add(p.taskIdx);
      p.taskCount++;
      if (p.ghost) {
        p.stats.ghostTasks++;
        if (!p.lights && ++p.lightN >= RULES.lightsTasks) {
          p.lightN = 0;
          p.lights = true;
        }
      }
      else {
        this.questAdd(p, "task2");
        this.questAdd(p, "clean3");
        if (this.timeLeft <= RULES.rageSec) this.questAdd(p, "last1");
      }
      // 유령 임무는 조금만, 그리고 한 판 합계에 한도
      // 유령 임무는 1인당 차감의 1/4(최대 1초), 판 합계 한도 따로
      const ghostCut = Math.min(RULES.ghostTaskCutSec, Math.round(this.cutPerTask * 2.5) / 10);
      const cut = p.ghost
        ? Math.max(0, Math.min(ghostCut, RULES.ghostCutMaxSec - this.ghostCut))
        : Math.max(0, Math.min(this.cutPerTask, RULES.taskCutMaxSec - this.sheepCut));
      if (p.ghost) this.ghostCut += cut;
      else this.sheepCut += cut;
      this.timeLeft = Math.max(0, this.timeLeft - cut);
      this.events.push({ e: "task", i: p.idx, k: p.taskIdx, cut });
      p.taskIdx = -1;
      p.taskProg = 0;
      p.acting = false;
    }
  }

  // 화면이 보낸 위치들을 온 순서대로 반영
  private flushPos(p: Player) {
    if (!p.want) return;
    for (const m of p.mids) this.acceptPos(p, m.x, m.y);
    this.acceptPos(p, p.want.x, p.want.y);
    p.mids = [];
    p.want = null;
  }

  private acceptPos(p: Player, x: number, y: number) {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < 1e-4) return;
    if (d > p.budget + 0.05) return;
    if (!p.ghost) {
      // 화면은 벽에 걸리면 가로·세로를 따로 미끄러지며 움직임 — 곧은 길이 모서리에 걸려도 ㄱ자로 갈 수 있으면 받아 줌
      // (곧은 길만 보면 벽에 비비다 멈췄을 때 서버가 거절해서 캐릭터가 뒤로 밀려나며 낑김)
      const r = RULES.radius - 0.05;
      const ok =
        this.pathClear(p, p.x, p.y, x, y, r) ||
        (this.pathClear(p, p.x, p.y, x, p.y, r) && this.pathClear(p, x, p.y, x, y, r)) ||
        (this.pathClear(p, p.x, p.y, p.x, y, r) && this.pathClear(p, p.x, y, x, y, r));
      if (!ok) return;
    } else if (x < 0.5 || y < 0.5 || x > this.map.w - 0.5 || y > this.map.h - 0.5) return;
    p.x = x;
    p.y = y;
    p.budget -= d;
  }

  // 가는 길을 0.1칸씩 따라가며 벽에 걸리는지 봄
  private pathClear(p: Player, ax: number, ay: number, bx: number, by: number, r: number) {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(d / 0.1));
    for (let i = 1; i <= steps; i++) {
      const cx = ax + ((bx - ax) * i) / steps;
      const cy = ay + ((by - ay) * i) / steps;
      if (this.hitFor(p, cx, cy, r))
        return false;
    }
    return true;
  }

  // 벽에 막히면 미끄러지듯(축마다 따로) 움직임 — 화면 쪽(web/src/pages/wolf/GameCanvas.tsx makeMover)과 똑같이 맞출 것
  private move(p: Player, mx: number, my: number) {
    if (p.ghost) {
      // 유령은 벽을 통과하지만 지도 밖으로는 못 나감
      p.x = Math.min(this.map.w - 0.5, Math.max(0.5, p.x + mx));
      p.y = Math.min(this.map.h - 0.5, Math.max(0.5, p.y + my));
      return;
    }
    slide(p, mx, my, (x, y) => this.hitFor(p, x, y, RULES.radius));
  }

  private finish(winner: "sheep" | "wolf") {
    this.phase = "end";
    this.mask = null;
    this.phaseUntil = this.t + RULES.endShowSec;
    const paid = winner === "sheep" && !this.practice;
    const sheep = [...this.players.values()].filter((p) => p.role === "sheep");
    const alive = sheep.filter((p) => !p.ghost);
    if (winner === "sheep" && alive.length === 1 && sheep.length >= 3) alive[0].stats.last = true;
    for (const p of alive) if (p.stats.hide === 0) this.questAdd(p, "nohide");
    for (const p of sheep) this.questFail(p); // 아직 못 깬 것
    this.result = {
      at: Date.now(),
      winner,
      map: this.map.id,
      practice: this.practice,
      players: [...this.players.values()]
        .filter((p) => p.role)
        .map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role!,
          survived: p.role === "wolf" || !p.ghost,
          tasks: p.taskCount,
          reward: paid && p.role === "sheep" ? (p.ghost ? RULES.ghostReward : RULES.winReward) + this.R.taskReward * Math.min(this.R.taskRewardMax, p.taskCount - p.stats.ghostTasks) + RULES.ghostTaskReward * Math.min(RULES.ghostTaskRewardMax, p.stats.ghostTasks) : 0,
          quest: p.quest?.st === "done" ? p.quest.id : null,
          bonus: paid && p.quest?.st === "done" ? RULES.questReward : 0,
          stats: p.stats,
        })),
    };
    this.events.push({ e: "end", winner });
  }

  giveItem(p: Player, kind?: ItemKind) {
    if (!kind) {
      const pool = ITEMS.filter((k) => (k !== "charm" || !this.charmGiven) && (k !== "med" || this.hits === 2));
      const total = pool.reduce((a, k) => a + RULES.itemWeights[k], 0);
      let r = Math.random() * total;
      kind = pool.find((k) => (r -= RULES.itemWeights[k]) < 0) ?? pool[0];
    }
    if (kind === "charm") this.charmGiven = true;
    p.item = kind;
    this.events.push({ e: "got", i: p.idx, k: kind });
  }

  // 연습 판에서 주인이 시험해 보려고 아이템을 바로 받음(살아있는 네루일 때만)
  giveTest(id: string, k: string) {
    const p = this.players.get(id);
    if (!this.practice || this.phase !== "play" || !p) return;
    if (p.role === "wolf") {
      // 늑대 연습 — 유령에게 방해받는 느낌 보기(연습용 양이 대신 씀)
      const d = [...this.players.values()].find((q) => q.role === "sheep");
      if (k === "lights") {
        this.lightsUntil = this.t + RULES.lightsSec;
        this.events.push({ e: "lights", i: d?.idx ?? p.idx });
      } else if (k === "fake" && d) {
        d.pingUntil = this.t + RULES.fakeSec;
        this.events.push({ e: "fake", i: d.idx });
      } else if ((SKILLS as readonly string[]).includes(k)) {
        // 늑대 스킬 바꿔 보기 — 깔아 둔 덫·쓰고 있던 탈은 치우고 바로 쓸 수 있게
        this.cancelHook();
        this.mask = null;
        for (const q of this.players.values()) if (q.trapUntil > 0) this.freeTrapped(q, -1);
        this.traps = [];
        this.wolfSkill = k as SkillKind;
        p.sprintReadyAt = this.t;
      }
      return;
    }
    if (p.role !== "sheep") return;
    if (k === "ghost" && !p.ghost && p.locker < 0) {
      // 유령 체험 — 바로 불 끄기까지 써 볼 수 있게
      this.stopTask(p);
      p.item = null;
      p.ghost = p.lights = true;
      p.sprintReadyAt = 0;
      return;
    }
    if (p.ghost) return;
    if ((ITEMS as readonly string[]).includes(k)) this.giveItem(p, k as ItemKind);
    if (k === "med" && this.guarding()) p.hurt = true; // 치료해 볼 수 있게 다친 상태로
  }

  // 아이템 쓰기(F) — 부적은 들고만 있으면 저절로 발동하니까 눌러도 아무 일 없음
  useItem(id: string, dir?: number) {
    const p = this.players.get(id);
    if (p?.role === "sheep" && p.ghost) return this.lightsOut(p);
    if (!p || p.role !== "sheep" || p.ghost || p.locker >= 0 || !p.item || this.phase !== "play") return;
    const k = p.item;
    if (k === "charm") return;
    // 구급상자 — 다 치료해야 없어짐. 내가 다쳤으면 나, 아니면 옆에 있는 다친 사람
    if (k === "med") {
      if (p.med >= 0 || !this.guarding() || p.trapUntil > 0 || this.t < p.heldUntil) return;
      let tg: Player | null = p.hurt ? p : null, bd: number = RULES.medDist;
      if (!tg)
        for (const q of this.players.values()) {
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (q === p || !q.hurt || q.ghost || q.locker >= 0 || d > bd || !this.lineClear(p.x, p.y, q.x, q.y)) continue;
          tg = q;
          bd = d;
        }
      if (!tg) return;
      this.stopTask(p);
      p.med = tg.idx;
      if (tg !== p) p.dir = Math.abs(tg.x - p.x) >= Math.abs(tg.y - p.y) ? (tg.x > p.x ? 0 : 2) : tg.y < p.y ? 1 : 3;
      return;
    }
    if (dir !== undefined && dir >= 0 && dir <= 3) p.dir = dir;
    p.item = null;
    if (k === "ext") {
      // 바라보는 방향으로 부채꼴. 벽·닫힌 문 너머는 안 닿음
      const ang = [0, -Math.PI / 2, Math.PI, Math.PI / 2][p.dir];
      for (const w of this.players.values()) {
        if (w.role !== "wolf") continue;
        const dx = w.x - p.x, dy = w.y - p.y;
        const d = Math.hypot(dx, dy);
        let diff = Math.abs(Math.atan2(dy, dx) - ang);
        if (diff > Math.PI) diff = 2 * Math.PI - diff;
        if (d <= RULES.extRange && (d < 0.6 || diff <= (RULES.extAngle * Math.PI) / 180) && this.lineClear(p.x, p.y, w.x, w.y)) {
          w.slowUntil = this.t + RULES.extSec;
          p.stats.slip++; // 업적 "소화기로 늑대 맞히기"(예전엔 바나나로 넘어뜨리기 — DB 이름은 그대로 씀)
          // 던지던 갈고리는 끊기고, 탈은 벗겨짐
          if (this.hook) {
            this.cancelHook();
            w.stunUntil = 0;
          }
          if (this.mask && !this.mask.off) p.stats.unmask++;
          this.unmask(w);
          if (this.t >= w.stunUntil) {
            w.stunUntil = this.t + RULES.extStunSec;
            w.want = null;
          }
          this.events.push({ e: "exthit", i: w.idx });
        }
      }
    } else if (k === "drink") {
      p.sprintReadyAt = this.t;
    } else if (k === "xray") {
      p.xrayUntil = this.t + RULES.xraySec;
    }
    this.questAdd(p, "item1");
    this.events.push({ e: "item", i: p.idx, k, d: p.dir });
  }

  // 두 점 사이에 벽이나 닫힌 문이 없는지
  private lineClear(ax: number, ay: number, bx: number, by: number) {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1) + 1;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const tx = Math.floor(ax + (bx - ax) * f), ty = Math.floor(ay + (by - ay) * f);
      if (this.solid(tx, ty) || this.doorClosedAt(tx, ty)) return false;
    }
    return true;
  }

  // 화면으로 보내는 상태. 위치는 소수 둘째 자리까지(×100 정수)로 줄여서 보냄.
  // 각 줄: [번호, x, y, 방향, 상태비트, 임무진행(0~100), 든 아이템(0 없음, 1~ ITEMS 순서)]
  //   상태비트: 1 움직이는 중, 2 유령, 4 사물함 안, 8 늑대, 16 위치 드러남(스킬 실패), 32 임무 중, 64 못 움직임(문에 부딪힘·부수는 중·부적에 튕김·갈고리),
  //             128 소화기 맞음(늑대: 앞이 거의 안 보이고 느림)
  //   b: 문 상태(번호 순서대로 한 글자씩, 0 열림 · 1 닫힘 · 2 부서짐)
  //   tr: 덫(아래 참고)
  snapshot() {
    const rows: number[][] = [];
    for (const p of this.players.values()) {
      if (!p.role) continue;
      const flags =
        (p.dx || p.dy ? 1 : 0) | (p.ghost ? 2 : 0) | (p.locker >= 0 ? 4 : 0) | (p.role === "wolf" ? 8 : 0) |
        (this.t < p.pingUntil ? 16 : 0) | (p.taskIdx >= 0 ? 32 : 0) | (this.t < p.stunUntil || p.breakBoard >= 0 || p.trapUntil > 0 || this.t < p.heldUntil ? 64 : 0) | (this.t < p.slowUntil ? 128 : 0) | (p.hurt && !p.ghost && this.guarding() ? 256 : 0) | (p.box >= 0 ? 512 : 0);
      rows.push([p.idx, Math.round(p.x * 100), Math.round(p.y * 100), p.dir, flags, Math.round(p.taskProg * 100), p.item ? ITEMS.indexOf(p.item) + 1 : 0]);
    }
    return { t: "s", ph: this.phase, tl: Math.max(0, Math.round(this.timeLeft * 10) / 10), pu: Math.round((this.phaseUntil - this.t) * 10) / 10, p: rows, b: this.boards.join(""),
      gd: this.phase === "play" && this.guarding() ? (this.hits === 2 ? -1 : Math.ceil(RULES.releaseSec + this.guardSec - this.t)) : 0, // 한 대 버티기: 남은 초(1대 규칙) · -1(2대 규칙) · 0 없음
      lo: this.t < this.lightsUntil ? 1 : undefined, // 불이 꺼져 늑대 시야가 좁은 동안
      // 상자 [칸 x, 칸 y, 상태(0 닫힘 · 1 여는 중 · 2 열림), 진행 0~100, …] 4개씩
      bx: this.boxes.flatMap((b, k) => [b.x, b.y, b.open ? 2 : [...this.players.values()].some((p) => p.box === k) ? 1 : 0, b.open ? 100 : Math.round(b.prog * 100)]),
      // 양의 탈 [흉내 내는 사람 번호, 벗는 중(0/1)] · 치료 [하는 사람, 받는 사람, 진행 0~100, …] 3개씩
      mk: this.mask ? [this.mask.as, this.mask.off ? 1 : 0] : undefined,
      md: [...this.players.values()].flatMap((p) => (p.med >= 0 ? [p.idx, p.med, Math.round((p.medProg / RULES.medSec) * 100)] : [])),
      // 덫 [x, y, 상태(0 까는 중 · 1 작동 · 2 누가 걸림), 풀어 주는(아무도 안 걸렸으면 해체하는) 진행(0~100), 혼자 빠져나오기까지 남은 초×10, 걸린 사람 번호(-1), …] 6개씩
      tr: this.traps.flatMap((t) => {
        const caught = t.by >= 0 ? [...this.players.values()].find((q) => q.idx === t.by) : undefined;
        const helper = caught ? [...this.players.values()].find((q) => q.rescueIdx === caught.idx) : undefined;
        return [Math.round(t.x * 100), Math.round(t.y * 100), caught ? 2 : this.t >= t.at ? 1 : 0,
          caught ? (helper ? Math.round((helper.rescueProg / RULES.trapRescueSec) * 100) : 0) : Math.round((Math.max(0, ...[...this.players.values()].filter((q) => q.disarm === t).map((q) => q.disarmProg)) / RULES.trapDisarmSec) * 100), caught ? Math.max(0, Math.round((caught.trapUntil - this.t) * 10)) : 0, t.by];
      }),
      ev: this.events.splice(0) };
  }

  // 대기실·명단 정보(사람이 들어오고 나갈 때나 외형이 바뀔 때만 보냄)
  roster() {
    return {
      t: "roster",
      ph: this.phase,
      map: this.map.id,
      wolf: this.wolfId,
      practice: this.practice,
      total: this.totalSec,
      hits: this.hits,
      skill: this.wolfSkill, // 이번 판 늑대 스킬(모두에게 공개)
      players: [...this.players.values()].map((p) => ({ i: p.idx, id: p.id, n: p.name, look: p.look, j: p.joined, r: p.role, c: p.connected })),
      result: this.result,
    };
  }

  // 각자 자기 것만 알면 되는 정보(끝낸 임무, 남은 사물함 횟수)
  privateState(id: string) {
    const p = this.players.get(id);
    if (!p) return null;
    return {
      t: "me",
      done: [...p.doneTasks],
      lockers: RULES.lockerUses - p.lockerUses,
      sprintIn: Math.max(0, Math.round((Math.max(p.sprintReadyAt, p.ghost ? this.fakeReadyAt : 0) - this.t) * 10) / 10), // 질주(유령은 가짜 신호) 다시 쓰기까지 남은 초
      // 유령: 불 끄기 [모은 임무 수, 쓸 수 있는지(0/1), 다시 끌 수 있기까지 남은 초]
      li: p.ghost ? [p.lightN, p.lights ? 1 : 0, Math.max(0, Math.ceil(this.lightsReadyAt - this.t))] : undefined,
      gd: p.ghost ? Math.max(0, Math.round((p.doorAt - this.t) * 10) / 10) : undefined, // 유령: 문을 다시 쓰기까지 남은 초
      quest: p.quest && { id: p.quest.id, n: Math.floor(p.quest.n), st: p.quest.st },
      item: p.item, // 들고 있는 아이템
      xrayIn: Math.max(0, Math.round((p.xrayUntil - this.t) * 10) / 10), // 투시 안경 남은 초
    };
  }
}
