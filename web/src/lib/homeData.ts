// 홈 화면에서 쓰는 데이터 조회(공지·랭킹·게시판·스케줄). 다른 페이지에서도 재사용할 수 있게 훅으로 분리.
import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { API, STORAGE } from "./config";
import { apiFetch, useAuth } from "./auth";
import { kstToday } from "./format";
import { readStorage, writeStorage } from "./storage";
import { useMe, useTitles, type Me, type TitleRow } from "./queries";
import type { SpecialTitle } from "../components/TitleBadge";

export type NoticeRow = { id: number; title: string | null; pinned_at: string | null; created_at: string };

// 홈 공지 미리보기 — 고정 공지를 맨 위에, 나머지는 최신순으로 채워서 고정 포함 total개만(홈은 7개)
export function useNoticePreview(total = 6) {
  return useQuery({
    queryKey: ["notices", "preview", total],
    staleTime: 60_000,
    queryFn: async () => {
      const cols = "id, title, pinned_at, created_at";
      const [pinned, recent] = await Promise.all([
        supabase.from("notices").select(cols).not("pinned_at", "is", null).order("pinned_at", { ascending: true }).limit(total),
        supabase.from("notices").select(cols).is("pinned_at", null).order("created_at", { ascending: false }).limit(total),
      ]);
      if (pinned.error) throw pinned.error;
      if (recent.error) throw recent.error;
      return [...(pinned.data ?? []), ...(recent.data ?? [])].slice(0, total) as NoticeRow[];
    },
  });
}

export type RankingRow = {
  channel_id: string;
  channel_name: string | null;
  total_points: number;
  is_public: boolean;
  tier_title_name: string | null;
  tier_title_color: string | null;
  shop_title_name: string | null;
  shop_title_color: string | null;
  special_titles: SpecialTitle[] | null;
  admin_view?: boolean;
  // 비공개인 내 줄을 내 화면에서만 내 이름·칭호로 채운 것(다른 사람에겐 그대로 "비공개")
  self_private?: boolean;
};

