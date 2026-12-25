// 크리스마스 편지 트리 — 서버(xmas-letters 함수) 호출과 공통 값.
// 편지 내용은 쓴 사람·관리자만 받음. 트리에는 별(닉네임·별빛·날짜·사진 장수)만 나옴.
import { useQuery } from "@tanstack/react-query";
import { apiFetch, ApiError, useAuth } from "./auth";
import { API } from "./config";

export type Star = { id: number; nick: string; color: number; twinkle: number; at: string; photos: number; mine: boolean };
export type MyLetter = {
  id: number;
  body: string;
  images: string[];
  imageUrls: string[];
  anonymous: boolean;
  color: number;
  twinkle: number;
  at: string;
  updatedAt: string;
};
export type TreeState = {
  count: number;
  goal: number;
  reward: number;
  deadline: string;
  closed: boolean;
  serverNow: string;
  ownerOpen: boolean;
  stars: Star[];
  mine: MyLetter | null;
};
export type AdminLetter = {
  id: number;
  realNick: string;
  anonymous: boolean;
  body: string;
  imageUrls: string[];
  color: number;
  at: string;
  updatedAt: string;
};

// 방송 화면(OBS)에 지금 열려 있는 편지 — 봉인 중(open: false)에도 글·사진은 미리 받아 둠(펼칠 때 바로 보이게). photo는 크게 보는 사진 번호(없으면 null)
export type LiveShow = { id: number; n: number; total: number; nick: string; color: number; at: string; open: boolean; body: string; imageUrls: string[]; photo: number | null; owner?: boolean; page?: number };
// 유진의 편지는 id 0, owner: true, page: 지금 장(0부터)

// 긴 편지를 방송 화면 한 장씩으로 나눔 — 팬보드와 방송 화면이 같은 함수를 써서 장 수가 항상 같음.
// 한 줄에 31자쯤, 한 장에 11줄까지. 문단에서 나누고, 문단이 한 장보다 길면 문장 끝에서 나눔
export function splitPages(body: string): string[] {
  const PER = 31, MAX = 11;
  const lines = (s: string) => Math.max(1, Math.ceil(s.length / PER));
  const parts = body.trim().split("\n").flatMap((p) => {
    if (lines(p) <= MAX) return [p];
    const out: string[] = [];
    let cur = "";
    for (const w of p.split(/(?<=[.!?…])\s+/).flatMap((x) => (lines(x) > MAX ? (x.match(new RegExp(`.{1,${PER * MAX}}(?:\\s+|$)|.{1,${PER * MAX}}`, "gs")) ?? [x]) : [x]))) {
      if (cur && lines(`${cur} ${w}`) > MAX) {
        out.push(cur);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    return [...out, cur];
  });
  // 마지막 장만 텅 비지 않게 장마다 비슷한 양으로
  const total = parts.reduce((t, p) => t + lines(p), 0);
  const goal = Math.min(MAX, Math.ceil(total / Math.ceil(total / MAX)) + 1);
  const pages: string[] = [];
  let cur: string[] = [], n = 0;
  for (const p of parts) {
    const l = lines(p);
    if (cur.length && n + l > goal) {
      pages.push(cur.join("\n").trim());
      cur = [];
      n = 0;
    }
    if (!cur.length && !p.trim()) continue; // 장 첫머리의 빈 줄은 뺌
    cur.push(p);
    n += l;
  }
  if (cur.length) pages.push(cur.join("\n").trim());
  return pages.length ? pages : [""];
}

export const MAX_LETTER = 500;
export const MAX_LETTER_IMAGES = 3;

// 별빛 색 — [이름, 별 색, 번짐, 고르는 칸 색, 카드 모서리 번짐]
export const STAR_COLORS: [string, string, string, string, string][] = [
  ["금빛", "#fff6d6", "rgba(255,230,160,.35)", "#f2c230", "rgba(242,194,48,.24)"],
  ["분홍", "#ffd9e6", "rgba(255,150,190,.3)", "#ff8fb5", "rgba(255,143,181,.22)"],
  ["하늘", "#d8e6ff", "rgba(150,185,255,.35)", "#8fbcff", "rgba(143,188,255,.24)"],
  ["흰빛", "#ffffff", "rgba(220,230,255,.3)", "#e9edf5", "rgba(233,237,245,.16)"],
  ["보라", "#e6dcff", "rgba(180,160,255,.3)", "#b6a2ff", "rgba(182,162,255,.24)"],
  ["민트", "#d6fff0", "rgba(120,240,200,.28)", "#5fe6b8", "rgba(95,230,184,.2)"],
];
export const TWINKLES = ["은은하게", "반짝반짝", "숨쉬기"] as const;

export const xmasCall = <T>(payload: Record<string, unknown>) => apiFetch<T>(API.xmas, { body: payload });

// 방송 화면이 1초마다 부름. 이미 받은 편지면 서버가 상태만 보내므로 내용은 가지고 있던 걸 그대로 씀
let liveCache: LiveShow | null = null;
export async function fetchLiveShow(key: string) {
  const { show } = await xmasCall<{ show: (Partial<LiveShow> & Pick<LiveShow, "id" | "open" | "photo">) | null }>({ action: "live-show", key, have: liveCache?.id ?? null });
  liveCache = show && (show.nick === undefined ? (liveCache?.id === show.id ? { ...liveCache, ...show } : null) : (show as LiveShow));
  return liveCache;
}

export function useTree() {
  const { channelId } = useAuth();
  return useQuery({
    queryKey: ["xmas", "tree", channelId],
    queryFn: () => xmasCall<TreeState>({ action: "tree" }),
    refetchInterval: 30_000,
  });
}

const ERR: Record<string, string> = {
  closed: "편지 받기가 끝났어요.",
  empty: "글이나 사진 중 하나는 있어야 해요.",
  invalid_body: `편지는 ${MAX_LETTER}자까지 쓸 수 있어요.`,
  invalid_images: "사진이 올바르지 않아요. 다시 골라주세요.",
  unsupported_file_type: "jpg·png·gif·webp 사진만 올릴 수 있어요.",
  file_too_large: "사진 용량이 너무 커요. (5MB까지)",
  too_fast: "너무 빨라요. 잠시 후에 다시 시도해주세요.",
  already: "이미 편지를 걸었어요. 새로고침해 주세요.",
  banned: "이용이 제한된 계정이에요.",
  unauthorized: "로그인이 필요해요.",
};
export const xmasErrText = (e: unknown) => {
  const code = e instanceof ApiError ? String(e.body.error ?? "") : "";
  return ERR[code] || "처리하지 못했어요. 잠시 후 다시 시도해주세요.";
};

// 남은 시간 "2일 5시간" / "3시간 12분" / "12분"
export function leftText(ms: number) {
  if (ms <= 0) return "0분";
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d > 0) return `${d}일 ${h}시간`;
  if (h > 0) return `${h}시간 ${mm}분`;
  return `${mm}분`;
}

export function dayText(iso: string) {
  const d = new Date(iso);
  const k = new Date(d.getTime() + 9 * 3600_000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
}
