// 폭탄 돌리기 — 게임 서버(서울, game-server/src/bomb)와의 연결과 받은 상태.
// 판정은 전부 서버가 하고 여기선 모아두기만 함. 명단·단계는 React가 구독(useBomb), 매 틱 위치와 일어난 일은 화면(engine.ts)이 live에서 직접 읽음.
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { getToken } from "./auth";
import { savedLook, type Look } from "./wolf";

// 지금은 베타에서만 보임. 본 사이트에도 열려면 true로 바꾸고 nav.ts의 beta: true를 뗌
export const BOMB_ENABLED: boolean = import.meta.env.MODE !== "live";

const DEV_NAME = import.meta.env.VITE_WOLF_DEV === "1" ? new URLSearchParams(location.search).get("dev") : null;
const GAME: string = import.meta.env.VITE_WOLF_HTTP || "https://game.eugene4lpha.com";

export type Phase = "lobby" | "draw" | "play" | "break" | "end";
export type BombPlayer = { i: number; id: string; n: string; look: Look; j: boolean; c: boolean; in: boolean; al: boolean; pl: number; bot: boolean };
// 누가 받을지 뽑는 연출의 시간표 — t0(서버 초)부터: bd "폭탄 N개!" → q "누가 받을까" → s 조명 → sp 전광판 얼굴 → l 한 명씩 정해짐 → go 폭탄이 떨어짐
export type Draw = { t0: number; bd: number; q: number; s: number; sp: number; l: number[]; go: number; first: boolean; picks: number[]; alive: number[]; seed: number };
export type Result = { winner: string | null; practice: boolean; players: { id: string; name: string; place: number; bot: boolean; look: Look; reward?: number }[] };
export type Rules = {
  tickHz: number; w: number; h: number; tile: number; maxPlayers: number; minPlayers: number;
  speed: number; holdSpeed: number; duelMul: number; dashMul: number; dashSec: number; dashCooldown: number;
  rewards?: number[]; joinReward?: number;
  blast: number; peelCooldown: number; peelFlySec: number; endSec: number;
};
// 한 사람: [번호, x×10, y×10, 방향(0 오른쪽·1 뒤·2 왼쪽·3 앞), 상태비트]
export type Row = [number, number, number, number, number];
export const F = { moving: 1, stun: 2, slip: 4, immune: 8, dash: 16 } as const;
export type Snap = { ph: Phase; at: number; p: Row[]; b: [number, number][]; pe: [number, number, number, number][] };
// at: 그 일이 일어나는 서버 시각(초)
export type Ev =
  | { e: "pass"; at: number; b: number; i: number; j: number }
  | { e: "get"; at: number; b: number; i: number }
  | { e: "boom"; at: number; b: number; i: number; x: number; y: number; out: number[] }
  | { e: "tick"; at: number; b: number; u: number }
  | { e: "dash" | "slip" | "gone" | "win"; at: number; i: number }
  | { e: "peel"; at: number; i: number; x: number; y: number }
  | { e: "ring"; at: number; r: number };

type State = {
  status: "idle" | "connecting" | "open" | "closed" | "error";
  error: string | null;
  note: string | null; // 시작이 안 됐을 때 이유
  myId: string | null;
  admin: boolean;
  watch: boolean;
  owner: string | null;
  phase: Phase;
  practice: boolean;
  ring: number;
  draw: Draw | null;
  result: Result | null;
  players: BombPlayer[];
  rules: Rules | null;
  watchKey: string | null;
  watchSound: boolean; // 방송 화면(OBS)에서도 소리를 낼지
};
const initial: State = {
  status: "idle", error: null, note: null, myId: null, admin: false, watch: false, owner: null, phase: "lobby", practice: false, ring: 0, draw: null, result: null, players: [], rules: null, watchKey: null, watchSound: false,
};
let state: State = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

// 화면이 직접 읽는 값
export const live = {
  snaps: [] as Snap[],
  log: [] as Ev[], // 이번 판에 일어난 일(째깍 빼고, 다음 판이 시작되면 비움)
  ticks: [] as Extract<Ev, { e: "tick" }>[], // 아직 안 쓴 째깍 — 화면이 쓰고 나면 지움
  game: 0, // 판이 바뀔 때마다 1씩
  raws: [] as number[],
  base: 0, // 서버 초 → 내 시각(ms). 가장 빨리 온 것 기준
  late: 0, // 요즘 가장 늦게 온 정도(ms)
};
function noteArrival(at: number) {
  const raw = performance.now() - at * 1000;
  live.raws.push(raw);
  if (live.raws.length > 200) live.raws.shift();
  live.base = Math.min(...live.raws);
  live.late = Math.min(300, Math.max(raw - live.base, live.late * 0.99));
}
// 지금 서버 시각(초)
export const serverNow = () => (performance.now() - live.base) / 1000;

