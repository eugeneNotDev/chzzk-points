// 폭탄 돌리기 — 게임 서버(서울, game-server/src/bomb)와의 연결과 받은 상태.
// 판정은 전부 서버가 하고 여기선 모아두기만 함. 명단·단계는 React가 구독(useBomb), 매 틱 위치와 일어난 일은 화면(engine.ts)이 live에서 직접 읽음.
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, fetchLive, partySocket, type Link } from "./party";
import { savedLook, type Look } from "./wolf";

// 지금은 베타에서만 보임. 본 사이트에도 열려면 true로 바꾸고 nav.ts의 beta: true를 뗌
export const BOMB_ENABLED: boolean = import.meta.env.MODE !== "live";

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

type State = Link & {
  note: string | null; // 시작이 안 됐을 때 이유
  myId: string | null;
  admin: boolean;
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
  fresh: string[]; // 이번 판에 새로 달성한 업적
};
const initial: State = {
  status: "idle", error: null, note: null, myId: null, admin: false, watch: false, owner: null, phase: "lobby", practice: false, ring: 0, draw: null, result: null, players: [], rules: null, watchKey: null, watchSound: false, fresh: [],
};
let state: State = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const clock = new Clock();
// 지금 서버 시각(초)
export const serverNow = clock.now;

// 화면이 직접 읽는 값
export const live = {
  snaps: [] as Snap[],
  log: [] as Ev[], // 이번 판에 일어난 일(째깍 빼고, 다음 판이 시작되면 비움)
  ticks: [] as Extract<Ev, { e: "tick" }>[], // 아직 안 쓴 째깍 — 화면이 쓰고 나면 지움
  game: 0, // 판이 바뀔 때마다 1씩
  clock,
};

const sock = partySocket("/bomb/ws", () => state, set, onMessage);
export const connect = sock.connect, send = sock.send;
export function disconnect() {
  sock.disconnect();
  live.snaps = [];
  live.log = [];
  clock.reset();
  set({ ...initial });
}

function onMessage(m: Record<string, unknown>) {
  switch (m.t) {
    case "hello":
      clock.reset();
      live.snaps = [];
      set({ status: "open", error: null, myId: (m.id as string | null) ?? null, admin: m.admin === true, owner: m.owner as string, rules: m.rules as Rules, watchKey: typeof m.watchKey === "string" ? m.watchKey : null });
      if (m.id) send({ t: "look", look: savedLook() });
      break;
    case "roster": {
      clock.note(m.at as number);
      const draw = m.draw as Draw | null;
      if (draw?.first && state.draw?.t0 !== draw.t0) {
        live.log = [];
        live.ticks = [];
        live.snaps = [];
        live.game++;
      }
      set({
        phase: m.ph as Phase, practice: m.practice === true, ring: m.ring as number, draw, result: m.result as Result | null, players: m.players as BombPlayer[], watchSound: m.ws === true,
        note: m.ph === "lobby" ? state.note : null, fresh: m.ph === "draw" ? [] : state.fresh,
      });
      break;
    }
    case "s": {
      const s = m as unknown as Snap & { ev: Ev[] };
      clock.note(s.at);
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
    case "ach":
      set({ fresh: m.ids as string[] });
      break;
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
    queryFn: () => fetchLive("bomb"),
  });
}
