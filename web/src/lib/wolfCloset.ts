// 늑대와 양떼 옷장 — 품목 이름·등급, 상자 확률·가격, 내 옷장(가진 것·털실) 조회.
// 뽑기·값·중복 처리는 전부 서버(DB 0147_wolf_closet.sql)가 함. 여기 숫자는 보여 주기용이라, 바꿀 땐 DB와 같이 고칠 것.
import { useQuery } from "@tanstack/react-query";
import { apiFetch, useAuth } from "./auth";
import { API } from "./config";
import type { Look } from "./wolf";

export type ItemPart = "hair" | "outfit" | "acc" | "skin" | "body" | "eyes";
export type Tier = 0 | 1 | 2;
// id: "부위:모양 번호"(chars/index.json의 s) — 모양을 가지면 첫 번째 색을 입고, 나머지 색은 하나씩 삼. tier -1은 처음부터 모두 가진 기본
export type ClosetItem = { id: string; part: ItemPart; s: number; name: string; tier: ItemTier };

export const BOX_PRICE = 500;
export const COLOR_PRICE = 500; // 색 하나 여는 값(원래 색·물들이기 모두)
export const PART_NAME: Record<ItemPart, string> = { hair: "머리", outfit: "옷", acc: "액세서리", skin: "스페셜", body: "피부", eyes: "눈" };
// pct: 나올 확률(%) · yarn: 이미 있을 때 받는 털실 · cost: 털실로 바꿀 때
export const TIERS: { name: string; color: string; pct: number; yarn: number; cost: number }[] = [
  { name: "일반", color: "#aab4c6", pct: 65, yarn: 1, cost: 10 },
  { name: "희귀", color: "#5aa2ff", pct: 30, yarn: 3, cost: 20 },
  { name: "특별", color: "#ffc24d", pct: 5, yarn: 5, cost: 30 },
];
export const BASIC = { name: "기본", color: "#7ddcb4" };
// 이벤트 옷 — 상자에서 안 나오고 털실로도 못 바꿈. 이벤트 때 wolf_closet에 직접 넣어 줌(DB wolf_items 등급도 3)
export const EVENT = { name: "이벤트", color: "#ff8f73" };
export type ItemTier = -1 | Tier | 3;
export const isBoxTier = (t: ItemTier): t is Tier => t >= 0 && t <= 2;
export const tierOf = (t: ItemTier) => (t < 0 ? BASIC : t === 3 ? EVENT : TIERS[t as Tier]);

