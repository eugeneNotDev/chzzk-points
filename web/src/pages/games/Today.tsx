// 오늘의 미니게임 — 하루에 한 게임만(한국 시간 자정마다 바뀜). 위에 오늘·다음 게임 일정, 아래에 오늘 게임 화면.
// 자정이 지나도 하던 게임이 끊기지 않게 화면은 그대로 두고, 위에 "새 게임으로" 버튼만 띄움.
// 주인 계정은 테스트용으로 아무 게임이나 골라볼 수 있음.
import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch, useAuth } from "../../lib/auth";
import { API } from "../../lib/config";
import { gameLabel, msToNextChange, ROTATION, todayGame, upcoming, type GameId } from "../../lib/rotation";
import { instantLazy } from "../../lib/instantLazy";
import { CAFE } from "../../cafe/on";
import styles from "./Games.module.css";

type GamePage = ComponentType<{ top?: ReactNode }>;
// 베타는 이 화면을 받을 때 게임 화면들도 같이 받아둠(처음 열 때 끊기지 않게)
const page = (load: () => Promise<{ default: GamePage }>): GamePage => (CAFE ? instantLazy(load, true).Page : lazy(load));
const GAMES: Record<GameId, GamePage> = {
  roulette: page(() => import("./Roulette")),
  rps: page(() => import("./Rps")),
  "odd-even": page(() => import("./OddEven")),
  ladder: page(() => import("./Ladder")),
};
// 미리 받아둘 것 — 서버 시각(사다리 상태)과 오늘 게임 상태
const URLS: Record<GameId, string> = { roulette: API.roulette, rps: API.rps, "odd-even": API.oddEven, ladder: API.ladder };
export const minigameQueries = (channelId: string | null) => [...new Set([API.ladder, URLS[todayGame(Date.now()).id]])].map((url) => ({ queryKey: ["minigame", url, channelId], queryFn: () => apiFetch(url) }));

const pad = (n: number) => String(n).padStart(2, "0");
function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export default function Today() {
  const { isAdmin, isLoggedIn, channelId } = useAuth();
  const [tick, setTick] = useState(Date.now());
  const [pick, setPick] = useState<GameId | null>(null);
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // 서버 시각 — 사다리 상태(사다리 화면과 같은 캐시)에 같이 오는 값으로, 기기 시계가 틀려도 오늘 게임을 서버 기준으로 맞춤
  const clock = useQuery({
    queryKey: ["minigame", API.ladder, channelId],
    enabled: isLoggedIn,
    staleTime: 0,
    queryFn: () => apiFetch<{ serverNow: string }>(API.ladder),
  });
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (!clock.data || clock.isFetching) return;
    if (clock.data.serverNow) setOffset(Date.parse(clock.data.serverNow) - clock.dataUpdatedAt);
  }, [clock.data, clock.isFetching]); // eslint-disable-line react-hooks/exhaustive-deps

  const now = tick + offset;
  const today = todayGame(now).id;
  // 처음 들어왔을 때(또는 "새 게임으로"를 눌렀을 때)의 오늘 게임
  const [shownDay, setShownDay] = useState<GameId>(today);
  // 서버 시각을 받기 전에 정한 게임이 서버 기준과 다르면(기기 시계가 틀린 경우) 한 번 맞춤
  const [synced, setSynced] = useState(false);
  useEffect(() => {
    if (!synced && offset !== 0) {
      setSynced(true);
      setShownDay(todayGame(Date.now() + offset).id);
    }
  }, [offset, synced]);
  const base = shownDay;
  const id = (isAdmin && pick) || base;
  const Game = GAMES[id];
  const stale = !pick && base !== today;
  const refresh = () => setShownDay(today);
  const top = <RotationBar now={now} today={today} selected={id} onPick={isAdmin ? setPick : undefined} stale={stale} onRefresh={refresh} />;

  return (
    <Suspense
      fallback={
        <div className="page">
          {top}
          <span className="skeleton" style={{ height: 360, borderRadius: 20 }} />
        </div>
      }
    >
      <Game key={id} top={top} />
    </Suspense>
  );
}

function RotationBar({ now, today, selected, onPick, stale, onRefresh }: { now: number; today: GameId; selected: GameId; onPick?: (id: GameId) => void; stale: boolean; onRefresh: () => void }) {
  const days = upcoming(4, now);
  return (
    <div className={styles.rotation}>
      <div className={styles.rotToday}>
        <span className={styles.rotBadge}>오늘의 미니게임</span>
        <b>{gameLabel(today)}</b>
        <span className="muted">
          다음 게임까지 <b className="num">{countdown(msToNextChange(now))}</b>
        </span>
      </div>
      <ol className={styles.rotNext} aria-label="다가오는 게임">
        {days.slice(1).map((d, i) => (
          <li key={d.day}>
            <span className="muted">{i === 0 ? "내일" : d.date}</span>
            <b>{d.game.label}</b>
          </li>
        ))}
      </ol>
      {stale && (
        <div className={styles.rotStale} role="status">
          <span>{`오늘의 게임이 ${gameLabel(today)}(으)로 바뀌었어요.`}</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={onRefresh}>
            새 게임으로
          </button>
        </div>
      )}
      {onPick && (
        <div className={styles.rotAdmin}>
          <span className="muted">주인 계정 테스트</span>
          {ROTATION.map((g) => (
            <button key={g.id} type="button" className={`btn btn-sm ${selected === g.id ? "btn-primary" : "btn-ghost"}`} onClick={() => onPick(g.id)}>
              {g.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
