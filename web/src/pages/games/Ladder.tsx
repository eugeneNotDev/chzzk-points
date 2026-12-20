// 사다리 — 출발할 줄(1~6번)을 고르면 사다리를 타고 내려가서 도착한 칸의 배수만큼 받음.
// 가로줄·아래 칸 순서·결과는 전부 서버(ladder_play)가 판마다 새로 정함. 화면은 받은 사다리를 그려서 따라 내려가는 연출만 함.
// 아래 칸: 꽝 3 / x1 / x1.7 / x3 → 어느 줄로 가든 평균 95%.
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Card } from "../../components/Card";
import { LoginNeeded, PageHead } from "../../components/ui";
import { apiFetch } from "../../lib/auth";
import { API } from "../../lib/config";
import { fmt } from "../../lib/format";
import { BetPanel, GameLock, GameResult, netTone, RecentList, type ResultView } from "./GameParts";
import { AFTER_RESULT_WAIT_MS, REDUCED_MOTION, sleep, useMinigame, type GameStateBase } from "./useMinigame";
import styles from "./Ladder.module.css";

type Rung = [number, number]; // [단(1~9), 왼쪽 줄(1~5)]
type Recent = { bet: number; lane: number; slot: number; multiplier: number; payout: number; createdAt: string };
type LadderState = GameStateBase & { slots: number[]; serverNow: string; recent: Recent[] };
type PlayRes = { lane: number; slot: number; multiplier: number; payout: number; net: number; balance: number; rungs: Rung[]; slots: number[] };

const LANES = 6;
const LEVELS = 9;
const W = 600; // SVG 좌표 — 줄 간격 100, 줄 i(1~6)의 x = 100i - 50
const H = 360; // 단 k(1~9)의 y = 36k
const laneX = (i: number) => i * 100 - 50;
const levelY = (k: number) => k * 36;
const MIN_WAIT_MS = REDUCED_MOTION ? 150 : 550; // 서버 응답이 빨라도 "섞는 중"을 잠깐 보여줌
const RUN_MS = REDUCED_MOTION ? 200 : 1900;
const SERVER_COOLDOWN_MS = 3000;
const DEFAULT_SLOTS = [0, 0, 0, 1, 1.7, 3];

const multLabel = (m: number) => (m === 0 ? "꽝" : `x${m}`);
const multTone = (m: number) => (m === 0 ? "bust" : m >= 2 ? "big" : m > 1 ? "win" : "even");
const TONE_COLOR = { bust: "#e03141", even: "#6b7480", win: "#2fb574", big: "#e0a400" };

// 출발 줄에서 사다리를 따라 내려간 경로(꺾이는 점들)와 도착 줄
function trace(lane: number, rungs: Rung[]) {
  const has = (k: number, i: number) => rungs.some(([rk, ri]) => rk === k && ri === i);
  let x = lane;
  const pts: [number, number][] = [[laneX(x), 0]];
  for (let k = 1; k <= LEVELS; k++) {
    let nx = x;
    if (has(k, x)) nx = x + 1;
    else if (x > 1 && has(k, x - 1)) nx = x - 1;
    if (nx !== x) {
      pts.push([laneX(x), levelY(k)], [laneX(nx), levelY(k)]);
      x = nx;
    }
  }
  pts.push([laneX(x), H]);
  return { pts, end: x };
}

