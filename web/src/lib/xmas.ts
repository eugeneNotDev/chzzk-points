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
// page: 지금 장(0부터). 유진의 편지는 id 0, owner: true

// ---- 방송 화면 장 나누기 ----
// 글자 크기는 고정하고, 한 장에 안 들어가면 다음 장으로 넘김. 사진은 맨 마지막 장에 따로.
// 팬보드와 방송 화면이 같은 결과를 내야 해서, 화면을 재지 않고 글자 폭 표(개구 700)로 줄을 셈
export const LIVE_FONT = 36; // 방송 화면 편지 글자 크기(1080 기준)
const LINE = 908 / LIVE_FONT - 0.3; // 편지지 한 줄 폭(글자 크기의 배수, 조금 여유)
const ROWS = (h: number) => Math.floor(h / (LIVE_FONT * 1.6)); // 그 높이에 들어가는 줄 수
const ONE = ROWS(798), MANY = ROWS(706); // 한 장짜리 / 아래에 장 번호가 들어가는 장
function charW(ch: string) {
  const c = ch.codePointAt(0)!;
  if (c > 0x1f000 || (c >= 0x2600 && c < 0x27c0)) return 1.25; // 이모지
  if (ch === " ") return 0.279;
  if (".,:;'|·il".includes(ch)) return 0.33;
  if ("!()-j".includes(ch)) return 0.38;
  if ("mwMW".includes(ch)) return 0.93;
  if (c >= 65 && c < 91) return 0.7;
  if (c < 128) return 0.61;
  if (c >= 0x3131 && c < 0x3164) return c < 0x314f && !"ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄㄲㄸㅃㅆㅉㅍ".includes(ch) ? 0.56 : 0.92; // 낱글자(ㅋ ㅎ ㅠ)
  return ch === "…" ? 1 : 0.918;
}
const textW = (s: string) => [...s].reduce((t, ch) => t + charW(ch), 0);

type Row = { text: string; end: boolean }; // end: 문단의 마지막 줄
function wrapRows(body: string): Row[] {
  const rows: Row[] = [];
  for (const para of body.replace(/\r/g, "").trim().split("\n")) {
    let cur = "";
    const words = para.split(" ");
    for (let word of words) {
      // 한 줄보다 긴 낱말(ㅋㅋㅋ 등)은 화면에서도 글자 단위로 끊김
      while (textW(word) > LINE) {
        if (cur) {
          rows.push({ text: cur, end: false });
          cur = "";
        }
        let n = 0, w = 0;
        const chars = [...word];
        while (n < chars.length && w + charW(chars[n]) <= LINE) w += charW(chars[n++]);
        rows.push({ text: chars.slice(0, n).join(""), end: false });
        word = chars.slice(n).join("");
      }
      const next = cur ? `${cur} ${word}` : word;
      if (textW(next) > LINE) {
        rows.push({ text: cur, end: false });
        cur = word;
      } else cur = next;
    }
    rows.push({ text: cur, end: true });
  }
  return rows;
}

// one: 한 장으로 끝날 때 들어가는 줄 수, many: 여러 장일 때(아래에 장 번호가 들어감) 줄 수
export function splitPages(body: string, one = MANY, many = MANY): string[] {
  let rows = wrapRows(body);
  const join = (rs: Row[]) => rs.map((r, i) => r.text + (i === rs.length - 1 ? "" : r.end ? "\n" : " ")).join("").trim();
  if (rows.length <= one) return [join(rows)];
  const pages: string[] = [];
  while (rows.length) {
    while (rows.length && !rows[0].text.trim()) rows = rows.slice(1); // 장 첫머리의 빈 줄은 뺌
    if (!rows.length) break;
    const left = Math.ceil(rows.length / many);
    let cut = Math.min(many, rows.length);
    if (left > 1) {
      // 마지막 장만 텅 비지 않게 고르게 나누되, 되도록 문단이 끝나는 곳에서 끊음
      const even = Math.ceil(rows.length / left);
      for (const d of [0, 1, -1, 2, -2]) {
        const n = even + d;
        if (n > 2 && n <= many && rows.length - n <= many * (left - 1) && rows[n - 1].end) {
          cut = n;
          break;
        }
        if (d === -2) cut = Math.min(many, even);
      }
    }
    pages.push(join(rows.slice(0, cut)));
    rows = rows.slice(cut);
  }
  return pages;
}

export type LivePage = { text: string; photos: boolean };
export function letterPages(l: { body: string; photos: number; owner?: boolean }): LivePage[] {
  const pages: LivePage[] = l.body.trim() ? splitPages(l.body, l.owner || l.photos ? MANY : ONE).map((text) => ({ text, photos: false })) : [];
  if (l.photos) pages.push({ text: "", photos: true });
  return pages.length ? pages : [{ text: "", photos: false }];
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
