// 홈(베타, 팬카페 스타일) — 오늘 방송 + 이번 주 편성, 오늘 받을 포인트(티켓), 이번 달 랭킹, 공지.
import { type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EmojiTitle } from "../components/ui";
import { LoadError } from "../components/LoadError";
import { RankingList } from "../components/RankingList";
import { RankMaskToggle } from "../components/RankMaskToggle";
import { SkeletonList } from "../components/Skeleton";
import { useAuth } from "../lib/auth";
import { CHZZK_CHANNEL_URL } from "../lib/config";
import { fmt, kstToday, shortDate, WEEK_KO } from "../lib/format";
import { useFreeBox } from "../lib/freeBox";
import { isMyRankingRow, useNoticePreview, useRanking, useSeason, type ScheduleRow } from "../lib/homeData";
import { isNoticeNew, useNoticeReadVersion } from "../lib/notices";
import { useBroadcastStatus } from "../lib/queries";
import { useTableRefetch } from "../lib/realtime";
import { todayGame } from "../lib/rotation";
import { supabase } from "../lib/supabase";
import { useAdminUserModal } from "../pages/admin/useAdminUserModal";
import { useStreamCode } from "../pages/attendance/useStreamCode";
import { Podium } from "../pages/Ranking";
import { NewMonth } from "./NewMonth";
import { Ticket } from "./Ticket";

const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 86_400_000).toISOString().slice(0, 10);
const dayOf = (ymd: string) => new Date(ymd).getUTCDay();

// 이번 주(월~일)와 그 뒤 2주 — 다음 방송을 찾으려고 넉넉히
function useWeek() {
  const today = kstToday();
  const monday = addDays(today, -((dayOf(today) + 6) % 7));
  return useQuery({
    queryKey: ["schedule", "week", monday],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("broadcast_schedule").select("day, kind, start_time, title, memo").gte("day", monday).lte("day", addDays(monday, 20));
      if (error) throw error;
      const map = new Map(((data ?? []) as ScheduleRow[]).map((r) => [r.day, r]));
      return { days: Array.from({ length: 7 }, (_, i) => ({ day: addDays(monday, i), row: map.get(addDays(monday, i)) })), map };
    },
  });
}

