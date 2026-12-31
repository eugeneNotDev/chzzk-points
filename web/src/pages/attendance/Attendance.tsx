// 출석체크 + 방송 코드.
//  - 출석: 방송 1번에 1번(방송 시작일 기준). 1회 100P, 10번째마다 +100P, 100번째마다 +1,000P — 금액은 서버가 내려줌.
//  - 방송 코드: 방송에서 알려준 코드를 정해진 시간 안에 입력하면 포인트. 카드 뽑기 코드면 카드 고르는 팝업이 뜸(CardPickModal).
import { SkelInline } from "../../components/Skeleton";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Ticket } from "lucide-react";
import { Card } from "../../components/Card";
import { LoadError } from "../../components/LoadError";
import { LoginNeeded, PageHead } from "../../components/ui";
import { apiFetch, ApiError, useAuth } from "../../lib/auth";
import { API } from "../../lib/config";
import { fmt, WEEK_KO } from "../../lib/format";
import { supabase } from "../../lib/supabase";
import { fireConfetti } from "../../lib/confetti";
import { StreakFlame } from "./StreakFlame";
import { CardPickModal, type PendingCard } from "./CardPickModal";
import styles from "./Attendance.module.css";

type MonthData = {
  attendedDates: string[];
  checkedToday: boolean;
  isLive: boolean;
  balance: number;
  attendanceCount: number;
  bonusEvery: number;
  pointsPerCheck: number;
  bonusPoints: number;
  milestoneEvery: number;
  milestonePoints: number;
};
type CheckinResult = MonthData & { pointsEarned: number; bonus: number; milestoneBonus?: number };

const kstToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const pad = (n: number) => String(n).padStart(2, "0");

const CODE_ERRORS: Record<string, string> = {
  invalid_code: "없는 코드예요. 다시 확인해 주세요.",
  expired: "이미 끝난 코드예요.",
  sold_out: "아쉽지만 선착순 인원이 다 찼어요.",
  already_redeemed: "이미 받은 코드예요.",
  too_many_attempts: "틀린 코드를 너무 많이 입력했어요. 잠시 후 다시 시도해 주세요.",
};

export const monthQuery = (channelId: string | null, y: number, m: number) => ({ queryKey: ["attendance", channelId, y, m], queryFn: () => apiFetch<MonthData>(`${API.attendance}?year=${y}&month=${m}`) });
// 이 달 방송 예정일
export const liveDaysQuery = (y: number, m: number) => ({
  queryKey: ["schedule", "live-days", y, m],
  staleTime: 5 * 60_000,
  queryFn: async () => {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const { data } = await supabase
      .from("broadcast_schedule")
      .select("day, kind")
      .gte("day", `${y}-${pad(m)}-01`)
      .lte("day", `${y}-${pad(m)}-${pad(last)}`);
    return new Set(((data ?? []) as { day: string; kind: string }[]).filter((r) => r.kind === "live").map((r) => r.day));
  },
});

