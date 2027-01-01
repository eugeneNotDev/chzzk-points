// 늑대와 양떼 — 게임 서버(서울, game-server/)와의 연결과 받은 상태.
// 판정은 전부 서버가 하고, 여기선 받은 상태를 모아두기만 함. 대기실 명단은 React가 구독(useWolf),
// 매 틱 위치는 화면(캔버스)이 직접 읽음(React를 거치면 초당 15번 다시 그려져서 무거움).
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch, getToken, useAuth } from "./auth";
import { API } from "./config";

// 본 사이트 정식 공개 시각 — 이때부터 배포 없이 저절로 메뉴·주소가 열림(베타는 항상 열려 있음).
// 다시 닫으려면 먼 미래로(push 함수의 WOLF_OPEN_AT도 같이)
export const WOLF_OPEN_AT = Date.parse("2027-01-01T00:00:00+09:00");
export const WOLF_ENABLED: boolean = import.meta.env.MODE !== "live" || Date.now() >= WOLF_OPEN_AT;
// 열리기 전에 켜 둔 탭인데 그 사이 공개된 경우 — 메뉴를 옮길 때 새로고침해서 메뉴에 나오게(autoUpdate.ts)
export const wolfJustOpened = () => !WOLF_ENABLED && Date.now() >= WOLF_OPEN_AT;

// 그림(맵·캐릭터) 주소 — Cloudflare. 게임 서버를 서울로 옮긴 뒤로는 그림만 여기서 받음
// (로컬 테스트 땐 VITE_WOLF_HTTP로 바꿔 끼움 — 커밋하는 설정엔 안 넣음)
export const WOLF_HTTP: string = import.meta.env.VITE_WOLF_HTTP || "https://wolf-game.eugene4lpha.workers.dev";
// 로컬 테스트용 가짜 로그인 이름(?dev=이름) — VITE_WOLF_DEV=1로 빌드했을 때만. 서버도 DEV_AUTH일 때만 받아줌
const DEV_NAME = import.meta.env.VITE_WOLF_DEV === "1" ? new URLSearchParams(location.search).get("dev") : null;
// 실시간 게임 서버 — 서울(AWS Lightsail, game-server/deploy.bat으로 올림). Cloudflare는 한국에서 가면 미국을 거쳐서 느렸음
const WOLF_GAME: string = import.meta.env.VITE_WOLF_HTTP || "https://game.eugene4lpha.com";
const WOLF_WS = WOLF_GAME.replace(/^http/, "ws") + "/ws";

// 외형 — 캐릭터 생성기 부위 번호(개수는 게임 서버의 chars/index.json). acc는 -1이면 액세서리 없음
// skin: 스페셜 외형(-1 없음, 있으면 그것만 통째로 입음) · oc·hc·ac: 옷·머리·액세서리 물들이기(0 원래 색)
export type Look = { body: number; eyes: number; outfit: number; hair: number; acc: number; skin: number; oc: number; hc: number; ac: number };
export const DEFAULT_LOOK: Look = { body: 0, eyes: 0, outfit: 0, hair: 0, acc: -1, skin: -1, oc: 0, hc: 0, ac: 0 };
const LOOK_KEY = "chzzk_points_wolf_look";