function Onair() {
  const status = useBroadcastStatus();
  const week = useWeek();
  const today = kstToday();
  const live = status.data?.isLive === true;
  const row = week.data?.map.get(today);
  const next = [...(week.data?.map.values() ?? [])].filter((r) => r.day > today && r.kind === "live").sort((a, b) => (a.day < b.day ? -1 : 1))[0];
  const loading = status.isLoading || week.isLoading;

  let big = "";
  let tag = "";
  let name: string | null = null;
  if (live) {
    big = "LIVE";
    tag = "지금 방송 중";
    name = status.data?.liveTitle || row?.title || "방송 중이에요";
  } else if (row?.kind === "live" && !status.data?.endedToday) {
    big = row.start_time ?? "미정";
    tag = "오늘 방송";
    name = row.title;
  } else if (next) {
    const [, m, d] = next.day.split("-").map(Number);
    big = `${m}.${d}`;
    tag = row?.kind === "live" ? "오늘 방송 끝, 다음 방송" : "오늘은 휴방, 다음 방송";
    name = `${next.title ?? "방송"}${next.start_time ? ` ${next.start_time}` : ""}`;
  } else {
    big = "OFF";
    tag = "방송 준비 중";
    name = "정해지면 여기에 떠요";
  }

  return (
    <section className="cf-mesh cf-onair" aria-label="오늘 방송">
      <div className="cf-onair-main">
        {loading ? (
          <span className="skeleton cf-onair-skel" />
        ) : (
          <div className="cf-onair-head">
            <b className={`cf-bk num ${live ? "cf-live" : ""}`}>{big}</b>
            <div>
              <span className="cf-chip">{tag}</span>
              <h2 className={(name?.length ?? 0) > 9 ? "long" : ""}>{name}</h2>
            </div>
          </div>
        )}
        <div className="cf-onair-act">
          <a href={CHZZK_CHANNEL_URL} target="_blank" rel="noopener" className="btn btn-primary btn-lg">
            치지직에서 보기
          </a>
          <Link to="/songs.html" className="btn btn-lg cf-line">
            방종곡 신청
          </Link>
        </div>
      </div>
      <ol className="cf-week" aria-label="이번 주 방송">
        {(week.data?.days ?? []).map(({ day, row }) => {
          const on = row?.kind === "live";
          const past = day < today;
          return (
            <li key={day} className={`${day === today ? "now" : ""} ${past || !on ? "dim" : ""}`}>
              <Link to="/schedule.html">
                <span>{WEEK_KO[dayOf(day)]}</span>
                <b className="num">{Number(day.slice(8))}</b>
                <span className="t">{on ? row.title : row ? "휴방" : ""}</span>
                <span className="num h">{on ? (past ? "종료" : (row.start_time ?? "미정")) : ""}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function CodeTicket() {
  const { code, setCode, busy, result, submit, picker } = useStreamCode(false);
  return (
    <>
      <form className="cf-tk cf-tk-dark" onSubmit={submit} autoComplete="off">
        <label className="cf-tk-main cf-tk-code">
          {/* 결과는 이름 자리에 바로 */}
          <span role="status" data-tone={!result ? undefined : !result.ok ? "err" : result.neutral ? undefined : "ok"}>
            {!result ? "방송 코드" : result.points != null ? `+${fmt(result.points)}P ${result.text}` : result.text}
          </span>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="코드를 적어주세요" aria-label="방송 코드" maxLength={20} autoCapitalize="characters" spellCheck={false} />
        </label>
        <button type="submit" className="cf-tk-stub" disabled={busy}>
          <b>{busy ? "확인 중" : "받기"}</b>
          <span>방송 화면의 코드</span>
        </button>
      </form>
      {picker}
    </>
  );
}

function TodayPoints() {
  const { isLoggedIn } = useAuth();
  const box = useFreeBox().data;
  const live = useBroadcastStatus().data?.isLive === true;
  const game = todayGame();
  return (
    <section>
      <h2 className="cf-h2">
        <span className="cf-bk">오늘 받을 포인트</span>
      </h2>
      <div className="cf-tickets">
        <Ticket tone="paper" to="/attendance.html" title="출석체크" desc={live ? "지금 출석할 수 있어요" : "방송이 켜지면 열려요"} stub="+100P" sub={live ? "출석하기" : "방송 중에만"} />
        {box?.openedToday ? (
          <Ticket tone="done" to="/freebox.html" title="무료 뽑기" desc="내일 다시 뽑아요" stub={`+${fmt(box.todayPoints ?? 0)}P`} />
        ) : (
          <Ticket tone="paper" to="/freebox.html" title="무료 뽑기" desc={isLoggedIn ? "오늘 상자가 와 있어요" : "하루 한 번 공짜"} stub="뽑기" sub="100~300P" />
        )}
        <CodeTicket />
        <Ticket tone="red" to="/minigame.html" title={game.label} desc="오늘의 미니게임" stub="하러 가기" sub={game.pay} />
      </div>
    </section>
  );
}

function MonthRanking() {
  const q = useRanking(50);
  const s = useSeason();
  const { channelId } = useAuth();
  const qc = useQueryClient();
  const admin = useAdminUserModal(() => void qc.invalidateQueries({ queryKey: ["ranking"] }));
  useTableRefetch("ranking_pings", [["ranking"]], { event: "INSERT", minIntervalMs: 8000, settleMs: 800 });
  const rows = q.data ?? [];
  const mine = rows.findIndex((r) => isMyRankingRow(r, channelId));
  return (
    <section>
      <h2 className="cf-h2">
        <span className="cf-bk">{s.month}월 랭킹</span>
        <span className="cf-dday num">{s.dday === 0 ? "D-DAY" : `D-${s.dday}`}</span>
        <RankMaskToggle compact />
        <Link to="/ranking.html">전체 보기</Link>
      </h2>
      {q.isLoading && <SkeletonList rows={7} variant="rank" />}
      {q.isError && <LoadError what="랭킹" onRetry={() => q.refetch()} />}
      {q.data?.length === 0 && <NewMonth month={s.month} />}
      {rows.length > 0 && <Podium rows={rows} onAdminClick={admin.open} />}
      <RankingList rows={rows.slice(3, mine > 5 ? 6 : 7)} start={3} onAdminClick={admin.open} />
      {admin.element}
      {mine > 5 && (
        <Link to="/ranking.html" className="cf-mine">
          <b className="num">{mine + 1}</b>
          <span>내 순위</span>
          <small>
            {mine}위까지 {fmt(rows[mine - 1].total_points - rows[mine].total_points + 1)}P
          </small>
          <b className="num">{fmt(rows[mine].total_points)}P</b>
        </Link>
      )}
    </section>
  );
}

function Notices() {
  const q = useNoticePreview(6);
  useNoticeReadVersion();
  useTableRefetch("notices", [["notices"]]);
  return (
    <section className="cf-paper cf-notices">
      <h2>
        공지
        <Link to="/notice.html">전체 보기</Link>
      </h2>
      {q.isLoading && <SkeletonList rows={3} variant="row" />}
      {q.isError && <LoadError what="공지사항" onRetry={() => q.refetch()} />}
      {/* 두 칸일 때 왼쪽 위에서 아래로, 그다음 오른쪽 칸 */}
      <div className="cf-notice-list" style={{ "--rows": Math.ceil((q.data?.length ?? 0) / 2) || 1 } as CSSProperties}>
        {q.data?.map((n) => (
          <Link key={n.id} to={`/notice.html?id=${n.id}`}>
            {n.pinned_at ? <em>고정</em> : isNoticeNew(n) && <em className="new">새 글</em>}
            <span>{n.title ? <EmojiTitle text={n.title} /> : "(제목 없음)"}</span>
            <b className="num">{shortDate(n.created_at)}</b>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function CafeHome() {
  return (
    <div className="cf-home">
      <Onair />
      <div className="cf-home-cols">
        <TodayPoints />
        <MonthRanking />
      </div>
      <Notices />
    </div>
  );
}
