// 첫 화면이 뜬 뒤 다른 페이지들의 내용을 미리 받아둠(베타) — 새로고침 뒤 처음 넘어갈 때도 바로 채워진 화면이 나오게.
// 화면에는 아무것도 안 그림. 각 페이지와 똑같은 요청을 써서 같은 캐시에 담기고, 페이지를 열면 오래된 것만 뒤에서 새로 받음.
import { useQueries } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { kstToday } from "../lib/format";
import { useFreeBox } from "../lib/freeBox";
import { useRanking } from "../lib/homeData";
import { useNotices } from "../lib/notices";
import { useMe, useTitles } from "../lib/queries";
import { useShopItems } from "../lib/shop";
import { RANK_LIMIT, useHallOfFame } from "../pages/Ranking";
import { liveDaysQuery, monthQuery } from "../pages/attendance/Attendance";
import { liveRangeQuery, recentMonths } from "../pages/attendance/StreakFlame";
import { minigameQueries } from "../pages/games/Today";
import { pointsLogQuery } from "../pages/mypage/MyLogs";
import { scheduleMonthQuery } from "../pages/schedule/Schedule";
import { songListQuery } from "../pages/songs/Songs";

export default function Prefetch() {
  const { isLoggedIn, channelId } = useAuth();
  const today = kstToday();
  const [y, m] = today.split("-").map(Number);
  useShopItems();
  useNotices(500);
  useRanking(RANK_LIMIT);
  useHallOfFame();
  useTitles();
  useMe();
  useFreeBox();
  const mine = [...recentMonths(today).map((d) => monthQuery(channelId, d.y, d.m)), pointsLogQuery(channelId, 1), ...minigameQueries(channelId)];
  useQueries({
    queries: [scheduleMonthQuery(y, m - 1), songListQuery(channelId), liveDaysQuery(y, m), liveRangeQuery(today), ...(isLoggedIn ? mine : [])].map((q) => ({ staleTime: 60_000, ...(q as { queryKey: unknown[]; queryFn: () => Promise<unknown> }) })),
  });
  return null;
}