export type Phase = "lobby" | "release" | "play" | "end";
export type RosterPlayer = { i: number; id: string; n: string; look: Look; j: boolean; r: "sheep" | "wolf" | null; c: boolean };
export type Result = {
  at?: number; // 끝난 시각(ms)
  winner: "sheep" | "wolf";
  practice?: boolean;
  // reward: 네루 승리 보상(살아남음 300P · 유령 150P + 임무 하나당 30P, 연습 판·늑대 승리면 0) — 서버가 팬보드에 바로 지급
  players: { id: string; name: string; role: "sheep" | "wolf"; survived: boolean; tasks: number; reward?: number; bonus?: number }[]; // bonus: 퀘스트 보너스
};
export type QuestState = { id: string; n: number; st: "on" | "done" | "fail" };
export type Rules = {
  tickHz: number; gameSec: number; releaseSec: number; rageSec: number; taskSec: number; lockerUses: number; catchDist: number;
  sprintMul?: number; sprintSec?: number; sprintCooldown?: number;
  boardDist?: number; boardBreakSec?: number; boardStunSec?: number; doorCooldown?: number;
  boxSec?: number; boxDist?: number; extRange?: number; extAngle?: number; extSec?: number; extSlowMul?: number; medSec?: number; medDist?: number;
  hookWindSec?: number; hookSpeed?: number; hookRange?: number; hookStopSec?: number; hookPullSec?: number; hookMissSec?: number; hookCooldown?: number;
  extStunSec?: number; maskOnSec?: number; maskOffSec?: number; maskCooldown?: number;
  winReward?: number; ghostReward?: number; taskReward?: number; taskRewardMax?: number; ghostTaskReward?: number; ghostTaskRewardMax?: number;
  questReward?: number;
  dangerRange?: number; dangerRangeRage?: number; wolfView?: number; catchDistY?: number; whiffStunSec?: number;
  trapDisarmSec?: number; trapDisarmDist?: number; ghostDoorCooldown?: number; timeSwingSec?: number;
  guardSec?: number; hurtRunSec?: number; hurtMul?: number; bleedSec?: number; hurtStunSec?: number;
  fakeSec?: number; fakeCooldown?: number; lightsTasks?: number; lightsSec?: number; lightsView?: number;
  xraySec?: number; charmStunSec?: number;
  lockerMaxSec: number; taskCutSec: number; ghostTaskCutSec: number; ghostCutMaxSec: number; rageRevealEvery: number;
  sheepSpeed: number; wolfSpeed: number; trapMax?: number; trapCooldown?: number; trapPlaceSec?: number; trapEscapeSec?: number; trapRescueSec?: number; trapRescueDist?: number; trapRadius?: number; wolfRageSpeed: number; ghostSpeed: number; radius: number; taskDist: number; taskBoxDist?: number; lockerDist: number;
};
// 상태 한 줄: [번호, x×100, y×100, 방향, 상태비트, 임무진행 0~100, 든 아이템(0 없음, 1~ ITEMS 순서)]
export type Row = [number, number, number, number, number, number, number?];
export const F = { moving: 1, ghost: 2, locker: 4, wolf: 8, ping: 16, task: 32, stun: 64, ext: 128, hurt: 256, box: 512 } as const;
// 상자에서 나오는 아이템 — 순서는 서버(game-server/src/game.ts의 ITEMS)와 같아야 함
export const ITEMS = ["ext", "drink", "xray", "med", "charm"] as const;
export type ItemKind = (typeof ITEMS)[number];
export const ITEM_INFO: Record<ItemKind, { icon: string; name: string; desc: string }> = {
  ext: { icon: "🧯", name: "소화기", desc: "바라보는 쪽으로 뿌려요 — 맞은 늑대는 잠깐 멈추고, 앞이 안 보이고 느려져요(갈고리는 끊기고 양의 탈은 벗겨져요)" },
  drink: { icon: "🥤", name: "에너지 음료", desc: "질주를 바로 다시 쓸 수 있어요" },
  xray: { icon: "🥽", name: "투시 안경", desc: "잠깐 동안 늑대 위치가 보여요" },
  med: { icon: "🩹", name: "구급상자", desc: "다친 나나 바로 옆 동료를 4초 동안 치료해요 — 움직이면 처음부터" },
  charm: { icon: "🧿", name: "부적", desc: "들고만 있으면 한 번 잡혀도 버텨요" },
};
// 늑대 스킬 — 판마다 하나(질주 키). tip: 네루에게 보여 줄 대처법
export const SKILLS = ["trap", "hook", "mask"] as const;
export type SkillKind = (typeof SKILLS)[number];
export const SKILL_INFO: Record<SkillKind, { icon: string; name: string; desc: string; tip: string }> = {
  trap: { icon: "🪤", name: "덫", desc: "발밑에 덫을 깔아요. 밟은 플레이어는 못 움직이고, 걸린 채 맞으면 한 방에 잡혀요", tip: "발밑을 조심하고, 동료가 걸리면 풀어 주세요" },
  hook: { icon: "🪝", name: "갈고리", desc: "바라보는 쪽으로 사슬을 던져 처음 닿은 플레이어를 끌어와요", tip: "바닥에 붉은 선이 보이면 옆으로 피하세요" },
  mask: { icon: "🐑", name: "양의 탈", desc: "플레이어 한 명과 똑같은 모습으로 변장해요. 공격하려면 벗어야 해요", tip: "심장이 뛰는데 늑대가 안 보이면 옆 사람을 의심하세요" },
};
// b: 문 상태(번호 순서대로 한 글자씩 — 0 열림 · 1 닫힘 · 2 부서짐)
// mk: 양의 탈 [흉내 내는 사람 번호, 벗는 중(0/1)] · md: 치료 3개씩 [하는 사람, 받는 사람, 진행 0~100]
// tr: 덫 6개씩 [x×100, y×100, 상태(0 까는 중·1 작동·2 걸림), 풀어 주는 진행 0~100, 혼자 빠져나오기까지 초×10, 걸린 사람 번호(-1)]
// bx: 아이템 상자 4개씩 [칸 x, 칸 y, 상태(0 닫힘 · 1 여는 중 · 2 열림), 진행 0~100]
export type Snap = { bx?: number[]; at: number; ts?: number; ph: Phase; tl: number; pu: number; p: Row[]; b?: string; mk?: number[]; md?: number[]; tr?: number[]; lo?: boolean; gd?: number }; // gd: 한 대 버티기 남은 초(-1이면 2대 규칙) · // lo: 유령이 불을 꺼서 늑대 시야가 좁은 동안
// 이모티콘(소통) — 숫자키 1~8 · 폰은 말풍선 버튼. 순서는 게임 서버 RULES.emoteCount와 맞춤
export const EMOTES = [
  { icon: "👋", text: "안녕" },
  { icon: "🆘", text: "도와줘" },
  { icon: "🐺", text: "늑대 있어" },
  { icon: "📍", text: "여기!" },
  { icon: "🏃", text: "도망쳐" },
  { icon: "👍", text: "좋아" },
  { icon: "🙏", text: "고마워" },
  { icon: "😂", text: "ㅋㅋㅋ" },
] as const;

