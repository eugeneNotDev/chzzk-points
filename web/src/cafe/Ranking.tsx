// 랭킹(베타, 팬카페 스타일) — 시상대와 칭호 줄은 기존 것을 그대로 쓰고 배치만 다름.
import { useQueryClient } from "@tanstack/react-query";
import { LoadError } from "../components/LoadError";
import { RankingList } from "../components/RankingList";
import { RankMaskToggle } from "../components/RankMaskToggle";
import { SkeletonList } from "../components/Skeleton";
import { NewMonth } from "./NewMonth";
import { fmt } from "../lib/format";
import { useRanking, useSeason, type RankingRow } from "../lib/homeData";
import { useTableRefetch } from "../lib/realtime";
import { useAdminUserModal } from "../pages/admin/useAdminUserModal";
import { Podium, RANK_LIMIT, useHallOfFame, useMyRank } from "../pages/Ranking";

function MyBar({ rows }: { rows: RankingRow[] }) {
  const m = useMyRank(rows);
  if (!m) return null;
  const { idx, balance, minus, cut, gap, me } = m;
  const above = idx > 0 ? rows[idx - 1] : null;
  const pct = above && balance != null ? Math.max(4, Math.min(100, (balance / Math.max(1, above.total_points)) * 100)) : idx === 0 ? 100 : 0;
  let note = "";
  if (idx === 0) note = "지금 1위예요";
  else if (minus) note = `${fmt(-(balance ?? 0))}P 더 모으면 순위에 다시 올라요`;
  else if (idx < 0 && !cut) note = "이번 달에 포인트가 움직이면 순위에 올라요";
  else if (gap > 0) note = `${idx > 0 ? `${idx}위까지` : `${rows.length}위 안까지`} ${fmt(gap + 1)}P 남음`;
  return (
    <section className="cf-mesh cf-mybar" aria-label="내 순위">
      <span>내 순위</span>
      {idx >= 0 ? (
        <b className="num cf-mybar-no">
          {idx + 1}
          <small>위</small>
        </b>
      ) : (
        <b className="cf-mybar-out">{cut && !minus ? `${rows.length}위 밖` : "순위 없음"}</b>
      )}
      <b className="num cf-mybar-pt">{balance == null ? "" : `${fmt(balance)}P`}</b>
      <div>
        <p>{note}</p>
        <i>
          <i style={{ width: `${pct}%` }} />
        </i>
      </div>
      <span className="cf-mybar-bal">
        보유 포인트
        <b className="num">{me ? `${fmt(me.balance)}P` : "–"}</b>
      </span>
    </section>
  );
}

function Hall() {
  const q = useHallOfFame();
  return (
    <section className="cf-paper cf-hall">
      <div>
        <h2>명예의 전당</h2>
        {q.isError && <LoadError what="명예의 전당" onRetry={() => q.refetch()} />}
        {q.data?.length === 0 && <p>매달 1위가 여기에 기록돼요</p>}
        <ul>
          {q.data?.map((r) => (
            <li key={r.month}>
              <b className="num">
                {Number(String(r.month).split("-")[1])}
                <small>월</small>
              </b>
              <span>{r.is_public && r.channel_name ? r.channel_name : "비공개"}</span>
              <b className="num">{fmt(Number(r.points))}P</b>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3>점수는 이렇게 쌓여요</h3>
        <dl>
          <dt>더하기</dt>
          <dd>출석, 방송 코드, 무료 뽑기, 퀴즈, 후원 적립</dd>
          <dt>순이익만</dt>
          <dd>미니게임, 투표, 현야기담</dd>
          <dt>빼기</dt>
          <dd>우진 키우기에 쓴 포인트</dd>
          <dt>상관없음</dt>
          <dd>상점, 옷장에서 쓴 포인트</dd>
        </dl>
        <p>매달 1일 0시에 모두 0점부터 다시 시작해요.<br />0점 미만이면 순위에 안 나와요.</p>
      </div>
    </section>
  );
}

export default function CafeRanking() {
  const q = useRanking(RANK_LIMIT);
  const qc = useQueryClient();
  const s = useSeason();
  const adminModal = useAdminUserModal(() => qc.invalidateQueries({ queryKey: ["ranking"] }));
  useTableRefetch("ranking_pings", [["ranking"]], { event: "INSERT", minIntervalMs: 8000, settleMs: 800 });
  const rows = q.data ?? [];
  const rest = rows.slice(3);
  const half = Math.ceil(rest.length / 2);
  return (
    <div className="cf-ranking">
      <header className="cf-season">
        <h1>
          <span className="cf-bk">{s.month}월 랭킹</span>
        </h1>
        <p>
          <b className="cf-dday num">{s.dday === 0 ? "D-DAY" : `D-${s.dday}`}</b>
          <span>
            {s.month}월 {s.lastDay}일 밤 12시 마감
            <br />
            1~3위는 칭호와 {s.nextMonth}월 포인트 가산
          </span>
        </p>
        <RankMaskToggle />
      </header>
      {q.isLoading && <SkeletonList rows={10} variant="rank" />}
      {q.isError && <LoadError what="랭킹" onRetry={() => q.refetch()} />}
      {q.data?.length === 0 && <NewMonth month={s.month} />}
      {rows.length > 0 && (
        <>
          <Podium rows={rows} onAdminClick={adminModal.open} />
          <MyBar rows={rows} />
          <div className="cf-ranks">
            <RankingList rows={rest.slice(0, half)} start={3} onAdminClick={adminModal.open} />
            <RankingList rows={rest.slice(half)} start={3 + half} onAdminClick={adminModal.open} />
          </div>
        </>
      )}
      <Hall />
      {adminModal.element}
    </div>
  );
}
