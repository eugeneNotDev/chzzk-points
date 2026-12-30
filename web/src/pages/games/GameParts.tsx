// 미니게임 공통 화면 조각 — 참여 제한 안내, 걸 포인트 입력, 결과, 최근 기록.
import { SkelInline, SkeletonList } from "../../components/Skeleton";
import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Card, EmptyState } from "../../components/Card";
import { fmt } from "../../lib/format";
import { MIN_BET, type GameStateBase, type Minigame } from "./useMinigame";
import styles from "./Games.module.css";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { useBalancesAt } from "../../lib/balances";
import { LoadError } from "../../components/LoadError";

export function GameLock({ state, query }: { state: GameStateBase | undefined; query?: Minigame["query"] }) {
  // 상태를 못 불러왔으면 "등급 부족"이 아니라 불러오기 실패로 안내(다시 시도 가능)
  if (!state && query?.isError) return <LoadError what="게임 정보" onRetry={() => query.refetch()} />;
  if (!state || state.eligible) return null;
  if (state.blocked) {
    const until = state.blockedUntil
      ? `${new Date(state.blockedUntil).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}까지`
      : "별도 해제 전까지";
    return (
      <div className={styles.lock}>
        <Lock size={22} aria-hidden="true" />
        <strong>미니게임 참여가 제한됐어요</strong>
        <p className="muted">{until} 미니게임에 참여할 수 없어요.<br />무료 뽑기와 투표는 그대로 할 수 있어요.</p>
      </div>
    );
  }
  const need = state.requiredPoints;
  const have = state.maxBalanceReached;
  return (
    <div className={styles.lock}>
      <Lock size={22} aria-hidden="true" />
      <strong>{state.requiredTierName || "브론즈"} 등급부터 참여할 수 있어요</strong>
      <p className="muted">
        최고 보유 포인트 기준이에요.<br />지금 {fmt(have)}P · {fmt(Math.max(0, need - have))}P 더 모으면 열려요.
      </p>
      <div className={styles.lockBar}>
        <span style={{ width: `${Math.min(100, need > 0 ? (have / need) * 100 : 100)}%` }} />
      </div>
    </div>
  );
}

// busy: 판이 진행 중(양 로켓 비행 중 등)이면 걸 포인트를 못 바꾸게 잠그고, 안내도 그 문구로 바꿈
// (이미 건 포인트가 빠져 잔액이 0이어도 "100P 이상 있어야…"가 빨갛게 떠서 못 내리는 줄 아는 일이 없게)
export function BetPanel({ game, children, busy }: { game: Minigame; children: ReactNode; busy?: string }) {
  const locked = !!busy || !!game.state?.blocked || !game.state?.eligible;
  const add = (v: number) => game.setBet(game.bet + v);
  return (
    <div className={styles.panel}>
      <div className={styles.balanceRow}>
        <span className="muted">보유 포인트</span>
        <b className="num">
          {game.state ? <AnimatedNumber value={game.balance} /> : <SkelInline w={96} h={22} />}
          <small>P</small>
        </b>
      </div>
      <label className={styles.betField}>
        <span className="muted">걸 포인트</span>
        <input
          className={`num ${!busy && game.hintBad && game.bet > 0 ? styles.bad : ""}`}
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          disabled={locked}
          value={game.bet > 0 ? fmt(game.bet) : ""}
          onChange={(e) => game.setBet(parseInt(e.target.value.replace(/[^0-9]/g, ""), 10) || 0)}
          aria-label="걸 포인트"
        />
        <span className={styles.unit}>P</span>
      </label>
      <div className={styles.chips}>
        <button type="button" className="btn btn-sm" disabled={locked} onClick={() => add(100)}>
          +100
        </button>
        <button type="button" className="btn btn-sm" disabled={locked} onClick={() => add(1000)}>
          +1,000
        </button>
        <button type="button" className="btn btn-sm" disabled={locked} onClick={() => add(10000)}>
          +10,000
        </button>
        <button type="button" className="btn btn-sm" disabled={locked} onClick={() => game.setBet(Math.min(game.maxBet, Math.max(MIN_BET, Math.floor(game.balance / 2))))}>
          절반
        </button>
        <button type="button" className="btn btn-sm" disabled={locked} onClick={() => game.setBet(Math.max(MIN_BET, Math.min(game.maxBet, game.balance)))}>
          최대
        </button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={locked} onClick={() => game.setBet(MIN_BET)}>
          초기화
        </button>
      </div>
      <p className={`${styles.hint} ${!busy && game.hintBad ? styles.hintBad : ""}`}>{busy ?? game.hint}</p>
      {children}
    </div>
  );
}