export type GameEvent =
  | { e: "start" } | { e: "hunt" } | { e: "catch"; i: number } | { e: "task"; i: number; k: number; cut: number }
  | { e: "fail"; i: number } | { e: "empty"; l: number } | { e: "end"; winner: "sheep" | "wolf" }
  | { e: "hide"; i: number; l: number } | { e: "out"; i: number; l: number; forced: boolean } | { e: "reveal" }
  | { e: "sprint"; i: number } | { e: "board"; k: number; s: 0 | 1 | 2 } | { e: "breaking"; i: number; k: number } | { e: "stun"; i: number }
  | { e: "got"; i: number; k: ItemKind } | { e: "item"; i: number; k: ItemKind; d: number } | { e: "exthit"; i: number }
  | { e: "swing"; i: number; d: number; hit: boolean } | { e: "charm"; i: number; w: number } | { e: "hurt"; i: number; w: number }
  | { e: "emote"; i: number; k: number }
  | { e: "trap"; i: number; x: number; y: number } | { e: "trapped"; i: number } | { e: "freed"; i: number; by: number } | { e: "disarm"; i: number; x: number; y: number }
  | { e: "box"; i: number; k: number; it: ItemKind }
  | { e: "hook"; i: number; d: number; x: number; y: number } | { e: "hookhit"; v: number; x: number; y: number } | { e: "hookmiss"; d: number } | { e: "hookoff" }
  | { e: "mask"; i: number; as: number } | { e: "unmask"; i: number; as: number } | { e: "heal"; i: number; to: number }
  | { e: "quest"; i: number } | { e: "fake"; i: number } | { e: "lights"; i: number }
  | { e: "search"; i: number; l: number; found: boolean };

export type MapInfo = {
  id: string; name: string; w: number; h: number; solid: string[]; walls?: string[]; rects?: number[][];
  // obj: 임무 물건 그림 위치(맵 픽셀)와 물건 그림 묶음(school-objects.png)에서의 가로 위치
  tasks: { x: number; y: number; name: string; box?: [number, number, number, number]; obj?: { x: number; y: number; w: number; h: number; sx: number } }[];
  lockers: { x: number; y: number; obj?: { x: number; y: number; w: number; h: number; sx: number } }[];
  // 캐릭터를 가릴 수 있는 벽 앞면·가구 조각(맵 픽셀) — base: 바닥 기준선(칸). 이보다 위에 선 캐릭터는 뒤에 가려짐
  front?: { x: number; y: number; w: number; h: number; base: number }[];
  boards?: { tiles: [number, number][] }[]; // 문(출입구 두 칸)
};