// 경로 위 진행도 t(0~1)의 점
function pointAt(pts: [number, number][], t: number): [number, number] {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let d = seg.reduce((a, b) => a + b, 0) * t;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) {
      const r = seg[i] ? Math.min(1, d / seg[i]) : 1;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r];
    }
    d -= seg[i];
  }
  return pts[pts.length - 1];
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export default function Ladder({ top }: { top?: ReactNode }) {
  const game = useMinigame<LadderState>(API.ladder, "사다리");
  const [lane, setLane] = useState<number | null>(null); // 고른 출발 줄
  const [board, setBoard] = useState<{ rungs: Rung[]; slots: number[]; pts: [number, number][]; end: number } | null>(null);
  const [progress, setProgress] = useState(0); // 0~1 내려간 정도
  const [landed, setLanded] = useState(false);
  const [result, setResult] = useState<ResultView | null>(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => {
    if (game.error) setResult({ tone: "error", title: game.error });
  }, [game.error]);

  function run(ms: number) {
    return new Promise<void>((resolve) => {
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        setProgress(easeInOut(t));
        if (t < 1 && game.alive.current) raf.current = requestAnimationFrame(step);
        else resolve();
      };
      raf.current = requestAnimationFrame(step);
    });
  }

  async function play(start: number) {
    if (!game.canPlay) return;
    const bet = game.bet;
    game.setPlaying(true);
    game.setError(null);
    setResult(null);
    setBoard(null);
    setLanded(false);
    setProgress(0);
    setLane(start);
    const started = Date.now();
    try {
      const d = await apiFetch<PlayRes>(API.ladder, { body: { bet, lane: start } });
      const item: Recent = { bet, lane: start, slot: d.slot, multiplier: Number(d.multiplier), payout: d.payout, createdAt: new Date().toISOString() };
      const apply = () => game.applyResult(d.balance, item);
      const remain = MIN_WAIT_MS - (Date.now() - started);
      if (remain > 0) await sleep(remain);
      if (!game.alive.current) return apply();
      const { pts, end } = trace(start, d.rungs);
      setBoard({ rungs: d.rungs, slots: d.slots.map(Number), pts, end });
      await sleep(REDUCED_MOTION ? 0 : 280); // 가로줄이 드러나는 걸 잠깐 보여주고 출발
      await run(RUN_MS);
      if (!game.alive.current) return apply();
      setLanded(true);
      apply();
      const m = Number(d.multiplier);
      setResult({
        tone: netTone(d.net),
        color: TONE_COLOR[multTone(m)],
        badge: multLabel(m),
        net: d.net,
        jackpot: m >= 3,
        desc: `${start}번 출발 → ${d.slot}번 칸 · ${fmt(bet)}P 걸어서 ${fmt(d.payout)}P 받았어요`,
      });
      game.startWait(Math.max(AFTER_RESULT_WAIT_MS, SERVER_COOLDOWN_MS + 300 - (Date.now() - started)));
    } catch (e) {
      setLane(null);
      game.handleError(e);
    } finally {
      if (game.alive.current) game.setPlaying(false);
    }
  }

  if (!game.isLoggedIn) {
    return (
      <div className="page">
        <PageHead title="사다리" desc="출발할 줄을 고르면 사다리를 타고 내려가요." />
        {top}
        <Card>
          <LoginNeeded>로그인하면 사다리를 할 수 있어요.</LoginNeeded>
        </Card>
      </div>
    );
  }

  const slots = board?.slots ?? null;
  const pool = [...(game.state?.slots ?? DEFAULT_SLOTS)].sort((a, b) => a - b);
  const pts = board?.pts ?? null;
  const tip = pts ? pointAt(pts, progress) : null;
  const pathD = pts ? pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ") : "";
  const shuffling = game.playing && !board;

  return (
    <div className="page">
      <PageHead title="사다리" desc="출발할 줄을 고르면 사다리를 타고 내려가요. 도착한 칸의 배수만큼 받아요." />
      {top}
      <GameLock state={game.state} query={game.query} />
      <div className={styles.layout}>
        <section className={styles.stageCard}>
          <div className={styles.stage}>
            <div className={styles.board}>
              <div className={styles.starts} role="group" aria-label="출발할 줄">
                {Array.from({ length: LANES }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`${styles.start} num ${lane === n ? styles.startOn : ""}`}
                    disabled={!game.canPlay}
                    onClick={() => play(n)}
                    aria-label={`${n}번 줄에서 출발`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className={styles.ladder}>
                <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
                  {Array.from({ length: LANES }, (_, i) => (
                    <line key={i} className={styles.rail} x1={laneX(i + 1)} y1={0} x2={laneX(i + 1)} y2={H} />
                  ))}
                  {board?.rungs.map(([k, i]) => <line key={`${k}-${i}`} className={styles.rail} x1={laneX(i)} y1={levelY(k)} x2={laneX(i + 1)} y2={levelY(k)} />)}
                  {pts && <path className={styles.trail} d={pathD} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - progress} />}
                  {tip && <circle className={styles.token} cx={tip[0]} cy={tip[1]} r={13} />}
                </svg>
                {!board && (
                  <div className={`${styles.cover} ${shuffling ? styles.coverBusy : ""}`} aria-hidden="true">
                    <span className="num">?</span>
                    <small>{shuffling ? "사다리를 새로 만드는 중…" : "가로줄은 출발하면 보여요"}</small>
                  </div>
                )}
              </div>
              <div className={styles.slots}>
                {Array.from({ length: LANES }, (_, i) => {
                  const m = slots && (landed || REDUCED_MOTION) ? slots[i] : null;
                  const hit = landed && board?.end === i + 1;
                  return (
                    <div key={i} className={`${styles.slot} num ${m != null ? styles[multTone(m)] : ""} ${hit ? styles.hit : ""} ${landed && !hit ? styles.dim : ""}`}>
                      {m != null ? multLabel(m) : "?"}
                    </div>
                  );
                })}
              </div>
            </div>
            <p className={styles.rule}>
              아래 칸 {[...new Set(pool)].map((m) => { const n = pool.filter((x) => x === m).length; return n > 1 ? `${multLabel(m)} ${n}칸` : multLabel(m); }).join(" · ")} — 칸 순서는 판마다 섞여요
            </p>
          </div>
          <BetPanel game={game}>
            <p className={styles.howto}>{game.playing ? "내려가는 중…" : "위에서 출발할 줄(1~6번)을 누르면 바로 시작해요."}</p>
            <GameResult result={result} />
          </BetPanel>
        </section>
        <div className={styles.side}>
          <RecentList
            items={game.state?.recent}
            empty="아직 한 판도 안 했어요."
            render={(r) => ({
              tag: multLabel(r.multiplier),
              color: TONE_COLOR[multTone(r.multiplier)],
              detail: `${fmt(r.bet)}P · ${r.lane}번 출발 → ${r.slot}번 칸`,
              net: r.payout - r.bet,
              createdAt: r.createdAt,
            })}
          />
        </div>
      </div>
    </div>
  );
}
