// 이번 달 랭킹 — 이번 달에 늘어난 포인트(순증가) 상위 50명(매달 1일 0점부터) + 명예의 전당(매달 1위). 포인트가 움직이면 실시간으로 다시 불러옴.
import { SkelInline } from "../components/Skeleton";
import { LoadError } from "../components/LoadError";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Crown, Info, Lock, Medal, TrendingUp, Wallet } from "lucide-react";
import { Card, EmptyState } from "../components/Card";
import { PageHead } from "../components/ui";
import { RankingList } from "../components/RankingList";
import { SpecialTitleLine } from "../components/TitleBadge";
import { PlateBg, PlateStars, TitleTag, useTitlePlate } from "../components/TitlePlate";
import { Laurel } from "../components/Laurel";
import { useAuth } from "../lib/auth";
import { isMyRankingRow, useRanking, useSeason, type RankingRow } from "../lib/homeData";
import { RankMaskToggle } from "../components/RankMaskToggle";
import { useMe } from "../lib/queries";
import { SPLIT_QUERY, useMedia } from "../lib/useMedia";
import { useTableRefetch } from "../lib/realtime";
import { supabase } from "../lib/supabase";
import { fmt } from "../lib/format";
import { useAdminUserModal } from "./admin/useAdminUserModal";
import styles from "./Ranking.module.css";
import { SkeletonList, useBloom } from "../components/Skeleton";

type Hof = { month: string; channel_name: string | null; points: number; is_public: boolean };

export function useHallOfFame() {
  return useQuery({
    queryKey: ["hall-of-fame"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("hall_of_fame");
      if (error) throw error;
      return (data ?? []) as Hof[];
    },
  });
}

function HallOfFame() {
  const q = useHallOfFame();
  return (
    <Card title="명예의 전당" extra={<span className={`muted ${styles.fs13}`}>매달 1위 기록</span>} className={styles.hofWrap}>
      {q.isError && <LoadError what="명예의 전당" onRetry={() => q.refetch()} />}
      {q.data?.length === 0 && <EmptyState>매달 1위가 여기에 기록돼요</EmptyState>}
      {!!q.data?.length && (
        <div className={styles.hof}>
          {q.data.map((r, i) => {
            const [y, m] = String(r.month).split("-").map(Number);
            return (
              <div key={r.month} className={`${styles.hofCard} ${i === 0 ? styles.latest : ""}`}>
                <Crown size={22} className={styles.crown} aria-hidden="true" />
                <span className={styles.hofMonth}>
                  {y}년 {m}월
                </span>
                <span className={styles.hofName}>{r.is_public && r.channel_name ? r.channel_name : <span className="muted">비공개</span>}</span>
                <span className={`${styles.hofPts} num`}>{fmt(Number(r.points))}P</span>
              </div>
            );
          })}
        </div>
      )}
      <p className={styles.note}>매달 1일 0시에 지난달 포인트를 가장 많이 늘린 1위가 기록돼요(2026년 11월까지는 월말 보유 포인트 기준).<br />랭킹 비공개 상태면 이름이 가려져요.</p>
    </Card>
  );
}

// 1~3위 시상대 — 가운데가 1위(제일 높음), 왼쪽 2위, 오른쪽 3위.
// 칸이 둘로 나뉨: 윗칸(닉네임) = 장착 칭호 색·테두리(없으면 금·은·동), 아랫칸(N위 단상) = 언제나 순위 색.
// 왕관·메달·1위 점수도 순위 색.
// perks: 단상에 같이 적을 1·2·3위 보상(팬카페 스타일에서만)
export function Podium({ rows, onAdminClick, perks }: { rows: RankingRow[]; onAdminClick?: (channelId: string) => void; perks?: string[] }) {
  const order = [1, 0, 2].filter((i) => rows[i]);
  return (
    <section className={styles.podium} aria-label="1~3위">
      {order.map((i) => (
        <PodiumStep key={rows[i].channel_id + i} r={rows[i]} i={i} onAdminClick={onAdminClick} perk={perks?.[i]} />
      ))}
    </section>
  );
}

const STAR_PATH = "M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z";