// 결과 한 줄: [배율·결과 칩] 크게 "얼마 벌었/잃었어요" + 설명 ……… 오른쪽에 큰 +/- 포인트
export type ResultView = { tone: "plus" | "minus" | "even" | "error"; color?: string; badge?: string; net?: number; title?: string; desc?: ReactNode; jackpot?: boolean };

const headline = (net: number) => (net > 0 ? `${fmt(net)}P 벌었어요` : net < 0 ? `${fmt(-net)}P 잃었어요` : "본전이에요");

export function GameResult({ result }: { result: ResultView | null }) {
  if (!result) return null;
  if (result.tone === "error") {
    return (
      <div className={`${styles.result} ${styles.resError}`} role="status" aria-live="polite">
        <span className={styles.resText}>
          <strong>{result.title}</strong>
        </span>
      </div>
    );
  }
  const tone = result.tone === "plus" ? styles.resPlus : result.tone === "minus" ? styles.resMinus : styles.resEven;
  return (
    <div className={`${styles.result} ${tone} ${result.jackpot ? styles.jackpot : ""}`} role="status" aria-live="polite">
      {result.badge && (
        <span className={`${styles.resBadge} num`} style={result.color ? ({ "--c": result.color } as React.CSSProperties) : undefined}>
          {result.badge}
        </span>
      )}
      <span className={styles.resText}>
        <strong>{result.title ?? headline(result.net ?? 0)}</strong>
        {result.desc && <span>{result.desc}</span>}
      </span>
      {result.net != null && <b className={`${styles.resNet} num`}>{signed(result.net)}</b>}
    </div>
  );
}

export function RecentList<T>({ items, empty, render }: { items: T[] | undefined; empty: string; render: (item: T) => { tag: string; color: string; detail: string; net: number; createdAt: string } }) {
  // 판마다 그 시각 잔액(마이페이지 포인트 내역처럼)
  const balances = useBalancesAt(items?.map((it) => render(it).createdAt));
  return (
    <Card title="최근 기록" flush>
      {!items && <SkeletonList rows={3} variant="rank" />}
      {items && items.length === 0 && <EmptyState>{empty}</EmptyState>}
      <ul className={styles.recent}>
        {items?.map((it, i) => {
          const r = render(it);
          const tone = r.net > 0 ? styles.plusText : r.net < 0 ? styles.minusText : "";
          return (
            <li key={i}>
              <span className={styles.recentTag} style={{ "--c": r.color } as React.CSSProperties}>
                {r.tag}
              </span>
              <span className={styles.recentMain}>
                <span>{r.detail}</span>
                <span className="muted">
                  {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(r.createdAt))}
                </span>
              </span>
              <span className={styles.recentNet}>
                <b className={`num ${tone}`}>
                  {r.net > 0 ? "+" : r.net === 0 ? "±" : ""}
                  {fmt(r.net)}P
                </b>
                {typeof balances[r.createdAt] === "number" && <span className="num muted">잔액 {fmt(balances[r.createdAt])}P</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export const netTone = (net: number): ResultView["tone"] => (net > 0 ? "plus" : net < 0 ? "minus" : "even");
export const signed = (net: number) => `${net > 0 ? "+" : net === 0 ? "±" : ""}${fmt(net)}P`;