let ws: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let wantOpen = false;
let args: [boolean, string | null] = [false, null];

// key: 방송용 주소의 열쇠 — 있으면 로그인 없이 방송 화면으로 들어감(OBS 브라우저용)
export function connect(watch = false, key: string | null = null) {
  wantOpen = true;
  args = [watch, key];
  if (ws && ws.readyState <= 1) return;
  const token = getToken();
  if (!token && !watch) return set({ status: "error", error: "login" });
  set({ status: "connecting", error: null, watch });
  const sock = new WebSocket(GAME.replace(/^http/, "ws") + "/bomb/ws");
  ws = sock;
  sock.onopen = () => sock.send(JSON.stringify(watch ? { t: "auth", watch: true, key } : { t: "auth", token, ...(DEV_NAME ? { dev: DEV_NAME } : {}) }));
  sock.onmessage = (ev) => onMessage(ev.data);
  sock.onclose = (ev) => {
    if (ws !== sock) return;
    ws = null;
    if (ev.code === 4000) return set({ status: "closed", error: "replaced" });
    if (ev.code === 4003) return set({ status: "error", error: state.error ?? (ev.reason === "bad_key" ? "bad_key" : "unauthorized") });
    set({ status: "closed" });
    if (wantOpen) retry = setTimeout(() => connect(...args), 2000);
  };
}
// 폰에서 다른 앱에 갔다 오면 바로 다시 붙음
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !wantOpen || (ws && ws.readyState <= 1) || state.error === "replaced") return;
    if (retry) clearTimeout(retry);
    retry = null;
    connect(...args);
  });
}
export function disconnect() {
  wantOpen = false;
  if (retry) clearTimeout(retry);
  retry = null;
  const s = ws;
  ws = null;
  s?.close();
  live.snaps = [];
  live.log = [];
  live.raws = [];
  live.late = 0;
  set({ ...initial });
}
export function send(msg: Record<string, unknown>) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
}

function onMessage(data: string) {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  switch (m.t) {
    case "hello":
      live.raws = [];
      live.late = 0;
      live.snaps = [];
      set({ status: "open", error: null, myId: (m.id as string | null) ?? null, admin: m.admin === true, owner: m.owner as string, rules: m.rules as Rules, watchKey: typeof m.watchKey === "string" ? m.watchKey : null });
      if (m.id) send({ t: "look", look: savedLook() });
      break;
    case "roster": {
      noteArrival(m.at as number);
      const draw = m.draw as Draw | null;
      if (draw?.first && state.draw?.t0 !== draw.t0) {
        live.log = [];
        live.ticks = [];
        live.snaps = [];
        live.game++;
      }
      set({
        phase: m.ph as Phase, practice: m.practice === true, ring: m.ring as number, draw, result: m.result as Result | null, players: m.players as BombPlayer[], watchSound: m.ws === true,
        note: m.ph === "lobby" ? state.note : null,
      });
      break;
    }
    case "s": {
      const s = m as unknown as Snap & { ev: Ev[] };
      noteArrival(s.at);
      live.snaps.push(s);
      if (live.snaps.length > 40) live.snaps.shift();
      for (const e of s.ev) {
        if (e.e === "tick") live.ticks.push(e);
        else live.log.push(e);
      }
      if (live.ticks.length > 200) live.ticks.splice(0, 100);
      if (s.ph !== state.phase && s.ph !== "draw") set({ phase: s.ph });
      break;
    }
    case "err":
      if (m.error === "not_enough") set({ note: `${state.rules?.minPlayers ?? 2}명 이상 참가해야 시작할 수 있어요` });
      else set({ error: m.error as string });
  }
}

export const bombState = () => state;
export const onBomb = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const useBomb = () => useSyncExternalStore(onBomb, () => state);

// 메뉴의 "진행 중" 표시
export function useBombLive() {
  return useQuery({
    queryKey: ["bomb", "live"],
    enabled: BOMB_ENABLED,
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: false,
    queryFn: async () => {
      const res = await fetch(`${GAME}/bomb/live`);
      if (!res.ok) throw new Error(String(res.status));
      return ((await res.json()) as { live: boolean }).live;
    },
  });
}
