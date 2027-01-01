// 늑대와 양떼 — 게임 화면(캔버스). 서버가 보낸 위치를 이어 그리고, 키보드·터치 입력을 서버로 보냄.
// 내 캐릭터는 키를 누르는 즉시 화면에서 먼저 움직이고(예측), 서버 위치와 조금씩 맞춤 — 서버 왕복을 기다리면
// 누르고 0.1~0.2초 뒤에야 움직여서 답답함. 판정(잡기·임무)은 여전히 서버가 함.
// 그리는 순서: 맵 → 임무 지점 빛 → 캐릭터(아래쪽이 앞) → 어둠(내 주변만 밝음) → 이름표·경고 표시.
// 임무 안내·진행 막대·스킬 체크는 캔버스 위에 겹친 HTML(TaskOverlay).
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { DoorClosed, DoorOpen, EyeOff, HandHelping, Hammer, Hand, Ghost, LightbulbOff, Link2, MessageCircle, PackageOpen, Search, Target, VenetianMask, Wrench, Zap } from "lucide-react";
import { EMOTES, F, ITEM_INFO, ITEMS, live, SKILL_INFO, send, wolfState, type GameEvent, type ItemKind, type MapInfo, type Row, type Rules, type SkillKind, type Snap } from "../../lib/wolf";
import { animRect, characterSheet, frameRect, FRAME_H, FRAME_W, TILE, type Assets } from "./sprites";
import { setBgm, setBgmNear } from "./bgm";
import { BREAK_STAGES, breakFxDone, DOOR_V, drawBreakFx, drawBreakH, drawBreakV, drawDoorV, type BreakFx } from "./doorBreak";
import { StuckCard, type Stuck, type StuckIcon } from "./StuckCard";
import { drawAim, drawHook, drawHookBits, drawSpin, hookAt, hookGone, victimAt, type Hook } from "./hookFx";
import { crackFrame, drawShreds, drawWool, maskAt, SPLIT, turnFrame, type Mask } from "./maskFx";
import { drawBandage, drawMedFx, medAt, type Med } from "./medFx";
import { boxKnock, boxOpened, chestY, drawBox, drawBoxFx, newBoxFx, type BoxFx } from "./boxFx";
import { playSfx, setSfxDuck, unlockSfx } from "./sfx";
import { actionOf, getSettings, heartVibrate, keyLabel } from "./settings";
import styles from "./Wolf.module.css";
import heatUrl from "./danger-heat.webp"; // 늑대가 가까울 때 화면 가장자리(scripts/make-wolf-danger.py)
import smokeUrl from "./danger-smoke.webp";
import trapUrl from "./trap.png"; // 덫 도트 그림(scripts/make-wolf-trap.py)

type Props = { assets: Assets; onEvent: (e: GameEvent) => void };

// 시야 반지름(칸)
const VIEW = { sheep: 5, ghost: 9, wolf: 5.2 }; // 시야(칸). 늑대는 서버 규칙(wolfView)이 오면 그 값을 씀
const DANGER_RANGE_RAGE = 18; // 마지막 1분
const DANGER_RANGE = 14; // 늑대가 이 거리(칸) 안이면 심장 소리·붉은 테두리 — 시야(5칸)보다 넉넉히 멀리서부터 알려줌
const TOUCH = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
const SKILL_MS = 1150; // 바늘이 한 바퀴 도는 시간
const SKILL_ZONE = 46; // 성공 구간 크기(도)

type Pos = { idx: number; x: number; y: number; dir: number; flags: number; prog: number };

let lagMs = 0; // 지금 더 늦춰 그리는 정도(ms)
let lagAt = 0;
// 다른 사람은 받은 상태 두 개 사이를 이어 그림(살짝 늦게 그려야 끊김 없이 이어짐)
function interpolate(now: number, tickMs: number, lag = 1.25): { snap: Snap; pos: Map<number, Pos> } | null {
  const s = live.snaps;
  if (s.length === 0) return null;
  // 서버가 보낸 시각이 있으면 그 간격대로 그림 — 한꺼번에 몰려 와도 순간이동처럼 튀지 않게. 요즘 밀리는 만큼(live.late)만 더 늦춤
  const last = s[s.length - 1];
  const timed = last.ts !== undefined;
  if (timed) {
    const dtLag = Math.min(100, Math.max(0, now - lagAt));
    lagAt = now;
    // 늦추는 정도도 천천히 바꿈(갑자기 바꾸면 그 순간 멈칫하거나 빨리 감김)
    lagMs += Math.max(-0.05 * dtLag, Math.min(0.25 * dtLag, live.late - lagMs));
  }
  const tOf = (q: Snap) => (timed && q.ts !== undefined ? q.ts : q.at);
  const rt = timed ? now - live.base - lagMs - tickMs * lag : now - tickMs * lag;
  let a = s[0];
  let b = s[0];
  for (let i = 0; i < s.length - 1; i++) {
    if (tOf(s[i]) <= rt && tOf(s[i + 1]) >= rt) {
      a = s[i];
      b = s[i + 1];
      break;
    }
    if (tOf(s[i + 1]) < rt) a = b = s[i + 1];
  }
  const k = b === a ? 1 : Math.min(1, Math.max(0, (rt - tOf(a)) / Math.max(1, tOf(b) - tOf(a))));
  const prev = new Map<number, Row>(a.p.map((r) => [r[0], r]));
  const pos = new Map<number, Pos>();
  for (const r of b.p) {
    const p0 = prev.get(r[0]) ?? r;
    // 순간이동(사물함 드나들기 등)은 이어 그리지 않음
    const jump = Math.abs(p0[1] - r[1]) + Math.abs(p0[2] - r[2]) > 150;
    const x = (jump ? r[1] : p0[1] + (r[1] - p0[1]) * k) / 100;
    const y = (jump ? r[2] : p0[2] + (r[2] - p0[2]) * k) / 100;
    pos.set(r[0], { idx: r[0], x, y, dir: r[3], flags: r[4], prog: r[5] });
  }
  return { snap: s[s.length - 1], pos };
}

// 내 줄(없으면 undefined) — 소리 크기용
const me0 = (s: Snap, you: number | null) => (you != null ? s.p.find((r) => r[0] === you) : undefined);