export default function Attendance() {
  const { isLoggedIn, channelId } = useAuth();
  const qc = useQueryClient();
  const today = kstToday();
  const [ty, tm] = today.split("-").map(Number);
  const [view, setView] = useState({ y: ty, m: tm });
  const [msg, setMsg] = useState<{ text: string; kind?: "ok" | "error" }>({ text: "" });
  const [checking, setChecking] = useState(false);

  // 오늘 기준 상태는 항상 "이번 달" 응답에서(다른 달 응답의 checkedToday는 그 달 기준이 아님)
  const todayQ = useQuery({
    ...monthQuery(channelId, ty, tm),
    enabled: isLoggedIn,
    // 아직 출석 전이면 1분마다 다시 받아서 방송이 켜지면(isLive) 새로고침 없이 버튼이 열리게. 출석하면 멈춤.
    refetchInterval: (query) => (query.state.data?.checkedToday ? false : 60_000),
  });
  const viewQ = useQuery({
    ...monthQuery(channelId, view.y, view.m),
    enabled: isLoggedIn && !(view.y === ty && view.m === tm),
  });
  const monthData = view.y === ty && view.m === tm ? todayQ.data : viewQ.data;
  const status = todayQ.data;

  // 이 달 방송 예정일(점 표시)
  const liveQ = useQuery({
    ...liveDaysQuery(view.y, view.m),
  });

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
    const prevDays = new Date(Date.UTC(view.y, view.m - 1, 0)).getUTCDate();
    const weeks = Math.ceil((first + days) / 7);
    return Array.from({ length: weeks * 7 }, (_, i) => {
      const d = i - first + 1;
      const outside = d < 1 || d > days;
      return { label: d < 1 ? prevDays + d : d > days ? d - days : d, outside, col: i % 7, date: outside ? "" : `${view.y}-${pad(view.m)}-${pad(d)}` };
    });
  }, [view]);

  if (!isLoggedIn) {
    return (
      <div className="page">
        <PageHead title="출석체크" desc="방송 중에 출석하고 포인트를 받아요." />
        <Card>
          <LoginNeeded>로그인하면 출석체크하고 포인트를 받을 수 있어요.</LoginNeeded>
        </Card>
        <CodeCard />
      </div>
    );
  }

  const attended = new Set(monthData?.attendedDates ?? []);
  const monthCount = (monthData?.attendedDates ?? []).filter((d) => d.startsWith(`${view.y}-${pad(view.m)}-`)).length;

  const every = status?.bonusEvery || 10;
  const count = status?.attendanceCount || 0;
  const mEvery = status?.milestoneEvery || 100;
  const base = status?.pointsPerCheck ?? 100;
  const bonus = status?.bonusPoints ?? 100;
  const milestone = status?.milestonePoints ?? 1000;
  const nextBonus = ((count + 1) % every === 0 ? bonus : 0) + ((count + 1) % mEvery === 0 ? milestone : 0);
  const left = every - (count % every);
  const mLeft = mEvery - (count % mEvery);

  let btnLabel = "출석체크";
  let btnDisabled = true;
  if (!status) btnLabel = "불러오는 중...";
  else if (status.checkedToday) btnLabel = status.isLive ? "이번 방송 출석 완료" : "오늘 출석 완료";
  else if (!status.isLive) btnLabel = "방송 중에만 출석체크 할 수 있어요";
  else {
    btnLabel = nextBonus > 0 ? `출석체크 +${fmt(base + nextBonus)}P (${count + 1}번째 보너스!)` : `출석체크 +${fmt(base)}P`;
    btnDisabled = checking;
  }

  async function checkin() {
    setChecking(true);
    setMsg({ text: "" });
    try {
      const data = await apiFetch<CheckinResult>(API.attendance, { method: "POST", body: {} });
      qc.setQueryData(["attendance", channelId, ty, tm], data);
      qc.invalidateQueries({ queryKey: ["me"] });
      setMsg({
        text:
          data.bonus > 0
            ? `출석체크 완료! ${data.attendanceCount}번째 출석 보너스까지 +${fmt(data.pointsEarned ?? 200)}P 받았어요.`
            : `출석체크 완료! +${fmt(data.pointsEarned ?? 100)}P 받았어요.`,
        kind: "ok",
      });
      // 10번째·100번째 보너스면 출석 버튼에서 색종이
      if (data.bonus > 0 || (data.milestoneBonus ?? 0) > 0) setTimeout(() => fireConfetti(document.querySelector(`.${styles.checkBtn}`)), 700);
    } catch (e) {
      const code = e instanceof ApiError ? e.body.error : "";
      if (code === "not_live") setMsg({ text: "지금은 방송 중이 아니에요.", kind: "error" });
      else if (code === "already_checked") setMsg({ text: "이번 방송은 이미 출석체크했어요.", kind: "error" });
      else if (code !== "banned") setMsg({ text: "출석체크에 실패했어요. 다시 시도해주세요.", kind: "error" });
      qc.invalidateQueries({ queryKey: ["attendance"] });
    } finally {
      setChecking(false);
    }
  }

  function move(delta: number) {
    const d = new Date(view.y, view.m - 1 + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() + 1 });
  }

  return (
    <div className="page">
      <PageHead title="출석체크" desc="방송 중에 출석하고 포인트를 받아요. 방송 한 번에 한 번이에요." />

      <div className={styles.layout}>
        <div className={styles.leftCol}>
        <StreakFlame today={today} lastAttended={status?.attendedDates} />
        <Card className={styles.checkCard} tone="feature">
          <div className={styles.live}>
            <span className={`${styles.dot} ${status?.isLive ? styles.dotLive : ""}`} aria-hidden="true" />
            {status ? (status.isLive ? "방송 중" : "방송 종료") : "확인 중"}
          </div>
          {todayQ.isError && !status ? (
            <LoadError what="출석 정보" onRetry={() => todayQ.refetch()} />
          ) : (
            <button type="button" className={`btn btn-primary btn-lg btn-block ${styles.checkBtn}`} disabled={btnDisabled} onClick={checkin}>
              {status?.checkedToday && <Check size={20} aria-hidden="true" />}
              {btnLabel}
            </button>
          )}
          <p className={`status ${msg.kind ?? ""}`} role="status">
            {msg.text}
          </p>

          <div className={styles.stats}>
            <div>
              <span className="muted">누적 출석</span>
              <b className="num">{todayQ.data ? `${fmt(count)}회` : <SkelInline w={56} h={22} />}</b>
            </div>
            <div>
              <span className="muted">이번 달</span>
              <b className="num">
                {todayQ.data ? `${view.y === ty && view.m === tm ? monthCount : (todayQ.data.attendedDates ?? []).filter((d) => d.startsWith(`${ty}-${pad(tm)}-`)).length}회` : <SkelInline w={44} h={22} />}
              </b>
            </div>
          </div>

          <div className={styles.progress}>
            <ProgressRow label={`${every}번째마다 +${fmt(bonus)}P`} left={left} every={every} soon={left === 1 && !status?.checkedToday} />
            <ProgressRow label={`${mEvery}번째마다 +${fmt(milestone)}P`} left={mLeft} every={mEvery} soon={mLeft === 1 && !status?.checkedToday} />
          </div>
        </Card>
        </div>

        <Card className={styles.calCard}>
          <div className={styles.top}>
            <button type="button" className="btn btn-ghost icon-btn" aria-label="이전 달" onClick={() => move(-1)}>
              <ChevronLeft size={20} />
            </button>
            <h2 className={styles.month}>
              {view.y}년 {view.m}월
            </h2>
            <button type="button" className="btn btn-ghost icon-btn" aria-label="다음 달" onClick={() => move(1)}>
              <ChevronRight size={20} />
            </button>
            <span className={`${styles.monthCount} muted`}>
              이번 달 <b>{monthCount}회</b>
            </span>
          </div>
          <div className={styles.dow}>
            {WEEK_KO.map((w, i) => (
              <div key={w} className={i === 0 ? styles.sun : i === 6 ? styles.sat : ""}>
                {w}
              </div>
            ))}
          </div>
          <div className={styles.grid}>
            {cells.map((c, i) => {
              const done = !c.outside && attended.has(c.date);
              const cls = [
                styles.cell,
                c.outside && styles.other,
                c.col === 0 && styles.sun,
                c.col === 6 && styles.sat,
                !c.outside && c.date < today && styles.past,
                c.date === today && styles.today,
                done && styles.done,
                !c.outside && liveQ.data?.has(c.date) && styles.liveDay,
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <div key={i} className={cls}>
                  <span className={`${styles.n} num`}>{c.label}</span>
                  {done && (
                    <span className={styles.stamp} aria-label="출석함">
                      <Check size={18} strokeWidth={3} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className={styles.legend}>
            <span>
              <i className={styles.legStamp} />
              출석함
            </span>
            <span>
              <i className={styles.legDot} />
              방송 예정일
            </span>
          </div>
        </Card>
      </div>

      <CodeCard />
    </div>
  );
}

// Lucian UX/UI Prompt #372 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#372
// 보너스까지 진행 막대 — #372 "차오르면 레벨 업하는 경험치"의 막대 움직임.
// 출석하면 막대가 반짝이며 차오르고(0.5s), 가득 차면 금빛 테두리로 번쩍인 뒤 "보너스!" 배너가 뜨고 0부터 다시 채움.
function ProgressRow({ label, left, every, soon }: { label: string; left: number; every: number; soon: boolean }) {
  const done = every - left;
  const [shown, setShown] = useState(done);
  const [fx, setFx] = useState<"" | "gain" | "full" | "up">("");
  const prev = useRef(done);
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = done;
    if (p === done) return;
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 줄었으면(= 한 바퀴 돌아 보너스) 가득 찬 막대를 잠깐 보여준 뒤 0부터
    if (done < p) {
      setShown(every);
      setFx("full");
      const t1 = setTimeout(() => {
        const f = fill.current;
        if (f) {
          f.style.transition = "none";
          f.style.width = "0%";
          void f.offsetWidth;
          f.style.transition = "";
        }
        setShown(done);
        setFx("up");
      }, rm ? 0 : 650);
      const t2 = setTimeout(() => setFx(""), rm ? 0 : 2250);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
    setShown(done);
    setFx("");
    requestAnimationFrame(() => setFx("gain"));
  }, [done, every]);
  const pct = Math.min(100, (shown / every) * 100);
  return (
    <div className={`${styles.pRow} ${fx === "gain" ? styles.xpGain : ""} ${fx === "full" ? styles.xpFull : ""} ${fx === "up" ? styles.xpUp : ""}`}>
      <div className={styles.pHead}>
        <span>{label}</span>
        <span className={soon ? styles.soon : "muted"}>{soon ? "다음 출석에 보너스!" : `${left}회 남음`}</span>
      </div>
      <div className={styles.bar} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={every} aria-valuenow={shown}>
        <span ref={fill} style={{ width: `${pct}%` }} />
      </div>
      <span className={styles.xpBanner} aria-hidden="true">
        보너스!
      </span>
    </div>
  );
}

function CodeCard() {
  const { isLoggedIn } = useAuth();
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; points?: number; neutral?: boolean; waiting?: boolean } | null>(null);
  const [cardPick, setCardPick] = useState<PendingCard | null>(null);

  useEffect(() => {
    if (!isLoggedIn) {
      setResult(null);
      setCardPick(null);
      return;
    }
    // 입력만 하고 안 고른 카드가 있으면 다시 띄움
    let alive = true;
    apiFetch<{ pending: PendingCard | null }>(API.streamCode, { body: { action: "pending" } })
      .then((r) => {
        if (alive && r.pending) setCardPick(r.pending);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isLoggedIn]);

  // 홈의 방송 코드 티켓에서 적고 넘어온 코드 — 한 번만 바로 입력하고 주소 기록에선 지움(뒤로 왔을 때 또 입력되지 않게)
  const passed = (useLocation().state as { code?: string } | null)?.code;
  const nav = useNavigate();
  useEffect(() => {
    if (!passed) return;
    nav(".", { replace: true, state: null });
    setCode(passed);
    if (isLoggedIn) void submit(undefined, passed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passed]);

  async function submit(e?: React.FormEvent, from = code) {
    e?.preventDefault();
    const c = from.trim();
    if (!c) return setResult({ ok: false, text: "코드를 입력해 주세요." });
    setBusy(true);
    setResult(null);
    try {
      const data = await apiFetch<{ points?: number; rank: number; maxUses: number | null; balance: number; card?: boolean; codeId?: number; code?: string; cardCount?: number }>(
        API.streamCode,
        { body: { code: c } },
      );
      setCode("");
      if (data.card && data.codeId && data.cardCount) {
        setResult({ ok: true, neutral: true, waiting: true, text: "카드 뽑기 코드예요! 카드를 한 장 골라주세요." });
        setCardPick({ codeId: data.codeId, code: data.code ?? c.toUpperCase(), cardCount: data.cardCount });
        return;
      }
      // 포인트가 없는 응답(예전 이스터에그 코드 등)은 새 사이트에선 없는 코드로 취급
      if (data.points == null) {
        setResult({ ok: false, text: CODE_ERRORS.invalid_code });
        return;
      }
      const rankText = data.maxUses ? `선착순 ${fmt(data.maxUses)}명 중 ${fmt(data.rank)}번째` : `${fmt(data.rank)}번째로 받았어요`;
      setResult({ ok: true, points: data.points, text: `받았어요! ${rankText}` });
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return;
      const k = err instanceof ApiError ? String(err.body.error ?? "") : "";
      setResult({ ok: false, text: CODE_ERRORS[k] || "코드 입력에 실패했어요. 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={<span className={styles.codeTitle}><Ticket size={18} aria-hidden="true" /> 방송 코드</span>}>
      <p className={`muted ${styles.fs14} ${styles.mb14}`}>
        방송 화면 왼쪽 위에 뜬 코드를 입력하면 포인트를 받아요.<br />코드마다 받을 수 있는 시간이 정해져 있으니 뜨면 바로 입력해 주세요.
      </p>
      {isLoggedIn ? (
        <form className={styles.codeForm} onSubmit={submit}>
          <input
            className={`input ${styles.codeInput}`}
            maxLength={20}
            placeholder="코드 입력"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-label="방송 코드"
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            받기
          </button>
        </form>
      ) : (
        <LoginNeeded>로그인하면 방송 코드를 입력할 수 있어요.</LoginNeeded>
      )}
      {result && (
        <div className={`${styles.codeResult} ${result.neutral ? styles.codeNeutral : result.ok ? styles.codeOk : styles.codeErr}`} role="status">
          {result.points != null && <b className="num">+{fmt(result.points)}P</b>}
          <span>{result.text}</span>
        </div>
      )}
      <CardPickModal
        pending={cardPick}
        onClose={() => {
          setCardPick(null);
          // 안 고르고 닫았으면 나중에 다시 고를 수 있다고 알려줌
          setResult((r) => (r?.waiting ? { ok: true, neutral: true, text: "카드는 이 페이지에 다시 들어오면 고를 수 있어요." } : r));
        }}
        onPicked={(points) => {
          setResult(points > 0 ? { ok: true, points, text: "카드 뽑기 당첨!" } : { ok: true, neutral: true, text: "꽝이에요. 다음 코드를 노려보세요." });
          if (points > 0) qc.invalidateQueries({ queryKey: ["me"] });
        }}
      />

    </Card>
  );
}
