// 운세 — 서버(luck 함수) 호출과 공통 값.
// 지금 차례·연 칸·띄운 쪽지는 공개 테이블 한 줄(luck_public)을 실시간으로 읽고, 내 신청·쪽지·신청 목록은 함수로 받음.
import { useEffect } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError, useAuth } from "./auth";
import { API } from "./config";
import { kstToday } from "./format";
import { supabase } from "./supabase";

// 베타 전용. 본 사이트에 열려면 true로(nav.ts의 beta: true도 같이 빼기)
export const LUCK_ENABLED: boolean = import.meta.env.MODE !== "live";
export const MAX_NOTE = 100;

export type Pub = {
  taking: boolean;
  turn: number | null;
  nick: string | null;
  phase: "idle" | "pick" | "open";
  picks: number;
  items: number[]; // 이미 연 칸의 물건만
  chat: boolean;
  air: { i: number; x: string }[];
  rev: number;
};
export type Note = { id: number; x: string; at: number; seen: boolean };
export type Row = { id: number; nick: string };
export type OwnerState = { turn: number | null; queue: Row[]; done: Row[]; items: number[] | null; notes: Note[] };
export type MyState = { turn: number | null; mine: { status: "wait" | "now" | "done"; ahead: number } | null; waiting: number; notes: Note[] };

export const luckCall = <T = { ok: boolean }>(payload: Record<string, unknown>) => apiFetch<T>(API.luck, { body: payload });

const PUB_KEY = ["luck", "pub"];
let channelSeq = 0;
// 실시간으로 온 값을 다시 불러오지 않고 바로 씀. 연결이 끊겨도 따라잡게 따로 확인함(방송 화면은 1.5초, 팬보드는 4초)
export function useLuckPub(live = false) {
  const qc = useQueryClient();
  useEffect(() => {
    const ch = supabase
      .channel(`rt_luck_${++channelSeq}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "luck_public" }, (m) => {
        const next = m.new as Pub;
        if (!next?.phase || !next.items || !next.air) return void qc.invalidateQueries({ queryKey: PUB_KEY });
        qc.setQueryData<Pub>(PUB_KEY, (old) => (old && old.rev >= next.rev ? old : next));
      })
      .subscribe();
    return () => void supabase.removeChannel(ch);
  }, [qc]);
  return useQuery({
    queryKey: PUB_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("luck_public").select("taking, turn, nick, phase, picks, items, chat, air, rev").eq("id", 1).single();
      if (error) throw error;
      // 받아 오는 사이 실시간으로 더 새 값이 왔으면 그걸 유지
      const old = qc.getQueryData<Pub>(PUB_KEY);
      return old && old.rev > data.rev ? old : (data as Pub);
    },
    refetchInterval: live ? 1500 : 4000,
    refetchIntervalInBackground: live,
  });
}

export function useLuckState<T extends OwnerState | MyState>(pub: Pub | undefined) {
  const { channelId, isLoggedIn } = useAuth();
  return useQuery({
    queryKey: ["luck", "state", channelId, pub?.rev],
    queryFn: () => luckCall<T>({ action: "state" }),
    enabled: isLoggedIn && !!pub,
    placeholderData: keepPreviousData,
  });
}

// 1월엔 신년 운세, 나머지는 오늘의 운세
export const luckTitle = () => {
  const t = kstToday();
  return t.slice(5, 7) === "01" ? `${t.slice(0, 4)}년 신년 운세` : "오늘의 운세";
};
export const isNewYear = () => kstToday().slice(5, 7) === "01";

// 15초 안에 이어 보낸 쪽지는 한 묶음 — 묶음의 첫 쪽지인지
export const isFirst = (notes: Note[], i: number) => i === 0 || notes[i].at - notes[i - 1].at > 15_000;
// 쪽지를 눌렀을 때 방송에 떠 있을 쪽지들. 떠 있던 걸 누르면 그것만 빼고, 새로 누르면 같은 묶음의 앞말까지 같이(다른 묶음이면 새로 시작)
export function toggleNote(notes: Note[], on: number[], id: number): number[] {
  if (on.includes(id)) return on.filter((x) => x !== id);
  const i = notes.findIndex((n) => n.id === id);
  if (i < 0) return on;
  let s = i;
  while (!isFirst(notes, s)) s--;
  let e = i;
  while (e + 1 < notes.length && !isFirst(notes, e + 1)) e++;
  const group = notes.slice(s, e + 1).map((n) => n.id);
  const kept = on.length && on.every((x) => group.includes(x)) ? on : [];
  // 이미 떠 있는 마지막 말 뒤부터만 더함(일부러 뺀 말이 다시 안 붙게)
  const last = Math.max(-1, ...kept.map((x) => notes.findIndex((n) => n.id === x)).filter((k) => k < i));
  const add = notes.slice(Math.max(s, last + 1), i + 1).map((n) => n.id);
  return [...new Set([...kept, ...add])].sort((a, b) => a - b);
}

const ERR: Record<string, string> = {
  not_taking: "지금은 신청을 받지 않아요.",
  used: "오늘은 이미 봤어요. 내일 다시 신청해 주세요.",
  joined: "이미 신청했어요.",
  nobody: "기다리는 네루가 없어요.",
  not_turn: "지금은 차례가 아니에요.",
  invalid_cards: "카드 3장을 골라주세요.",
  invalid_text: `쪽지는 ${MAX_NOTE}자까지 쓸 수 있어요.`,
  too_many: "쪽지를 너무 많이 보냈어요.",
  changed: "그사이 바뀌었어요. 다시 눌러주세요.",
  too_fast: "너무 빨라요. 잠시 후에 다시 눌러주세요.",
  banned: "이용이 제한된 계정이에요.",
  unauthorized: "로그인이 필요해요.",
};
export const luckErr = (e: unknown) => ERR[e instanceof ApiError ? String(e.body.error ?? "") : ""] ?? "처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