// 이동 — 가로·세로를 따로 움직이고, 모서리에 살짝(0.45칸 안) 걸리면 비켜 갈 수 있는 쪽으로 돌려 줌.
// hit(x, y): 그 자리에 섰을 때 벽·가구·닫힌 문에 닿는지. 서버(game-server/src/game.ts)와 화면(web/src/pages/wolf/GameCanvas.tsx)이 똑같아야 함.
function slide(p: { x: number; y: number }, mx: number, my: number, hit: (x: number, y: number) => boolean) {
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
function makeHit(m: { w: number; h: number; solid: string[]; walls?: string[]; rects?: number[][] }) {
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

function makeMover(info: MapInfo) {
  const hit = makeHit(info);
  const mover = (p: { x: number; y: number }, mx: number, my: number, r: number, ghost: boolean, extra?: (x: number, y: number) => boolean) => {
    if (ghost) {
      p.x = Math.min(info.w - 0.5, Math.max(0.5, p.x + mx));
      p.y = Math.min(info.h - 0.5, Math.max(0.5, p.y + my));
      return;
    }
    slide(p, mx, my, (x, y) => hit(x, y, r, extra));
  };
  return Object.assign(mover, { hit });
}

type Hint = { kind: "task" | "locker" | "inLocker" | "open" | "board" | "break" | "stuck" | "rescue" | "disarm" | "box" | "mask"; text: string; stuck?: Stuck } | null;
type SkillResult = "ok" | "fail" | null;

const HOOKED: Stuck = { title: "갈고리에 걸렸어요!", sub: "늑대 쪽으로 끌려가요", icon: "hook", tone: "bad", end: null, dur: 1 };
const FROZEN: Stuck = { title: "잠깐 못 움직여요", sub: "곧 다시 움직일 수 있어요", icon: "door", tone: "wait", end: null, dur: 1 };

export function GameCanvas({ assets, onEvent }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wolfPinRef = useRef<HTMLDivElement>(null); // 화면 밖 늑대 이름표(투시 안경·마지막 1분)
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const keys = useRef(new Set<string>());
  const touchVec = useRef<{ x: number; y: number } | null>(null);
  const sprint = useRef({ until: 0, readyAt: 0, sentAt: 0 });
  const [sprintUi, setSprintUi] = useState<{ left: number; active: boolean; traps?: number; skill?: SkillKind; masked?: boolean; late?: boolean } | null>(null);
  const [roleUi, setRoleUi] = useState<"sheep" | "wolf" | "ghost">("sheep"); // 폰 버튼 이름·색
  const [emoteOpen, setEmoteOpen] = useState(false); // 폰 이모티콘 고르는 판
  const lightsNeed = wolfState().rules?.lightsTasks ?? 2;
  const st0Watch = !!wolfState().watch || !!wolfState().spec; // 방송 관전 화면엔 이모티콘 버튼 없음
  const emoteSentAt = useRef(0);
  const sendEmote = (k: number) => {
    const now = performance.now();
    if (now - emoteSentAt.current < 3000) return; // 서버도 3초에 한 번만 받음
    emoteSentAt.current = now;
    send({ t: "emote", k });
    setEmoteOpen(false);
  };
  const [itemUi, setItemUi] = useState<ItemKind | null>(null);
  const [lightsUi, setLightsUi] = useState<{ n: number; ready: boolean; wait: number } | null>(null); // 유령: 불 끄기
  const xrayUntil = useRef(0); // 투시 안경이 끝나는 시각(performance.now)
  const myPos = useRef<{ x: number; y: number } | null>(null); // 화면 속 내 위치(공격할 때 같이 보냄)
  const myDir = useRef(3); // 내가 바라보는 방향(소화기 뿌리는 쪽)
  const inputVec = useRef({ x: 0, y: 0 }); // 지금 서버에 알린 방향(내 예측 이동에도 씀)
  // 스킬 체크: 시작 시각, 성공 구간 시작 각도
  const skill = useRef<{ start: number; zone: number } | null>(null);
  const nextSkillAt = useRef(0);

  // 겹쳐 그리는 HTML — 바뀔 때만 React 상태를 바꿈(매 프레임 다시 그리지 않게)
  const [hint, setHint] = useState<Hint>(null);
  const hintKey = useRef("");
  const hintKind = useRef<NonNullable<Hint>["kind"] | null>(null); // 지금 안내에 뜬 것 — 행동 키를 누르면 이걸 함
  const actWait = useRef(0); // 스킬 체크나 임무가 막 끝난 뒤 잠깐 — 연타하다가 옆의 문·숨는 곳까지 눌리지 않게
  const ghostDoorSentAt = useRef(0);
  const ghostDoorAt = useRef(0); // 유령: 문을 다시 쓸 수 있는 시각
  const [taskName, setTaskName] = useState<string | null>(null);
  const [skillOn, setSkillOn] = useState<{ zone: number } | null>(null);
  const [skillResult, setSkillResult] = useState<SkillResult>(null);
  const resultTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const needleRef = useRef<SVGGElement>(null);

  // ── 입력 ─────────────────────────────────────────────
  // 방향 입력을 모아서 바뀌었을 때 바로 서버에 보냄(키를 누른 그 순간)
  function pushInput() {
    let x = 0;
    let y = 0;
    const k = keys.current; // 누르고 있는 키(코드)를 동작으로 바꿔서 봄 — 단축키는 설정에서 바꿀 수 있음
    const held = new Set([...k].map(actionOf));
    if (held.has("left")) x -= 1;
    if (held.has("right")) x += 1;
    if (held.has("up")) y -= 1;
    if (held.has("down")) y += 1;
    if (touchVec.current) ({ x, y } = touchVec.current);
    // 조이스틱 미세 떨림으로 너무 자주 안 보내게 0.25 단위로 맞춤
    x = Math.round(x * 4) / 4;
    y = Math.round(y * 4) / 4;
    if (x !== inputVec.current.x || y !== inputVec.current.y) {
      inputVec.current = { x, y };
      send({ t: "in", x, y });
    }
  }

  // 행동 키(기본 Space) 하나로 — 스킬 체크 → (늑대) 잡기·문·숨는 곳 → (플레이어) 화면 안내에 뜬 것
  function pressMain() {
    const now = performance.now();
    if (skill.current) {
      actWait.current = now + 450;
      return pressSkill();
    }
    const st = wolfState();
    const snap = live.snaps[live.snaps.length - 1];
    const row = snap?.p.find((r) => r[0] === st.you);
    if (!snap || !row || now < actWait.current) return;
    if (row[4] & F.wolf) {
      // 닿는 플레이어가 있으면 잡기가 먼저. 없을 때만 숨는 곳 열어보기(열어보기는 헛손질이 아님)
      const r = st.rules;
      const wx = myPos.current?.x ?? row[1] / 100, wy = myPos.current?.y ?? row[2] / 100;
      const reach = snap.p.some((q) => !(q[4] & (F.wolf | F.ghost | F.locker)) && Math.hypot((q[1] / 100 - wx) / (r?.catchDist ?? 1.2), (q[2] / 100 - wy) / (r?.catchDistY ?? 1.3)) <= 1.15);
      return send(!reach && hintKind.current === "open" ? { t: "locker" } : { t: "act", on: true, x: Math.round(wx * 1000) / 1000, y: Math.round(wy * 1000) / 1000 });
    }
    if (row[4] & F.task) return; // 임무 중엔 스킬 체크에만 씀 — 연타하다 임무가 꺼지지 않게(그만두려면 움직이기)
    const k = hintKind.current;
    if (k === "locker" || k === "inLocker") send({ t: "locker" });
    else if (k === "task" || k === "board" || k === "rescue" || k === "disarm" || k === "box") toggleTask();
  }

  // 임무 시작/그만두기 — 지금 임무 중이면 그만두고, 아니면 시작(폰 임무 버튼도 이걸 씀)
  function toggleTask() {
    const st = wolfState();
    const snap = live.snaps[live.snaps.length - 1];
    const row = snap?.p.find((r) => r[0] === st.you);
    const starting = !(row && row[4] & F.task);
    const k = hintKind.current;
    const mp = myPos.current; // 화면 속 내 위치도 같이 — 서버가 아는 위치가 늦어도 바로 시작되게
    send({ t: "act", on: starting, ...(starting && mp ? { x: Math.round(mp.x * 1000) / 1000, y: Math.round(mp.y * 1000) / 1000 } : {}), ...(k === "board" || k === "task" ? { k } : {}) });
    if (starting && k === "board" && row && row[4] & F.ghost) {
      ghostDoorSentAt.current = performance.now();
      ghostDoorAt.current = ghostDoorSentAt.current + (st.rules?.ghostDoorCooldown ?? 20) * 1000;
    }
    if (starting && hintKey.current.startsWith("task")) playSfx("task-start", 0.8);
  }

  function flashResult(r: SkillResult) {
    setSkillResult(r);
    if (resultTimer.current) clearTimeout(resultTimer.current);
    resultTimer.current = setTimeout(() => setSkillResult(null), 700);
  }
  function finishSkill(ok: boolean) {
    skill.current = null;
    setSkillOn(null);
    send({ t: "skill", ok });
    flashResult(ok ? "ok" : "fail");
    playSfx(ok ? "skill-ok" : "skill-fail", ok ? 0.8 : 1);
    nextSkillAt.current = performance.now() + 700 + Math.random() * 900;
  }
  function pressSkill() {
    const s = skill.current;
    if (!s) return;
    const ang = (((performance.now() - s.start) / SKILL_MS) * 360) % 360;
    finishSkill(ang >= s.zone && ang <= s.zone + SKILL_ZONE);
  }

  // 질주 — 화면에서 바로 빨라지고(예측), 서버도 같은 시간만큼 빠르게 받아 줌. 쿨타임은 서버가 알려 주는 값으로 맞춤
  function trySprint() {
    const st = wolfState();
    const r = st.rules;
    if (!r?.sprintSec || st.you == null || (st.phase !== "play" && st.phase !== "release")) return;
    const row = live.snaps[live.snaps.length - 1]?.p.find((x) => x[0] === st.you);
    if (!row || row[4] & F.locker) return;
    const now = performance.now();
    if (now < sprint.current.readyAt) return;
    if (row[4] & F.ghost) {
      // 유령은 같은 키로 "가짜 신호"
      if (st.phase !== "play") return;
      sprint.current = { until: 0, readyAt: now + (r.fakeCooldown ?? 25) * 1000, sentAt: now };
      send({ t: "sprint" });
      return;
    }
    if (row[4] & F.wolf) {
      const last = live.snaps[live.snaps.length - 1];
      if (st.phase !== "play") return;
      if (st.skill === "mask") {
        // 양의 탈 — 쓰고 있으면 벗기. 마지막 1분엔 못 씀
        if (!last?.mk && (row[4] & F.stun || (last?.tl ?? 0) <= r.rageSec)) return;
        sprint.current = { until: 0, readyAt: now + 700, sentAt: now };
        send({ t: "sprint" });
        return;
      }
      if (st.skill === "hook") {
        if (row[4] & F.stun) return;
        const mp = myPos.current;
        sprint.current = { until: now + (r.hookWindSec ?? 0.7) * 1000, readyAt: now + (r.hookCooldown ?? 18) * 1000, sentAt: now };
        send({ t: "sprint", d: myDir.current, ...(mp ? { x: Math.round(mp.x * 1000) / 1000, y: Math.round(mp.y * 1000) / 1000 } : {}) });
        return;
      }
      // 늑대는 같은 키로 "덫 놓기"(판 중에만, 못 움직일 땐 안 됨, 최대 개수까지)
      const trs = live.snaps[live.snaps.length - 1]?.tr ?? [];
      if (st.phase !== "play" || row[4] & F.stun || (trs.length / 6 >= (r.trapMax ?? 3) && trs.every((v, i) => i % 6 !== 2 || v === 2))) return; // 다 깔려 있으면 가장 오래된 게 사라짐(사람이 걸린 덫만 남았으면 못 깖)
      sprint.current = { until: now + (r.trapPlaceSec ?? 1) * 1000, readyAt: now + (r.trapCooldown ?? 15) * 1000, sentAt: now };
      send({ t: "sprint" });
      return;
    }
    sprint.current = { until: now + r.sprintSec * 1000, readyAt: now + (r.sprintCooldown ?? 20) * 1000, sentAt: now };
    send({ t: "sprint" });
    playSfx("sprint", 0.7);
  }

  // 아이템 쓰기 — 서버가 판정하고, 결과(소리·그림)는 서버 알림으로 받음
  function fireItem() {
    const st = wolfState();
    if (st.phase !== "play" || !(st.item || st.lights?.ready)) return;
    send({ t: "item", d: myDir.current });
  }

  useEffect(() => {
    const MOVE = new Set(["up", "down", "left", "right"]);
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      // 설정 창 같은 팝업이 떠 있으면 게임 조작은 쉼
      if (document.querySelector("dialog[open]")) return;
      unlockSfx();
      if (wolfState().spec) return; // 구경 중엔 조작 없음(좌우 키는 사람 바꾸기 — Wolf.tsx SpecBar)
      const a = actionOf(e.code);
      if (!a) {
        // 숫자키 1~8 — 이모티콘
        const m = /^(?:Digit|Numpad)([1-8])$/.exec(e.code);
        if (m && !e.repeat) sendEmote(Number(m[1]) - 1);
        return;
      }
      e.preventDefault();
      // 설정을 닫은 뒤 설정 버튼에 남은 선택을 풂 — 행동 키(Space)가 그 버튼을 다시 누르지 않게
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
      if (MOVE.has(a)) {
        keys.current.add(e.code);
        pushInput();
      } else if (e.repeat) return;
      else if (a === "act") pressMain();
      else if (a === "sprint") trySprint();
      else if (a === "item") fireItem();
    };
    const up = (e: KeyboardEvent) => {
      const had = keys.current.delete(e.code);
      if (had) pushInput();
    };
    const blur = () => {
      keys.current.clear();
      pushInput();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 그리기 ───────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const g = canvas.getContext("2d")!;
    const dark = document.createElement("canvas");
    const dg = dark.getContext("2d")!;
    let raf = 0;
    let cssW = 0;
    let cssH = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      cssW = wrap.clientWidth;
      cssH = wrap.clientHeight;
      canvas.width = dark.width = Math.round(cssW * dpr);
      canvas.height = dark.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const info = assets.info;
    const move = makeMover(info);
    // 칸(y*w+x) → 문 번호
    const boardTile = new Map<number, number>();
    // 문마다 마지막 상태와 바뀐 시각 — 여닫히는 그림을 짧게 움직이려고
    const doorAnim = (info.boards ?? []).map(() => ({ st: "0", at: 0 }));
    (info.boards ?? []).forEach((b, k) => b.tiles.forEach(([x, y]) => boardTile.set(y * info.w + x, k)));
    // 아이템 상자 — 서버가 판마다 자리를 정해 보냄. 상자가 놓인 칸은 막힘(서버와 같게)
    let hook: Hook | null = null; // 날아가는 갈고리
    let mask: Mask | null = null; // 양의 탈
    const meds = new Map<number, Med>(); // 치료 중(하는 사람 번호 → )
    let boxFx: BoxFx[] = [];
    let boxKey = "";
    const boxOn = (x: number, y: number) => boxFx.some((b) => b.x === x && b.y === y);
    const pred = { x: 0, y: 0, dir: 3, init: false };
    // 로컬 테스트 빌드에서만 자동 테스트가 내 예측 위치를 읽을 수 있게
    if (import.meta.env.VITE_WOLF_DEV === "1") (window as unknown as Record<string, unknown>).__wolfPred = pred;
    let last = performance.now();
    const sentPos = { x: 0, y: 0, at: 0 };
    let lightsKey = "";
    let lightsAt = -1e9; // 불이 꺼진 시각
    let lightsK = 0; // 늑대 시야가 좁아진 정도(0 평소 ~ 1 가장 좁음)
    let beatFill = 1; // 다음 박동까지 채워진 정도(1이면 뜀) — 범위에 들어오면 바로 한 번
    let lastBeatAt = 0;
    let wasFrozen = false;
    let myPath: { x: number; y: number; at: number }[] = []; // 화면 속 내가 지나온 길(최근 2초)
    let shakeUntil = 0; // 사물함에서 튕겨 나올 때 화면 흔들림
    // 다른 사람 위치를 부드럽게 따라가게(위치를 초당 10번 받아서 생기는 미세한 끊김을 메움)
    const smoothPos = new Map<number, { x: number; y: number }>();
    let lastDraw = 0;
    let lockerAt = 0; // 내가 사물함에 들어간 시각(남은 초 표시)
    const bursts: { x: number; y: number; at: number }[] = []; // 사물함 문이 열리는 먼지 효과
    let shownProg = 0;

    const setHintOnce = (h: Hint) => {
      const key = h ? h.kind + h.text : "";
      if (key === hintKey.current) return;
      hintKey.current = key;
      hintKind.current = h?.kind ?? null;
      setHint(h);
    };
    const stuckHint = (s: Stuck) => setHintOnce({ kind: "stuck", text: s.title + (s.end ?? ""), stuck: s });
    let shownTask: string | null = null;
    const setTaskOnce = (name: string | null) => {
      if (name === shownTask) return;
      shownTask = name;
      setTaskName(name);
    };

    let lastSprintAt = 0;
    let breakingUntil = 0;
    let breakCard: Stuck | null = null;
    // 못 움직이는 이유(늑대 안내 문구) — 바나나·부적·소화기면 "문에 부딪혔어요" 대신 그 이유를 보여줌
    let stunWhy: Stuck | null = null;
    let stunWhyUntil = 0;
    // 알림판에 보일 시간은 실제 경직 시간(sec), 알림은 서버가 풀어 줄 때까지(조금 넉넉히) 유지
    const stuckBy = (title: string, sub: string, icon: StuckIcon, tone: Stuck["tone"], sec: number) => {
      const at = performance.now();
      stunWhy = { title, sub, icon, tone, end: at + sec * 1000, dur: sec };
      stunWhyUntil = at + sec * 1000 + 600;
    };
    let trapCard: Stuck | null = null;
    let itemKey = "";
    // 소화기 뿌린 자국(바라보는 쪽으로 퍼지는 하얀 연기) — 0.8초
    type Puff = { a: number; v: number; delay: number; size: number; drift: number };
    const sprays: { x: number; y: number; ang: number; at: number; puffs: Puff[] }[] = [];
    // 부드러운 연기 한 덩이(가운데 진하고 가장자리로 흐려지는 흰 원) — 한 번 그려 두고 크기만 바꿔 찍음
    const puffImg = document.createElement("canvas");
    puffImg.width = puffImg.height = 64;
    {
      const pg = puffImg.getContext("2d")!;
      const grd = pg.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, "rgba(255,255,255,1)");
      grd.addColorStop(0.45, "rgba(240,246,252,0.75)");
      grd.addColorStop(0.75, "rgba(225,233,244,0.3)");
      grd.addColorStop(1, "rgba(220,230,240,0)");
      pg.fillStyle = grd;
      pg.fillRect(0, 0, 64, 64);
    }
    // 연기 그늘(회청색) — 흰 연기 아래쪽에 깔아서 밝은 바닥에서도 덩어리가 보이게
    const puffShade = document.createElement("canvas");
    puffShade.width = puffShade.height = 64;
    {
      const pg = puffShade.getContext("2d")!;
      const grd = pg.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, "rgba(96,110,138,0.9)");
      grd.addColorStop(0.55, "rgba(96,110,138,0.4)");
      grd.addColorStop(1, "rgba(96,110,138,0)");
      pg.fillStyle = grd;
      pg.fillRect(0, 0, 64, 64);
    }
    // 늑대가 휘두른 발톱 자국(0.25초)
    const swings: { x: number; y: number; ang: number; at: number; hit: boolean }[] = [];
    // 늑대가 휘두를 때 앞으로 살짝 튀어 나갔다 돌아오는 움직임
    const lunges = new Map<number, { at: number; ang: number }>();
    // 늑대가 문을 부수는 중(문 번호 → 누가·언제부터·마지막으로 내리친 때·내리친 횟수·망가진 단계·밀려나는 쪽) — 모두의 화면에서 보임
    const breaking = new Map<number, { i: number; at: number; until: number; hitAt: number; n: number; stage: number; dir: 1 | -1 }>();
    const breakFx: BreakFx[] = []; // 할퀸 흔적·튀는 유리 조각
    const trapFx = new Map<string, { x: number; y: number; st: number; at: number }>(); // 덫마다 지금 모습과 바뀐 시각(9 = 사라지는 중)
    const lockerFx = new Map<number, number>(); // 늑대가 열어본 숨는 곳 → 시각(흔들림·먼지)
    const emotes = new Map<number, { k: number; at: number }>(); // 머리 위 이모티콘 말풍선(번호 → 종류·시각)
    // 내리칠 때 튀는 유리 가루(픽셀)
    const pingAt = new Map<number, number>(); // 위치 드러남이 시작된 시각(스킬 실패 3초 고리용)
    const glassBits: { x: number; y: number; vx: number; vy: number; at: number }[] = [];
    // 잡힌 사람 연출(잡힌 자리에서 캐릭터 그림으로 직접 그림)
    const catches: { idx: number; x: number; y: number; dir: number; ang: number; at: number }[] = [];
    // 캐릭터 그림을 한 가지 색으로 칠한 사본(번쩍임·영혼용)
    const tintCanvas = document.createElement("canvas");
    tintCanvas.width = FRAME_W;
    tintCanvas.height = FRAME_H;
    const tintCtx = tintCanvas.getContext("2d")!;
    const rimCanvas = document.createElement("canvas"); // 늑대 붉은 테두리
    rimCanvas.width = FRAME_W + 8;
    rimCanvas.height = FRAME_H + 8;
    const rimCtx = rimCanvas.getContext("2d")!;
    const tinted = (sheet: CanvasImageSource, sx: number, sy: number, color: string, w = FRAME_W, h = FRAME_H) => {
      if (tintCanvas.width < w || tintCanvas.height < h) {
        tintCanvas.width = Math.max(tintCanvas.width, w);
        tintCanvas.height = Math.max(tintCanvas.height, h);
      }
      tintCtx.globalCompositeOperation = "source-over";
      tintCtx.clearRect(0, 0, tintCanvas.width, tintCanvas.height);
      tintCtx.drawImage(sheet, sx, sy, w, h, 0, 0, w, h);
      tintCtx.globalCompositeOperation = "source-atop";
      tintCtx.fillStyle = color;
      tintCtx.fillRect(0, 0, w, h);
      return tintCanvas;
    };
    // 한 대 맞은 순간(발톱 자국) · 부상자가 지나간 바닥의 핏자국
    const wounds: { idx: number; x: number; y: number; at: number }[] = [];
    let myWoundAt = -1e9;
    let hurtRunUntil = 0; // 내가 맞고 빨라진 동안
    const bleedUntil = new Map<number, number>(); // 부상자 번호 → 핏자국을 그만 흘리는 시각
    const drips: { x: number; y: number; at: number; s: number }[] = [];
    const dripFrom = new Map<number, { x: number; y: number }>();
    // 부적이 깨질 때 번쩍이는 빛
    const flashes: { x: number; y: number; at: number; color: string }[] = [];
    let sprintKey = "";
    let roleKey = "";
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      const walkDt = Math.min(0.25, (now - last) / 1000); // 걷기는 실제 지난 시간만큼 — 0.05초로 자르면 초당 20프레임이 안 나오는 기기에서 캐릭터까지 느려짐
      last = now;
      pushInput();
      const st = wolfState();
      const rules = st.rules as Rules | null;
      // 질주 쿨타임은 서버가 알려 주는 값으로 맞춤(방금 누른 직후엔 서버가 아직 모를 수 있어 잠깐 기다림)
      if (st.sprintAt !== lastSprintAt) {
        lastSprintAt = st.sprintAt;
        const sp = sprint.current;
        if (now - sp.sentAt > 600) {
          sp.readyAt = st.sprintAt + st.sprintIn * 1000;
          if (st.sprintIn === 0 && sp.until > now) sp.until = 0;
        }
      }
      {
        const row = live.snaps[live.snaps.length - 1]?.p.find((x) => x[0] === st.you);
        if (row) {
          const r = row[4] & F.wolf ? "wolf" : row[4] & F.ghost ? "ghost" : "sheep";
          if (r !== roleKey) {
            roleKey = r;
            setRoleUi(r);
          }
        }
        const can = !!row && (row[4] & F.ghost ? st.phase === "play" && (live.snaps[live.snaps.length - 1]?.tl ?? 0) > (rules?.rageSec ?? 60) : row[4] & F.wolf ? st.phase === "play" && !!rules?.trapCooldown : st.phase === "play" || st.phase === "release") && !!rules?.sprintSec;
        const trapsLeft = row && row[4] & F.wolf ? Math.max(0, (rules?.trapMax ?? 3) - (live.snaps[live.snaps.length - 1]?.tr?.length ?? 0) / 6) : undefined;
        const lastSnap = live.snaps[live.snaps.length - 1];
        const skill = row && row[4] & F.wolf ? st.skill : undefined;
        const masked = skill === "mask" && !!lastSnap?.mk;
        const ui = can ? { left: masked ? 0 : Math.max(0, Math.ceil((sprint.current.readyAt - now) / 1000)), active: now < sprint.current.until, traps: trapsLeft, skill, masked, late: skill === "mask" && (lastSnap?.tl ?? 99) <= (rules?.rageSec ?? 60) } : null;
        const key = ui ? `${ui.left}:${ui.active}:${ui.traps}:${ui.skill}:${ui.masked}:${ui.late}` : "";
        if (key !== sprintKey) {
          sprintKey = key;
          setSprintUi(ui);
        }
      }
      // 유령 문 쿨타임은 서버 값으로 맞춤. 방금 누른 직후엔 서버 답이 올 때까지 기다림
      if (st.sprintAt - ghostDoorSentAt.current > 700) ghostDoorAt.current = st.sprintAt + st.doorIn * 1000;
      if (st.xrayIn > 0) xrayUntil.current = Math.max(xrayUntil.current, st.sprintAt + st.xrayIn * 1000);
      {
        const row = live.snaps[live.snaps.length - 1]?.p.find((x) => x[0] === st.you);
        if (row) {
          const r = row[4] & F.wolf ? "wolf" : row[4] & F.ghost ? "ghost" : "sheep";
          if (r !== roleKey) {
            roleKey = r;
            setRoleUi(r);
          }
        }
        const it = row && !(row[4] & (F.wolf | F.ghost)) && st.phase === "play" ? st.item : null;
        const li = row && row[4] & F.ghost && st.phase === "play" ? st.lights : null;
        const lk = li ? `${li.n}:${li.ready}:${li.wait}` : "";
        if (lk !== lightsKey) {
          if (li?.ready && lightsKey.includes("false")) playSfx("item-get", 0.9);
          lightsKey = lk;
          setLightsUi(li);
        }
        if ((it ?? "") !== itemKey) {
          itemKey = it ?? "";
          setItemUi(it);
        }
      }
      for (const e of live.events.splice(0)) {
        const lastRows = live.snaps[live.snaps.length - 1]?.p;
        const rowOf = (i: number) => lastRows?.find((r) => r[0] === i);
        const myRow = st.you != null ? rowOf(st.you) : undefined;
        const povId = st.watch || st.spec ? st.players.find((p) => p.id === (st.watch ? st.followId : st.spec))?.i : st.you;
        // 상자 소리 — 가까울수록 크고 12칸 넘게 떨어지면 안 들림(늑대가 소리로만 눈치채게)
        const boxVol = (b: BoxFx) => (myRow ? Math.max(0, 1 - Math.hypot(b.x + 0.5 - myRow[1] / 100, b.y + 0.5 - myRow[2] / 100) / 12) ** 1.3 : 0.6);
        const nearVol = (x: number, y: number, range: number) => (myRow ? Math.max(0, 1 - Math.hypot(x - myRow[1] / 100, y - myRow[2] / 100) / range) ** 1.3 : 0.6);
        // 내 위치에서 멀수록 작게(최소 0.2)
        const volAt = (x: number, y: number, base = 1) =>
          myRow ? base * Math.max(0.2, 1 - Math.hypot(x - myRow[1] / 100, y - myRow[2] / 100) / 22) : base * 0.6;
        if (e.e === "lights") {
          lightsAt = now;
          playSfx("lights-out", 0.9);
        } else if (e.e === "fake" && e.i === st.you) playSfx("signal", 0.7);
        // 늑대 — 플레이어가 스킬 체크를 실패하면 그쪽에서 나는 실패 소리(멀수록 작게) + "!" 신호 알림음.
        // 유령의 가짜 신호도 똑같이(소리로 구분되면 안 됨). 유령이 임무하다 실패한 건 신호가 안 뜨니 소리도 없음
        if ((e.e === "fail" || e.e === "fake") && myRow && myRow[4] & F.wolf) {
          const r = rowOf(e.i);
          if (r && (e.e === "fake" || !(r[4] & F.ghost))) {
            playSfx("skill-fail", volAt(r[1] / 100, r[2] / 100, 0.8));
            playSfx("signal", 0.85);
          }
        }
        // 아이템 받는 소리는 상자에서 튀어나온 아이템이 내게 들어올 때(열린 뒤 1.3초) 맞춰서
        if (e.e === "got" && e.i === st.you) {
          if (!boxFx.some((b) => b.by === e.i && now - b.openAt < 200)) playSfx("item-get", 0.9);
        }
        if (e.e === "box") {
          const b = boxFx[e.k];
          if (b) {
            boxOpened(b, now, e.i, ITEM_INFO[e.it]?.icon ?? null);
            playSfx("box-open", boxVol(b));
          }
        }
        else if (e.e === "swing") {
          const r = rowOf(e.i);
          if (r) {
            const ang = [0, -Math.PI / 2, Math.PI, Math.PI / 2][e.d] ?? 0;
            swings.push({ x: r[1] / 100, y: r[2] / 100, ang, at: now, hit: e.hit });
            lunges.set(e.i, { at: now, ang });
            if (!e.hit) playSfx("swing", volAt(r[1] / 100, r[2] / 100, 0.8));
            if (!e.hit && e.i === povId) {
              stuckBy("헛손질!", "잠깐 못 움직여요", "miss", "wait", rules?.whiffStunSec ?? 1.5);
            }
          }
        } else if (e.e === "catch") {
          // 잡힌 자리에서 붉게 번쩍 — 잡힌 사람과 늑대 화면은 흔들림
          const r = rowOf(e.i);
          const wr = lastRows?.find((x) => x[4] & F.wolf);
          if (r) {
            const ang = wr ? Math.atan2(r[2] - wr[2], r[1] - wr[1]) : 0;
            // 맞는 사람은 늑대 쪽을 바라봄
            const fa = ang + Math.PI;
            const faceDir = Math.abs(Math.cos(fa)) > 0.5 ? (Math.cos(fa) > 0 ? 0 : 2) : Math.sin(fa) < 0 ? 1 : 3;
            catches.push({ idx: e.i, x: r[1] / 100, y: r[2] / 100, dir: wr ? faceDir : r[3], ang, at: now });
          }
          if (r) playSfx("caught", e.i === st.you ? 1 : volAt(r[1] / 100, r[2] / 100, 0.9));
          if (e.i === st.you || (wr && wr[0] === st.you)) shakeUntil = now + 420;
        }
        else if (e.e === "hurt") {
          const r = rowOf(e.i);
          if (r) {
            wounds.push({ idx: e.i, x: r[1] / 100, y: r[2] / 100, at: now });
            playSfx("wound", e.i === st.you ? 1 : volAt(r[1] / 100, r[2] / 100, 0.8));
          }
          if (e.i === povId) myWoundAt = now;
          if (e.i === povId || e.w === povId) shakeUntil = now + 380;
          bleedUntil.set(e.i, now + (rules?.bleedSec ?? 12) * 1000);
          if (e.i === st.you) sprint.current.until = hurtRunUntil = now + (rules?.hurtRunSec ?? 2) * 1000; // 서버도 같은 시간 동안 빨라짐
          if (e.w === povId) {
            stuckBy("한 대 맞혔어요!", "숨 고르는 중이에요", "hit", "wait", rules?.hurtStunSec ?? 1.5);
          }
        }
        else if (e.e === "item") {
          const r = rowOf(e.i);
          if (r) {
            const x = r[1] / 100, y = r[2] / 100;
            if (e.k === "ext") {
              const spread = ((rules?.extAngle ?? 40) * Math.PI) / 180;
              const range = rules?.extRange ?? 3.2;
              const puffs: Puff[] = [];
              for (let j = 0; j < 46; j++) {
                const f = (Math.random() + Math.random() - 1) * 0.95; // 가운데로 몰리게
                // 벽·닫힌 문에 닿으면 거기서 멈춤(벽 너머로 안 번지게)
                const pa = (e.d === undefined ? 0 : [0, -Math.PI / 2, Math.PI, Math.PI / 2][e.d] ?? 0) + f * spread;
                let v = range * (0.35 + 0.65 * Math.random()) * (1 - Math.abs(f) * 0.25);
                for (let dd = 0.2; dd < v; dd += 0.15) {
                  const qx = Math.floor(x + Math.cos(pa) * dd), qy = Math.floor(y - 0.2 + Math.sin(pa) * dd);
                  const bk = boardTile.get(qy * info.w + qx);
                  if (info.solid[qy]?.[qx] !== "." || (bk !== undefined && (live.snaps[live.snaps.length - 1]?.b ?? "")[bk] === "1")) {
                    v = Math.max(0.15, dd - 0.25);
                    break;
                  }
                }
                puffs.push({ a: f * spread, v, delay: Math.random() * 0.28, size: 0.35 + Math.random() * 0.45, drift: Math.random() });
              }
              sprays.push({ x, y, ang: [0, -Math.PI / 2, Math.PI, Math.PI / 2][e.d] ?? 0, at: now, puffs });
              playSfx("spray", volAt(x, y));
            } else if (e.i === st.you) playSfx("item-use", 0.8);
          }
          if (e.i === st.you && e.k === "xray") xrayUntil.current = now + (rules?.xraySec ?? 5) * 1000;
          if (e.i === st.you && e.k === "drink") sprint.current.readyAt = now;
        } else if (e.e === "exthit" && e.i === povId) {
          shakeUntil = now + 400;
          stuckBy("소화기를 맞았어요!", "앞이 안 보여요", "ext", "bad", rules?.extStunSec ?? 1);
        } else if (e.e === "hook") {
          hook = { w: e.i, dir: e.d, sx: e.x / 100, sy: e.y / 100, t0: now, r: { wind: rules?.hookWindSec ?? 0.7, speed: rules?.hookSpeed ?? 17, range: rules?.hookRange ?? 5.5, stop: rules?.hookStopSec ?? 0.13, pull: rules?.hookPullSec ?? 0.36 }, hit: null, miss: null, heard: 0 };
          playSfx("hook-spin", nearVol(hook.sx, hook.sy, 14));
          if (e.i === povId) {
            stuckBy("갈고리 던지는 중", "던진 방향은 못 바꿔요", "hook", "wait", hook.r.wind + hook.r.range / hook.r.speed);
          }
        } else if (e.e === "hookhit") {
          if (hook) {
            hook.hit = { at: now, v: e.v, x: e.x / 100, y: e.y / 100 };
            hook.miss = null;
          }
          playSfx("hook-hit", nearVol(e.x / 100, e.y / 100, 16));
          if (e.v === povId || (hook && hook.w === povId)) shakeUntil = now + 260;
        } else if (e.e === "hookmiss") {
          if (hook) {
            hook.miss = { at: now, len: e.d / 100 };
            if (hook.w === povId) {
              shakeUntil = now + 120;
              stuckBy("빗나갔어요!", "갈고리를 거두는 중이에요", "hook", "wait", rules?.hookMissSec ?? 1);
            }
          }
        } else if (e.e === "hookoff") {
          hook = null;
        } else if (e.e === "mask") {
          const r = rowOf(e.i);
          mask = { w: e.i, as: e.as, on: now, off: Infinity, shook: false };
          if (r) playSfx("mask-on", nearVol(r[1] / 100, r[2] / 100, 9)); // 가까이서만 들림
          if (e.i === povId) {
            stuckBy("탈 쓰는 중", "곧 다른 사람 모습이 돼요", "mask", "wait", rules?.maskOnSec ?? 0.6);
          }
        } else if (e.e === "unmask") {
          const r = rowOf(e.i);
          if (!mask || mask.w !== e.i) mask = { w: e.i, as: e.as, on: -1e9, off: now, shook: false };
          mask.off = now;
          if (r) playSfx("mask-off", nearVol(r[1] / 100, r[2] / 100, 16));
        } else if (e.e === "heal") {
          const m = meds.get(e.i) ?? { by: e.i, to: e.to, t0: 0, dur: rules?.medSec ?? 4, done: false };
          meds.set(e.i, { ...m, t0: now - m.dur * 1000, done: true });
          const r = rowOf(e.to);
          if (r) playSfx("heal", nearVol(r[1] / 100, r[2] / 100, 12));
        } else if (e.e === "trap") {
          playSfx("trap-set", volAt(e.x / 100, e.y / 100));
          if (e.i === povId) {
            stuckBy("덫 까는 중", "다 깔 때까지 못 움직여요", "trap", "wait", rules?.trapPlaceSec ?? 1);
          }
        } else if (e.e === "search") {
          const l = info.lockers[e.l];
          lockerFx.set(e.l, now);
          if (l) playSfx("locker-search", volAt(l.x + 0.5, l.y + 0.5, 1));
        } else if (e.e === "trapped") {
          const r = rowOf(e.i);
          playSfx("trap-snap", r ? volAt(r[1] / 100, r[2] / 100, 1) : 0.9);
          if (e.i === st.you) shakeUntil = now + 450;
        } else if (e.e === "freed") {
          const r = rowOf(e.i);
          if (r) flashes.push({ x: r[1] / 100, y: r[2] / 100 - 0.5, at: now, color: "62,230,168" });
        } else if (e.e === "disarm") {
          flashes.push({ x: e.x / 100, y: e.y / 100 - 0.2, at: now, color: "62,230,168" });
          playSfx("item-use", volAt(e.x / 100, e.y / 100, 0.8));
        } else if (e.e === "emote") {
          emotes.set(e.i, { k: e.k, at: now });
        } else if (e.e === "charm") {
          const r = rowOf(e.i);
          if (r) flashes.push({ x: r[1] / 100, y: r[2] / 100 - 0.5, at: now, color: "160,220,255" });
          playSfx("charm", r ? volAt(r[1] / 100, r[2] / 100) : 0.8);
          if (e.w === st.you || e.i === st.you) shakeUntil = now + 450;
          if (e.w === povId) {
            stuckBy("부적에 튕겨났어요!", "상대가 부적을 갖고 있었어요", "charm", "bad", rules?.charmStunSec ?? 1.5);
          }
        }
        if (e.e === "hide" && e.i === st.you) {
          playSfx("locker-in", 0.9);
          lockerAt = now;
        } else if (e.e === "out") {
          const l = assets.info.lockers[e.l];
          if (l) bursts.push({ x: l.x + 0.5, y: l.y + 0.9, at: now });
          if (e.i === st.you) {
            playSfx(e.forced ? "locker-out" : "locker-in", e.forced ? 1 : 0.7);
            if (e.forced) shakeUntil = now + 380;
          }
        } else if (e.e === "board") {
          // 문 소리는 가까울수록 크게(멀면 작게라도 들림 — 어디서 문이 닫혔는지 알 수 있게)
          const b = assets.info.boards?.[e.k];
          const lastP = live.snaps[live.snaps.length - 1]?.p.find((r) => r[0] === st.you);
          let vol = 0.9;
          if (b && lastP) {
            const d = Math.hypot(b.tiles[0][0] + 0.5 - lastP[1] / 100, b.tiles[0][1] + 0.5 - lastP[2] / 100);
            vol = Math.max(0.2, 1 - d / 22);
          }
          playSfx(e.s === 1 ? "board-drop" : e.s === 0 ? "door-open" : "board-break", e.s === 0 ? vol * 0.7 : vol);
          if (b && e.s === 2) {
            // 남은 유리가 한꺼번에 터짐
            const [[bx0, by0], [, by1]] = b.tiles;
            if (by0 === by1) breakFx.push({ kind: "fall", at: now, k: e.k, x: bx0 * TILE, y: (by0 + 1) * TILE - TILE * 2, stage: BREAK_STAGES + 1 });
            else breakFx.push({ kind: "spray", at: now, x: (bx0 + 0.5) * TILE, y: ((by0 + by1) / 2 + 0.5) * TILE, dir: breaking.get(e.k)?.dir ?? 1, seed: e.k * 9 + 77, n: 46, big: true });
          }
          if (e.s !== 1) breaking.delete(e.k);
          if (b && e.s === 2) bursts.push({ x: (b.tiles[0][0] + b.tiles[1][0]) / 2 + 0.5, y: (b.tiles[0][1] + b.tiles[1][1]) / 2 + 0.9, at: now });
        } else if (e.e === "stun") {
          for (const [k, br] of breaking) if (br.i === e.i) breaking.delete(k);
          if (e.i === st.you) {
            shakeUntil = now + 500;
            breakingUntil = 0;
            stuckBy("문에 부딪혔어요!", "잠깐 못 움직여요", "door", "bad", rules?.boardStunSec ?? 2);
          }
        } else if (e.e === "breaking") {
          if (e.i === st.you) {
            breakingUntil = now + (rules?.boardBreakSec ?? 2.5) * 1000;
            breakCard = { title: "문 부수는 중", sub: "다 부술 때까지 못 움직여요", icon: "hammer", tone: "wait", end: breakingUntil, dur: rules?.boardBreakSec ?? 2.5 };
          }
          breaking.set(e.k, { i: e.i, at: now, until: now + (rules?.boardBreakSec ?? 2.5) * 1000, hitAt: 0, n: 0, stage: 0, dir: 1 });
        }
        onEventRef.current(e);
      }
      const tickMs = 1000 / (rules?.tickHz ?? 15);
      // 방송용 관전 화면은 주인 화면과 차이가 덜 나게 덜 늦춰서 그림
      const frame = interpolate(now, tickMs, st.watch ? 1 : 1.25);
      const t = now / 1000;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = "#05060c";
      g.fillRect(0, 0, canvas.width, canvas.height);
      if (!frame) return;
      const { snap, pos } = frame;
      const sdt = lastDraw ? Math.min(0.1, (now - lastDraw) / 1000) : 0;
      lastDraw = now;
      const viewId = st.watch ? st.followId : st.spec; // 내가 아니라 따라가는 사람(방송 관전 화면은 주인, 구경은 고른 플레이어)
      const followIdx = viewId ? st.players.find((p) => p.id === viewId)?.i : undefined;
      for (const [i, p] of pos) {
        const o = smoothPos.get(i);
        if (!o || Math.abs(o.x - p.x) + Math.abs(o.y - p.y) > 1.5) {
          smoothPos.set(i, { x: p.x, y: p.y });
          continue;
        }
        // 관전 화면이 따라가는 주인 캐릭터는 덜 늦게(문에 밀리거나 서버가 위치를 고칠 때 툭툭 튀지 않을 만큼만 부드럽게)
        const k = Math.min(1, sdt * (i === followIdx ? 22 : 14));
        o.x += (p.x - o.x) * k;
        o.y += (p.y - o.y) * k;
        p.x = o.x;
        p.y = o.y;
      }
      // 늑대 스킬·치료 — 서버 상태와 맞춤(소식을 놓쳤거나 다시 접속했을 때도 맞게)
      if (hook && (hookGone(hook, now) || snap.ph !== "play")) hook = null;
      if (hook && !hook.heard && hookAt(hook, now).ph === "fly") {
        hook.heard = 1;
        const hx = me0(snap, st.you);
        playSfx("hook-throw", hx ? Math.max(0, 1 - Math.hypot(hook.sx - hx[1] / 100, hook.sy - hx[2] / 100) / 16) ** 1.3 : 0.6);
      }
      {
        const w = snap.p.find((r) => r[4] & F.wolf);
        if (snap.mk && w && !mask) mask = { w: w[0], as: snap.mk[0], on: -1e9, off: snap.mk[1] ? now : Infinity, shook: false };
        else if (mask && !snap.mk && (mask.off === Infinity ? now - mask.on > 1500 : now - mask.off > 1600)) mask = null;
        const md = snap.md ?? [], live0 = new Set<number>();
        for (let i = 0; i + 2 < md.length; i += 3) {
          live0.add(md[i]);
          const dur = rules?.medSec ?? 4, m = meds.get(md[i]);
          if (!m || m.done || m.to !== md[i + 1]) {
            meds.set(md[i], { by: md[i], to: md[i + 1], t0: now - (md[i + 2] / 100) * dur * 1000, dur, done: false });
            const r = snap.p.find((q) => q[0] === md[i + 1]), hx = me0(snap, st.you);
            if (r && md[i + 2] < 20) playSfx("bandage", hx ? Math.max(0, 1 - Math.hypot(r[1] - hx[1], r[2] - hx[2]) / 900) : 0.5);
          }
        }
        for (const [k, m] of meds) if (m.done ? medAt(m, now).ph === "no" : !live0.has(k)) meds.delete(k);
      }
      // 갈고리에 걸려 끌려오는 사람 — 서버 위치(초당 15번) 대신 사슬과 똑같은 식으로 매끄럽게
      const hooked = hook ? victimAt(hook, now) : null;
      const hookedIdx = hooked ? hook!.hit!.v : -1;
      const hs = hook ? hookAt(hook, now) : null;
      {
        const q = pos.get(hookedIdx);
        if (hooked && q) {
          q.x = hooked.x;
          q.y = hooked.y;
          q.dir = (hook!.dir + 2) % 4;
          smoothPos.set(hookedIdx, { x: q.x, y: q.y });
        }
      }
      const rage = snap.ph === "play" && snap.tl <= (rules?.rageSec ?? 60);

      // 내 캐릭터 — 서버가 보낸 최신 위치를 기준으로, 화면에선 입력대로 먼저 움직임
      const meRow = st.you != null ? snap.p.find((r) => r[0] === st.you) : undefined;
      // 안내용 줄 — 방송 관전 화면이면 따라가는 주인의 줄(위치 예측은 하지 않고 서버 위치 그대로 씀)
      const povIdx = followIdx ?? st.you ?? undefined;
      const povRow = povIdx != null ? snap.p.find((r) => r[0] === povIdx) : undefined;
      let me: Pos | undefined;
      if (meRow) {
        const sx = meRow[1] / 100;
        const sy = meRow[2] / 100;
        const flags = meRow[4];
        const wolf = (flags & F.wolf) !== 0;
        const ghost = (flags & F.ghost) !== 0;
        const frozen = (flags & F.locker) !== 0 || (flags & F.stun) !== 0 || (wolf && snap.ph === "release");
        const iv = inputVec.current;
        let mx = iv.x;
        let my = iv.y;
        const len = Math.hypot(mx, my);
        if (len > 1) {
          mx /= len;
          my /= len;
        }
        const movingIn = !frozen && (mx !== 0 || my !== 0);
        // 사물함 안·풀려나기 전엔 서버 위치 그대로. 거기서 막 풀려난 순간에도 서버 위치로 바로 옮김
        // (사물함 칸 안에 남아 있으면 벽에 끼어서 못 움직이고 천천히 밀려나 보였음)
        if (!pred.init || frozen || wasFrozen || !rules) {
          pred.x = sx;
          pred.y = sy;
          pred.init = true;
          sentPos.x = sx;
          sentPos.y = sy;
          myPath = [];
        } else {
          if (movingIn) {
            const sprinting = !wolf && !ghost && now < sprint.current.until;
            const slow = wolf && flags & F.ext ? (rules.extSlowMul ?? 1) : 1;
            const speed = wolf ? (rage ? rules.wolfRageSpeed : rules.wolfSpeed) * slow : ghost ? rules.ghostSpeed : rules.sheepSpeed * (now < hurtRunUntil ? (rules.hurtMul ?? rules.sprintMul ?? 1) : sprinting ? (rules.sprintMul ?? 1) : 1);
            // 닫힌 문 칸은 유령 빼고 다 막힘(서버와 같게)
            const bx = pred.x, by = pred.y;
            const shut = ghost ? undefined : (x: number, y: number) => boxOn(x, y) || boardTile.get(y * info.w + x) !== undefined && (snap.b ?? "")[boardTile.get(y * info.w + x)!] === "1";
            // 벽을 뚫지 않게 0.05초씩 나눠서
            for (let left = walkDt; left > 1e-4; left -= 0.05) move(pred, mx * speed * Math.min(left, 0.05), my * speed * Math.min(left, 0.05), rules.radius, ghost, shut);
            // 바라보는 방향은 실제로 움직인 쪽(벽에 비스듬히 밀며 미끄러질 때 뒷걸음질 안 하게) — 막혀서 못 움직이면 누르는 쪽
            const vx = pred.x - bx, vy = pred.y - by;
            const [fx, fy] = Math.hypot(vx, vy) > 0.0005 ? [vx, vy] : [mx, my];
            pred.dir = Math.abs(fx) >= Math.abs(fy) ? (fx > 0 ? 0 : 2) : fy < 0 ? 1 : 3;
            myDir.current = pred.dir;
          }
          // 서버 위치와 차이 맞추기 — 많이 어긋나면 바로. 서버 쪽도 멈춘 뒤에만 부드럽게 맞춤
          // (서버가 보낸 위치는 왕복 시간만큼 늦어서, 움직이는 동안 맞추면 뒤로 끌려가 보임)
          const err = Math.hypot(sx - pred.x, sy - pred.y);
          const serverMoving = (flags & F.moving) !== 0;
          // 문이 닫히면서 서버가 나를 문 밖으로 밀어냈는데 화면 속 나는 아직 닫힌 문 칸에 겹쳐 있으면
          // 벽에 낀 것처럼 못 움직임 → 바로 서버 위치로 옮김
          const r0 = rules.radius;
          const inDoor =
            !ghost &&
            [
              [pred.x - r0, pred.y - r0], [pred.x + r0, pred.y - r0], [pred.x - r0, pred.y + r0], [pred.x + r0, pred.y + r0],
            ].some(([qx, qy]) => {
              const bk = boardTile.get(Math.floor(qy) * info.w + Math.floor(qx));
              return bk !== undefined && (snap.b ?? "")[bk] === "1";
            });
          // 벽·가구에 겹쳐 있으면(숨는 곳에서 나올 때 등) 서버가 빼 준 자리로
          const jammed = !ghost && move.hit(pred.x, pred.y, r0 - 0.06, boxOn);
          // 서버 위치는 통신 시간만큼 늦게 오니까, 내가 방금 지나온 길 위에 있으면 정상 — 뒤로 끌어당기지 않음.
          // (예전엔 거리만 봐서, 통신이 느린 사람은 질주하면 정상적으로 달려도 뒤로 끌려가 멈칫했음)
          // 지나온 길에 없거나(서버가 거절·밀어냄) 0.8초 넘게 뒤처져 있으면 진짜 어긋난 것
          myPath.push({ x: pred.x, y: pred.y, at: now });
          while (myPath.length && now - myPath[0].at > 2000) myPath.shift();
          let age = -1;
          for (let q = myPath.length - 1; q >= 0 && age < 0; q--) if (Math.hypot(myPath[q].x - sx, myPath[q].y - sy) < 0.4) age = now - myPath[q].at;
          const lost = err > 0.4 && (age < 0 || age > 800);
          if ((lost && err > 2.2) || inDoor || jammed) {
            pred.x = sx;
            pred.y = sy;
            myPath = [];
          } else {
            // 마지막 위치를 보낸 지 얼마 안 됐으면 서버가 아직 모름 → 기다림
            const settled = now - sentPos.at > 300;
            const k = movingIn || serverMoving || !settled ? (lost ? Math.min(1, dt * 10) : 0) : Math.min(1, dt * 6);
            pred.x += (sx - pred.x) * k;
            pred.y += (sy - pred.y) * k;
          }
        }
        // 화면에서 먼저 움직인 위치를 서버에 알림(움직이는 동안 초당 10번 — 무료 사용량 한도 때문에 줄임, 방송하는 주인은 관전 화면 딜레이 때문에 초당 20번, 멈출 땐 바로) — 서버는 속도·벽만 검사하고 받아들임
        if (!frozen && Math.abs(pred.x - sentPos.x) + Math.abs(pred.y - sentPos.y) > 0.002 && now - sentPos.at >= (movingIn && !st.admin ? 100 : 50)) {
          sentPos.x = pred.x;
          sentPos.y = pred.y;
          sentPos.at = now;
          send({ t: "pos", x: Math.round(pred.x * 1000) / 1000, y: Math.round(pred.y * 1000) / 1000 });
        }
        wasFrozen = frozen;
        myPos.current = { x: pred.x, y: pred.y };
        if (hooked && meRow[0] === hookedIdx) {
          pred.x = hooked.x;
          pred.y = hooked.y;
        }
        me = {
          idx: meRow[0],
          x: pred.x,
          y: pred.y,
          dir: movingIn ? pred.dir : meRow[3],
          flags: movingIn ? flags | F.moving : flags & ~F.moving,
          prog: meRow[5],
        };
        pos.set(me.idx, me);
      }

      // 방송용 관전 화면은 주인 캐릭터 시점으로(주인이 판에 없으면 맵 전체)
      const mine = st.you != null && !st.spec;
      if (!me && viewId) {
        const fi = st.players.find((p) => p.id === viewId && p.r)?.i;
        if (fi != null) me = pos.get(fi);
      }
      const watch = !me;
      const iAmWolf = !!me && (me.flags & F.wolf) !== 0;
      const iAmGhost = !!me && (me.flags & F.ghost) !== 0;
      const byIdx = new Map(st.players.map((p) => [p.i, p]));
      // 방송 관전 화면(OBS 1920×1080)에선 이름표·표시를 크게
      const udpr = dpr * (st.watch ? 1.7 : 1);
      const done = new Set(st.done);

      // 카메라 — 내 캐릭터 중심. 관전이면 맵 전체가 보이게
      let zoom: number;
      let cx: number;
      let cy: number;
      if (watch) {
        zoom = Math.min(cssW / (info.w * TILE), cssH / (info.h * TILE));
        cx = info.w / 2;
        cy = info.h / 2;
      } else {
        zoom = Math.max(cssW / (20 * TILE), cssH / (13 * TILE));
        // 폰 가로(높이가 낮음) — 너무 확대돼 보여서 조금 더 넓게
        if (TOUCH && cssW > cssH && cssH < 520) zoom = Math.max(cssW / (26 * TILE), cssH / (12 * TILE));
        // 세로로 긴 화면(폰 세로)에선 시야 지름(+여유 1칸)이 가로로 다 들어오게 축소 — 높이에 맞추면 양옆 시야가 잘림
        const viewR = iAmWolf ? VIEW.wolf : iAmGhost ? VIEW.ghost : VIEW.sheep;
        if (cssH > cssW) zoom = Math.min(zoom, cssW / ((Math.min(viewR, 6) * 2 + 1) * TILE));
        cx = me!.x;
        cy = me!.y;
      }
      const s = zoom * dpr;
      const shake = now < shakeUntil ? ((shakeUntil - now) / 380) * 7 * dpr : 0;
      const ox = canvas.width / 2 - cx * TILE * s + (Math.random() - 0.5) * shake * 2;
      const oy = canvas.height / 2 - cy * TILE * s + (Math.random() - 0.5) * shake * 2;
      const toScreen = (x: number, y: number) => [ox + x * TILE * s, oy + y * TILE * s] as const;
      g.imageSmoothingEnabled = false;
      g.setTransform(s, 0, 0, s, ox, oy);
      g.drawImage(assets.map, 0, 0);

      // 가까운 임무·사물함
      let nearTask = -1;
      let nearLocker = -1;
      let nearBoard = -1;
      if (me && rules && snap.ph === "play") {
        // 서버 game.ts taskReach와 같은 판정(앞 칸 한 점, 또는 물건이 막는 칸 네모 옆)
        let bd = Infinity;
        const boxDist = rules.taskBoxDist ?? 0;
        info.tasks.forEach((tk, i) => {
          if (done.has(i)) return;
          const pd = Math.hypot(tk.x + 0.5 - me!.x, tk.y + 0.5 - me!.y);
          let d = pd <= rules.taskDist ? pd : Infinity;
          if (tk.box && boxDist > 0) {
            const [x0, y0, x1, y1] = tk.box;
            const qd = Math.hypot(Math.max(x0 - me!.x, 0, me!.x - x1), Math.max(y0 - me!.y, 0, me!.y - y1));
            if (qd <= boxDist) d = Math.min(d, qd);
          }
          if (d < bd) {
            bd = d;
            nearTask = i;
          }
        });
        // 문 — 네루는 열린 문·닫힌 문 둘 다(여닫기), 늑대는 닫힌 문(부수기)
        const want = (me.flags & F.wolf) !== 0 ? "1" : (me.flags & F.ghost) === 0 || now >= ghostDoorAt.current ? "01" : "";
        let bb = rules.boardDist ?? 0;
        (info.boards ?? []).forEach((b, k) => {
          if (!want || !want.includes((snap.b ?? "")[k] ?? "0")) return;
          const cx = (b.tiles[0][0] + b.tiles[1][0]) / 2 + 0.5;
          const cy = (b.tiles[0][1] + b.tiles[1][1]) / 2 + 0.5;
          const d = Math.hypot(cx - me!.x, cy - me!.y);
          if (d <= bb) {
            bb = d;
            nearBoard = k;
          }
        });
        let bl = rules.lockerDist;
        info.lockers.forEach((l, i) => {
          const d = Math.hypot(l.x + 0.5 - me!.x, l.y + 0.5 - me!.y);
          if (d <= bl) {
            bl = d;
            nearLocker = i;
          }
        });
      }

      // 앞뒤 순서대로 그리기 — 캐릭터(발 위치), 벽 앞면·가구(바닥 기준선), 임무 물건 빛을 한 줄로 세워서 아래쪽이 앞에 오게.
      // 벽·가구 뒤로 들어간 캐릭터는 가려지고, 끝에 반투명으로 한 번 더 그려서 비쳐 보이게 함.
      const myTaskNow = !!me && (me.flags & F.task) !== 0;
      type Item = { key: number; draw: () => void };
      const items: Item[] = [];
      const viewL = -ox / s / TILE - 3;
      const viewR = (canvas.width - ox) / s / TILE + 3;
      const viewT = -oy / s / TILE - 3;
      const viewB = (canvas.height - oy) / s / TILE + 4;
      // 화면 안이면서 내 시야 근처인지(칸) — 어둠에 완전히 가려질 것까지 빛 번짐으로 그리느라 느려지지 않게
      const sight = watch ? Infinity : (iAmGhost ? VIEW.ghost : Math.max(VIEW.sheep, rules?.wolfView ?? VIEW.wolf)) + 2;
      const seen = (x0: number, y0: number, x1: number, y1: number) =>
        x1 >= viewL && x0 <= viewR && y1 >= viewT && y0 <= viewB && (!me || Math.hypot(Math.max(x0 - me.x, 0, me.x - x1), Math.max(y0 - me.y, 0, me.y - y1)) <= sight);
      for (const f of info.front ?? []) {
        if (!seen(f.x / TILE, f.y / TILE, (f.x + f.w) / TILE, Math.max(f.base, (f.y + f.h) / TILE))) continue;
        items.push({ key: f.base, draw: () => g.drawImage(assets.front, f.x, f.y, f.w, f.h, f.x, f.y, f.w, f.h) });
      }
      // 문 — 유리 미닫이문. 가로 출입구는 문 두 짝이 양쪽 벽으로 밀려 들어가고(시트 0 닫힘 → 7 열림),
      // 세로 출입구는 위에서 문 옆면(얇은 문틀)만 보이고 열리면 위쪽 벽 속으로 들어감. 여닫힐 때 0.25초 동안 움직임.
      // 네루가 가까우면 초록 빛, 늑대가 닫힌 문에 가까우면 붉은 빛. 깨진 문은 문틀만 남음(열린 모습, 흐리게)
      // 문 부수는 중 — 0.42초마다 늑대가 문 쪽으로 내리침(휘두르기 동작 + 문 흔들림 + 쿵 소리)
      for (const [k, br] of breaking) {
        if (now > br.until + 200) {
          breaking.delete(k);
          continue;
        }
        if (now - br.hitAt < 420) continue;
        br.hitAt = now;
        br.n += 1;
        // 부수는 시간이 바뀌어도 마지막 내리치기에 다 망가지게(2초면 5번 → 1·2·4·5·6단계)
        const total = Math.floor((br.until - br.at - 1) / 420);
        const prev = br.stage;
        br.stage = Math.min(BREAK_STAGES, 1 + Math.round(((br.n - 1) / Math.max(1, total)) * (BREAK_STAGES - 1)));
        const b = info.boards?.[k];
        const wp = pos.get(br.i);
        if (!b || !wp) continue;
        const bx = (b.tiles[0][0] + b.tiles[1][0]) / 2 + 0.5;
        const by = (b.tiles[0][1] + b.tiles[1][1]) / 2 + 0.5;
        lunges.set(br.i, { at: now, ang: Math.atan2(by - wp.y, bx - wp.x) });
        if (br.n === 1) br.dir = wp.x > bx ? -1 : 1; // 늑대 반대편으로 밀려남
        if (b.tiles[0][1] === b.tiles[1][1]) {
          for (let s = prev + 1; s <= br.stage; s++) breakFx.push({ kind: "fall", at: now, k, x: b.tiles[0][0] * TILE, y: (b.tiles[0][1] + 1) * TILE - TILE * 2, stage: s });
        } else {
          const y = Math.min(b.tiles[0][1], b.tiles[1][1]) * TILE + [24, 24, 43, 43, 33, 33][br.stage - 1];
          breakFx.push({ kind: "spray", at: now, x: bx * TILE, y, dir: br.dir, seed: k * 50 + br.n * 7, n: 4 + br.stage * 2, big: false });
          breakFx.push({ kind: "claw", at: now, x: bx * TILE, y, dir: br.dir, tilt: br.n % 2 ? 1 : -1 });
        }
        for (let j = 0; j < 6; j++) {
          const ang = Math.atan2(wp.y - by, wp.x - bx) + (Math.random() - 0.5) * 2.2;
          const sp = 40 + Math.random() * 60;
          glassBits.push({ x: bx * TILE, y: by * TILE - 14, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 50, at: now });
        }
        const d = me ? Math.hypot(bx - me.x, by - me.y) : 6;
        playSfx("board-drop", Math.max(0.15, 0.55 - d / 30));
      }
      if (info.boards && (assets.doorH || assets.doorV)) {
        info.boards.forEach((b, k) => {
          const st0 = (snap.b ?? "")[k] ?? "0";
          if (st0 === "3") return; // 이번 판엔 문이 없는 통로
          const an = doorAnim[k];
          if (an.st !== st0) {
            an.at = an.st === "2" || st0 === "2" ? 0 : now;
            an.st = st0;
          }
          const p = an.at ? Math.min(1, (now - an.at) / 250) : 1;
          // 0 닫힘 ~ 1 활짝 열림
          const open = st0 === "1" ? 1 - p : st0 === "0" ? p : 1;
          const [[x0, y0], [, y1]] = b.tiles;
          if (!seen(x0 - 1, Math.min(y0, y1) - 2, x0 + 3, Math.max(y0, y1) + 2)) return;
          const horiz = y0 === y1;
          const near = k === nearBoard;
          if (!horiz) {
            // 세로 출입구 문틀(위·아래 기둥)과 바닥 레일 — 바닥에 붙은 거라 그 칸을 지나는 캐릭터보다 먼저(아래에) 그림
            items.push({
              key: Math.min(y0, y1) - 0.5,
              draw: () => {
                const top = Math.min(y0, y1) * TILE;
                const bot = (Math.max(y0, y1) + 1) * TILE;
                const cx = x0 * TILE + TILE / 2;
                g.save();
                if (st0 === "2") {
                  g.shadowColor = "rgba(255,60,72,1)";
                  g.shadowBlur = (8 + 4 * Math.sin(now / 320)) * dpr;
                }
                g.fillStyle = "rgb(70,70,94)";
                g.fillRect(cx - 11, top - 3, 22, 5);
                g.fillRect(cx - 11, bot - 2, 22, 5);
                g.fillStyle = "rgba(70,70,94,0.55)";
                g.fillRect(cx - 1, top, 2, bot - top);
                g.restore();
              },
            });
          }
          items.push({
            key: Math.max(y0, y1) + 1,
            draw: () => {
              g.save();
              const br = breaking.get(k);
              // 내리칠 때마다 문이 잠깐 흔들림
              if (br && now - br.hitAt < 150) g.translate(Math.sin(now / 14) * 2.2, 0);
              if (st0 === "2") {
                // 깨진 문 — 붉은 테두리 빛(천천히 깜빡)으로 열린 문과 구분
                g.globalAlpha = 0.9;
                g.shadowColor = "rgba(255,60,72,1)";
                g.shadowBlur = (near ? 16 : 8 + 4 * Math.sin(now / 320)) * dpr;
              } else if (near && me) {
                g.shadowColor = iAmWolf ? "rgba(255,110,120,1)" : "rgba(110,255,200,1)";
                g.shadowBlur = 14 * dpr;
              }
              if (horiz && assets.doorH) {
                const frame = Math.round(open * 7);
                g.drawImage(assets.doorH, frame * TILE * 2, 0, TILE * 2, TILE * 2, x0 * TILE, (y0 + 1) * TILE - TILE * 2, TILE * 2, TILE * 2);
              } else if (!horiz) {
                // 세로 출입구 유리판 — 닫히면 위쪽 벽에서 내려와 틈을 채움(문틀·레일은 바닥 쪽에 따로 그림)
                const top = Math.min(y0, y1) * TILE;
                const bot = (Math.max(y0, y1) + 1) * TILE;
                const cx = x0 * TILE + TILE / 2;
                const h = (bot - top) * (1 - open);
                if (br && br.stage && st0 === "1") drawBreakV(g, k, br.stage, cx, top, br.dir, now - br.hitAt);
                else if (h > 0.5) drawDoorV(g, cx, top, h);
              }
              if (horiz && br && br.stage && st0 === "1") drawBreakH(g, k, br.stage, x0 * TILE, (y0 + 1) * TILE - TILE * 2, now - br.hitAt);
              g.restore();
              // 깨진 문 — 문틀에 남은 유리 조각 + 바닥에 흩어진 파편(열린 문과 한눈에 구분되게)
              if (st0 === "2") {
                g.save();
                g.shadowColor = "rgba(255,60,72,0.9)";
                g.shadowBlur = (6 + 3 * Math.sin(now / 320)) * dpr;
                if (horiz) {
                  const foot = (y0 + 1) * TILE;
                  drawRemnant(g, x0 * TILE + 4, foot - 58, 50, 1, k);
                  drawRemnant(g, x0 * TILE + TILE * 2 - 5, foot - 58, 50, -1, k + 7);
                } else {
                  // 세로 문 — 위·아래 문틀에 얇은 유리 이빨이 안쪽(통로 쪽)으로 삐죽
                  const top = Math.min(y0, y1) * TILE;
                  const bot = (Math.max(y0, y1) + 1) * TILE;
                  const cx = x0 * TILE + TILE / 2;
                  g.save();
                  g.translate(cx + DOOR_V / 2, top + 2);
                  g.rotate(Math.PI / 2);
                  drawRemnant(g, 0, 0, DOOR_V, 1, k);
                  g.restore();
                  g.save();
                  g.translate(cx - DOOR_V / 2, bot - 2);
                  g.rotate(-Math.PI / 2);
                  drawRemnant(g, 0, 0, DOOR_V, 1, k + 7);
                  g.restore();
                }
                g.restore();
              }
            },
          });
          const hurt = st0 === "1" && !horiz ? (breaking.get(k)?.stage ?? 0) : 0;
          if (st0 === "2" || hurt > 1) {
            // 바닥 파편은 바닥에 붙은 거라 캐릭터보다 먼저 그림
            items.push({
              key: Math.min(y0, y1) - 0.4,
              draw: () => {
                if (horiz) drawShards(g, x0 * TILE - 10, (y0 + 1) * TILE - 12, TILE * 2 + 20, 40, k, 24);
                else drawShards(g, x0 * TILE - 16, Math.min(y0, y1) * TILE + 2, TILE + 32, (Math.abs(y1 - y0) + 1) * TILE - 4, k, hurt ? (hurt - 1) * 3 : 20);
              },
            });
          }
        });
      }
      for (let j = breakFx.length - 1; j >= 0; j--) {
        const f = breakFx[j];
        if (breakFxDone(f, now)) breakFx.splice(j, 1);
        else items.push({ key: 998, draw: () => drawBreakFx(g, f, now) });
      }
      // 내리칠 때 튀는 유리 가루 — 0.45초 동안 포물선으로 떨어짐
      for (let j = glassBits.length - 1; j >= 0; j--) {
        const gb = glassBits[j];
        const t = (now - gb.at) / 1000;
        if (t > 0.45) {
          glassBits.splice(j, 1);
          continue;
        }
        items.push({
          key: 999,
          draw: () => {
            const px = Math.round(gb.x + gb.vx * t);
            const py = Math.round(gb.y + gb.vy * t + 260 * t * t);
            g.globalAlpha = 1 - t / 0.45;
            g.fillStyle = "rgb(60,86,120)";
            g.fillRect(px - 1, py - 1, 3, 3);
            g.fillStyle = j % 2 ? "rgb(214,240,255)" : "rgb(160,212,240)";
            g.fillRect(px - 1, py - 1, 2, 2);
            g.globalAlpha = 1;
          },
        });
      }
      // 아이템 상자
      const bxArr = snap.bx ?? [];
      {
        let key = "";
        for (let i = 0; i + 3 < bxArr.length; i += 4) key += `${bxArr[i]},${bxArr[i + 1]};`;
        if (key !== boxKey) {
          boxKey = key;
          boxFx = [];
          for (let i = 0; i + 3 < bxArr.length; i += 4) boxFx.push(newBoxFx(bxArr[i], bxArr[i + 1], bxArr[i + 2] === 2));
        }
        boxFx.forEach((b, k) => {
          const st2 = bxArr[k * 4 + 2];
          // 열렸다는 소식을 놓쳤으면(다시 접속 등) 열린 모습으로만
          if (st2 === 2 && b.openAt === -1 && !live.events.some((e) => e.e === "box" && e.k === k)) b.openAt = -Infinity;
          const prog = st2 === 1 ? bxArr[k * 4 + 3] / 100 : -1;
          if (prog >= 0 && boxKnock(b, now, prog)) {
            const d = me ? Math.hypot(b.x + 0.5 - me.x, b.y + 0.5 - me.y) : 5;
            if (d < 12) playSfx("box-knock", Math.max(0, 1 - d / 12) ** 1.3 * (0.75 + 0.25 * prog));
          }
          const img = assets.box;
          if (img) items.push({ key: b.y + 0.8, draw: () => drawBox(g, img, b, now, prog) });
          // 떠 있던 아이템이 들어오는 순간
          if (b.by === st.you && b.openAt > 0 && b.icon && now - b.openAt >= 1330) {
            b.by = -2;
            playSfx("item-get", 0.9);
          }
        });
      }
      // 덫 — 모두에게 보임(어둠 속이면 시야 안에서만). 걸린 사람 번호·남은 시간·풀어 주는 진행
      const trArr = snap.tr ?? [];
      const trapKeys = new Set<string>();
      const disarming: { x: number; y: number; prog: number }[] = []; // 누가 해체 중인 덫
      const trappedSet = new Map<number, { left: number; prog: number; x: number; y: number }>();
      for (let i = 0; i + 5 < trArr.length; i += 6) {
        const tx = trArr[i] / 100, ty = trArr[i + 1] / 100, tst = trArr[i + 2], tprog = trArr[i + 3] / 100, tleft = trArr[i + 4] / 10, tby = trArr[i + 5];
        if (tst === 2 && tby >= 0) trappedSet.set(tby, { left: tleft, prog: tprog, x: tx, y: ty });
        if (tst === 1 && tprog > 0) disarming.push({ x: tx, y: ty, prog: tprog });
        const tk = `${trArr[i]},${trArr[i + 1]}`;
        trapKeys.add(tk);
        let fx = trapFx.get(tk);
        if (!fx || fx.st !== tst) {
          // 처음 보는 덫이 이미 작동 중이면(다시 접속) 움직임 없이 바로 그 모습
          fx = { x: tx, y: ty, st: tst, at: !fx && tst !== 0 ? -1e9 : now };
          trapFx.set(tk, fx);
        }
        const age = now - fx.at;
        // 까는 중: 닫힌 턱을 천천히 벌림 → 작동: 가끔 톱니를 훑는 반짝임 → 걸림: 순식간에 닫힘
        const place = age / ((rules?.trapPlaceSec ?? 1) * 1000);
        const glint = Math.floor((now + tx * 700) % 2800 / 75);
        const f = tst === 0 ? (place < 0.3 ? 6 : place < 0.5 ? 5 : place < 0.75 ? 4 : 0) : tst === 1 ? (glint < 3 ? glint + 1 : 0) : age < 45 ? 4 : age < 90 ? 5 : 6;
        const rattle = tst === 2 ? (age < 240 ? Math.sin(age / 14) * 2 * (1 - age / 240) : struggle(now, tby)) : 0;
        const X = tx * TILE + rattle, Y = ty * TILE + 4;
        items.push({
          key: ty - (tst === 2 ? 0.01 : 0.3),
          draw: () => {
            g.save();
            if (tst === 1) {
              g.shadowColor = `rgba(255,50,70,${0.55 + 0.35 * Math.sin(t * 2.6)})`;
              g.shadowBlur = 9 * dpr;
            }
            drawTrap(g, X, Y, f, 0);
            g.restore();
          },
        });
        items.push({
          key: ty + 0.01,
          draw: () => {
            drawTrap(g, X, Y, f, 1);
            if (tst === 2 && age < 300) drawSparks(g, tx * TILE, Y - 6, age / 300);
          },
        });
      }
      // 늑대가 지금 발밑에 덫을 까는 중인지(까는 동안 쭈그려 앉는 동작)
      const placing = (x: number, y: number) => [...trapFx.values()].some((q) => q.st === 0 && Math.hypot(q.x - x, q.y - y) < 0.5);
      // 없어진 덫(풀려남·잡힘) — 턱이 벌어지며 사라짐
      for (const [k2, fx] of trapFx) {
        if (trapKeys.has(k2)) continue;
        if (fx.st !== 9) {
          fx.st = 9;
          fx.at = now;
        }
        const k = (now - fx.at) / 420;
        if (k >= 1) {
          trapFx.delete(k2);
          continue;
        }
        items.push({
          key: fx.y - 0.3,
          draw: () => {
            g.save();
            g.globalAlpha = k < 0.4 ? 1 : 1 - (k - 0.4) / 0.6;
            const f = k < 0.12 ? 5 : k < 0.24 ? 4 : 0;
            drawTrap(g, fx.x * TILE, fx.y * TILE + 4, f, 0);
            drawTrap(g, fx.x * TILE, fx.y * TILE + 4, f, 1);
            g.restore();
          },
        });
      }
      // 임무 물건 — 물건 테두리가 금빛으로 은은하게 숨 쉬듯 빛남(가까이 가면 더 밝게)
      if (!iAmWolf) {
        info.tasks.forEach((tk, i) => {
          const o = tk.obj;
          if (!o || (!watch && done.has(i)) || !seen(o.x / TILE, o.y / TILE, (o.x + o.w) / TILE, (o.y + o.h) / TILE)) return;
          const near = i === nearTask;
          items.push({
            key: (o.y + o.h) / TILE + 0.001,
            draw: () => {
              const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.3);
              g.save();
              g.shadowColor = near ? "rgba(255,232,160,1)" : `rgba(255,200,100,${0.55 + 0.4 * pulse})`;
              g.shadowBlur = (near ? 20 : 9 + 9 * pulse) * dpr;
              g.drawImage(assets.objects, o.sx, 0, o.w, o.h, o.x, o.y, o.w, o.h);
              if (near) g.drawImage(assets.objects, o.sx, 0, o.w, o.h, o.x, o.y, o.w, o.h);
              g.shadowBlur = 0;
              g.globalCompositeOperation = "lighter";
              g.globalAlpha = near ? (myTaskNow ? 0.18 + 0.12 * pulse : 0.32) : 0.08 + 0.12 * pulse;
              g.drawImage(assets.objects, o.sx, 0, o.w, o.h, o.x, o.y, o.w, o.h);
              g.restore();
            },
          });
        });
      }
      // 부상자가 흘린 자국 — 맞은 뒤 bleedSec 동안만, 걸을 때마다 바닥에 남고 4초에 걸쳐 옅어짐
      {
        for (const [i, p] of pos) {
          if (!(p.flags & F.hurt) || p.flags & F.locker || now >= (bleedUntil.get(i) ?? 0)) continue;
          const o = dripFrom.get(i);
          if (o && Math.hypot(o.x - p.x, o.y - p.y) < 0.3) continue;
          dripFrom.set(i, { x: p.x, y: p.y });
          if (o && Math.random() < 0.62) drips.push({ x: p.x + (Math.random() - 0.5) * 0.35, y: p.y + (Math.random() - 0.5) * 0.32, at: now, s: Math.floor(Math.random() * 1000) });
        }
        for (let i = drips.length - 1; i >= 0; i--) {
          const d = drips[i];
          const k = (now - d.at) / 4000;
          if (k >= 1) drips.splice(i, 1);
          else drawDrip(g, d.x * TILE, d.y * TILE + 3, 1 - k * k, d.s);
        }
      }
      // 사물함 — 쓸 수 있을 때 하얗고 푸른 빛으로 은은하게(네루: 숨을 수 있을 때, 늑대: 열어볼 수 있을 때)
      const lockerOn =
        snap.ph === "play" && !!me && !iAmGhost && (iAmWolf || (st.lockersLeft > 0 && !myTaskNow && (me.flags & F.locker) === 0));
      if (lockerOn) {
        info.lockers.forEach((l, i) => {
          const o = l.obj;
          if (!o || !seen(o.x / TILE, o.y / TILE, (o.x + o.w) / TILE, (o.y + o.h) / TILE)) return;
          const near = i === nearLocker;
          items.push({
            key: (o.y + o.h) / TILE + 0.001,
            draw: () => {
              const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + i * 0.9);
              const rgb = iAmWolf ? "255,120,130" : "170,210,255";
              // 늑대가 열어볼 때 — 문이 홱 열리듯 위로 들썩이며 좌우로 덜컹(0.7초) + 바닥 먼지
              const fxAge = now - (lockerFx.get(i) ?? -1e9);
              const fx = fxAge < 700 ? fxAge / 700 : -1;
              if (fx >= 0) {
                const k = 1 - fx;
                const cx = o.x + o.w / 2, by = o.y + o.h;
                for (let d = 0; d < 7; d++) {
                  const a = (d / 7) * Math.PI + 0.2;
                  const r = 4 + fx * (14 + (d % 3) * 5);
                  g.fillStyle = `rgba(210,205,195,${0.7 * k})`;
                  g.beginPath();
                  g.arc(cx + Math.cos(a) * (o.w * 0.35 + r), by - 2 - Math.sin(a) * r * 0.6, 3 + fx * 4, 0, Math.PI * 2);
                  g.fill();
                }
              }
              g.save();
              if (fx >= 0) {
                const k = 1 - fx;
                const cx = o.x + o.w / 2, by = o.y + o.h;
                g.translate(cx, by);
                g.rotate(Math.sin(fxAge / 28) * 0.08 * k);
                g.scale(1 + 0.06 * Math.sin(fx * Math.PI), 1 + 0.14 * Math.sin(Math.min(1, fx * 2.5) * Math.PI));
                g.translate(-cx, -by);
              }
              g.shadowColor = `rgba(${rgb},${near ? 1 : 0.45 + 0.35 * pulse})`;
              g.shadowBlur = (near ? 18 : 6 + 6 * pulse) * dpr;
              g.drawImage(assets.objects, o.sx, 0, o.w, o.h, o.x, o.y, o.w, o.h);
              g.shadowBlur = 0;
              g.globalCompositeOperation = "lighter";
              g.globalAlpha = near ? 0.28 : 0.05 + 0.08 * pulse;
              g.drawImage(assets.objects, o.sx, 0, o.w, o.h, o.x, o.y, o.w, o.h);
              if (fx >= 0 && fx < 0.7) {
                // 열린 틈 — 물건 모양대로 잠깐 어두워졌다 밝아짐
                g.globalCompositeOperation = "source-over";
                g.globalAlpha = 0.6 * Math.sin((fx / 0.7) * Math.PI);
                g.drawImage(tinted(assets.objects, o.sx, 0, "rgba(10,8,14,1)", o.w, o.h), 0, 0, o.w, o.h, o.x, o.y, o.w, o.h);
              }
              g.restore();
            },
          });
        });
      }
      const list = [...pos.values()].sort((a, b) => a.y - b.y);
      const shown: { p: Pos; draw: (alpha: number) => void }[] = [];
      for (const p of list) {
        const ghost = (p.flags & F.ghost) !== 0;
        if (p.flags & F.locker) continue;
        if (ghost && !(watch || iAmGhost)) continue;
        const rp = byIdx.get(p.idx);
        if (!rp) continue;
        const own = characterSheet(rp.look, true);
        // 양의 탈 — 쓴 동안은 흉내 내는 사람 그림으로(늑대 본인에게만 옅은 붉은 테두리가 보임)
        const ms = mask && mask.w === p.idx ? maskAt(mask, now) : null;
        const cover = ms && ms.ph !== "no" ? characterSheet(byIdx.get(mask!.as)?.look ?? rp.look, true) : null;
        const torn = ms?.ph === "off" && ms.u >= SPLIT;
        const hidden = !!cover && (ms!.ph === "worn" || (ms!.ph === "off" && !torn));
        const sheet = hidden ? cover : own;
        if (torn && !mask!.shook) {
          mask!.shook = true;
          if (!me || Math.hypot(p.x - me.x, p.y - me.y) < 5) shakeUntil = now + 240;
        }
        const healing = meds.get(p.idx), healed = [...meds.values()].find((m) => m.to === p.idx);
        if (!sheet) continue; // 외형 그림을 받는 중
        // 휘두를 때 앞으로 튀어 나갔다 돌아옴(0.24초) + 휘두르기 동작(6칸, 0.3초)
        const lg = lunges.get(p.idx);
        let lx = 0, ly = 0;
        const lk = lg ? (now - lg.at) / 240 : 1;
        const hk = lg ? (now - lg.at) / 300 : 1;
        if (lg && lk < 1) {
          const amt = Math.sin(Math.PI * Math.min(1, lk)) * 0.42 * TILE;
          lx = Math.cos(lg.ang) * amt;
          ly = Math.sin(lg.ang) * amt;
        }
        if (trappedSet.has(p.idx)) lx += struggle(now, p.idx); // 덫에 걸리면 몸부림
        if (lg && hk >= 1) lunges.delete(p.idx);
        // 동작 고르기: 휘두르는 중 → 휘두르기, 임무 중(제자리) → 줍기 반복, 그 밖엔 서 있기·걷기
        const swingDir = lg ? (Math.abs(Math.cos(lg.ang)) > 0.5 ? (Math.cos(lg.ang) > 0 ? 0 : 2) : Math.sin(lg.ang) < 0 ? 1 : 3) : p.dir;
        const wd = wounds.find((w) => w.idx === p.idx);
        const fr =
          p.idx === hookedIdx
            ? animRect("hurt", (hook!.dir + 2) % 4, hs!.ph === "stop" ? 0 : 1)
            : hook && hs && p.idx === hook.w && hs.ph !== "end"
            ? animRect("hit", hook.dir, hs.ph === "wind" ? (hs.u < 0.5 ? 0 : 1) : hs.ph === "fly" ? 2 + Math.min(2, Math.floor(hs.u * 5)) : hs.ph === "stop" ? 4 : hs.u < 0.4 ? 3 : hs.u < 0.75 ? 2 : 1)
            : wd && now - wd.at < 360
            ? animRect("hurt", p.dir, Math.min(2, Math.floor((now - wd.at) / 120)))
            : lg && hk < 1
            ? animRect("hit", swingDir, Math.min(5, Math.floor(hk * 6)))
            : ((p.flags & (F.task | F.box) || (healing && !healing.done)) && !(p.flags & F.moving)) || (p.flags & F.wolf && p.flags & F.stun && placing(p.x, p.y))
              ? animRect("pickup", p.dir, Math.floor((t + p.idx * 0.37) * 8))
              : frameRect(p.dir, (p.flags & F.moving) !== 0, t + p.idx * 0.13);
        const drawChar = (alpha: number) => {
          // 튀어 나갈 때 붉은 잔상 두 개
          if (lg && lk < 0.7) {
            for (let j = 1; j <= 2; j++) {
              g.globalAlpha = alpha * 0.28 * (1 - lk) / j;
              g.drawImage(tinted(sheet, fr.sx, fr.sy, "rgba(255,80,95,1)"), 0, 0, FRAME_W, FRAME_H, p.x * TILE - FRAME_W / 2 + lx * (1 - j * 0.35), p.y * TILE - FRAME_H + 8 + ly * (1 - j * 0.35), FRAME_W, FRAME_H);
            }
          }
          // 늑대 — 몸 둘레에 붉은 테두리 + 은은한 붉은 빛(누가 늑대인지 한눈에)
          const rim = !(p.flags & F.wolf) ? 0 : hidden ? (iAmWolf ? 0.38 + 0.12 * Math.sin(t * 4) : 0) : ms?.ph === "on" ? 1 - ms.u * (iAmWolf ? 0.6 : 1) : 1;
          if (rim > 0) {
            // 테두리만 따로 만들어(몸 자리는 파냄) 그림 — 몸이 반투명일 때 붉은색이 비쳐 온몸이 빨개지던 문제
            const red = tinted(sheet, fr.sx, fr.sy, "rgba(255,52,70,1)");
            rimCtx.globalCompositeOperation = "source-over";
            rimCtx.clearRect(0, 0, rimCanvas.width, rimCanvas.height);
            for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) rimCtx.drawImage(red, 0, 0, FRAME_W, FRAME_H, 4 + dx, 4 + dy, FRAME_W, FRAME_H);
            rimCtx.globalCompositeOperation = "destination-out";
            rimCtx.drawImage(sheet, fr.sx, fr.sy, FRAME_W, FRAME_H, 4, 4, FRAME_W, FRAME_H);
            g.save();
            g.globalAlpha = alpha * rim;
            if (alpha === 1 && !hidden) {
              g.shadowColor = "rgba(255,40,60,0.85)";
              g.shadowBlur = (8 + 3 * Math.sin(t * 4)) * dpr * zoom;
            }
            g.drawImage(rimCanvas, p.x * TILE - FRAME_W / 2 + lx - 4, p.y * TILE - FRAME_H + 8 + ly - 4);
            g.restore();
          }
          g.globalAlpha = alpha;
          const X0 = p.x * TILE - FRAME_W / 2, Y0 = p.y * TILE - FRAME_H + 8;
          if (ms?.ph === "on" && cover && own) g.drawImage(turnFrame(own, cover, fr, ms.u, now), X0, Y0);
          else if (ms?.ph === "off" && !torn && cover) g.drawImage(crackFrame(cover, fr, ms.u, now), X0 + (ms.u > 0.2 ? (Math.floor(now / 28) % 2 ? 1 : -1) : 0), Y0);
          else g.drawImage(sheet, fr.sx, fr.sy, FRAME_W, FRAME_H, X0 + lx, Y0 + ly, FRAME_W, FRAME_H);
          if (mask && cover && alpha === 1) {
            drawWool(g, p.x, p.y, mask, now);
            drawShreds(g, cover, fr, p.x, p.y, mask, now);
          }
          if (healed && alpha === 1) drawBandage(g, sheet, fr, p.x, p.y, healed, now);
          // 부상 — 몸 아래쪽부터 붉은 기운이 숨 쉬듯 올라왔다 가라앉음
          if (p.flags & F.hurt && !healed?.done) {
            const breath = 0.5 + 0.5 * Math.sin(t * 5.2 + p.idx);
            const red = tinted(sheet, fr.sx, fr.sy, "rgb(255,38,58)");
            tintCtx.globalCompositeOperation = "destination-in";
            const top = FRAME_H * (0.62 - 0.14 * breath);
            const gr = tintCtx.createLinearGradient(0, top, 0, FRAME_H);
            gr.addColorStop(0, "rgba(0,0,0,0)");
            gr.addColorStop(1, "rgba(0,0,0,1)");
            tintCtx.fillStyle = gr;
            tintCtx.fillRect(0, 0, FRAME_W, FRAME_H);
            g.globalAlpha = alpha * (0.45 + 0.4 * breath) * (healed ? 1 - 0.75 * medAt(healed, now).u : 1);
            g.drawImage(red, 0, 0, FRAME_W, FRAME_H, p.x * TILE - FRAME_W / 2 + lx, p.y * TILE - FRAME_H + 8 + ly, FRAME_W, FRAME_H);
          }
          g.globalAlpha = 1;
        };
        shown.push({ p, draw: drawChar });
        items.push({
          key: p.y,
          draw: () => {
            g.globalAlpha = ghost ? 0.4 : 1;
            g.fillStyle = "rgba(0,0,0,0.28)";
            g.beginPath();
            g.ellipse(p.x * TILE, p.y * TILE + 4, 9, 4, 0, 0, Math.PI * 2);
            g.fill();
            drawChar(ghost ? 0.4 : 1);
          },
        });
      }
      for (const m of meds.values()) {
        const q = list.find((p) => p.idx === m.to);
        if (q && !(q.flags & (F.locker | F.ghost))) items.push({ key: q.y + 0.02, draw: () => drawMedFx(g, q.x, q.y, m, now) });
      }
      if (hook) {
        const h = hook;
        // 조준선은 벽·닫힌 문·상자 앞까지만
        let len = 0.4;
        for (; len < h.r.range; len += 0.1) {
          const tx = Math.floor(h.sx + [1, 0, -1, 0][h.dir] * len), ty = Math.floor(h.sy + [0, -1, 0, 1][h.dir] * len), bk = boardTile.get(ty * info.w + tx);
          if (info.solid[ty]?.[tx] !== "." || boxOn(tx, ty) || (bk !== undefined && (snap.b ?? "")[bk] === "1")) break;
        }
        items.push({ key: -99, draw: () => drawAim(g, h, now, len) });
        // 위로 던지면 사슬이 늑대 뒤, 아래로 던지면 앞
        items.push({ key: h.dir === 1 ? h.sy - 0.05 : h.sy + (h.dir === 3 ? 0.4 : 0.06), draw: () => drawHook(g, h, now) });
        items.push({ key: h.sy + 0.3, draw: () => drawSpin(g, h, now) });
        items.push({ key: h.dir === 1 ? h.sy - 0.04 : h.sy + 0.9, draw: () => drawHookBits(g, h, now) });
      }
      items.sort((a, b) => a.key - b.key);
      for (const it of items) it.draw();
      // 뒤에 가려진 캐릭터를 반투명으로 비치게
      for (const { p, draw } of shown) {
        const l = p.x * TILE - FRAME_W / 2;
        const top = p.y * TILE - FRAME_H + 8;
        const behind = (info.front ?? []).some(
          (f) => f.base > p.y && f.x < l + FRAME_W - 8 && f.x + f.w > l + 8 && f.y < p.y * TILE + 6 && f.y + f.h > top + 24,
        );
        if (behind) draw((p.flags & F.ghost) !== 0 ? 0.25 : 0.5);
      }

      // 사물함 문이 열릴 때 퍼지는 먼지
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        const k = (now - b.at) / 450;
        if (k >= 1) {
          bursts.splice(i, 1);
          continue;
        }
        g.save();
        g.globalAlpha = 1 - k;
        g.strokeStyle = "rgba(220,230,255,0.8)";
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(b.x * TILE, b.y * TILE, 6 + 18 * k, 3 + 8 * k, 0, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = "rgba(200,205,220,0.7)";
        for (let j = 0; j < 7; j++) {
          const a = (j / 7) * Math.PI * 2 + 0.4;
          g.beginPath();
          g.arc(b.x * TILE + Math.cos(a) * (8 + 20 * k), b.y * TILE + Math.sin(a) * (4 + 9 * k) - 6 * k, 2.4 * (1 - k) + 0.6, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }

      // 소화기 연기 — 노즐에서 뿜어져 나와 부채꼴로 밀려가며 부풀고, 느려지다가 천천히 흩어짐(1.5초)
      for (let i = sprays.length - 1; i >= 0; i--) {
        const sp = sprays[i];
        const el = (now - sp.at) / 1000;
        if (el >= 1.6) {
          sprays.splice(i, 1);
          continue;
        }
        const ox0 = sp.x * TILE + Math.cos(sp.ang) * 8;
        const oy0 = (sp.y - 0.45) * TILE + Math.sin(sp.ang) * 8;
        g.save();
        // 뿜는 동안(0.35초) 노즐 앞 진한 줄기
        if (el < 0.35) {
          const jk = 1 - el / 0.35;
          for (let j = 0; j < 6; j++) {
            const d = (j / 6) * TILE * Math.min(1.4, Math.max(...sp.puffs.filter((q) => Math.abs(q.a) < 0.2).map((q) => q.v), 0.3));
            const sz = (6 + j * 3) * (0.7 + 0.3 * jk);
            g.globalAlpha = 0.5 * jk;
            g.drawImage(puffImg, ox0 + Math.cos(sp.ang) * d - sz, oy0 + Math.sin(sp.ang) * d - sz, sz * 2, sz * 2);
          }
        }
        for (const pf of sp.puffs) {
          const tt = el - pf.delay;
          if (tt <= 0) continue;
          // 처음엔 빠르게, 점점 느려짐
          const prog = (1 - Math.exp(-3.4 * tt)) / (1 - Math.exp(-3.4 * 1.2));
          const d = pf.v * Math.min(1, prog) * TILE;
          const a = sp.ang + pf.a;
          const px = ox0 + Math.cos(a) * d;
          const py = oy0 + Math.sin(a) * d - pf.drift * tt * 10; // 살짝 떠오름
          const size = pf.size * TILE * (0.45 + 1.35 * Math.min(1, tt / 0.9));
          const fadeIn = Math.min(1, tt / 0.06);
          const fadeOut = 1 - Math.min(1, Math.max(0, (tt - 0.55) / 0.75));
          g.globalAlpha = 0.3 * fadeIn * fadeOut;
          g.drawImage(puffShade, px - size, py - size * 0.7, size * 2, size * 2);
          g.globalAlpha = 0.5 * fadeIn * fadeOut;
          g.drawImage(puffImg, px - size * 0.92, py - size * 1.05, size * 1.84, size * 1.84);
        }
        g.restore();
      }
      // 늑대 공격 — 캐릭터가 앞으로 튀어 나감(위 캐릭터 그리기) + 붉은 잔상 + 발밑 먼지
      for (let i = swings.length - 1; i >= 0; i--) {
        const sw = swings[i];
        const k = (now - sw.at) / 320;
        if (k >= 1) {
          swings.splice(i, 1);
          continue;
        }
        g.save();
        // 발밑 먼지 — 뒤쪽으로 작게 튐
        for (let j = 0; j < 5; j++) {
          const a2 = sw.ang + Math.PI + (j - 2) * 0.45;
          const d = (6 + 14 * k) * (0.7 + 0.15 * j);
          const sz = 5 + 7 * k;
          g.globalAlpha = 0.35 * (1 - k);
          g.drawImage(puffShade, sw.x * TILE + Math.cos(a2) * d - sz, sw.y * TILE + 4 + Math.sin(a2) * d * 0.5 - sz, sz * 2, sz * 2);
        }
        g.restore();
      }
      // 잡힘 — 맞기 동작(두 번) + 늑대 반대쪽으로 밀려남 → 영혼(하늘색 실루엣)이 떠오르며 사라짐
      for (let i = catches.length - 1; i >= 0; i--) {
        const c = catches[i];
        const el = now - c.at;
        if (el > 1500) {
          catches.splice(i, 1);
          continue;
        }
        const rp = byIdx.get(c.idx);
        const sheet = rp ? characterSheet(rp.look) : null;
        const bx = c.x * TILE - FRAME_W / 2, by = c.y * TILE - FRAME_H + 8;
        g.save();
        // 맞기 동작(팩 그림에 하얗게·붉게 깜빡임이 들어 있음) 3칸을 0.12초씩 두 번 — 그동안 늑대 반대쪽으로 밀려남
        const push = Math.min(1, el / 160);
        const kx = Math.cos(c.ang) * push * 0.35 * TILE, ky = Math.sin(c.ang) * push * 0.35 * TILE;
        if (sheet && el < 900) {
          const hf = animRect("hurt", c.dir, Math.min(5, Math.floor(el / 120)));
          const bodyA = el < 720 ? 1 : 1 - (el - 720) / 180;
          g.globalAlpha = Math.max(0, bodyA);
          g.drawImage(sheet, hf.sx, hf.sy, FRAME_W, FRAME_H, bx + kx, by + ky, FRAME_W, FRAME_H);
        }
        if (sheet && el > 600) {
          // 영혼: 하늘색 실루엣이 위로 떠오르며 흔들리다 사라짐
          const sk = Math.min(1, (el - 600) / 900);
          const fr = frameRect(c.dir, false, 0);
          g.globalAlpha = 0.6 * (1 - sk) * Math.min(1, sk * 5);
          g.shadowColor = "rgba(120,190,255,0.9)";
          g.shadowBlur = 10;
          const sway = Math.sin(sk * 9) * 3;
          g.drawImage(tinted(sheet, fr.sx, fr.sy, "rgb(120,175,245)"), 0, 0, FRAME_W, FRAME_H, bx + kx + sway, by + ky - sk * TILE * 1.3, FRAME_W, FRAME_H);
        }
        g.restore();
      }
      // 한 대 맞음 — 맞은 사람 위로 발톱 자국 세 줄이 빛나며 그어지고 불티가 튐
      for (let i = wounds.length - 1; i >= 0; i--) {
        const w = wounds[i];
        const el = now - w.at;
        if (el > 520) {
          wounds.splice(i, 1);
          continue;
        }
        const p = pos.get(w.idx);
        const cx = (p?.x ?? w.x) * TILE, cy = ((p?.y ?? w.y) - 0.75) * TILE;
        g.save();
        g.globalCompositeOperation = "lighter";
        clawMarks(g, cx, cy, TILE * 0.95, el / 520);
        const k = el / 520;
        for (let j = 0; j < 12; j++) {
          const a = (j / 12) * Math.PI * 2 + i;
          const d = (8 + ((j * 29) % 17)) * (1 - (1 - k) ** 3) * 1.5;
          g.globalAlpha = 1 - k;
          g.fillStyle = j % 3 ? "#ff4d5e" : "#ffd0c4";
          g.fillRect(Math.round((cx + Math.cos(a) * d) / 2) * 2, Math.round((cy + Math.sin(a) * d + 14 * k * k) / 2) * 2, 2, k < 0.5 ? 4 : 2);
        }
        g.restore();
      }
      // 부적이 깨지는 빛 — 하늘색으로 번쩍 퍼짐
      for (let i = flashes.length - 1; i >= 0; i--) {
        const fl = flashes[i];
        const k = (now - fl.at) / 700;
        if (k >= 1) {
          flashes.splice(i, 1);
          continue;
        }
        g.save();
        const R = (0.6 + 2.2 * k) * TILE;
        const grd = g.createRadialGradient(fl.x * TILE, fl.y * TILE, 0, fl.x * TILE, fl.y * TILE, R);
        grd.addColorStop(0, `rgba(${fl.color},${0.9 * (1 - k)})`);
        grd.addColorStop(0.5, `rgba(${fl.color},${0.35 * (1 - k)})`);
        grd.addColorStop(1, `rgba(${fl.color},0)`);
        g.fillStyle = grd;
        g.beginPath();
        g.arc(fl.x * TILE, fl.y * TILE, R, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }

      // 어둠 — 내 주변만 밝음. 늑대는 풀려나기 전엔 앞이 안 보임
      g.setTransform(1, 0, 0, 1, 0, 0);
      dg.setTransform(1, 0, 0, 1, 0, 0);
      dg.globalCompositeOperation = "source-over";
      dg.clearRect(0, 0, dark.width, dark.height);
      // 시야 밖은 완전히 어둡게(조금이라도 비치면 멀리 있는 사람이 흐릿하게 보였음)
      dg.fillStyle = watch ? "rgba(6,8,22,0.38)" : "rgb(4,5,14)";
      dg.fillRect(0, 0, dark.width, dark.height);
      let radius = 0;
      if (me && !(iAmWolf && snap.ph === "release")) {
        radius = iAmWolf ? (rules?.wolfView ?? VIEW.wolf) : iAmGhost ? VIEW.ghost : VIEW.sheep;
        // 소화기 맞은 늑대는 바로 앞만 보임
        if (iAmWolf && me.flags & F.ext) radius = 1.6;
        else if (iAmWolf) {
          // 불이 꺼지면 파직 깜빡이다가 좁아지고, 켜질 땐 부드럽게 돌아옴
          const e = now - lightsAt;
          const flick = e < 420 ? (Math.floor(e / 70) % 2 ? 0.25 : 1) : 1;
          lightsK += ((snap.lo ? flick : 0) - lightsK) * Math.min(1, sdt * (snap.lo ? 26 : 5));
          // 꺼져 있는 동안 손전등이 불안하게 떨림
          const shiver = 1 + 0.05 * Math.sin(now / 47) * Math.sin(now / 131) + (Math.sin(now / 173) * Math.sin(now / 61) > 0.86 ? -0.16 : 0);
          radius += ((rules?.lightsView ?? 2.2) * shiver - radius) * lightsK;
        }
        const [mx, my] = toScreen(me.x, me.y - 0.4);
        const R = radius * TILE * s;
        dg.globalCompositeOperation = "destination-out";
        const grd = dg.createRadialGradient(mx, my, R * 0.35, mx, my, R);
        grd.addColorStop(0, "rgba(0,0,0,1)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        dg.fillStyle = grd;
        dg.beginPath();
        dg.arc(mx, my, R, 0, Math.PI * 2);
        dg.fill();
      }
      g.drawImage(dark, 0, 0);
      {
        // 불이 꺼진 순간 — 모두의 화면이 잠깐 파직거리고, 늑대 화면은 꺼져 있는 동안 차갑고 어둡게
        const e = now - lightsAt;
        const blink = e < 420 ? (Math.floor(e / 70) % 2 ? 0.12 : 0.55) * (iAmWolf ? 1 : 0.7) : 0;
        const cold = iAmWolf ? lightsK * 0.3 : 0;
        if (blink + cold > 0.01) {
          g.fillStyle = `rgba(3,5,16,${Math.min(0.8, blink + cold)})`;
          g.fillRect(0, 0, canvas.width, canvas.height);
        }
      }

      // 상자에서 나오는 빛과 아이템 — 시야 안에서만, 어둠 위에
      if (boxFx.length) {
        g.save();
        g.setTransform(s, 0, 0, s, ox, oy);
        g.imageSmoothingEnabled = false;
        boxFx.forEach((b, k) => {
          const d = me ? Math.hypot(b.x + 0.5 - me.x, b.y + 0.5 - me.y) : 0;
          const a = me ? Math.min(1, Math.max(0, (radius * 0.9 - d) / 1.2)) : 1;
          const o = b.openAt > 0 ? list.find((p) => p.idx === b.opener) : undefined;
          drawBoxFx(g, b, now, bxArr[k * 4 + 2] === 1 ? bxArr[k * 4 + 3] / 100 : -1, a, o ? { x: o.x * TILE, y: chestY(o.y) } : null);
        });
        g.restore();
      }

      // 임무 표시 — 물건 위에 떠 있는 금색 느낌표. 어둠 위에 그려서 시야 밖에서도 흐릿하게 보임(길 찾기용)
      if (!iAmWolf && mine) {
        info.tasks.forEach((tk, i) => {
          const o = tk.obj;
          if (!o || done.has(i) || (myTaskNow && i === nearTask)) return;
          const wx = (o.x + o.w / 2) / TILE;
          const wy = o.y / TILE;
          const inView = !me || Math.hypot(wx - me.x, wy + 0.5 - me.y) < radius * 0.9;
          const near = i === nearTask;
          const bob = Math.sin(t * 2.6 + i) * 3 * dpr;
          const [mx, my0] = toScreen(wx, wy);
          drawMarker(g, mx, my0 - 14 * dpr + bob, dpr, near ? 1.15 : 1, inView ? 1 : 0.4, near, t);
        });
      }

      // 이름표 — 보이는 범위 안의 사람만(관전은 전부)
      g.font = `600 ${Math.round(11 * udpr)}px Pretendard Variable, Pretendard, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const p of list) {
        if (p.flags & F.locker) continue;
        const ghost = (p.flags & F.ghost) !== 0;
        if (ghost && !(watch || iAmGhost)) continue;
        if (!watch && me && Math.hypot(p.x - me.x, p.y - me.y) > radius * 0.85) continue;
        const rp = byIdx.get(p.idx);
        if (!rp) continue;
        const [sx, sy] = toScreen(p.x, p.y - 1.95);
        const mt = mask && mask.w === p.idx ? maskAt(mask, now) : null;
        const fake = !!mt && (mt.ph === "worn" || (mt.ph === "on" && mt.u > 0.5) || (mt.ph === "off" && mt.u < SPLIT)); // 이름표까지 흉내 냄
        const wolf = (p.flags & F.wolf) !== 0 && !fake;
        if (fake && iAmWolf) {
          // 늑대 본인에게만
          g.fillStyle = "#ffe9c4";
          g.strokeStyle = "rgba(10,12,20,0.9)";
          g.lineWidth = 3 * udpr;
          g.strokeText("변장 중", sx, sy + 15 * udpr);
          g.fillText("변장 중", sx, sy + 15 * udpr);
        }
        const heal = meds.get(p.idx);
        if (heal && !heal.done) {
          // 치료하는 사람 이름표 아래 초록 막대
          const w = 46 * udpr, h = 5 * udpr, x0 = sx - w / 2, y0 = sy + 11 * udpr;
          g.fillStyle = "rgba(10,12,20,0.85)";
          g.beginPath();
          g.roundRect(x0 - 1.5 * udpr, y0 - 1.5 * udpr, w + 3 * udpr, h + 3 * udpr, 4 * udpr);
          g.fill();
          g.fillStyle = "#3ee6a8";
          g.beginPath();
          g.roundRect(x0, y0, Math.max(h, w * medAt(heal, now).u), h, h / 2);
          g.fill();
        }
        nameTag(g, fake ? (byIdx.get(mask!.as)?.n ?? rp.n) : rp.n, sx, sy, udpr, wolf ? "wolf" : ghost ? "ghost" : p.idx === st.you ? "me" : "sheep", (p.flags & F.hurt) !== 0 ? 0.5 + 0.5 * Math.sin(t * 5.2 + p.idx) : -1);
        // 이모티콘 말풍선 — 이름표 위에 2.4초
        const em = emotes.get(p.idx);
        if (em) {
          const age = now - em.at;
          if (age > 2400) emotes.delete(p.idx);
          else drawEmoteBubble(g, EMOTES[em.k] ?? EMOTES[0], sx, sy - 20 * udpr, udpr, age);
        }
        // 방송 관전 화면: 들고 있는 아이템을 이름표 위에 작게
        if (st.watch && !ghost) {
          const code = snap.p.find((r) => r[0] === p.idx)?.[6] ?? 0;
          if (code > 0) drawEmoji(g, ITEM_INFO[ITEMS[code - 1]].icon, sx, sy - 17 * udpr, 14 * udpr);
        }
        // 덫에 걸린 사람 — 이름표 아래 막대. 흰색: 혼자 빠져나오기까지, 초록: 동료가 풀어 주는 진행
        const tp = trappedSet.get(p.idx);
        if (tp) {
          const w = 46 * udpr, h = 5 * udpr, bx = sx - w / 2, by2 = sy + 11 * udpr;
          const v = tp.prog > 0 ? tp.prog : 1 - tp.left / (rules?.trapEscapeSec ?? 10);
          g.fillStyle = "rgba(10,12,20,0.85)";
          g.beginPath();
          g.roundRect(bx - 1.5 * udpr, by2 - 1.5 * udpr, w + 3 * udpr, h + 3 * udpr, 4 * udpr);
          g.fill();
          g.fillStyle = tp.prog > 0 ? "#3ee6a8" : "#f1f4f6";
          g.beginPath();
          g.roundRect(bx, by2, Math.max(h, w * Math.min(1, Math.max(0, v))), h, h / 2);
          g.fill();
        }
        // 상자 여는 중 — 이름표 아래 초록 막대
        if (p.flags & F.box) {
          let bp = -1, bd = 2;
          boxFx.forEach((b, k) => {
            const d = Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y);
            if (bxArr[k * 4 + 2] === 1 && d < bd) {
              bd = d;
              bp = bxArr[k * 4 + 3] / 100;
            }
          });
          if (bp >= 0) {
            const w = 46 * udpr, h = 5 * udpr, x0 = sx - w / 2, y0 = sy + 11 * udpr;
            g.fillStyle = "rgba(10,12,20,0.85)";
            g.beginPath();
            g.roundRect(x0 - 1.5 * udpr, y0 - 1.5 * udpr, w + 3 * udpr, h + 3 * udpr, 4 * udpr);
            g.fill();
            g.fillStyle = "#3ee6a8";
            g.beginPath();
            g.roundRect(x0, y0, Math.max(h, w * bp), h, h / 2);
            g.fill();
          }
        }
        // 남이 임무 중이면 이름표 아래 얇은 진행선
        if (p.flags & F.task && p.idx !== st.you) {
          const w = 30 * udpr;
          g.fillStyle = "rgba(10,12,20,0.7)";
          g.fillRect(sx - w / 2, sy + 11 * udpr, w, 3 * udpr);
          g.fillStyle = "#ffd27a";
          g.fillRect(sx - w / 2, sy + 11 * udpr, w * (p.prog / 100), 3 * udpr);
        }
      }

      // 덫 해체 진행 막대 — 덫 위에
      for (const q of disarming) {
        if (me && Math.hypot(q.x - me.x, q.y - me.y) > radius * 0.85) continue;
        const [sx, sy] = toScreen(q.x, q.y - 0.75);
        const w = 46 * udpr, h = 5 * udpr;
        g.fillStyle = "rgba(10,12,20,0.85)";
        g.beginPath();
        g.roundRect(sx - w / 2 - 1.5 * udpr, sy - 1.5 * udpr, w + 3 * udpr, h + 3 * udpr, 4 * udpr);
        g.fill();
        g.fillStyle = "#3ee6a8";
        g.beginPath();
        g.roundRect(sx - w / 2, sy, Math.max(h, w * q.prog), h, h / 2);
        g.fill();
      }

      // 위치 공개 표시 — 두 가지를 모양·색으로 구분
      //  · 마지막 1분 공개(늑대 화면): 붉은 파동 + 화면 밖이면 붉은 화살표
      //  · 스킬 체크 실패(3초): 노란 "!" 표식 + 3초 줄어드는 고리, 화면 밖이면 가장자리에 노란 "!" 핀
      //  · 네루 화면: 투시 안경 쓴 동안만 늑대 위치(화면 밖이면 이름표)
      let pinShown = false;
      for (const p of list) {
        const xray = now < xrayUntil.current;
        const pinged = iAmWolf && (p.flags & F.ping) !== 0;
        if (pinged) {
          if (!pingAt.has(p.idx)) pingAt.set(p.idx, now);
        } else pingAt.delete(p.idx);
        const show = pinged || (!iAmWolf && !watch && xray && p.flags & F.wolf && p.idx !== st.you);
        if (!show) continue;
        const fail = pinged && !rage && !trappedSet.has(p.idx); // 덫에 걸린 사람은 붉은 표시
        const left = fail ? Math.max(0, 1 - (now - (pingAt.get(p.idx) ?? now)) / 3000) : 1;
        const [sx, sy] = toScreen(p.x, p.y - 0.5);
        const k = (t * 1.6) % 1;
        const m = 34 * dpr;
        const mt = (watch || st.watch ? 170 : TOUCH ? 74 : 112) * dpr; // 위쪽 시간판에 안 가리게
        const off = sx < m || sy < mt || sx > canvas.width - m || sy > canvas.height - m;
        if (off) {
          const ccx = canvas.width / 2, ccy = canvas.height / 2;
          const ang = Math.atan2(sy - ccy, sx - ccx);
          const sc = Math.min((ccx - m) / Math.max(1e-3, Math.abs(Math.cos(ang))), (ccy - (sy < ccy ? mt : m)) / Math.max(1e-3, Math.abs(Math.sin(ang))));
          const ex = ccx + Math.cos(ang) * sc, ey = ccy + Math.sin(ang) * sc;
          g.save();
          g.translate(ex, ey);
          if (fail) {
            // 노란 핀 — 둥근 판에 "!" + 그쪽으로 뾰족한 꼬리, 테두리 고리가 3초 동안 줄어듦
            g.scale(dpr, dpr);
            g.save();
            g.rotate(ang);
            g.fillStyle = "#ffc94a";
            g.beginPath();
            g.moveTo(22, 0);
            g.lineTo(9, -7);
            g.lineTo(9, 7);
            g.closePath();
            g.fill();
            g.restore();
            g.fillStyle = "rgba(24,18,6,0.92)";
            g.beginPath();
            g.arc(0, 0, 12, 0, Math.PI * 2);
            g.fill();
            g.strokeStyle = "#ffc94a";
            g.lineWidth = 2.5;
            g.beginPath();
            g.arc(0, 0, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
            g.stroke();
            g.fillStyle = "#ffc94a";
            g.font = "800 15px Pretendard, sans-serif";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText("!", 0, 1);
          } else if (!iAmWolf) {
            // 네루 화면(투시 안경·마지막 1분) — 가장자리 이름표는 HTML로(글씨가 또렷하게). 위치·방향만 여기서 정함
            g.restore();
            const pin = wolfPinRef.current;
            if (pin) {
              const cw = canvas.width / dpr, chh = canvas.height / dpr;
              const pw = pin.offsetWidth || 110, ph = pin.offsetHeight || 34;
              // 위쪽 시간판·아래 조작 버튼을 피해서 가장자리 안쪽에
              const padX = 14, padTop = 64, padBottom = TOUCH ? 120 : 20;
              const px = Math.min(cw - padX - pw / 2, Math.max(padX + pw / 2, ex / dpr));
              const py = Math.min(chh - padBottom - ph / 2, Math.max(padTop + ph / 2, ey / dpr));
              pin.style.transform = `translate(${px - pw / 2}px, ${py - ph / 2}px)`;
              pin.style.setProperty("--ang", `${ang}rad`);
              pin.hidden = false;
              const dist = me ? Math.round(Math.hypot(p.x - me.x, p.y - me.y)) : 0;
              const dEl = pin.lastElementChild as HTMLElement | null;
              if (dEl && dEl.textContent !== `${dist}칸`) dEl.textContent = `${dist}칸`;
              pinShown = true;
            }
            continue;
          } else {
            const pulse = 1 + 0.18 * Math.sin(t * 9);
            g.fillStyle = `rgba(255,70,80,${0.35 * (1 - k)})`;
            g.beginPath();
            g.arc(0, 0, (14 + 14 * k) * dpr, 0, Math.PI * 2);
            g.fill();
            g.rotate(ang);
            g.scale(pulse * dpr, pulse * dpr);
            g.fillStyle = "#ff4d5a";
            g.strokeStyle = "rgba(20,0,4,0.8)";
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(14, 0);
            g.lineTo(-8, -10);
            g.lineTo(-3, 0);
            g.lineTo(-8, 10);
            g.closePath();
            g.stroke();
            g.fill();
          }
          g.restore();
          continue;
        }
        if (fail) {
          // 노란 "!" 표식 — 캐릭터 머리 위, 발밑엔 3초 동안 줄어드는 고리
          const [fx, fy] = toScreen(p.x, p.y);
          g.save();
          g.translate(fx, fy - 2 * dpr);
          g.scale(1, 0.45);
          g.strokeStyle = "rgba(255,201,74,0.95)";
          g.lineWidth = 3 * dpr;
          g.beginPath();
          g.arc(0, 0, 20 * dpr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
          g.stroke();
          g.restore();
          const bob = Math.sin(t * 8) * 2 * dpr;
          const [hx, hy] = toScreen(p.x, p.y - 1.55);
          g.save();
          g.translate(hx, hy + bob);
          g.scale(dpr, dpr);
          g.fillStyle = "rgba(24,18,6,0.92)";
          g.strokeStyle = "#ffc94a";
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(0, -12);
          g.lineTo(10, 0);
          g.lineTo(0, 12);
          g.lineTo(-10, 0);
          g.closePath();
          g.fill();
          g.stroke();
          g.fillStyle = "#ffc94a";
          g.font = "800 13px Pretendard, sans-serif";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText("!", 0, 1);
          g.restore();
          continue;
        }
        g.strokeStyle = `rgba(255,70,80,${1 - k})`;
        g.lineWidth = 2.5 * dpr;
        g.beginPath();
        g.arc(sx, sy, (10 + 26 * k) * dpr, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = "#ff4d5a";
        g.beginPath();
        g.arc(sx, sy, 4 * dpr, 0, Math.PI * 2);
        g.fill();
      }

      if (!pinShown && wolfPinRef.current && !wolfPinRef.current.hidden) wolfPinRef.current.hidden = true;

      // 내 위치가 늑대에게 드러난 동안 내 발밑에 고리(마지막 1분은 붉게, 스킬 실패는 노랗게)
      if (me && !iAmWolf && me.flags & F.ping) {
        const [sx, sy] = toScreen(me.x, me.y - 0.5);
        const rgb = rage ? "255,70,80" : "255,201,74";
        for (const off of [0, 0.5]) {
          const k = (t * 1.4 + off) % 1;
          g.strokeStyle = `rgba(${rgb},${0.9 * (1 - k)})`;
          g.lineWidth = 2.5 * dpr;
          g.beginPath();
          g.arc(sx, sy, (14 + 30 * k) * dpr, 0, Math.PI * 2);
          g.stroke();
        }
      }

      // 위험 신호 — 살아있는 네루에게 늑대가 가까우면 화면 가장자리가 붉게 뜀
      let dangerK = 0;
      if (me && !iAmWolf && !iAmGhost && snap.ph === "play") {
        const wolf = list.find((p) => p.flags & F.wolf);
        if (wolf) {
          const real = Math.hypot(wolf.x - me.x, wolf.y - me.y);
          // 양의 탈을 쓴 동안은 들리는 거리 안이면 늘 약하게 — 가까워질수록 세지면 다가오는 사람이 늑대인 게 바로 티 남
          const d = snap.mk?.[1] === 0 && real < (rules?.dangerRange ?? DANGER_RANGE) ? 11 : real;
          // 마지막 1분엔 더 멀리서부터 들림(늑대 위치를 안 보여주는 대신)
          const range = rage ? (rules?.dangerRangeRage ?? DANGER_RANGE_RAGE) : (rules?.dangerRange ?? DANGER_RANGE);
          if (d < range) {
            // 거리만 보고 정해지게(마지막 1분에 범위가 넓어져도 같은 거리면 같은 박자). k: 14칸 이상 0 ~ 1.5칸 이하 1
            const k = Math.max(0.01, Math.min(1, 1 - (d - 1.5) / 12.5));
            dangerK = k;
            // 박자 간격 — 18칸 2.2초(마지막 1분) · 14칸 1.4초 · 11칸 1초 · 8칸 0.7초 · 5칸 0.49초 · 3칸 0.39초 · 바로 옆 0.33초.
            // 범위(dangerRange)를 바꾸면 끝에서 1.4초가 되게 0.1155도 같이 맞출 것(= 1.444 / (범위 - 1.5))
            // 기다리는 동안 거리가 바뀌면 바로 따라가게, 정해 둔 시각 대신 조금씩 채움
            beatFill += (sdt * 1000) / Math.min(2200, 330 * Math.exp(0.1155 * Math.max(0, d - 1.5)));
            if (beatFill >= 1) {
              beatFill = 0;
              playSfx("heartbeat", 0.65 + 0.35 * k); // 설정의 심장 박동 크기가 한 번 더 곱해짐
              lastBeatAt = now;
              if (!st.spec) heartVibrate(k); // 안드로이드 폰은 진동도 — 임무 소리에 묻혀도 손으로 느껴지게
            }
            drawDanger(g, canvas.width, canvas.height, k, now - lastBeatAt, t);
          }
        }
      }

      // 내가 맞은 순간 — 화면 전체에 발톱 자국이 번쩍
      if (now - myWoundAt < 620) {
        const k = (now - myWoundAt) / 620;
        g.save();
        g.fillStyle = `rgba(190,8,30,${0.42 * (1 - k) ** 2})`;
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.8;
        clawMarks(g, canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.7, k);
        g.restore();
      }
      if (dangerK === 0) beatFill = 1;
      setSfxDuck(dangerK);
      if (!st.watch && (snap.ph === "play" || snap.ph === "release")) {
        setBgm(rage ? "rage" : "play");
        setBgmNear(dangerK);
      }
      // 내 캐릭터 가슴의 작은 심장 — 쿵·쿵(두 번) 뛰고, 늑대가 가까울수록 빨라지고 커짐
      if (dangerK > 0 && me) {
        const [hx, hy] = toScreen(me.x, me.y - 0.12);
        const dt = now - lastBeatAt;
        const pop = Math.exp(-dt / 100) + (dt > 170 ? 0.75 * Math.exp(-(dt - 170) / 100) : 0);
        const size = (4 + 2.5 * dangerK) * (1 + 0.6 * Math.min(1, pop)) * zoom * dpr;
        g.save();
        g.translate(hx, hy);
        g.globalAlpha = 0.55 + 0.45 * Math.max(dangerK, pop);
        g.shadowColor = "rgba(255,40,60,0.9)";
        g.shadowBlur = (6 + 14 * pop) * dpr;
        g.fillStyle = "#ff3b4e";
        g.beginPath();
        g.moveTo(0, size * 0.35);
        g.bezierCurveTo(-size * 1.1, -size * 0.35, -size * 0.45, -size * 1.05, 0, -size * 0.45);
        g.bezierCurveTo(size * 0.45, -size * 1.05, size * 1.1, -size * 0.35, 0, size * 0.35);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = "rgba(255,255,255,0.55)";
        g.beginPath();
        g.arc(-size * 0.38, -size * 0.52, size * 0.14, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }

      // ── 겹쳐 그리는 안내 ──
      // 방송 관전 화면도 주인 시점 안내(E 임무 등)를 똑같이 보여줌
      const pov = mine || (st.watch && !!me);
      const myTask = pov && !!me && (me.flags & F.task) !== 0;
      // 늑대가 가까우면(8칸) 임무·덫보다 숨기가 먼저 — 임무 물건 옆에 숨는 곳이 있는 자리에서 급할 때 바로 숨게
      const wolfPos = list.find((p) => p.flags & F.wolf);
      const canHide = nearLocker >= 0 && !iAmGhost && st.lockersLeft > 0;
      const hideFirst = canHide && !!me && !!wolfPos && !snap.mk && Math.hypot(wolfPos.x - me.x, wolfPos.y - me.y) <= 8; // 탈을 쓴 늑대는 안내로도 티 안 나게
      // 해체할 수 있는 덫 — 벽·닫힌 문 너머는 빼고(서버 nearTrap과 같은 판정)
      let trapNear: { prog: number } | null = null;
      if (me && !iAmWolf && !iAmGhost) {
        let bt = rules?.trapDisarmDist ?? 0;
        for (let i = 0; i + 5 < trArr.length; i += 6) {
          if (trArr[i + 2] !== 1) continue;
          const tx = trArr[i] / 100, ty = trArr[i + 1] / 100, d = Math.hypot(tx - me.x, ty - me.y);
          if (d > bt) continue;
          let clear = true;
          for (let f = 0; f <= 1 && clear; f += 0.05) {
            const qx = Math.floor(me.x + (tx - me.x) * f), qy = Math.floor(me.y + (ty - me.y) * f);
            const bk = boardTile.get(qy * info.w + qx);
            clear = info.solid[qy]?.[qx] !== "#" && !(bk !== undefined && (snap.b ?? "")[bk] === "1");
          }
          if (!clear) continue;
          bt = d;
          trapNear = { prog: trArr[i + 3] };
        }
      }
      // 열 수 있는 상자(서버 nearBox와 같은 판정) — 남이 열고 있으면 안 됨
      const opening = !!me && (me.flags & F.box) !== 0;
      const boxNear = !!me && !iAmWolf && !iAmGhost && snap.ph === "play" && boxFx.some((b, k) => (bxArr[k * 4 + 2] === 0 || (opening && bxArr[k * 4 + 2] === 1)) && Math.hypot(b.x + 0.5 - me!.x, b.y + 0.5 - me!.y) <= (rules?.boxDist ?? 1.35));
      const inLocker = !!povRow && (povRow[4] & F.locker) !== 0;
      if (!pov || (!me && !inLocker)) setHintOnce(null);
      else if (inLocker) {
        const left = Math.max(0, Math.ceil((rules?.lockerMaxSec ?? 12) - (now - lockerAt) / 1000));
        setHintOnce({ kind: "inLocker", text: rage ? "마지막 1분엔 숨어도 늑대에게 보여요!" : lockerAt ? `사물함에 숨어 있어요 · ${left}초 뒤 밖으로 튕겨 나가요` : "사물함에 숨어 있어요" });
      }
      else if (!iAmWolf && me && trappedSet.has(me.idx)) {
        const tp = trappedSet.get(me.idx)!;
        const help = tp.prog > 0, end = now + tp.left * 1000;
        if (help) trapCard = trapCard?.icon === "help" ? trapCard : { title: "동료가 풀어 주는 중", sub: "조금만 기다리면 풀려나요", icon: "help", tone: "good", end: now + (1 - tp.prog) * (rules?.trapRescueSec ?? 1.5) * 1000, dur: rules?.trapRescueSec ?? 1.5 };
        else if (trapCard?.icon !== "trap" || Math.abs((trapCard.end ?? 0) - end) > 900) trapCard = { title: "덫에 걸렸어요", sub: "동료가 오면 바로 풀려나요", icon: "trap", tone: "bad", end, dur: rules?.trapEscapeSec ?? 10 };
        stuckHint(trapCard!);
      } else if (!iAmWolf && !iAmGhost && me && !myTask && [...trappedSet].some(([i, tp]) => i !== me!.idx && Math.hypot(tp.x - me!.x, tp.y - me!.y) <= (rules?.trapRescueDist ?? 1.3)))
        setHintOnce({ kind: "rescue", text: "덫 풀어 주기" });
      else if (!iAmWolf && !iAmGhost && me && me.flags & F.stun) stuckHint(HOOKED);
      else if (iAmWolf && me && me.flags & F.stun)
        stuckHint(now < breakingUntil && breakCard ? breakCard : now < stunWhyUntil && stunWhy ? stunWhy : FROZEN);
      else if (iAmWolf && snap.mk) setHintOnce({ kind: "mask", text: snap.mk[1] ? "탈 벗는 중…" : "탈 벗기" });
      else if (iAmWolf)
        setHintOnce(nearBoard >= 0 ? { kind: "break", text: "문 부수기" } : nearLocker >= 0 ? { kind: "open", text: "사물함 열어보기" } : null);
      else if (myTask) setHintOnce(null);
      else if (hideFirst) setHintOnce({ kind: "locker", text: `사물함에 숨기 · 남은 ${st.lockersLeft}번` });
      else if (trapNear) setHintOnce({ kind: "disarm", text: trapNear.prog > 0 ? "덫 해체하는 중…" : "덫 해체" });
      else if (boxNear) setHintOnce({ kind: "box", text: opening ? "상자 여는 중…" : "상자 열기" });
      else if (nearTask >= 0) setHintOnce({ kind: "task", text: info.tasks[nearTask].name });
      else if (nearBoard >= 0) setHintOnce({ kind: "board", text: (snap.b ?? "")[nearBoard] === "1" ? "문 열기" : "문 닫기" });
      else if (canHide) setHintOnce({ kind: "locker", text: `사물함에 숨기 · 남은 ${st.lockersLeft}번` });
      else setHintOnce(null);

      // 임무 진행 — 서버 값을 따라가되 사이를 부드럽게
      if (myTask) {
        setTaskOnce(nearTask >= 0 ? info.tasks[nearTask].name : "임무");
        shownProg += (me!.prog - shownProg) * Math.min(1, dt * 12);
        if (barRef.current) barRef.current.style.transform = `scaleX(${shownProg / 100})`;
        if (pctRef.current) pctRef.current.textContent = `${Math.round(shownProg)}%`;
      } else {
        if (shownTask !== null) actWait.current = now + 450;
        setTaskOnce(null);
        shownProg = 0;
      }

      // 스킬 체크 — 임무 중이면 가끔 뜸
      if (mine && myTask && !skill.current && now >= nextSkillAt.current) {
        if (nextSkillAt.current === 0) nextSkillAt.current = now + 500 + Math.random() * 400;
        else {
          const zone = 100 + Math.random() * 190;
          skill.current = { start: now, zone };
          setSkillOn({ zone });
          playSfx("skill-warn", 0.9);
        }
      }
      if (!myTask) {
        if (skill.current) {
          skill.current = null;
          setSkillOn(null);
        }
        nextSkillAt.current = 0;
      }
      const sk = skill.current;
      if (sk) {
        const el = (now - sk.start) / SKILL_MS;
        if (el >= 1) finishSkill(false);
        else needleRef.current?.setAttribute("transform", `rotate(${el * 360} 60 60)`);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [assets]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 터치 조이스틱 ────────────────────────────────────
  const stickRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null);
  const stickId = useRef<number | null>(null);
  const onStick = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") {
      unlockSfx();
      stickId.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (stickId.current !== e.pointerId) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      stickId.current = null;
      touchVec.current = null;
      setKnob(null);
      pushInput();
      return;
    }
    const r = stickRef.current!.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    touchVec.current = len < 0.2 ? { x: 0, y: 0 } : { x, y };
    setKnob({ x, y });
    pushInput();
  };

  return (
    <div ref={wrapRef} className={styles.stage}>
      <canvas ref={canvasRef} className={styles.canvas} />
      <div ref={wolfPinRef} className={styles.wolfPin} hidden aria-hidden="true">
        <span className={styles.wolfPinDir}>
          <svg viewBox="0 0 12 12" width="12" height="12">
            <path d="M3 2.2 9.4 6 3 9.8 4.4 6Z" fill="currentColor" />
          </svg>
        </span>
        <b>늑대</b>
        <small>0칸</small>
      </div>

      {/* 가까운 임무·사물함 안내 */}
      {hint?.stuck && !taskName && <StuckCard key={hint.stuck.title} s={hint.stuck} />}
      {hint && !hint.stuck && !taskName && (
        <div className={`${styles.hint} ${hint.kind === "open" || hint.kind === "break" || hint.kind === "mask" ? styles.hintWolf : ""}`} key={hint.kind + hint.text}>
          <kbd className={styles.key}>
            {(() => {
              const hide = hint.kind === "locker" || hint.kind === "inLocker" || hint.kind === "open";
              return TOUCH ? (hide ? "숨기" : "임무") : keyLabel(getSettings().keys.act);
            })()}
          </kbd>
          <div className={styles.hintText}>
            {hint.kind === "task" && <small>눌러서 임무 시작</small>}
            {hint.kind === "inLocker" && <small>{TOUCH ? "숨기를 누르면 나가요" : `${keyLabel(getSettings().keys.act)}를 누르면 나가요`}</small>}
            {hint.kind === "disarm" && <small>{wolfState().rules?.trapDisarmSec ?? 3}초 걸려요 · 움직이면 처음부터</small>}
            {hint.kind === "box" && <small>{wolfState().rules?.boxSec ?? 4}초 걸려요 · 덜컹거리는 소리가 근처 늑대에게 들려요</small>}
            {hint.kind === "mask" && <small>공격하거나 문을 부수려면 벗어야 해요</small>}
            {hint.kind === "open" && <small>안에 플레이어가 있으면 잡혀요</small>}
            {hint.kind === "board" && <small>{roleUi === "ghost" ? `유령은 ${wolfState().rules?.ghostDoorCooldown ?? 20}초마다 한 번` : hint.text === "문 닫기" ? "닫히면 아무도 못 지나가요 · 늑대는 부숴야 해요" : "닫힌 문은 나도 못 지나가요"}</small>}
            {hint.kind === "break" && <small>{wolfState().rules?.boardBreakSec ?? 2.5}초 동안 제자리에서 부숴요</small>}
            <strong>{hint.text}</strong>
          </div>
        </div>
      )}

      {/* 임무 진행 */}
      {taskName && (
        <div className={`${styles.task} ${skillResult === "fail" ? styles.taskFail : ""}`}>
          <div className={styles.taskHead}>
            <strong>{taskName}</strong>
            <span ref={pctRef} className="num">
              0%
            </span>
          </div>
          <div className={styles.taskTrack}>
            <div ref={barRef} className={styles.taskBar} />
          </div>
          <small className={styles.taskSub}>
            {skillResult === "fail"
              ? "실패 — 진행이 줄고 늑대에게 위치가 보였어요"
              : skillResult === "ok"
                ? "좋아요!"
                : TOUCH
                  ? "원이 뜨면 탭 · 임무 버튼을 다시 누르면 그만둬요"
                  : `원이 뜨면 ${keyLabel(getSettings().keys.act)} · 움직이면 그만둬요`}
          </small>
        </div>
      )}

      {/* 스킬 체크 — 바늘이 빛나는 구간에 올 때 누르기 */}
      {skillOn && <SkillRing zone={skillOn.zone} needleRef={needleRef} />}
      {skillResult && !skillOn && <div className={`${styles.skillFlash} ${skillResult === "ok" ? styles.flashOk : styles.flashFail}`} />}

      <div className={`${styles.touch} ${st0Watch ? styles.touchOff : ""}`} aria-hidden="true">
        <div
          ref={stickRef}
          className={`${styles.stick} ${knob ? styles.stickOn : ""}`}
          onPointerDown={onStick}
          onPointerMove={onStick}
          onPointerUp={onStick}
          onPointerCancel={onStick}
        >
          <i className={styles.stickTicks} />
          <span className={styles.knob} style={knob ? { transform: `translate(${knob.x * 38}px, ${knob.y * 38}px)` } : undefined} />
        </div>
        {(() => {
          const wolf = roleUi === "wolf";
          const actReady = !!hint && (hint.kind === "task" || hint.kind === "board" || hint.kind === "break" || hint.kind === "rescue" || hint.kind === "disarm" || hint.kind === "box" || hint.kind === "mask");
          const hideReady = !!hint && (hint.kind === "locker" || hint.kind === "inLocker" || hint.kind === "open");
          const door = hint?.kind === "board";
          const act = wolf
            ? hint?.kind === "break"
              ? { icon: <Hammer />, label: "부수기" }
              : hint?.kind === "mask"
                ? { icon: <VenetianMask />, label: "벗기" }
              : { icon: <Hand />, label: "잡기" }
            : hint?.kind === "rescue"
              ? { icon: <HandHelping />, label: "구출" }
              : hint?.kind === "disarm"
                ? { icon: <Wrench />, label: "해체" }
              : hint?.kind === "box"
                ? { icon: <PackageOpen />, label: "열기" }
              : door
                ? { icon: hint!.text === "문 닫기" ? <DoorClosed /> : <DoorOpen />, label: "문" }
              : { icon: <Wrench />, label: "임무" };
          const hide = wolf
            ? { icon: <Search />, label: "열어보기" }
            : hint?.kind === "inLocker"
              ? { icon: <DoorOpen />, label: "나오기" }
              : { icon: <EyeOff />, label: "숨기" };
          const cool = sprintUi && sprintUi.left > 0;
          const coolP = cool ? sprintUi!.left / ((wolf ? (sprintUi!.skill === "hook" ? wolfState().rules?.hookCooldown : sprintUi!.skill === "mask" ? wolfState().rules?.maskCooldown : wolfState().rules?.trapCooldown) : wolfState().rules?.sprintCooldown) ?? 12) : 0;
          return (
            <div className={`${styles.touchBtns} ${wolf ? styles.touchWolf : ""}`}>
              {itemUi && itemUi !== "charm" && roleUi === "sheep" && (
                <button type="button" className={`${styles.touchBtn} ${styles.btnItem}`} onPointerDown={fireItem}>
                  <span className={styles.btnEmoji}>{ITEM_INFO[itemUi].icon}</span>
                  <small>{ITEM_INFO[itemUi].name}</small>
                </button>
              )}
              {sprintUi && (
                <button
                  type="button"
                  className={`${styles.touchBtn} ${styles.btnSprint} ${sprintUi.active ? styles.btnLive : ""} ${cool ? styles.btnCool : ""}`}
                  style={cool ? ({ "--p": coolP } as CSSProperties) : undefined}
                  onPointerDown={trySprint}
                  disabled={!!cool}
                >
                  {cool ? <b className={styles.btnCount}>{sprintUi.left}</b> : wolf ? sprintUi.skill === "hook" ? <Link2 /> : sprintUi.skill === "mask" ? <VenetianMask /> : <Target /> : roleUi === "ghost" ? <Ghost /> : <Zap />}
                  <small>{wolf ? sprintUi.skill === "hook" ? "갈고리" : sprintUi.skill === "mask" ? (sprintUi.masked ? "탈 벗기" : "양의 탈") : `덫 ${sprintUi.traps ?? 0}` : roleUi === "ghost" ? "가짜 신호" : "질주"}</small>
                </button>
              )}
              {lightsUi && (
                <button type="button" className={`${styles.touchBtn} ${styles.btnHide} ${lightsUi.ready && !lightsUi.wait ? styles.btnReady : ""}`} onPointerDown={fireItem} disabled={!lightsUi.ready || lightsUi.wait > 0}>
                  <LightbulbOff />
                  <small>{lightsUi.ready ? (lightsUi.wait > 0 ? `${lightsUi.wait}초` : "불 끄기") : `임무 ${lightsUi.n}/${lightsNeed}`}</small>
                </button>
              )}
              {roleUi !== "ghost" && (
                <button type="button" className={`${styles.touchBtn} ${styles.btnHide} ${hideReady ? styles.btnReady : ""}`} onPointerDown={() => send({ t: "locker" })}>
                  {hide.icon}
                  <small>{hide.label}</small>
                </button>
              )}
              <button type="button" className={`${styles.touchBtn} ${styles.btnAct} ${actReady ? styles.btnReady : ""}`} onPointerDown={toggleTask}>
                {act.icon}
                <small>{act.label}</small>
              </button>
            </div>
          );
        })()}
      </div>
      {itemUi && (
        <div className={styles.itemSlot} key={itemUi} aria-live="polite">
          <span className={styles.itemIcon} aria-hidden>
            {ITEM_INFO[itemUi].icon}
          </span>
          <span className={styles.itemText}>
            <strong>
              {itemUi !== "charm" && !TOUCH && <kbd>{keyLabel(getSettings().keys.item)}</kbd>}
              {ITEM_INFO[itemUi].name}
            </strong>
            <small>{ITEM_INFO[itemUi].desc}</small>
          </span>
        </div>
      )}
      {lightsUi && (
        <div className={`${styles.itemSlot} ${styles.lightsSlot} ${lightsUi.ready ? "" : styles.lightsWait}`} key={lightsUi.ready ? "on" : "off"} aria-live="polite">
          <span className={styles.itemIcon} aria-hidden>
            <LightbulbOff />
          </span>
          <span className={styles.itemText}>
            <strong>
              {lightsUi.ready && !TOUCH && <kbd>{keyLabel(getSettings().keys.item)}</kbd>}
              불 끄기
              {!lightsUi.ready && (
                <span className="num">
                  {lightsUi.n}/{lightsNeed}
                </span>
              )}
            </strong>
            <small>
              {!lightsUi.ready
                ? `임무 ${lightsNeed}개를 끝내면 쓸 수 있어요`
                : lightsUi.wait > 0
                  ? `방금 꺼졌어요 · ${lightsUi.wait}초 뒤에`
                  : `늑대 눈앞을 ${wolfState().rules?.lightsSec ?? 3}초 동안 어둡게 해요`}
            </small>
          </span>
        </div>
      )}
      {sprintUi && (
        <div className={`${styles.sprint} ${sprintUi.active ? styles.sprintOn : sprintUi.left === 0 ? styles.sprintReady : ""}`} aria-live="polite">
          <kbd>{TOUCH ? (roleUi === "ghost" ? "유령" : roleUi === "wolf" ? SKILL_INFO[sprintUi.skill ?? "trap"].name : "질주") : keyLabel(getSettings().keys.sprint)}</kbd>
          <span>
            {roleUi === "wolf" && sprintUi.skill === "hook"
              ? sprintUi.active
                ? "갈고리 던지는 중…"
                : sprintUi.left > 0
                  ? `갈고리 ${sprintUi.left}초`
                  : "갈고리 · 바라보는 쪽으로 던져요"
              : roleUi === "wolf" && sprintUi.skill === "mask"
              ? sprintUi.masked
                ? "변장 중 · 누르면 탈을 벗어요"
                : sprintUi.late
                  ? "양의 탈 · 마지막 1분엔 못 써요"
                  : sprintUi.left > 0
                    ? `양의 탈 ${sprintUi.left}초`
                    : "양의 탈 · 플레이어로 변장해요"
              : roleUi === "wolf"
              ? sprintUi.active
                ? "덫 까는 중…"
                : (sprintUi.traps ?? 0) <= 0
                  ? `덫 놓기${sprintUi.left > 0 ? ` ${sprintUi.left}초` : ""} · 가장 오래된 덫이 사라져요`
                  : sprintUi.left > 0
                    ? `덫 놓기 ${sprintUi.left}초 · 남은 ${sprintUi.traps}개`
                    : `덫 놓기 · 남은 ${sprintUi.traps}개`
              : roleUi === "ghost"
                ? sprintUi.left > 0
                  ? `가짜 신호 ${sprintUi.left}초`
                  : "가짜 신호 · 늑대에게 여기를 표시"
              : sprintUi.active
                ? "질주 중!"
                : sprintUi.left > 0
                  ? `질주 ${sprintUi.left}초`
                  : "질주 준비됨"}
          </span>
        </div>
      )}
      {TOUCH && !st0Watch && (
        <div className={styles.emoteDock}>
          {emoteOpen && (
            <div className={styles.emotePanel} role="menu" aria-label="이모티콘">
              {EMOTES.map((em, k) => (
                <button key={k} type="button" role="menuitem" onPointerDown={() => sendEmote(k)}>
                  <span aria-hidden>{em.icon}</span>
                  <small>{em.text}</small>
                </button>
              ))}
            </div>
          )}
          <button type="button" className={`${styles.emoteBtn} ${emoteOpen ? styles.emoteBtnOn : ""}`} onPointerDown={() => setEmoteOpen((o) => !o)} aria-label="이모티콘">
            <MessageCircle />
          </button>
        </div>
      )}
      {skillOn && <button type="button" className={styles.skillTap} onPointerDown={pressSkill} aria-label="스킬 체크 누르기" />}
    </div>
  );
}

// 스킬 체크 원 — 눈금 + 빛나는 성공 구간 + 도는 바늘. 바늘 각도는 그리기 루프가 직접 바꿈
function SkillRing({ zone, needleRef }: { zone: number; needleRef: React.RefObject<SVGGElement | null> }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const ticks = Array.from({ length: 36 }, (_, i) => i * 10);
  return (
    <div className={styles.skill}>
      <svg viewBox="0 0 120 120" width="148" height="148" aria-hidden="true">
        <circle cx="60" cy="60" r="56" className={styles.skillBg} />
        {ticks.map((a) => (
          <line
            key={a}
            x1="60"
            y1={a % 30 === 0 ? 8 : 9.5}
            x2="60"
            y2="12"
            transform={`rotate(${a} 60 60)`}
            className={styles.skillTick}
          />
        ))}
        <circle cx="60" cy="60" r={R} className={styles.skillTrack} />
        {/* 성공 구간(12시 방향에서 시계방향으로 zone도부터) */}
        <circle
          cx="60"
          cy="60"
          r={R}
          className={styles.skillZone}
          strokeDasharray={`${(SKILL_ZONE / 360) * C} ${C}`}
          transform={`rotate(${zone - 90} 60 60)`}
        />
        <g ref={needleRef} transform="rotate(0 60 60)">
          <line x1="60" y1="60" x2="60" y2="8" className={styles.skillNeedle} />
          <circle cx="60" cy="10" r="3.2" className={styles.skillNeedleTip} />
        </g>
        <circle cx="60" cy="60" r="22" className={styles.skillHub} />
      </svg>
      <span className={styles.skillKey}>{TOUCH ? "탭" : keyLabel(getSettings().keys.act)}</span>
    </div>
  );
}

// 임무 표시 — 금색 동그라미 안 느낌표 + 아래로 향한 꼬리. 가까우면 둘레에 퍼지는 고리
function drawMarker(g: CanvasRenderingContext2D, x: number, y: number, dpr: number, scale: number, alpha: number, near: boolean, t: number) {
  const r = 9 * dpr * scale;
  g.save();
  g.globalAlpha = alpha;
  if (near) {
    const k = (t * 1.4) % 1;
    g.strokeStyle = `rgba(255,220,140,${(1 - k) * 0.9})`;
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.arc(x, y, r + 14 * dpr * k, 0, Math.PI * 2);
    g.stroke();
  }
  g.shadowColor = "rgba(255,190,80,0.95)";
  g.shadowBlur = 12 * dpr;
  const grd = g.createLinearGradient(x, y - r, x, y + r);
  grd.addColorStop(0, "#fff3cf");
  grd.addColorStop(1, "#ffb648");
  g.fillStyle = grd;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.moveTo(x - r * 0.45, y + r * 0.8);
  g.lineTo(x, y + r * 1.55);
  g.lineTo(x + r * 0.45, y + r * 0.8);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = "rgba(90,50,0,0.55)";
  g.lineWidth = 1.2 * dpr;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#4a2a00";
  g.font = `900 ${Math.round(12 * dpr * scale)}px Pretendard Variable, Pretendard, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("!", x, y + 0.5 * dpr);
  g.restore();
}

// 이모지 하나를 (x, y) 가운데에 그림 — 아이템 표시용
// 문 번호로 정해지는 난수(파편 자리가 매번 같게)
function seeded(seed: number) {
  let a = (seed * 9301 + 49297) % 233280;
  return () => {
    a = (a * 9301 + 49297) % 233280;
    return a / 233280;
  };
}
// 유리 픽셀 색 — 테두리(어두운 남색) · 유리 · 밝은 면 · 하이라이트
const GLASS = { edge: "rgb(52,72,104)", glass: "rgb(150,204,232)", light: "rgb(196,232,250)", hi: "rgb(255,255,255)" };
// 픽셀 파편 모양 — o 테두리, g 유리, l 밝은 면, w 하이라이트
const SHARD_SHAPES = [
  ["..o.", ".owo", "oglo", "oggo", ".oo."],
  ["oo..", "owlo", ".ogo", "..oo"],
  [".oo", "olo", "ogo", "oo."],
  ["ooo.", "owlo", ".ogo", "..o."],
  [".o.", "owo", "oo."],
];
function drawBitmap(g: CanvasRenderingContext2D, rows: string[], x: number, y: number, flip: boolean) {
  const col: Record<string, string> = { o: GLASS.edge, g: GLASS.glass, l: GLASS.light, w: GLASS.hi };
  for (let yy = 0; yy < rows.length; yy++) {
    const row = rows[yy];
    for (let xx = 0; xx < row.length; xx++) {
      const c = col[row[flip ? row.length - 1 - xx : xx]];
      if (!c) continue;
      g.fillStyle = c;
      g.fillRect(x + xx, y + yy, 1, 1);
    }
  }
}
// 바닥에 흩어진 유리 파편(픽셀 그림, 문 번호마다 자리 고정) — 문 쪽에 많고 바깥으로 갈수록 드묾
function drawShards(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, n: number) {
  const r = seeded(seed + 11);
  g.save();
  for (let i = 0; i < n; i++) {
    const ex = (r() + r()) / 2;
    const ey = (r() + r()) / 2;
    const px = Math.round(x + ex * w);
    const py = Math.round(y + ey * h);
    const shape = SHARD_SHAPES[Math.floor(r() * SHARD_SHAPES.length)];
    g.globalAlpha = 0.95;
    // 그림자 한 줄
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(px + 1, py + shape.length, shape[0].length - 1, 1);
    drawBitmap(g, shape, px, py, r() < 0.5);
  }
  // 아주 작은 가루
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? GLASS.light : GLASS.glass;
    g.fillRect(Math.round(x + r() * w), Math.round(y + r() * h), 1, 1);
  }
  g.restore();
}
// 문틀에 걸려 남은 들쭉날쭉한 유리 조각(dir 1: 왼쪽 틀에서 오른쪽으로, -1: 오른쪽 틀에서 왼쪽으로)
function drawRemnant(g: CanvasRenderingContext2D, x: number, y: number, h: number, dir: number, seed: number) {
  const r = seeded(seed + 3);
  // 줄마다 튀어나온 길이 — 뾰족한 이빨 3~4개
  const teeth = 3 + Math.floor(r() * 2);
  const peaks: { at: number; len: number; half: number }[] = [];
  for (let t = 0; t < teeth; t++) peaks.push({ at: ((t + 0.3 + r() * 0.4) / teeth) * h, len: 5 + r() * 9, half: 3 + r() * 5 });
  const widths: number[] = [];
  for (let yy = 0; yy < h; yy++) {
    let wv = 1;
    for (const p of peaks) wv = Math.max(wv, p.len * (1 - Math.abs(yy - p.at) / p.half));
    widths.push(Math.round(wv));
  }
  g.save();
  for (let yy = 0; yy < h; yy++) {
    const wv = widths[yy];
    const prev = widths[yy - 1] ?? 0;
    const next = widths[yy + 1] ?? 0;
    for (let xx = 0; xx < wv; xx++) {
      const edge = xx === wv - 1 || xx >= prev || xx >= next;
      g.fillStyle = edge ? GLASS.edge : xx === 1 && yy % 5 !== 0 ? GLASS.light : GLASS.glass;
      g.fillRect(x + dir * xx - (dir < 0 ? 1 : 0), y + yy, 1, 1);
    }
    // 끝부분 반짝임
    if (wv > 4 && wv - 2 > (prev + next) / 2) {
      g.fillStyle = GLASS.hi;
      g.fillRect(x + dir * (wv - 2) - (dir < 0 ? 1 : 0), y + yy, 1, 1);
    }
  }
  g.restore();
}
function drawEmoji(g: CanvasRenderingContext2D, ch: string, x: number, y: number, size: number) {
  g.save();
  g.font = `${Math.round(size)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(ch, x, y);
  g.restore();
}

// 덫 도트 그림 — f 칸(0 벌어짐 · 1~3 반짝임 · 4 반쯤 · 5 거의 · 6 닫힘), layer 0 캐릭터 뒤 · 1 앞(앞쪽 턱이 다리를 물게)
const TRAP_W = 68;
const TRAP_H = 52;
// 늑대가 가까울 때 화면 가장자리 — 연기 같은 검붉은 어둠이 천천히 흐르고, 심장 소리와 같은 박자로 "쿵·쿵" 조여 오며 달아오름
// (아이폰은 진동이 안 돼서 눈으로도 느끼게). k: 0 범위 끝 ~ 1 바로 옆, since: 마지막 박동 뒤 지난 시간(ms), t: 시각(초)
const smokeImg = new Image();
smokeImg.src = smokeUrl;
const heatImg = new Image();
heatImg.src = heatUrl;
// 흐릿한 그림이라 작은 화면에서 합친 뒤 한 번만 늘려 그림(폰에서 큰 그림을 여러 번 겹치면 끊김)
const dangerCv = document.createElement("canvas");
dangerCv.width = 480;
dangerCv.height = 240;
function drawDanger(g: CanvasRenderingContext2D, W: number, H: number, k: number, since: number, t: number) {
  const c = dangerCv.getContext("2d");
  if (!c || !smokeImg.naturalWidth || !heatImg.naturalWidth) return;
  const w = dangerCv.width, h = dangerCv.height;
  const hit = (d: number, fall: number) => (d < 0 ? 0 : d < 45 ? d / 45 : Math.exp(-(d - 45) / fall));
  const thump = Math.min(1, hit(since, 120) + 0.8 * hit(since - 160, 210));
  const put = (img: HTMLImageElement, alpha: number, grow: number, flip: 1 | -1) => {
    c.globalAlpha = Math.min(1, alpha);
    c.setTransform(flip * (1 + grow), 0, 0, flip * (1 + grow), w / 2, h / 2);
    c.drawImage(img, -w / 2, -h / 2, w, h);
  };
  // 멀면 화면 밖으로 밀어 두고(크게 그림), 가까울수록·뛸 때 안쪽으로 조임
  const out = 0.34 * (1 - k) + 0.09 * (1 - thump);
  const flow = 0.5 + 0.5 * Math.sin(t * 0.9); // 두 장을 번갈아 진하게 해서 흐르는 느낌
  const base = (0.35 + 0.65 * k) * (0.68 + 0.32 * thump);
  const heat = (0.06 + 0.56 * k * k) * thump;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, w, h);
  put(smokeImg, base * (0.45 + 0.55 * flow), out, 1);
  put(smokeImg, base * (1 - 0.55 * flow), out + 0.04, -1);
  c.globalCompositeOperation = "lighter";
  put(heatImg, heat * (0.5 + 0.5 * flow), out + 0.03, 1);
  put(heatImg, heat * (1 - 0.5 * flow), out + 0.03, -1);
  g.drawImage(dangerCv, 0, 0, W, H);
}
const trapImg = new Image();
trapImg.src = trapUrl;
function drawTrap(g: CanvasRenderingContext2D, x: number, y: number, f: number, layer: 0 | 1) {
  if (trapImg.complete && trapImg.naturalWidth) g.drawImage(trapImg, f * TRAP_W, layer * TRAP_H, TRAP_W, TRAP_H, x - 34, y - 31, TRAP_W, TRAP_H);
}
// 덫에 걸린 사람의 몸부림 — 1.3초마다 잠깐 좌우로(사람마다 박자가 다름). 덫과 캐릭터가 같이 흔들림
function struggle(now: number, idx: number) {
  const k = ((now + idx * 410) % 1300) / 1300;
  return k < 0.28 ? Math.round(Math.sin(k * 67) * 1.4) : 0;
}
// 쇠 이빨이 맞부딪칠 때 튀는 불꽃(도트) — k 0~1
function drawSparks(g: CanvasRenderingContext2D, x: number, y: number, k: number) {
  g.save();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * (0.04 + (0.92 * i) / 9);
    const sp = 20 + ((i * 37) % 19);
    const d = 12 + sp * (1 - (1 - k) ** 2);
    const px = Math.round((x + Math.cos(a) * d) / 2) * 2;
    const py = Math.round((y + Math.sin(a) * d * 0.75 + 16 * k * k) / 2) * 2;
    const sz = k < 0.45 ? 4 : 2;
    g.globalAlpha = 1 - k * k;
    g.fillStyle = k < 0.25 ? "#fff" : i % 3 ? "#ffd27a" : "#ff7a4d";
    g.fillRect(px, py, sz, 2);
    if (k < 0.45) g.fillRect(px, py, 2, 4);
  }
  g.restore();
}

// 이모티콘 말풍선 — 둥근 판에 이모지 + 짧은 말, 아래로 꼬리. 뜰 때 톡 튀고 끝날 때 흐려짐
function drawEmoteBubble(g: CanvasRenderingContext2D, em: { icon: string; text: string }, x: number, y: number, dpr: number, age: number) {
  const pop = age < 160 ? 0.7 + 0.3 * Math.sin((age / 160) * Math.PI * 0.5) * 1.08 : 1;
  const fade = age > 2000 ? 1 - (age - 2000) / 400 : 1;
  g.save();
  g.globalAlpha = Math.max(0, fade);
  g.translate(x, y);
  g.scale(pop, pop);
  g.font = `700 ${Math.round(12 * dpr)}px Pretendard Variable, Pretendard, sans-serif`;
  const tw = g.measureText(em.text).width;
  const iconW = 16 * dpr;
  const w = iconW + tw + 22 * dpr;
  const h = 24 * dpr;
  const top = -h;
  g.fillStyle = "rgba(255,255,255,0.96)";
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 8 * dpr;
  g.shadowOffsetY = 2 * dpr;
  g.beginPath();
  g.roundRect(-w / 2, top, w, h, h / 2);
  g.fill();
  g.shadowColor = "transparent";
  g.beginPath();
  g.moveTo(-5 * dpr, -1);
  g.lineTo(0, 6 * dpr);
  g.lineTo(5 * dpr, -1);
  g.closePath();
  g.fill();
  g.textBaseline = "middle";
  g.textAlign = "left";
  const x0 = -w / 2 + 9 * dpr;
  g.font = `${Math.round(13 * dpr)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  g.fillText(em.icon, x0, top + h / 2 + 1 * dpr);
  g.font = `700 ${Math.round(12 * dpr)}px Pretendard Variable, Pretendard, sans-serif`;
  g.fillStyle = "#1a1d26";
  g.fillText(em.text, x0 + iconW + 3 * dpr, top + h / 2 + 1 * dpr);
  g.restore();
}

// 발톱 자국 세 줄 — 위에서 아래로 빠르게 드러났다가(가리개를 내림) 가늘어지며 사라짐. k 0~1
function clawMarks(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, k: number) {
  const thin = k < 0.25 ? 1 : (1 - (k - 0.25) / 0.75) ** 1.4;
  for (let i = -1; i <= 1; i++) {
    const shown = Math.max(0, Math.min(1, (k - (i + 1) * 0.03) / 0.13));
    if (shown <= 0) continue;
    const len = size * (i === 0 ? 1.15 : 0.92);
    const x0 = cx + i * size * 0.27 + len * 0.24, y0 = cy - len * 0.5 + i * size * 0.05;
    const x1 = x0 - len * 0.5, y1 = y0 + len;
    const bend = size * 0.07;
    g.save();
    g.beginPath();
    g.rect(cx - size * 2, y0 - size * 0.1, size * 4, len * shown + size * 0.1);
    g.clip();
    for (const [w, c] of [[0.075, "rgba(255,24,48,0.4)"], [0.042, "rgba(255,62,78,0.95)"], [0.016, "rgba(255,232,222,1)"]] as const) {
      const t = size * w * thin;
      const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2 + bend * 0.5;
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(mx + t, my + t * 0.4, x1, y1);
      g.quadraticCurveTo(mx - t, my - t * 0.4, x0, y0);
      g.fill();
    }
    g.restore();
  }
}
// 바닥 핏자국 — 도트 몇 방울(모양·크기는 seed로 제각각)
function drawDrip(g: CanvasRenderingContext2D, x: number, y: number, alpha: number, seed: number) {
  const px = Math.round(x / 2) * 2, py = Math.round(y / 2) * 2;
  const wide = 2 + (seed % 3) * 2; // 2·4·6
  g.save();
  g.globalAlpha = alpha * 0.8;
  g.fillStyle = "#6d0c1b";
  g.fillRect(px, py, wide + 2, 2);
  if (seed % 3) g.fillRect(px + (seed % 2) * 2, py + 2, wide, 2);
  if (seed % 4 > 1) g.fillRect(px - 6 + (seed % 5) * 4, py - 4 + (seed % 7 > 3 ? 8 : 0), 2, 2);
  g.fillStyle = "#a81b30";
  g.fillRect(px + (seed % 2) * 2, py, 2, 2);
  g.restore();
}

function nameTag(g: CanvasRenderingContext2D, text: string, x: number, y: number, dpr: number, kind: "wolf" | "sheep" | "ghost" | "me", hurt = -1) {
  const label = text.length > 10 ? text.slice(0, 10) + "…" : text;
  const w = g.measureText(label).width + 12 * dpr;
  const h = 17 * dpr;
  g.fillStyle = kind === "wolf" ? "rgba(214,38,58,0.92)" : kind === "ghost" ? "rgba(40,44,60,0.6)" : "rgba(10,12,20,0.78)";
  g.beginPath();
  g.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  g.fill();
  if (kind === "sheep" || kind === "me") {
    g.strokeStyle = hurt >= 0 ? `rgba(255,${70 + 60 * hurt},${84 + 50 * hurt},1)` : kind === "me" ? "#00e5a0" : "rgba(255,255,255,0.85)";
    g.lineWidth = (hurt >= 0 ? 1.6 : 1.2) * dpr;
    g.stroke();
  }
  g.fillStyle = kind === "ghost" ? "rgba(241,244,246,0.6)" : "#f1f4f6";
  g.fillText(label, x, y + 0.5 * dpr);
}
