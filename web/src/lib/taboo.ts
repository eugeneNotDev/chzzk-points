// 금지어 저챗 — 서버(taboo 함수) 호출과 공통 값. 판정은 전부 서버가 함.
// 적발 횟수·남은 시간은 공개 테이블 한 줄(taboo_public)을 실시간으로 읽고, 단어가 들어간 정보는 함수로만 받음
// (유진 계정으로 부르면 단어는 안 내려옴).
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiFetch, ApiError, useAuth } from "./auth";
import { API } from "./config";
import { useTableRefetch } from "./realtime";
import { supabase } from "./supabase";

// 베타 전용. 본 사이트에 열려면 true로(nav.ts의 beta: true도 같이 빼기)
export const TABOO_ENABLED: boolean = import.meta.env.MODE !== "live";

export const REWARD = { candidate: 100, pick: 300, win: 500 };
export const WINDOW_MS = 10_000; // 신고를 모으는 시간(서버 taboo_report와 같은 값)
export const MAX_WORD = 5;

export type Status = "vote" | "ready" | "play" | "end";
export type Pub = {
  game_id: number | null;
  status: Status;
  catches: number;
  max_catches: number;
  need: number;
  win_start: string | null;
  win_count: number;
  vote_ends_at: string | null;
  ends_at: string | null;
  paused_left: number | null;
  lock_until: string | null;
  last_catch_at: string | null;
  wrong: number;
  winner: "neru" | "eugene" | null;
  word: string | null; // 판이 끝난 뒤에만
  ended_at: string | null;
  rev: number;
};
export type Candidate = { id: number; word: string; line: string | null; flagged: boolean };
export type ViewerGame = {
  id: number;
  status: Status;
  pay: boolean;
  winner: Pub["winner"];
  votes: number;
  candidates?: Candidate[];
  myVote?: number | null;
  word?: string | null;
  line?: string | null;
  guesses?: string[];
  reward?: number;
  myCaught?: number;
};
export type ViewerState = { now: number; suggestCount: number; mine: { id: number; word: string; picked: boolean }[]; game: ViewerGame | null };
export type AdminState = {
  now: number;
  admin: true;
  suggestCount: number;
  game: { id: number; status: Status; pay: boolean; playSec: number; guesses: string[]; winner: Pub["winner"]; seen: number; votes: number; word: string | null } | null;
};

export const tabooCall = <T = { ok: boolean }>(payload: Record<string, unknown>) => apiFetch<T>(API.taboo, { body: payload });

// 공개 상태. live(방송 화면)면 실시간 연결이 끊겨도 2초 안에 따라잡게 자주 확인
export function usePub(live = false) {
  useTableRefetch("taboo_public", [["taboo", "pub"]], { minIntervalMs: 150, settleMs: 0 });
  return useQuery({
    queryKey: ["taboo", "pub"],
    queryFn: async () => {
      const { data, error } = await supabase.from("taboo_public").select("*").eq("id", 1).single();
      if (error) throw error;
      return data as Pub;
    },
    refetchInterval: live ? 2000 : 10_000,
    refetchIntervalInBackground: live,
  });
}

// 단어가 들어간 상태(함수). 판·단계가 바뀔 때마다 다시 받고, 진행 중엔 30초마다(투표 중엔 6초) 불러서 "보고 있는 네루"로 세어짐
export function useTabooState<T extends ViewerState | AdminState>(pub: Pub | undefined) {
  const { channelId, isLoggedIn } = useAuth();
  const active = !!pub && pub.status !== "end";
  return useQuery({
    queryKey: ["taboo", "state", channelId, pub?.game_id, pub?.status, pub?.status === "vote" ? pub.rev : 0, pub?.wrong],
    queryFn: () => tabooCall<T>({ action: "state" }),
    enabled: isLoggedIn && !!pub,
    placeholderData: keepPreviousData,
    refetchInterval: pub?.status === "vote" ? 6000 : active ? 30_000 : 60_000,
  });
}

// 서버 시각과의 차이를 맞춘 지금 시각(ms)
let clockOffset = 0;
export function syncClock(serverNow: number | undefined, receivedAt: number) {
  if (serverNow) clockOffset = serverNow - receivedAt;
}
export function useNow(everyMs = 250) {
  const [now, setNow] = useState(() => Date.now() + clockOffset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + clockOffset), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

export const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);
export function secondsLeft(pub: Pub | undefined, now: number) {
  if (!pub) return 0;
  if (pub.status === "vote") return Math.max(0, Math.ceil((ms(pub.vote_ends_at) - now) / 1000));
  if (pub.status === "play") return pub.paused_left ?? Math.max(0, Math.ceil((ms(pub.ends_at) - now) / 1000));
  return 0;
}
export const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
export const windowCount = (pub: Pub, now: number) => (pub.win_start && now - ms(pub.win_start) < WINDOW_MS ? Math.min(pub.win_count, pub.need) : 0);

// 투표·판 시간이 다 되면 서버에 알려서 다음 단계로 넘김(여러 명이 불러도 한 번만 처리됨)
export function useDeadlineTick(pub: Pub | undefined, now: number, onDone: () => void) {
  const last = useRef(0);
  const due = !!pub && ((pub.status === "vote" && now >= ms(pub.vote_ends_at)) || (pub.status === "play" && pub.paused_left === null && now >= ms(pub.ends_at)));
  useEffect(() => {
    if (!due || Date.now() - last.current < 2000) return;
    last.current = Date.now();
    tabooCall({ action: "tick" }).then(onDone).catch(() => undefined);
  }, [due, now, onDone]);
}

// 값이 바뀐 순간부터 잠깐(ms) true — 적발 연출용. 처음 화면을 열었을 때 있던 값은 무시
export function useFlash(value: string | null | undefined, forMs: number) {
  const [on, setOn] = useState(false);
  const prev = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (value === undefined) return;
    const first = prev.current === undefined;
    const changed = prev.current !== value;
    prev.current = value;
    if (first || !changed || !value) return;
    setOn(true);
    const t = setTimeout(() => setOn(false), forMs);
    return () => clearTimeout(t);
  }, [value, forMs]);
  return on;
}

const ERR: Record<string, string> = {
  invalid_word: `한글·영어·숫자로 ${MAX_WORD}글자까지 쓸 수 있어요.`,
  invalid_line: "예시 문장은 40자까지 쓸 수 있어요.",
  line_without_word: "예시 문장에 제보한 단어를 넣어주세요.",
  blocked: "쓸 수 없는 말이 들어 있어요.",
  too_many: "아직 안 쓴 제보가 5개 있어요. 하나를 지우고 다시 보내주세요.",
  duplicate: "이미 나온 단어예요. 다른 말로 제보해 주세요.",
  already_candidate: "이미 후보로 나온 단어라 지울 수 없어요.",
  closed: "이미 다음 단계로 넘어갔어요.",
  paused: "잠깐 멈춘 상태예요.",
  locked: "유진이 정답을 입력하고 있어요.",
  active: "이미 진행 중인 판이 있어요.",
  no_chance: "정답 기회를 다 썼어요.",
  same: "이미 틀린 답이에요.",
  empty: "정답을 입력해 주세요.",
  too_fast: "너무 빨라요. 잠시 후에 다시 눌러주세요.",
  banned: "이용이 제한된 계정이에요.",
  unauthorized: "로그인이 필요해요.",
};
export const tabooErr = (e: unknown) => ERR[e instanceof ApiError ? String(e.body.error ?? "") : ""] ?? "처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