type State = {
  status: "idle" | "connecting" | "open" | "closed" | "error";
  error: string | null;
  you: number | null; // 내 상태 번호(관전이면 null)
  myId: string | null;
  admin: boolean;
  watch: boolean;
  phase: Phase;
  map: string; // 이번(또는 마지막) 판의 맵 — 판마다 서버가 무작위로 고름
  wolf: string | null;
  players: RosterPlayer[];
  result: Result | null;
  rules: Rules | null;
  done: number[]; // 내가 끝낸 임무 번호
  lockersLeft: number;
  sprintIn: number; // 질주 다시 쓰기까지 남은 초(서버가 알려 줌)
  sprintAt: number; // 위 값을 받은 시각(performance.now)
  item: ItemKind | null; // 들고 있는 아이템
  hits: 1 | 2; // 몇 대 맞으면 잡히는지
  total: number | null; // 이번 판 전체 시간(초) — 사람 수에 따라 다름
  practice: boolean; // 지금 판이 연습 판인지
  skill: SkillKind; // 이번 판 늑대 스킬
  lights: { n: number; ready: boolean; wait: number } | null; // 유령: 불 끄기까지 끝낸 임무 수·쓸 수 있는지·기다릴 초
  quest: QuestState | null; // 이번 판 내 퀘스트
  newAch: string[]; // 방금 끝난 판에서 새로 달성한 업적(다음 판이 시작되면 비움)
  doorIn: number; // 유령: 문을 다시 여닫기까지 남은 초(sprintAt 기준)
  xrayIn: number; // 투시 안경 남은 초(sprintAt 기준)
  watchKey: string | null; // 방송용 관전 주소 열쇠(주인에게만 옴)
  spec: string | null; // 구경 중이면 따라가는 플레이어(판에 없는 사람만)
  followId: string | null; // 방송 화면이 따라갈 사람(주인)
};

const initial: State = {
  status: "idle", error: null, you: null, myId: null, admin: false, watch: false, phase: "lobby", map: "school", wolf: null, players: [],
  result: null, rules: null, done: [], lockersLeft: 0, sprintIn: 0, sprintAt: 0, item: null, lights: null, quest: null, newAch: [], doorIn: 0, xrayIn: 0, total: null, practice: false, skill: "trap", hits: 1, watchKey: null, spec: null, followId: null,
};

let state: State = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

// 화면(캔버스)이 직접 읽는 값 — 최근 상태 두 개 사이를 이어 그려서 부드럽게 보이게
export const live = {
  snaps: [] as Snap[],
  events: [] as GameEvent[], // 화면이 꺼내 가면서 비움
  // 통신이 들쭉날쭉할 때 남들 움직임이 뚝뚝 끊기지(순간이동하지) 않게, 밀리는 만큼만 조금 늦춰 그리는 값
  base: 0, // 서버 시각 → 내 시각(가장 빨리 온 것 기준)
  late: 0, // 요즘 가장 늦게 온 정도(ms, 천천히 줄어듦)
  raws: [] as number[],
};
function noteArrival(at: number, ts: number) {
  const raw = at - ts;
  live.raws.push(raw);
  if (live.raws.length > 150) live.raws.shift(); // 약 10초
  live.base = Math.min(...live.raws);
  live.late = Math.min(400, Math.max(raw - live.base, live.late * 0.99));
}

let ws: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let wantOpen = false;
let watchMode = false;
let watchKeyArg: string | null = null;

// key: 방송용 관전 주소의 열쇠 — 있으면 로그인 없이 관전으로 들어감(OBS 브라우저용)
export function connect(watch = false, key: string | null = null) {
  wantOpen = true;
  watchMode = watch;
  watchKeyArg = key;
  if (ws && ws.readyState <= 1) return;
  const token = getToken();
  if (!token && !(watch && key)) {
    set({ status: "error", error: "login" });
    return;
  }
  set({ status: "connecting", error: null, watch });
  const sock = new WebSocket(WOLF_WS);
  ws = sock;
  sock.onopen = () =>
    sock.send(
      JSON.stringify(
        watch && key ? { t: "auth", watch: true, key } : { t: "auth", token, watch, ...(DEV_NAME ? { dev: DEV_NAME } : {}) },
      ),
    );
  sock.onmessage = (ev) => onMessage(ev.data);
  sock.onclose = (ev) => {
    if (ws !== sock) return;
    ws = null;
    // 다른 탭에서 들어왔거나(4000) 로그인 문제(4003)면 다시 붙지 않음
    if (ev.code === 4000) return set({ status: "closed", error: "replaced" });
    if (ev.code === 4003) return set({ status: "error", error: state.error ?? (ev.reason === "bad_key" ? "bad_key" : "unauthorized") });
    set({ status: "closed" });
    if (wantOpen) retry = setTimeout(() => connect(watchMode, watchKeyArg), 2000);
  };
}

