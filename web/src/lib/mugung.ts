// 무궁화 꽃이 피었습니다 — 게임 서버(서울, game-server/src/mugung)와의 연결과 받은 상태.
// 판정은 전부 서버가 하고 여기선 모아두기만 함. 명단·단계는 React가 구독(useMugung), 매 틱 위치와 일어난 일은 화면(engine.ts)이 live에서 직접 읽음.
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, fetchLive, partySocket, type Link, type SeatedPlayer } from "./party";
import { savedLook, type Look } from "./wolf";

// 지금은 베타에서만 보임. 본 사이트에도 열려면 true로 바꾸고 nav.ts의 beta: true를 뗌
export const MUGUNG_ENABLED: boolean = import.meta.env.MODE !== "live";

// shut: 술래가 눈 감고 외치는 중 · open: 눈 뜨고 겨누는 중 · over: 승부가 난 직후
export type Phase = "lobby" | "intro" | "shut" | "open" | "over" | "end";
export type Why = "all" | "strike" | "time"; // 모두 통과·탈락 / 오발 3번 / 시간 끝
export type Result = {
  why: Why; practice: boolean; winner: "shooter" | "runner"; sec: number;
  players: { id: string; name: string; place: number; bot: boolean; look: Look; reward: number; pass: boolean; left: number; sec: number }[];
};
export type Rules = {
  dist: number; half: number; maxPlayers: number; minPlayers: number; walk: number; run: number; side: number; stopWalk: number; stopRun: number; grace: number;
  syllables: number; sylMin: number; openSec: number; openMin: number; aimLock: number; bolt: number; strikes: number; balanceFrom: number; timeSec: number; introSec: number;
  rewards: number[]; passReward: number; joinReward: number; podiumFrom: number;
};
// 한 사람: [번호, 결승선까지 거리×100, 좌우×100, 기울기×100, 상태비트]
export type Row = [number, number, number, number, number];
export const F = { moving: 1, guilty: 2, fallen: 4, out: 8, pass: 16 } as const;
// s: 이 단계가 시작된 시각 · n: 외친 글자 수 · k: 오발 수 · a: 술래가 겨누는 방향 [좌우, 위아래, 조준경]
export type Snap = { ph: Phase; at: number; s: number; n: number; k: number; a: [number, number, number]; p: Row[] };
export type Ev =
  | { e: "intro" | "shut" | "open"; at: number }
  | { e: "syl"; at: number; n: number }
  | { e: "shot"; at: number; i: number; ok: 0 | 1 | 2; s: number; yaw: number; pitch: number } // ok 1 탈락 · 0 오발 · 2 빗나감
  | { e: "fall" | "pass" | "gone"; at: number; i: number; n?: number }
  | { e: "over"; at: number; why: Why };

type State = Link & {
  note: string | null; // 시작이 안 됐을 때 이유
  myId: string | null;
  admin: boolean;
  owner: string | null;
  phase: Phase;
  practice: boolean;
  botShooter: boolean; // 봇이 술래인 연습 판
  t0: number; // 첫 외침이 시작되는 서버 시각
  result: Result | null;
  players: SeatedPlayer[];
  rules: Rules | null;
  watchKey: string | null;
  watchSound: boolean;
  fresh: string[]; // 이번 판에 새로 달성한 업적
};
const initial: State = {
  status: "idle", error: null, watch: false, note: null, myId: null, admin: false, owner: null, phase: "lobby", practice: false, botShooter: false, t0: 0, result: null, players: [], rules: null, watchKey: null, watchSound: false, fresh: [],
};
let state: State = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const clock = new Clock();
export const serverNow = clock.now; // 지금 서버 시각(초)
// 화면이 직접 읽는 값
export const live = {
  snaps: [] as Snap[],
  log: [] as Ev[], // 이번 판에 일어난 일(다음 판이 시작되면 비움)
  game: 0, // 판이 바뀔 때마다 1씩
  openSeen: 0, // "멈춰!"가 이 화면에 도착한 시각(performance.now 초) — 인터넷이 느려도 손해 보지 않게 이 시각으로 움직임을 판정받음
  clock,
};

const sock = partySocket("/mugung/ws", () => state, set, onMessage);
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
      const phase = m.ph as Phase;
      set({
        phase, practice: m.practice === true, botShooter: m.bs === true, t0: m.t0 as number, result: m.result as Result | null, players: m.players as SeatedPlayer[], watchSound: m.ws === true,
        note: phase === "lobby" ? state.note : null, fresh: phase === "intro" ? [] : state.fresh,
      });
      break;
    }
    case "s": {
      const s = m as unknown as Snap & { ev: Ev[] };
      clock.note(s.at);
      if (s.ev.some((e) => e.e === "intro")) {
        live.log = [];
        live.snaps = [];
        live.game++;
      }
      if (s.ph === "open" && live.snaps[live.snaps.length - 1]?.ph !== "open") live.openSeen = performance.now() / 1000;
      live.snaps.push(s);
      if (live.snaps.length > 40) live.snaps.shift();
      live.log.push(...s.ev);
      if (s.ph !== state.phase) set({ phase: s.ph });
      break;
    }
    case "ach":
      set({ fresh: m.ids as string[] });
      break;
    case "err":
      if (m.error === "not_enough") set({ note: `술래(유진) 말고 네루가 ${state.rules?.minPlayers ?? 2}명 이상 참가해야 시작할 수 있어요` });
      else set({ error: m.error as string });
  }
}

export const mugungState = () => state;
const onMugung = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const useMugung = () => useSyncExternalStore(onMugung, () => state);

// 메뉴의 "진행 중" 표시
export function useMugungLive() {
  return useQuery({ queryKey: ["mugung", "live"], enabled: MUGUNG_ENABLED, staleTime: 10_000, refetchInterval: 30_000, retry: false, queryFn: () => fetchLive("mugung") });
}