// 등급: 0 일반 · 1 희귀 · 2 특별 · 3 이벤트 · -1 기본(기본을 바꾸면 게임 서버 src/looks.ts의 BASIC도 같이)
const LIST: Record<ItemPart, [number, string, ItemTier][]> = {
  hair: [
    [1, "기본 짧은 머리", -1], [2, "볼륨 머리", 0], [3, "잔머리 삐침", 0], [4, "긴 생머리", -1], [5, "삐죽 머리", 1], [6, "짧은 가르마", 0],
    [7, "가운데 가르마", 0], [8, "풍성한 머리", 0], [9, "옆으로 넘긴 머리", 0], [10, "일자 앞머리", 0], [11, "뿔 묶음", 1], [12, "단발", 0],
    [13, "짧은 앞머리", 0], [14, "십자 스크래치", 1], [15, "옆가르마 긴 머리", 0], [16, "단정한 머리", 0], [17, "올린 앞머리", 0], [18, "한쪽 가림", 1],
    [19, "넓은 이마", 0], [20, "투블럭", 0], [21, "동물 귀", 2], [22, "바가지 머리", 0], [23, "양 갈래", 0], [24, "헝클 머리", 1],
    [25, "비스듬한 앞머리", 0], [26, "새싹 머리", 1], [27, "긴 염색", 1], [28, "고양이 귀", 2], [29, "뾰족 염색", 2],
  ],
  outfit: [
    [1, "티셔츠", -1], [2, "재킷", 0], [3, "명찰 셔츠", 0], [4, "주머니 티", 0], [5, "정장", 1], [6, "넥타이 정장", 1],
    [7, "겉옷 티", 0], [8, "요리사 옷", 1], [9, "정육점 옷", 1], [10, "남방", 0], [11, "카디건", 0], [12, "의사 가운", 1],
    [13, "앞치마", 0], [14, "무늬 니트", 0], [15, "도복", 1], [16, "죄수복", 1], [17, "수술복", 1], [18, "체크 남방", 0],
    [19, "경찰 제복", 1], [20, "후드티", 0], [21, "집업", 0], [22, "조끼", 0], [23, "줄무늬 잠옷", 1], [24, "꽃무늬 기모노", 2],
    [25, "기모노", 2], [26, "악단 제복", 1], [27, "긴 코트", 1], [28, "세일러복", 2], [29, "벨트 셔츠", 0], [30, "닌자복", 2],
    [31, "수영 바지", 1], [32, "비키니", 1], [33, "드레스", 2], [34, "늑대 가죽 망토", 2], [35, "여우 후드", 2], [36, "판다 후드", 2],
    [37, "양털 후드", 2], [38, "붉은 양", 3],
  ],
  acc: [
    [1, "무당벌레", 2], [2, "꿀벌", 2], [3, "백팩", 1], [4, "스냅백", 1], [5, "공룡 스냅백", 2], [6, "경찰 모자", 1],
    [7, "복면", 1], [8, "탐정 모자", 2], [9, "좀비 뇌", 2], [10, "머리 나사", 2], [11, "비니", 1], [12, "콧수염", 1],
    [13, "턱수염", 1], [14, "장갑", 1], [15, "안경", 1], [16, "외눈 안경", 1], [17, "마스크", 1], [18, "셰프 모자", 1],
    [19, "파티 고깔", 2],
    [20, "왕관", 2], [21, "천사 고리", 2], [22, "병아리", 1], [23, "토끼 귀", 1], [24, "양 뿔", 1], [25, "8비트 선글라스", 2],
  ],
  skin: [
    [0, "산타", 2], [1, "의사", 1], [2, "의사 2", 1], [3, "간호사", 1], [4, "간호사 2", 1], [5, "요리사", 2],
    [6, "요리사 2", 1], [7, "정육점", 1], [8, "정육점 2", 2], [9, "생선가게", 1], [10, "생선가게 2", 1], [11, "죄수", 1],
    [12, "죄수 2", 1], [13, "죄수 3", 2], [14, "경호원", 2], [15, "정장", 1], [16, "정장 2", 1], [17, "핼러윈 유령", 2],
    [18, "할머니", 2], [19, "꼬마 애비", 1], [20, "꼬마 미티", 1], [21, "꼬마 오스카", 1], [22, "꼬마 로미오", 1], [23, "꼬마 팀", 1],
    [24, "꼬마 캐런", 1], [25, "아담", 0], [26, "알렉스", 0], [27, "아멜리아", 0], [28, "애쉬", 0], [29, "밥", 0],
    [30, "브루스", 0], [31, "댄", 0], [32, "에드워드", 0], [33, "루시", 0], [34, "몰리", 0], [35, "피어", 0],
    [36, "롭", 0], [37, "로키", 0], [38, "새뮤얼", 0],
    [39, "개구리 잠옷", 2], [40, "호랑이 잠옷", 2], [41, "늑대 잠옷", 2], [42, "백호 잠옷", 2], [43, "청소부", 0], [44, "청소부 2", 0], [49, "뱀파이어", 2], // 45~48 후드는 옷 34~37로 옮김
  ],
  body: [[1, "갈색 피부", -1], [2, "밝은 피부", -1], [3, "살구 피부", 0], [4, "구릿빛 피부", 0], [5, "올리브 피부", 1], [6, "잿빛 피부", 1], [7, "햇볕 피부", 0], [8, "분홍 피부", 2], [9, "푸른 피부", 2]],
  eyes: [[1, "갈색 눈", -1], [2, "초록 눈", 0], [3, "연두 눈", 0], [4, "남색 눈", 0], [5, "호박색 눈", 0], [6, "파란 눈", 1], [7, "빛나는 눈", 2]],
};

