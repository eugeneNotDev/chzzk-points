// 유진 어워드 — 서버(award 함수) 호출과 공통 값.
// 지금 띄울 화면은 공개 테이블 한 줄(award_public)을 실시간으로 읽음. 득표수는 발표 전엔 어디에도 안 내려옴.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch, ApiError, useAuth } from "./auth";
import { API, SUPABASE_URL } from "./config";
import { useTableRefetch } from "./realtime";
import { supabase } from "./supabase";

// 베타 전용. 본 사이트에 열려면 true로(nav.ts의 beta: true도 같이 빼기)
export const AWARD_ENABLED: boolean = import.meta.env.MODE !== "live";

const BUCKET = "award-clips";
export const MAX_MB = 50;
export const MAX_CLIPS = 6;

export type Scene = "open" | "intro" | "clip" | "vote" | "win" | "fin";
// 화면마다 채워지는 칸이 다름(서버 show 참고)
export type Data = {
  cats?: { name: string; descr: string }[];
  wins?: { name: string; title: string; nick: string }[];
  no?: number;
  of?: number;
  total?: number;
  name?: string;
  descr?: string;
  pick?: boolean;
  title?: string;
  nick?: string;
  src?: string;
  pct?: number | null;
  clips?: { id: number; title: string; src: string }[];
  others?: { id: number; n: number; title: string; pct: number | null }[];
};
export type Pub = {
  is_open: boolean;
  scene: Scene;
  cat_id: number | null;
  n: number;
  votes: number;
  vote_ends_at: string | null;
  cmd: "play" | "pause" | "restart";
  cmd_rev: number;
  data: Data;
};
export type Clip = { id: number; title: string; nick: string; src: string };
export type Cat = { id: number; name: string; descr: string; pick: boolean; vote_ends_at: string | null; winner_id: number | null; clips: Clip[] };

export const awardCall = <T = { ok: boolean }>(payload: Record<string, unknown>) => apiFetch<T>(API.award, { body: payload });

// live(방송 화면)면 실시간 연결이 끊겨도 2초 안에 따라잡게 자주 확인
export function usePub(live = false) {
  useTableRefetch("award_public", [["award", "pub"]], { minIntervalMs: 150, settleMs: 0 });
  return useQuery({
    queryKey: ["award", "pub"],
    queryFn: async () => {
      const { data, error } = await supabase.from("award_public").select("*").eq("id", 1).single();
      if (error) throw error;
      return data as Pub;
    },
    refetchInterval: live ? 2000 : 10_000,
    refetchIntervalInBackground: live,
  });
}

export function useMine(pub: Pub | undefined, enabled: boolean) {
  const { channelId } = useAuth();
  return useQuery({
    queryKey: ["award", "mine", channelId, pub?.cat_id, pub?.scene, pub?.vote_ends_at],
    queryFn: () => awardCall<{ now: number; myVote: number | null }>({ action: "state" }),
    enabled: enabled && !!pub,
  });
}
export const useCats = () => useQuery({ queryKey: ["award", "cats"], queryFn: () => awardCall<{ now: number; cats: Cat[] }>({ action: "state" }) });

// 서버 시각에 맞춘 남은 초
export function useSecondsLeft(endsAt: string | null | undefined) {
  const { data: offset = 0 } = useQuery({
    queryKey: ["award", "clock"],
    queryFn: async () => {
      const t = Date.now();
      const { now } = await awardCall<{ now: number }>({ action: "now" });
      return now - (t + Date.now()) / 2;
    },
    staleTime: Infinity,
  });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [endsAt]);
  return endsAt ? Math.max(0, Math.ceil((Date.parse(endsAt) - now - offset) / 1000)) : 0;
}
export const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

// ── 영상 ──
export const fileUrl = (src: string) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${src}`;
// 유튜브 주소 → 영상 번호와 시작 초(?t=1m20s, ?t=80, ?start=80)
export function youtube(src: string) {
  if (!/^https:/.test(src)) return null;
  try {
    const u = new URL(src);
    const id = u.hostname === "youtu.be" ? u.pathname.slice(1) : (u.searchParams.get("v") ?? /^\/(?:shorts|live|embed)\/([\w-]+)/.exec(u.pathname)?.[1]);
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    const t = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get("t") ?? u.searchParams.get("start") ?? "");
    return { id, start: t ? Number(t[1] ?? 0) * 3600 + Number(t[2] ?? 0) * 60 + Number(t[3] ?? 0) : 0 };
  } catch {
    return null;
  }
}

export async function uploadClip(file: File) {
  const { path, token } = await awardCall<{ path: string; token: string }>({ action: "upload", fileName: file.name, sizeBytes: file.size });
  const { error } = await supabase.storage.from(BUCKET).uploadToSignedUrl(path, token, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

const ERR: Record<string, string> = {
  closed: "투표가 이미 마감됐어요.",
  voting: "투표를 먼저 마감해 주세요.",
  need_two: "투표하려면 후보가 2개 이상 있어야 해요.",
  too_many: `후보는 상마다 ${MAX_CLIPS}개까지 넣을 수 있어요.`,
  invalid_title: "제목은 1~24자로 적어주세요.",
  invalid_nick: "닉네임은 20자까지 적을 수 있어요.",
  invalid_src: "유튜브 주소만 넣을 수 있어요. 치지직 클립은 영상 파일로 올려주세요.",
  unsupported_file_type: "mp4나 webm 영상만 올릴 수 있어요.",
  file_too_large: `영상은 ${MAX_MB}MB까지 올릴 수 있어요.`,
  too_fast: "너무 빨라요. 잠시 후에 다시 눌러주세요.",
};
export const awardErr = (e: unknown) => ERR[e instanceof ApiError ? String(e.body.error ?? "") : ""] ?? "처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