// 폰에서 다른 앱(치지직 채팅 등)에 갔다 오면 브라우저가 연결을 끊어 둠 — 화면으로 돌아오자마자 바로 다시 붙음(2초 기다리지 않게)
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !wantOpen) return;
    if (ws && ws.readyState <= 1) return;
    if (retry) clearTimeout(retry);
    retry = null;
    connect(watchMode, watchKeyArg);
  });
}

export function disconnect() {
  wantOpen = false;
  if (retry) clearTimeout(retry);
  retry = null;
  ws?.close();
  ws = null;
  live.snaps = [];
  live.raws = [];
  live.late = 0;
  baseRules = rules2 = null;
  set({ ...initial });
}

export function send(msg: Record<string, unknown>) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
}

let baseRules: Rules | null = null;
let rules2: Partial<Rules> | null = null; // 2대 규칙일 때 바뀌는 숫자
const rulesFor = (hits: number) => (baseRules && hits === 2 && rules2 ? { ...baseRules, ...rules2 } : baseRules);

function onMessage(data: string) {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  switch (m.t) {
    case "hello":
      baseRules = m.rules as Rules;
      live.raws = []; // 다시 접속하면 서버 시각이 새로 시작했을 수 있음
      live.late = 0;
      live.snaps = [];
      rules2 = (m.rules2 as Partial<Rules>) ?? null;
      set({
        status: "open",
        you: m.you as number | null,
        myId: m.id as string | null,
        admin: m.admin === true,
        rules: rulesFor(state.hits),
        watchKey: typeof m.watchKey === "string" ? m.watchKey : null,
        followId: typeof m.follow === "string" ? m.follow : null,
      });
      // 저장해 둔 외형이 있으면 들어오자마자 서버에 알림
      if (m.you != null) send({ t: "look", look: savedLook() });
      break;
    case "roster":
      set({ phase: m.ph as Phase, map: typeof m.map === "string" ? m.map : state.map, wolf: m.wolf as string | null, players: m.players as RosterPlayer[], result: (m.result as Result) ?? null, practice: m.practice === true, skill: SKILLS.find((k) => k === m.skill) ?? "trap", total: typeof m.total === "number" ? m.total : null, ...(m.hits !== undefined && m.hits !== state.hits ? { hits: m.hits as 1 | 2, rules: rulesFor(m.hits as number) } : {}) });
      if (m.ph === "lobby") live.snaps = [];
      if (m.ph === "release" && state.newAch.length) set({ newAch: [] });
      break;
    case "s": {
      const snap: Snap = { at: performance.now(), ts: typeof m.ts === "number" ? m.ts : undefined, ph: m.ph as Phase, tl: m.tl as number, pu: m.pu as number, p: m.p as Row[], b: typeof m.b === "string" ? m.b : "",
        mk: Array.isArray(m.mk) ? (m.mk as number[]) : undefined, md: Array.isArray(m.md) ? (m.md as number[]) : [], tr: Array.isArray(m.tr) ? (m.tr as number[]) : [], bx: Array.isArray(m.bx) ? (m.bx as number[]) : [], lo: m.lo === 1, gd: typeof m.gd === "number" ? m.gd : 0 };
      if (snap.ts !== undefined) noteArrival(snap.at, snap.ts);
      live.snaps.push(snap);
      if (live.snaps.length > 14) live.snaps.shift();
      for (const e of m.ev as GameEvent[]) live.events.push(e);
      if (snap.ph !== state.phase) set({ phase: snap.ph });
      break;
    }
    case "me":
      set({ done: m.done as number[], lockersLeft: m.lockers as number, sprintIn: typeof m.sprintIn === "number" ? m.sprintIn : 0, sprintAt: performance.now(),
        lights: Array.isArray(m.li) ? { n: m.li[0], ready: m.li[1] === 1, wait: m.li[2] } : null,
        quest: (m.quest as QuestState | null) ?? null,
        item: (m.item as ItemKind | null) ?? null, doorIn: typeof m.gd === "number" ? m.gd : 0, xrayIn: typeof m.xrayIn === "number" ? m.xrayIn : 0 });
      break;
    case "ach":
      if (Array.isArray(m.ids)) set({ newAch: m.ids as string[] });
      break;
    case "err": {
      const error = m.error as string;
      set({ error });
      // 시작 실패 같은 알림은 잠깐만 보여주고 지움
      if (["no_wolf", "not_enough", "already"].includes(error))
        setTimeout(() => {
          if (state.error === error) set({ error: null });
        }, 4000);
      break;
    }
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export function useWolf() {
  return useSyncExternalStore(subscribe, () => state);
}
// 구경 — 서버는 모두에게 같은 상태를 보내니 화면만 그 사람을 따라가게 함
export function spectate(id: string | null) {
  if (state.spec !== id) set({ spec: id });
}
export function wolfState() {
  return state;
}

export function savedLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem(LOOK_KEY) || "null");
    if (v && typeof v === "object") {
      const n = (x: unknown, d: number) => (Number.isInteger(x) ? (x as number) : d);
      // 범위 밖이면 서버가 기본값으로 바꿔 줌
      const look: Look = { body: n(v.body, 0), eyes: n(v.eyes, 0), outfit: n(v.outfit, 0), hair: n(v.hair, 0), acc: n(v.acc, -1), skin: n(v.skin, -1), oc: n(v.oc, 0), hc: n(v.hc, 0), ac: n(v.ac, 0) };
      // 스페셜이던 후드 4종(45~48)은 옷(132~135)으로 옮김 — 입고 있던 사람은 그대로 입은 채로
      return look.skin >= 45 && look.skin <= 48 ? { ...look, skin: -1, outfit: look.skin + 87, oc: 0 } : look;
    }
  } catch {
    /* 기본값 */
  }
  return DEFAULT_LOOK;
}
export function saveLook(look: Look) {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    /* 무시 */
  }
  send({ t: "look", look });
}