// 관리자: 랭킹에서 비공개 유저 가리기(방송 화면용) — 이 브라우저에 기억, 랭킹·홈이 같이 바뀜
const MASK_EVENT = "rank-mask-private";
export function usePrivateMask() {
  const [on, setOn] = useState(() => readStorage(STORAGE.rankMaskPrivate) === "1");
  useEffect(() => {
    const sync = () => setOn(readStorage(STORAGE.rankMaskPrivate) === "1");
    window.addEventListener(MASK_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(MASK_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const set = useCallback((v: boolean) => {
    writeStorage(STORAGE.rankMaskPrivate, v ? "1" : null);
    window.dispatchEvent(new Event(MASK_EVENT));
  }, []);
  return [on, set] as const;
}

// 이번 달 시즌 — 매달 1일 0시(한국 시간)에 0점부터. D-day는 말일까지 남은 날
export function useSeason() {
  const [y, m, d] = kstToday().split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { month: m, nextMonth: m === 12 ? 1 : m + 1, lastDay: last, dday: last - d };
}

// 이번 달 랭킹(이번 달에 번 포인트). 관리자면 비공개 유저도 실제 이름으로(admin-ranking), 아니면 공개 뷰.
// 관리자가 "비공개 가리기"를 켜면 비공개 유저를 다른 사람이 보는 것처럼 가림.
export function useRanking(limit: number) {
  const { isAdmin, channelId } = useAuth();
  const me = useMe().data;
  const titles = useTitles().data;
  const [mask] = usePrivateMask();
  // 비공개 유저의 줄은 서버가 이름·칭호를 빼고 보냄 — 내 줄이면 내 화면에서만 내 정보로 채움
  const select = useCallback(
    (rows: RankingRow[]) => {
      if (isAdmin && mask) return rows.map((r) => (r.is_public === false ? maskRow(r) : r));
      return me && !me.isPublic ? rows.map((r) => (!r.admin_view && r.is_public === false && isMyRankingRow(r, channelId) ? fillMyPrivateRow(r, me, titles) : r)) : rows;
    },
    [me, titles, channelId, isAdmin, mask],
  );
  return useQuery({
    select,
    queryKey: ["ranking", "monthly", limit, isAdmin ? channelId : "public"],
    staleTime: 15_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      if (isAdmin) {
        try {
          const body = await apiFetch<{ rows: RankingRow[] }>(`${API.adminRanking}?limit=${limit}`);
          if (Array.isArray(body.rows)) return body.rows.map((r) => ({ ...r, admin_view: true }));
        } catch {
          /* 공개 랭킹으로 */
        }
      }
      const { data, error } = await supabase
        .from("ranking_monthly")
        .select("channel_id, channel_name, total_points, is_public, tier_title_name, tier_title_color, shop_title_name, shop_title_color, special_titles")
        .order("total_points", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []) as RankingRow[];
    },
  });
}

function maskRow(r: RankingRow): RankingRow {
  return { ...r, channel_name: "비공개", tier_title_name: null, tier_title_color: null, shop_title_name: null, shop_title_color: null, special_titles: null, admin_view: false };
}

function fillMyPrivateRow(r: RankingRow, me: Me, titles: TitleRow[] | undefined): RankingRow {
  const shop = me.selectedTitleId ? titles?.find((t) => t.id === me.selectedTitleId) : undefined;
  // 랭킹 뷰와 같은 순서 — 관리자 고정 칭호가 있으면 그게 먼저, 아니면 장착한 것
  const sp = me.specialTitles?.find((s) => s.forced) ?? me.specialTitles?.find((s) => s.id === me.selectedSpecialId);
  return {
    ...r,
    channel_name: me.channelName || r.channel_name,
    tier_title_name: me.tierTitleName,
    tier_title_color: me.tierTitleColor,
    shop_title_name: shop?.name ?? null,
    shop_title_color: shop?.color ?? null,
    special_titles: sp ? [{ name: sp.name, color: sp.color }] : null,
    self_private: true,
  };
}

export function isMyRankingRow(row: RankingRow, myChannelId: string | null) {
  if (!myChannelId || !row.channel_id) return false;
  if (row.channel_id === myChannelId) return true;
  const rankKey = readStorage(STORAGE.rankKey);
  return !!rankKey && row.channel_id === rankKey;
}

export type BoardPost = {
  id: number;
  hidden: boolean;
  title: string;
  author: string;
  staff: boolean;
  commentCount: number;
  likeCount: number;
  hasImages: boolean;
  createdAt: string;
  mine: boolean;
  board: "free" | "review";
};

async function fetchBoard(board: "free" | "review") {
  const data = await apiFetch<{ posts: Omit<BoardPost, "board">[] }>(API.board, { body: { action: "list", board, page: 0 } });
  return (data.posts ?? []).filter((p) => !p.hidden).map((p) => ({ ...p, board }));
}

export function useBoardPreview(tab: "all" | "free" | "review", limit = 5) {
  const { channelId } = useAuth();
  return useQuery({
    queryKey: ["board", "preview", tab, limit, channelId],
    staleTime: 30_000,
    queryFn: async () => {
      const posts =
        tab === "all"
          ? (await Promise.all([fetchBoard("free"), fetchBoard("review")])).flat().sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
          : await fetchBoard(tab);
      return posts.slice(0, limit);
    },
  });
}

export function isBoardPostNew(p: BoardPost) {
  if (p.mine || Date.now() - new Date(p.createdAt).getTime() >= 86_400_000) return false;
  try {
    const seen = JSON.parse(readStorage(STORAGE.boardSeen) || "[]");
    return !(Array.isArray(seen) && seen.includes(p.id));
  } catch {
    return true;
  }
}

export type ScheduleRow = { day: string; kind: "live" | "off" | string; start_time: string | null; title: string | null; memo: string | null };

export function useUpcomingSchedule() {
  return useQuery({
    queryKey: ["schedule", "upcoming"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const today = kstToday();
      const { data, error } = await supabase
        .from("broadcast_schedule")
        .select("day, kind, start_time, title, memo")
        .gte("day", today)
        .order("day", { ascending: true })
        .limit(14);
      if (error) throw error;
      const rows = (data ?? []) as ScheduleRow[];
      return {
        today: rows.find((r) => r.day === today) ?? null,
        next: rows.find((r) => r.day > today && r.kind === "live") ?? null,
      };
    },
  });
}
