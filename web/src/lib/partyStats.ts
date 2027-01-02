// 시참 게임(폭탄 돌리기·무궁화)의 내 전적과 업적
import { useQuery } from "@tanstack/react-query";
import { apiFetch, useAuth } from "./auth";
import { API } from "./config";

export type PartyStats = { games: number; wins: number; points: number; ach: { got: string[]; n: Record<string, number> } };
export function usePartyStats(game: "bomb" | "mugung", enabled: boolean) {
  const { channelId } = useAuth();
  return useQuery({ queryKey: ["party", game, "stats", channelId], queryFn: () => apiFetch<PartyStats>(`${API.partyStats}?game=${game}`), enabled: enabled && !!channelId, staleTime: 10_000 });
}