export const ERROR_TEXT: Record<string, string> = {
  login: "로그인하면 참가할 수 있어요.",
  unauthorized: "로그인 정보를 확인하지 못했어요. 다시 로그인해 주세요.",
  banned: "이용이 제한된 계정이에요.",
  replaced: "다른 탭에서 게임에 들어와서 이 화면은 연결을 끊었어요.",
  bad_key: "관전 주소가 맞지 않아요. 관리자 화면에서 주소를 다시 복사해 주세요.",
  no_wolf: "늑대로 정한 사람이 참가하지 않았어요.",
  not_enough: "두 명 이상 참가해야 시작할 수 있어요.",
  already: "이미 판이 진행 중이에요.",
};

// 로컬 테스트 빌드(VITE_WOLF_DEV=1)에서만 자동 테스트가 상태를 읽고 조작할 수 있게 열어 둠
if (import.meta.env.VITE_WOLF_DEV === "1") {
  (window as unknown as Record<string, unknown>).__wolf = { live, send, state: () => state };
}

// ── 내 전적(팬보드 wolf-stats 함수, 연습 판 제외) ─────────────────
export type WolfRecent = { at: string; map: string; role: "sheep" | "wolf"; won: boolean; survived: boolean; tasks: number; reward: number };
export type WolfStats = {
  games: number; // 플레이어로 한 판
  wins: number;
  survived: number;
  caught: number;
  tasks: number;
  points: number;
  wolfGames: number;
  wolfWins: number;
  recent: WolfRecent[];
  ach?: { got: string[]; n: Record<string, number> }; // 업적
};
export const MAP_SHORT: Record<string, string> = { school: "학교", hospital: "병원", jail: "감옥", mansion: "저택" };
// 메뉴 "진행 중" — 주인이 참가를 눌러 모집 중이거나 판이 도는 중인지(로그인 없이)
export function useWolfLive() {
  return useQuery({
    queryKey: ["wolf", "live"],
    enabled: WOLF_ENABLED,
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: false,
    queryFn: async () => {
      const res = await fetch(`${WOLF_GAME}/live`);
      if (!res.ok) throw new Error(String(res.status));
      return ((await res.json()) as { live: boolean }).live;
    },
  });
}

// 모집 알림 보내기(관리자) — toAll이 false면 아직 공개 전이라 관리자 기기에만 간 것
export function sendWolfPush() {
  return apiFetch<{ sent: number; total: number; toAll: boolean }>(API.push, { body: { action: "wolf" } });
}

export function useWolfStats(enabled: boolean) {
  const { channelId } = useAuth();
  return useQuery({
    queryKey: ["wolf", "stats", channelId],
    queryFn: () => apiFetch<WolfStats>(API.wolfStats),
    enabled: enabled && !!channelId,
    staleTime: 10_000,
  });
}
