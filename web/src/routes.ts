// 화면 목록(주소 → 화면).
// 화면마다 따로 불러와서(lazy) 처음 접속할 때 받는 양을 줄이고, 첫 화면이 뜬 뒤 한가할 때 나머지 화면도
// 미리 받아둠(preloadPages) — 메뉴를 옮길 때 "불러오는 중"이 깜빡이지 않고 바로 넘어가게.
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { LIFE_ENABLED } from "./lib/life";
import { WOLF_ENABLED } from "./lib/wolf";
import { TABOO_ENABLED } from "./lib/taboo";
import { MEET_ENABLED } from "./lib/meet";
import { LUCK_ENABLED } from "./lib/luck";
import { BOMB_ENABLED } from "./lib/bomb";
import { MUGUNG_ENABLED } from "./lib/mugung";
import { AWARD_ENABLED } from "./lib/award";
import { CAFE } from "./cafe/on";
import { instantLazy } from "./lib/instantLazy";

type Loader = () => Promise<{ default: ComponentType }>;
const LOADERS: Record<string, Loader> = {
  "notice.html": () => import("./pages/notice/Notice"),
  "schedule.html": () => import("./pages/schedule/Schedule"),
  "attendance.html": () => import("./pages/attendance/Attendance"),
  "ranking.html": () => (CAFE ? import("./cafe/Ranking") : import("./pages/Ranking")),
  "freebox.html": () => import("./pages/Freebox"),
  "mypage.html": () => import("./pages/mypage/MyPage"),
  "shop.html": () => import("./pages/shop/Shop"),
  "titles.html": () => import("./pages/shop/Titles"),
  "predict.html": () => import("./pages/predict/Predict"),
  "quiz.html": () => import("./pages/quiz/Quiz"),
  "xmas.html": () => import("./pages/xmas/Xmas"),
  "minigame.html": () => import("./pages/games/Today"),
  // 우진 키우기 — 베타 빌드에서만(lib/life.ts LIFE_ENABLED)
  ...(LIFE_ENABLED ? { "life.html": () => import("./pages/life/Life") } : {}),
  // 늑대와 양떼 — lib/wolf.ts WOLF_ENABLED가 켜져 있을 때
  ...(WOLF_ENABLED ? { "wolf.html": () => import("./pages/wolf/Wolf") } : {}),
  // 폭탄 돌리기 — 여닫는 스위치는 lib/bomb.ts BOMB_ENABLED
  ...(BOMB_ENABLED ? { "bomb.html": () => import("./pages/bomb/Bomb") } : {}),
  // 무궁화 꽃이 피었습니다 — 여닫는 스위치는 lib/mugung.ts MUGUNG_ENABLED
  ...(MUGUNG_ENABLED ? { "mugung.html": () => import("./pages/mugung/Mugung") } : {}),
  // 금지어 저챗 — 베타 빌드에서만(lib/taboo.ts TABOO_ENABLED)
  ...(TABOO_ENABLED ? { "taboo.html": () => import("./pages/taboo/Taboo") } : {}),
  // 스케줄 회의 — 베타 빌드에서만(lib/meet.ts MEET_ENABLED)
  ...(MEET_ENABLED ? { "meet.html": () => import("./pages/meet/Meet") } : {}),
  // 운세 — 베타 빌드에서만(lib/luck.ts LUCK_ENABLED)
  ...(LUCK_ENABLED ? { "luck.html": () => import("./pages/luck/Luck") } : {}),
  // 유진 어워드 — 베타 빌드에서만(lib/award.ts AWARD_ENABLED)
  ...(AWARD_ENABLED ? { "award.html": () => import("./pages/award/Award") } : {}),
  "board-free.html": () => import("./pages/board/Board").then((m) => ({ default: m.FreeBoard })),
  "board-review.html": () => import("./pages/board/Board").then((m) => ({ default: m.ReviewBoard })),
  "songs.html": () => import("./pages/songs/Songs"),
  "draw.html": () => import("./pages/draw/Draw"),
  "admin.html": () => import("./pages/admin/Admin"),
};

export const PAGES: Record<string, LazyExoticComponent<ComponentType>> = Object.fromEntries(
  Object.entries(LOADERS).map(([k, load]) => {
    if (!CAFE) return [k, lazy(load)];
    const p = instantLazy(load);
    LOADERS[k] = p.get;
    return [k, p.Page];
  }),
);

// 베타 홈
export const cafeHome = CAFE ? instantLazy(() => import("./cafe/Home")) : null;
export const loadPage = (path: string): Promise<unknown> | undefined => (path ? LOADERS[path]?.() : cafeHome?.get());

// 관리자 화면은 관리자일 때만 미리 받음(일반 시청자는 열 일이 없는데 받는 양만 늘어서)
const ADMIN_ONLY = new Set(["admin.html"]);
export function preloadPages(isAdmin = false) {
  const run = () => {
    cafeHome?.get().catch(() => undefined);
    Object.entries(LOADERS)
      .filter(([k]) => isAdmin || !ADMIN_ONLY.has(k))
      .forEach(([, load]) => load().catch(() => undefined));
  };
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  if (ric) ric(run);
  else setTimeout(run, 1500);
}