export function PodiumStep({ r, i, onAdminClick, perk }: { r: RankingRow; i: number; onAdminClick?: (channelId: string) => void; perk?: string }) {
  const { channelId } = useAuth();
  const plate = useTitlePlate(r.shop_title_name ? r.shop_title_color : null);
  const hidden = r.is_public === false && !r.admin_view && !r.self_private;
  const me = isMyRankingRow(r, channelId);
  return (
    <div
      className={`${styles.step} ${styles[`p${i + 1}`]} ${r.admin_view ? styles.stepClick : ""}`}
      onClick={r.admin_view && r.channel_id ? () => onAdminClick?.(r.channel_id) : undefined}
    >
      {/* 내 칸 초록 테두리는 칭호가 없을 때만(칭호 테두리를 가리지 않게 — 랭킹 목록과 같음, "(나)"로 구분) */}
      <div className={`${styles.stepTop} ${me && !plate ? styles.stepMe : ""} ${plate ? `${plate.className} tp-card` : ""}`} style={plate?.style}>
        {plate?.star && <PlateStars />}
        <PlateBg bg={plate?.bg} />
        <span className={styles.medal}>{i === 0 ? <Crown size={22} aria-hidden="true" /> : <Medal size={18} aria-hidden="true" />}</span>
        <div className={styles.stepName}>
          {!hidden && <SpecialTitleLine list={r.special_titles} />}
          <b className={hidden ? "muted" : ""}>
            {r.channel_name || "(이름 없음)"}
            {me && " (나)"}
          </b>
          {plate && r.shop_title_name && <TitleTag name={r.shop_title_name} plate={plate} dot={false} />}
          {r.self_private && (
            <span className={styles.selfPrivateTag} title="랭킹 비공개 중 — 내 화면에서만 이름·칭호가 보이고, 다른 사람에겐 '비공개'로 보여요">
              <Lock size={10} aria-hidden="true" /> 비공개
            </span>
          )}
        </div>
        <span className={`${styles.stepPts} num`}>
          {fmt(r.total_points)}
          <small>P</small>
        </span>
      </div>
      <span className={styles.stepBase} aria-hidden="true">
        {i === 0 &&
          ["a", "b", "c"].map((k) => (
            <svg key={k} className={`${styles.twinkle} ${styles[`tw${k}`]}`} viewBox="0 0 24 24">
              <path fill="currentColor" d={STAR_PATH} />
            </svg>
          ))}
        <Laurel className={styles.laurel} />
        <span className={`${styles.baseNo} num`}>
          {i + 1}
          <small>위</small>
        </span>
        <Laurel flip className={styles.laurel} />
        {perk && <span className="cf-perk">포인트 {perk}</span>}
      </span>
    </div>
  );
}

// 이번 달 시즌 — 마감까지 남은 날, 1~3위 칭호 보상
function Season() {
  const s = useSeason();
  return (
    <section className={styles.season} aria-label={`${s.month}월 시즌`}>
      <div className={styles.seasonMain}>
        <CalendarClock size={18} className={styles.seasonIcon} aria-hidden="true" />
        <div>
          <b>{s.month}월 시즌</b> <span className={`${styles.dday} num`}>{s.dday === 0 ? "D-DAY" : `D-${s.dday}`}</span>
          <div className={styles.seasonSub}>
            {s.month}월 {s.lastDay}일 밤 12시에 마감 · {s.nextMonth}월 1일에 칭호 지급
          </div>
        </div>
      </div>
      <div className={styles.rewards}>
        <span className={`${styles.reward} ${styles.rwGold}`}>
          <Crown size={13} aria-hidden="true" /> 1위 <b>+10%</b>
        </span>
        <span className={`${styles.reward} ${styles.rwSilver}`}>
          2위 <b>+7%</b>
        </span>
        <span className={`${styles.reward} ${styles.rwBronze}`}>
          3위 <b>+5%</b>
        </span>
      </div>
    </section>
  );
}

// 점수 쌓이는 방법
function HowScore() {
  return (
    <Card title="점수는 이렇게 쌓여요">
      <ul className={styles.how}>
        <li>
          <b className={styles.howPlus}>+</b> 출석·방송 코드·후기·게시판·무료 뽑기·퀴즈·후원 적립
        </li>
        <li>
          <b className={styles.howPm}>±</b>
          <span>
            미니게임·투표·현야기담 베팅은 <b>순이익</b>만
          </span>
        </li>
        <li>
          <b className={styles.howZero}>−</b> 상점·우진 키우기에 쓴 포인트는 점수에서 빠져요
        </li>
      </ul>
      <p className={styles.howNote}>
        <Info size={13} aria-hidden="true" /> <span>매달 1일 0시에 모두 0점부터 다시 시작해요.<br />0점 미만이면 순위에 안 나와요</span>
      </p>
    </Card>
  );
}

export const RANK_LIMIT = 50; // 랭킹에 보여주는 인원