export const CLOSET_ITEMS: ClosetItem[] = (Object.keys(LIST) as ItemPart[]).flatMap((part) => LIST[part].map(([s, name, tier]) => ({ id: `${part}:${s}`, part, s, name, tier })));
const BY_ID = new Map(CLOSET_ITEMS.map((i) => [i.id, i]));
// 스페셜에서 옷으로 옮긴 후드(DB를 옮기기 전에 뽑혀도 이름이 나오게)
const MOVED: Record<string, string> = { "skin:45": "outfit:34", "skin:46": "outfit:35", "skin:47": "outfit:36", "skin:48": "outfit:37" };
export const closetItem = (id: string) => BY_ID.get(MOVED[id] ?? id);
export const BOX_COUNT = CLOSET_ITEMS.filter((i) => isBoxTier(i.tier)).length;

// 색 — 옷마다 원래 있는 색은 "부위:모양#색 번호"(chars/index.json의 v), 물들이기는 부위마다 따로 "dye:부위#번호". 옷장에 품목과 같이 저장됨
export type DyePart = "hair" | "outfit" | "acc";
export const colorId = (part: ItemPart, s: number, v: number) => `${part}:${s}#${v}`;
export const dyeId = (part: DyePart, k: number) => `dye:${part}#${k}`;

// 안 가진 옷은 기본 옷으로, 안 산 색은 그 옷의 첫 번째 색으로(게임 서버 src/looks.ts도 똑같이 함). list: 부위의 외형 번호 → 모양(s)·색(v)
export function wearable(look: Look, owned: ReadonlySet<string>, list: (p: ItemPart) => { s: number; v: number }[]): Look {
  const pick = (p: ItemPart, none: number) => {
    const i = look[p];
    if (i < 0) return i;
    const all = list(p), x = all[i];
    if (!x) return none;
    const id = `${p}:${x.s}`;
    if (!owned.has(id) && BY_ID.get(id)?.tier !== -1) return none;
    const first = all.findIndex((y) => y.s === x.s);
    return i === first || owned.has(colorId(p, x.s, x.v)) ? i : first;
  };
  const dye = (p: DyePart, k = 0) => (k && !owned.has(dyeId(p, k)) ? 0 : k);
  return {
    ...look,
    hair: pick("hair", 0), outfit: pick("outfit", 0), acc: pick("acc", -1), skin: pick("skin", -1), body: pick("body", 0), eyes: pick("eyes", 0),
    hc: dye("hair", look.hc), oc: dye("outfit", look.oc), ac: dye("acc", look.ac),
  };
}
export const countItems = (owned: string[]) => owned.filter((id) => isBoxTier(BY_ID.get(id)?.tier ?? -1)).length;

export type ClosetState = { owned: string[]; yarn: number; tickets: number; balance: number };
export type Pull = { id: string; dup: boolean; yarn: number };
export type BoxResult = ClosetState & { items: Pull[] };

export const closetKey = (channelId: string | null) => ["wolf", "closet", channelId];
export function useCloset() {
  const { channelId } = useAuth();
  return useQuery({ queryKey: closetKey(channelId), queryFn: () => apiFetch<ClosetState>(API.wolfCloset), enabled: !!channelId, staleTime: 30_000 });
}
export const openBox = (n: 1 | 10, ticket: boolean) => apiFetch<BoxResult>(API.wolfCloset, { body: { action: "open", n, ...(ticket ? { ticket: true } : {}) } });
export const swapItem = (item: string) => apiFetch<ClosetState>(API.wolfCloset, { body: { action: "swap", item } });
export const buyColor = (color: string) => apiFetch<ClosetState>(API.wolfCloset, { body: { action: "color", color } });
export const CLOSET_ERROR: Record<string, string> = {
  insufficient_balance: "포인트가 부족해요.",
  no_ticket: "뽑기권을 다 썼어요.",
  not_enough_yarn: "털실이 부족해요.",
  already_owned: "이미 가진 옷이에요.",
  color_owned: "이미 연 색이에요.",
  item_missing: "먼저 이 옷을 얻어야 해요.",
  user_not_found: "이용할 수 없는 계정이에요.",
};