// 내 순위 — 몇 위인지, 바로 윗사람까지 몇 포인트 남았는지(이번 달 점수 기준)
export function useMyRank(rows: RankingRow[]) {
  const { isLoggedIn, channelId } = useAuth();
  const me = useMe();
  if (!isLoggedIn) return null;
  const idx = rows.findIndex((r) => isMyRankingRow(r, channelId));
  const balance = idx >= 0 ? rows[idx].total_points : me.data ? (me.data.monthPoints ?? 0) : undefined;
  const minus = idx < 0 && balance != null && balance < 0; // 0점 미만이면 랭킹 목록에 안 나옴(0140_ranking_hide_negative.sql)
  // 목록이 50명으로 다 찼을 때만 마지막 순위가 기준이 됨. 덜 찼으면 0점부터 누구나 올라감
  const cut = rows.length >= RANK_LIMIT;
  const gap = idx > 0 ? rows[idx - 1].total_points - rows[idx].total_points : idx < 0 && cut ? rows[rows.length - 1].total_points - (balance ?? 0) : 0;
  return { idx, balance, minus, cut, gap, me: me.data };
}

function MyRank({ rows }: { rows: RankingRow[] }) {
  const m = useMyRank(rows);
  if (!m) return null;
  const { idx, balance, minus, cut, gap, me } = m;
  return (
    <Card title="내 순위" className={styles.myCard} tone="feature">
      <div className={styles.myRow}>
        <span className={`${styles.myRank} num`}>{idx >= 0 ? <>{idx + 1}<small>위</small></> : <small>{cut && !minus ? `${rows.length}위 밖` : "순위 없음"}</small>}</span>
        <span className={styles.myScore}>
          <span className={`${styles.myPts} num`}>
            {balance != null ? fmt(balance) : <SkelInline w={90} h={20} />}
            <small>P</small>
          </span>
          <span className={styles.myScoreLabel}>이번 달 점수</span>
        </span>
      </div>
      {idx === 0 ? (
        <p className={styles.myHint}>지금 1위예요!</p>
      ) : minus ? (
        <p className={styles.myHint}>
          <TrendingUp size={15} aria-hidden="true" />
          <b className="num">{fmt(-(balance ?? 0))}P</b> 더 모으면 순위에 다시 올라요
        </p>
      ) : idx < 0 && !cut && balance != null ? (
        <p className={styles.myHint}>
          <TrendingUp size={15} aria-hidden="true" /> 이번 달에 포인트가 움직이면 순위에 올라요
        </p>
      ) : (
        gap > 0 && (
          <p className={styles.myHint}>
            <TrendingUp size={15} aria-hidden="true" />
            {idx > 0 ? `${idx}위까지` : `${rows.length}위 안까지`} <b className="num">{fmt(gap + 1)}P</b> 남았어요
          </p>
        )
      )}
      <div className={styles.myBal}>
        <span>
          <Wallet size={14} aria-hidden="true" /> 보유 포인트
        </span>
        <b className="num">{me ? fmt(me.balance) : "–"}P</b>
      </div>
    </Card>
  );
}

export default function Ranking() {
  const q = useRanking(RANK_LIMIT);
  const qc = useQueryClient();
  const adminModal = useAdminUserModal(() => qc.invalidateQueries({ queryKey: ["ranking"] }));
  useTableRefetch("ranking_pings", [["ranking"]], { event: "INSERT", minIntervalMs: 8000, settleMs: 800 });
  const rows = q.data ?? [];
  const bloom = useBloom(q.isLoading);
  const wide = useMedia(SPLIT_QUERY); // 좁은 화면에선 내 순위를 목록 위로

  return (
    <div className="page">
      <PageHead title="이번 달 랭킹" desc="이번 달에 늘어난 포인트로 순위를 매겨요. 번 만큼 더하고 쓴 만큼 빼요. 매달 1일에 0점부터 새로 시작해요." actions={<RankMaskToggle />} />
      <Season />
      {q.isLoading && <SkeletonList rows={10} variant="rank" />}
      {q.isError && (
        <Card>
          <LoadError what="랭킹" onRetry={() => q.refetch()} />
        </Card>
      )}
      {q.data?.length === 0 && (
        <Card>
          <EmptyState>이번 달엔 아직 포인트를 번 사람이 없어요.</EmptyState>
        </Card>
      )}
      {rows.length > 0 && (
        <>
          <div className={bloom}>
            <Podium rows={rows} onAdminClick={adminModal.open} />
          </div>
          <div className="split">
            <div className="split-main">
              {!wide && <MyRank rows={rows} />}
              {rows.length > 3 && (
                <Card flush title="4위부터">
                  <RankingList rows={rows.slice(3)} start={3} onAdminClick={adminModal.open} className={bloom} />
                </Card>
              )}
            </div>
            <aside className="split-aside">
              {wide && <MyRank rows={rows} />}
              <HowScore />
              <HallOfFame />
            </aside>
          </div>
        </>
      )}
      {adminModal.element}
    </div>
  );
}
