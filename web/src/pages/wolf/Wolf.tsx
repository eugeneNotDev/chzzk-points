// 늑대와 양떼 — 베타 전용 시참 게임. 유진(늑대)이 네루(양)를 쫓고, 네루는 임무를 끝내 시간을 줄이며 버팀.
// 주소 뒤에 ?watch=1을 붙이면 방송 화면(OBS)용 관전 화면(주인 계정만, 사이드바 없이 맵 전체).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Eye, EyeOff, Ghost, HandHelping, HeartPulse, LightbulbOff, Link2, RotateCw, Search, Settings as Gear, Shirt, Target, TriangleAlert, Trophy, VenetianMask } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../lib/auth";
import { confirmDialog } from "../../lib/dialog";
import { fmt } from "../../lib/format";
import { LoginNeeded, Modal, PageHead } from "../../components/ui";
import { useSkelAlign } from "../../components/Skeleton";
import {
  connect,
  disconnect,
  ERROR_TEXT,
  ITEM_INFO,
  ITEMS,
  live,
  MAP_SHORT,
  saveLook,
  savedLook,
  SKILL_INFO,
  SKILLS,
  spectate,
  send,
  useWolf,
  useWolfStats,
  wolfState,
  WOLF_HTTP,
  DEFAULT_LOOK,
  EMOTES,
  type GameEvent,
  type Look,
  sendWolfPush,
} from "../../lib/wolf";
import { GameCanvas } from "./GameCanvas";
import { characterSheetUrl, DYES, loadAssets, MAP_IDS, readyAssets, partUrl, PARTS, SHEET_H, SHEET_W, thumbSheetUrl, useCharLoads, type AnyPart, type Assets, type Part } from "./sprites";
import { previewBgm, setBgm, setBgmNear, stopBgm } from "./bgm";
import { playSfx, setSfxSilent, unlockSfx } from "./sfx";
import { AchieveDialog, NewAchievements, QuestCard } from "./Goals";
import { ACTIONS, actionOf, canVibrate, DEFAULT_SETTINGS, getSettings, heartVibrate, keyLabel, setSettings, useSettings, type Action } from "./settings";
import "@fontsource/hahmlet/800.css"; // 관전 대기 화면 제목 글꼴(함렛)
import styles from "./Wolf.module.css";


export default function Wolf() {
  const { isLoggedIn } = useAuth();
  const params = new URLSearchParams(location.search);
  const watch = params.get("watch") === "1";
  const watchKey = watch ? params.get("key") : null; // OBS용 관전 주소엔 열쇠가 붙어 있어서 로그인 없이 봄
  const canEnter = isLoggedIn || !!watchKey;
  const st = useWolf();
  const [assets, setAssets] = useState<Assets | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  useEffect(() => {
    if (!canEnter) return;
    setSfxSilent(watch); // 방송 화면은 소리 없음(게임 화면 소리와 겹치지 않게)
    connect(watch, watchKey);
    return () => disconnect();
  }, [canEnter, watch, watchKey]);
  // 맵은 판마다 서버가 고름 — 이번 판 맵 그림을 받고, 나머지 맵도 미리 받아 둠(판 시작 때 안 기다리게)
  useEffect(() => {
    if (!canEnter) return;
    let alive = true;
    loadAssets(st.map).then(readyAssets).then(
      (a) => {
        if (!alive) return;
        setAssets(a);
        setLoadErr(null);
        for (const id of MAP_IDS) if (id !== st.map) loadAssets(id).catch(() => {});
      },
      (e: Error) => alive && setLoadErr(e.message),
    );
    return () => {
      alive = false;
    };
  }, [canEnter, st.map]);

  // 배경음악 — 참가한 사람의 대기실과 게임 화면에서만(구경만 하는 사람·관전 화면은 조용히). 마지막 1분 곡은 게임 화면이 바꿈
  const mine = st.players.find((p) => p.id === st.myId);
  const playingNow = st.phase !== "lobby" && st.phase !== "end" && mine?.r != null;
  const scene = watch || !canEnter ? null : playingNow || st.spec ? "play" : mine?.j ? "lobby" : null;
  useEffect(() => {
    setBgmNear(0);
    setBgm(scene);
  }, [scene]);
  useEffect(() => () => stopBgm(), []);
  // 구경은 그 판까지만 — 판이 끝나거나 내가 판에 들어가면 풂
  const running = st.phase === "release" || st.phase === "play";
  useEffect(() => {
    if (!running || mine?.r) spectate(null);
  }, [running, mine?.r]);

  if (!canEnter) {
    return (
      <>
        <PageHead title="늑대와 양떼" desc="늑대를 피해 임무를 끝내고 끝까지 살아남는 방송 참여 게임이에요." />
        <LoginNeeded />
      </>
    );
  }

  const me = st.players.find((p) => p.id === st.myId);
  const inGame = st.phase !== "lobby" && st.phase !== "end";
  // 판이 진행 중일 때만 게임 화면(관전 화면도 판이 없으면 대기 화면)
  // 판이 시작되면 새 맵 그림이 올 때까지(보통 풀려나는 시간 안에 옴) 대기 화면
  const showGame = assets && assets.info.id === st.map && inGame && (watch || me?.r != null || st.spec != null);

  if (watch) {
    return (
      <div className={styles.watch}>
        {showGame ? <GameView assets={assets!} /> : <WatchLobby />}
        {st.error && <p className={styles.watchErr}>{ERROR_TEXT[st.error] ?? st.error}</p>}
      </div>
    );
  }

  return (
    <>
      {loadErr && <p className={styles.banner}>{loadErr} 잠시 뒤 새로고침해 주세요.</p>}
      {st.error && <p className={styles.banner}>{ERROR_TEXT[st.error] ?? "문제가 생겼어요: " + st.error}</p>}
      {st.status === "closed" && !st.error && <p className={styles.status}>연결이 끊겼어요. 다시 연결하는 중…</p>}
      {showGame ? (
        <GameView assets={assets!} />
      ) : st.status === "open" && assets ? (
        <Lobby assets={assets} />
      ) : (
        !loadErr && st.status !== "error" && <LobbySkeleton />
      )}
    </>
  );
}

// ── 대기실 ─────────────────────────────────────────────
// 위: 맵 그림을 깐 큰 무대(제목·참가 버튼·내 전적 한 줄·내 캐릭터와 꾸미기, 오른쪽 위 하는 법·설정)
// 아래: (관리자만) 진행 버튼 한 줄, 참가자 칸(늑대 맨 앞), 구경하는 사람은 이름표로
function Lobby({ assets }: { assets: Assets | null }) {
  const st = useWolf();
  const me = st.players.find((p) => p.id === st.myId);
  const running = st.phase === "release" || st.phase === "play";
  const [guide, setGuide] = useState(false);
  const firstAlive = st.players.find((p) => p.r === "sheep")?.id;
  const inGame = st.players.filter((p) => p.j || st.wolf === p.id);
  const watchers = st.players.filter((p) => !p.j && st.wolf !== p.id);
  const joinedCount = st.players.filter((p) => p.j).length;
  // 늑대 먼저, 그다음 들어온 순서
  const lineup = [...inGame].sort((a, b) => Number(st.wolf === b.id) - Number(st.wolf === a.id));

  return (
    <div className={styles.lobby}>
      <section className={styles.hero} style={{ backgroundImage: `url(${WOLF_HTTP}/maps/school.png)` }}>
        <div className={styles.heroShade} aria-hidden="true" />
        <div className={styles.heroMain}>
          <span className={styles.heroTag}>시청자 참여 게임</span>
          <h2 className={styles.heroTitle}>늑대와 양떼</h2>
          <p className={styles.heroDesc}>늑대가 숨어들었어요. 임무를 끝내 남은 시간을 줄이고, 끝까지 살아남으세요.</p>
          <div className={styles.heroStatus}>
            <span className={`${styles.liveDot} ${running ? styles.liveRed : ""}`} />
            {running ? "판 진행 중" : st.phase === "end" ? "판이 끝났어요" : "참가자 모집 중"}
            <span className={styles.heroCount}>
              참가 <b className="num">{joinedCount}</b> · 접속 <b className="num">{st.players.length}</b>
            </span>
            <span className={styles.heroCount}>{st.hits}대 규칙</span>
          </div>
          {running ? (
            <div className={styles.heroCta}>
              <button
                type="button"
                className={`btn btn-lg btn-primary ${styles.joinBtn}`}
                disabled={!firstAlive}
                onClick={() => {
                  unlockSfx();
                  // 아직 살아 있는 사람부터
                  const rows = live.snaps[live.snaps.length - 1]?.p ?? [];
                  spectate(st.players.find((p) => rows.some((r) => r[0] === p.i && !(r[4] & 10)))?.id ?? firstAlive ?? null);
                }}
              >
                구경하기
              </button>
              <button type="button" className={`btn btn-lg ${styles.leaveBtn}`} onClick={() => send({ t: "join", on: !me?.j })}>
                {me?.j ? "다음 판 신청 취소" : "다음 판 신청"}
              </button>
              <span className={styles.heroNote}>{me?.j ? "신청했어요. 다음 판이 시작되면 자동으로 들어가요." : "지금 판이 끝나면 다음 판에 들어갈 수 있어요."}</span>
            </div>
          ) : (
            <div className={styles.heroCta}>
              <button
                type="button"
                className={`btn btn-lg ${me?.j ? styles.leaveBtn : "btn-primary"} ${styles.joinBtn}`}
                onClick={() => {
                  unlockSfx();
                  send({ t: "join", on: !me?.j });
                }}
              >
                {me?.j ? "참가 취소" : "참가하기"}
              </button>
              <span className={styles.heroNote}>
                {me?.j ? "참가 완료! 유진이 시작하면 바로 게임 화면으로 바뀌어요." : "참가해 두면 판이 시작될 때 자동으로 들어가요."}
              </span>
            </div>
          )}
          <StatsStrip onGuide={() => setGuide(true)} />
        </div>
        {assets && <MyLook assets={assets} isWolf={st.wolf === st.myId} />}
        <div className={styles.heroBtns}>
          <button type="button" className={styles.heroPill} onClick={() => setGuide(true)}>
            <BookOpen size={16} aria-hidden="true" />
            <span>하는 법</span>
          </button>
          <AchieveButton className={styles.heroPill} />
          <SettingsButton className={styles.heroPill} />
        </div>
      </section>

      {/* 결과는 다음 판을 시작할 때까지 남겨 둠 */}
      {!running && st.result && <ResultBox />}
      {st.admin && <AdminBar />}

      <section className={`card ${styles.rosterCard}`}>
        <div className={styles.cardHead}>
          <h3>참가자</h3>
          <span className="num">
            {joinedCount}
            <small> / {st.players.length}명 접속</small>
          </span>
        </div>
        {lineup.length === 0 ? (
          <p className={styles.empty}>아직 참가한 사람이 없어요. 먼저 참가해 보세요!</p>
        ) : (
          <ul className={styles.lineup}>
            {lineup.map((p) => {
              const wolf = st.wolf === p.id;
              return (
                <li
                  key={p.id}
                  className={`${styles.tile} ${wolf ? styles.tileWolf : ""} ${p.id === st.myId ? styles.tileMe : ""} ${!p.c ? styles.tileAway : ""}`}
                  title={!p.c ? "잠깐 자리 비움 — 판이 시작되면 같이 들어가요" : undefined}
                >
                  {wolf && <span className={styles.wolfTag}>늑대</span>}
                  {!p.c && <span className={styles.awayTag}>자리 비움</span>}
                  <Sprite look={p.look} scale={1.5} />
                  <span className={styles.tileName}>{p.n}</span>
                  {st.admin && !running && !wolf && (
                    <button type="button" className={styles.tileAction} onClick={() => send({ t: "admin", cmd: "wolf", id: p.id })}>
                      늑대로
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {watchers.length > 0 && (
          <p className={styles.watchers}>
            <span>구경 중 {watchers.length}명</span>
            {watchers.map((p) =>
              st.admin && !running ? (
                <button key={p.id} type="button" title="늑대로 정하기" onClick={() => send({ t: "admin", cmd: "wolf", id: p.id })}>
                  {p.n}
                </button>
              ) : (
                <i key={p.id}>{p.n}</i>
              ),
            )}
          </p>
        )}
      </section>

      <Guide open={guide} onClose={() => setGuide(false)} />
    </div>
  );
}

// 불러오는 동안 대기실 모양 그대로 자리표시(무대 + 참가자 칸)
function LobbySkeleton() {
  const ref = useSkelAlign<HTMLDivElement>();
  return (
    <div className={styles.lobby} ref={ref} aria-busy="true" aria-label="게임 서버에 연결하는 중">
      <div className={styles.heroSkel}>
        <div className={styles.heroSkelMain}>
          <span className="skeleton" style={{ width: 96, height: 24, borderRadius: 99 }} />
          <span className="skeleton" style={{ width: 280, height: 52 }} />
          <span className="skeleton" style={{ width: "min(420px, 90%)", height: 18 }} />
          <span className="skeleton" style={{ width: 240, height: 32, borderRadius: 99 }} />
          <span className="skeleton" style={{ width: 168, height: 48, borderRadius: 14, marginTop: 8 }} />
          <span className="skeleton" style={{ width: "min(460px, 100%)", height: 46, borderRadius: 14, marginTop: 10 }} />
        </div>
        <span className={`skeleton ${styles.heroSkelChar}`} />
        <p className={styles.heroSkelText}>게임 서버에 연결하는 중…</p>
      </div>
      <div className={`card ${styles.rosterCard}`}>
        <span className="skeleton" style={{ width: 80, height: 20, marginBottom: 12 }} />
        <div className={styles.lineup}>
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="skeleton" style={{ height: 104, borderRadius: 10 }} />
          ))}
        </div>
      </div>
    </div>
  );
}

// 관리자 진행 버튼 — 무대 아래 가로 한 줄
function AdminBar() {
  const st = useWolf();
  const running = st.phase === "release" || st.phase === "play";
  const [copied, setCopied] = useState(false);
  const [push, setPush] = useState({ busy: false, text: "", error: false });
  // 내가 참가를 누르거나 판이 시작·끝나면 메뉴의 "진행 중"도 바로 바뀌게
  const qc = useQueryClient();
  const mine = st.players.some((p) => p.id === st.myId && p.j);
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ["wolf", "live"] });
  }, [qc, mine, st.phase]);
  async function recruit() {
    if (!(await confirmDialog("알림을 켠 분들에게 참가자 모집 알림을 보낼까요?", { okText: "보내기" }))) return;
    setPush({ busy: true, text: "보내는 중…", error: false });
    try {
      const d = await sendWolfPush();
      const who = d.toAll ? "모집 알림을 보냈어요" : "베타라서 내 기기에만 보냈어요";
      setPush({ busy: false, text: d.total ? `${who} (기기 ${d.sent}/${d.total})` : "알림을 켠 기기가 없어요. 마이페이지에서 켤 수 있어요.", error: !d.sent });
    } catch {
      setPush({ busy: false, text: "모집 알림을 보내지 못했어요. 잠시 후 다시 눌러 주세요.", error: true });
    }
  }
  const watchUrl = st.watchKey ? `${location.origin}${location.pathname}?watch=1&key=${st.watchKey}` : "";
  return (
    <section className={styles.admin} aria-label="진행 (관리자만 보여요)">
      <span className={styles.adminLabel}>
        진행 <small>관리자만 보여요</small>
      </span>
      <div className={styles.adminBtns}>
        <button type="button" className="btn btn-primary btn-sm" disabled={running} onClick={() => send({ t: "admin", cmd: "start" })}>
          판 시작
        </button>
        <div className={styles.hitPick} role="group" aria-label="몇 대 맞으면 잡히는지">
          {([1, 2] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={st.hits === n}
              disabled={running}
              title={n === 1 ? `한 대 맞으면 잡혀요. 늑대가 풀린 뒤 ${st.rules?.guardSec ?? 30}초 동안은 한 대 버텨요.` : "두 대 맞으면 잡혀요. 마지막 1분은 한 대예요. 6분쯤 진행해요."}
              onClick={() => send({ t: "admin", cmd: "hits", n })}
            >
              {n}대
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-sm" disabled={running || push.busy} onClick={() => void recruit()}>
          모집 알림
        </button>
        <button type="button" className="btn btn-danger btn-sm" disabled={!running} onClick={() => send({ t: "admin", cmd: "abort" })}>
          판 중단
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={running} onClick={() => send({ t: "admin", cmd: "practice" })}>
          플레이어 연습
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={running} onClick={() => send({ t: "admin", cmd: "wolfpractice" })}>
          늑대 연습
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!watchUrl}
          title="OBS 브라우저 소스(1920×1080)에 넣으면 로그인 없이 내 시점으로 보여줘요. 주소는 다른 사람에게 보이지 않게 해 주세요."
          onClick={() => {
            navigator.clipboard?.writeText(watchUrl).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              },
              () => undefined,
            );
          }}
        >
          {copied ? "복사했어요" : "관전 주소 복사"}
        </button>
      </div>
      {push.text && (
        <p className={`status ${push.error ? "error" : "ok"} ${styles.adminNote}`} role="status">
          {push.text}
        </p>
      )}
    </section>
  );
}

// 무대 안 내 전적 한 줄 — 판 수·승리·생존·보상 + 최근 10판(맵 첫 글자, 초록 승·빨강 패).
// 판이 끝나면 서버가 기록하는 데 몇 초 걸려서, 끝난 뒤와 대기실로 돌아온 뒤 다시 불러옴. 기록이 없으면 하는 법으로 안내.
function StatsStrip({ onGuide }: { onGuide: () => void }) {
  const phase = useWolf().phase;
  const q = useWolfStats(true);
  const { refetch } = q;
  useEffect(() => {
    if (phase !== "end" && phase !== "lobby") return;
    const t = window.setTimeout(() => void refetch(), 4000);
    return () => window.clearTimeout(t);
  }, [phase, refetch]);
  const d = q.data;
  if (q.isError) return null;
  if (!d) return <span className={`skeleton ${styles.statsSkel}`} aria-hidden="true" />;
  if (d.games + d.wolfGames === 0)
    return (
      <div className={`${styles.statsStrip} ${styles.statsNew}`}>
        <span>처음이세요? 한 판은 {wolfState().hits === 2 ? 6 : 5}분 안팎이면 끝나요.</span>
        <button type="button" onClick={onGuide}>
          하는 법 보기
        </button>
      </div>
    );
  const rate = d.games ? Math.round((d.wins / d.games) * 100) : 0;
  return (
    <div className={styles.statsStrip}>
      <span className={styles.statsLabel}>내 전적</span>
      <dl className={styles.statsCells}>
        {d.games > 0 && (
          <>
            <div>
              <dt>판</dt>
              <dd className="num">{fmt(d.games)}</dd>
            </div>
            <div>
              <dt>승 · {rate}%</dt>
              <dd className="num">{fmt(d.wins)}</dd>
            </div>
            <div>
              <dt>생존</dt>
              <dd className="num">{fmt(d.survived)}</dd>
            </div>
            <div className={styles.statsGold}>
              <dt>보상</dt>
              <dd className="num">{fmt(d.points)}P</dd>
            </div>
          </>
        )}
        {d.wolfGames > 0 && (
          <div className={styles.statsWolf}>
            <dt>늑대 판 · 승</dt>
            <dd className="num">
              {fmt(d.wolfGames)}
              <small> / {fmt(d.wolfWins)}</small>
            </dd>
          </div>
        )}
      </dl>
      {d.recent.length > 0 && (
        <ol className={styles.statsDots} aria-label="최근 판 (왼쪽이 가장 최근)">
          {d.recent.map((r, i) => {
            const map = MAP_SHORT[r.map];
            const res = r.role === "wolf" ? "늑대" : r.survived ? "생존" : "유령";
            const label = `${map ?? "맵 기록 없음"} · ${r.won ? "승" : "패"} · ${res}${r.reward > 0 ? ` +${r.reward}P` : ""}`;
            return (
              <li key={`${r.at}-${i}`} className={r.won ? styles.dotWin : styles.dotLose} title={label} aria-label={label}>
                {map ? map[0] : r.won ? "승" : "패"}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

// 업적 버튼과 창
function AchieveButton({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  const { data } = useWolfStats(true);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Trophy size={16} aria-hidden="true" />
        <span>업적</span>
      </button>
      <AchieveDialog open={open} onClose={() => setOpen(false)} ach={data?.ach} />
    </>
  );
}

// 하는 법 창 — 목표(역할 둘) → 한 판 흐름 → 조작 → 아이템 → 알아두면 좋은 것
function Guide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const k = useSettings().keys;
  const { rules, hits } = useWolf();
  const touch = useMemo(() => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches, []);
  const min = Math.round((rules?.gameSec ?? 300) / 60);
  const cut = rules?.taskCutSec ?? 4;
  const hideSec = rules?.lockerMaxSec ?? 12;
  const hideUses = rules?.lockerUses ?? 3;
  const release = rules?.releaseSec ?? 10;
  const key = (a: Action, t: string) => <kbd>{touch ? t : keyLabel(k[a])}</kbd>;
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="하는 법"
      subtitle={`늑대 1명 vs 플레이어 모두 · 한 판 ${min}분쯤(사람 수에 따라 1분까지 달라져요)`}
      actions={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          알겠어요
        </button>
      }
    >
      <div className={styles.guide}>
        <div className={styles.gGoals}>
          <article className={`${styles.gGoal} ${styles.gSheep}`}>
            <span className={styles.gRole}>플레이어</span>
            <h4>끝까지 살아남기</h4>
            <p>
              임무를 끝낼 때마다 남은 시간이 <b>최대 {cut}초</b>씩 줄어요(사람이 많을수록 하나당 조금씩). 시간이 다 가면 플레이어 승리!
            </p>
            <div className={styles.gReward}>
              <span>
                이기고 생존 <b>+{fmt(rules?.winReward ?? 300)}P</b>
              </span>
              <span>
                잡혀도 이기면 <b>+{fmt(rules?.ghostReward ?? 150)}P</b>
              </span>
              <span>
                이기면 살아서 끝낸 임무마다 <b>+{fmt(rules?.taskReward ?? 10)}P</b> (최대 {rules?.taskRewardMax ?? 8}개) · 유령일 땐 <b>+{fmt(rules?.ghostTaskReward ?? 5)}P</b> (최대 {rules?.ghostTaskRewardMax ?? 4}개)
              </span>
            </div>
          </article>
          <article className={`${styles.gGoal} ${styles.gWolf}`}>
            <span className={styles.gRole}>늑대 · 유진</span>
            <h4>모두 잡기</h4>
            <p>가까이 가서 잡고, 숨는 곳도 열어볼 수 있어요. 판마다 스킬 하나를 써요. 시간 안에 모두 잡으면 늑대 승리.</p>
            <div className={styles.gReward}>
              <span>
                마지막 1분엔 <b>더 빨라져요</b>
              </span>
            </div>
          </article>
        </div>

        <section className={styles.gSec}>
          <h5>한 판 흐름</h5>
          <ol className={styles.gFlow}>
            <li>
              <b>참가하기</b>
              <span>눌러 두면 판이 시작될 때 자동으로 들어가요</span>
            </li>
            <li>
              <b>흩어지기</b>
              <span>늑대는 {release}초 뒤에 풀려나요</span>
            </li>
            <li>
              <b>임무하며 버티기</b>
              <span>임무 하나에 최대 −{cut}초, 숨기·문으로 피하기</span>
            </li>
            <li>
              <b>결과·보상</b>
              <span>이기면 포인트가 바로 들어와요. 내 퀘스트까지 깼으면 +{rules?.questReward ?? 100}P 더</span>
            </li>
          </ol>
        </section>

        <section className={styles.gSec}>
          <h5>조작{touch && <small> 화면 아래 버튼으로 해요</small>}</h5>
          <div className={styles.gKeys}>
            <ul>
              <li>
                {key("act", "임무")}
                <span>
                  {touch ? "임무·문·덫 해체·구출" : "임무·문·숨기·덫 해체·구출을 이 키 하나로"} — 가까이 가면 뜨는 안내대로 눌러요
                </span>
              </li>
              <li>
                {key("act", "화면 탭")} <span>임무 중 원이 뜨면 바늘이 금색 칸에 올 때</span>
              </li>
              {touch && (
                <li>
                  <kbd>숨기</kbd> <span>숨는 곳(사물함·옷장·관)에 숨기·나오기</span>
                </li>
              )}
              <li>
                {key("act", "잡기")} <span>늑대는 잡기·문 부수기{touch ? "" : "·숨는 곳 열어보기"} — 헛손질하면 {rules?.whiffStunSec ?? 1.5}초 멈춰요</span>
              </li>
            </ul>
            <ul>
              <li>
                {key("sprint", "질주")}
                <span>
                  {rules?.sprintSec ?? 2}초 동안 빨라져요 · {rules?.sprintCooldown ?? 12}초마다 · 늑대는 같은 키로 <b>이번 판 스킬</b>
                </span>
              </li>
              <li>
                {key("item", "아이템")} <span>가진 아이템 쓰기</span>
              </li>
              <li>
                <kbd>덫</kbd>
                <span>
                  옆에서 {rules?.trapDisarmSec ?? 3}초 동안 해체할 수 있어요. 걸린 동료는 {rules?.trapRescueSec ?? 1.5}초 만에 구해요(혼자서는 {rules?.trapEscapeSec ?? 10}초). <b>걸린 채로 맞으면 한 방에 잡혀요</b>
                </span>
              </li>
            </ul>
          </div>
          <h5 className={styles.gEmoteTitle}>
            이모티콘 <small>{touch ? "말풍선 버튼을 누르고 골라요" : "숫자키를 누르면 머리 위에 떠요"}</small>
          </h5>
          <ul className={styles.gEmotes}>
            {EMOTES.map((em, i) => (
              <li key={em.text}>
                {!touch && <kbd>{i + 1}</kbd>}
                <span aria-hidden="true">{em.icon}</span>
                {em.text}
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.gSec}>
          <h5>
            늑대 스킬 <small>판마다 셋 중 하나 · 시작할 때 모두에게 알려 줘요 · 직전 판과 같은 건 안 나와요</small>
          </h5>
          <ul className={styles.gItems}>
            {SKILLS.map((k) => (
              <li key={k}>
                <span className={styles.gItemIcon} aria-hidden="true">
                  {SKILL_INFO[k].icon}
                </span>
                <div>
                  <b>{SKILL_INFO[k].name}</b>
                  <span>
                    {SKILL_INFO[k].desc}. {SKILL_INFO[k].tip}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.gSec}>
          <h5>
            아이템 <small>벽 쪽에 놓인 나무 상자를 {rules?.boxSec ?? 4}초 동안 열면 하나 나와요 · 상자 자리는 판마다 달라요 · 한 번에 하나, 새로 받으면 바뀌어요</small>
          </h5>
          <ul className={styles.gItems}>
            {ITEMS.map((it) => (
              <li key={it}>
                <span className={styles.gItemIcon} aria-hidden="true">
                  {ITEM_INFO[it].icon}
                </span>
                <div>
                  <b>{ITEM_INFO[it].name}</b>
                  <span>
                    {ITEM_INFO[it].desc}
                    {it === "med" && " · 두 대 규칙에서만 나와요"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.gSec}>
          <h5>알아두면 좋아요</h5>
          <ul className={styles.gTips}>
            <li>
              숨는 곳은 한 판에 <b>{hideUses}번</b>, 한 번에 <b>{hideSec}초</b>까지. 넘으면 저절로 나와요.
            </li>
            <li>
              마지막 1분엔 <b>{rules?.rageRevealEvery ?? 10}초마다</b> 플레이어 위치가 늑대에게 잠깐 보여요. 숨는 곳에 들어가 있으면 <b>나올 때까지 계속</b> 보여요.
            </li>
            <li>
              {hits === 2
                ? "두 대 맞으면 잡혀요. 마지막 1분에는 한 대만 맞아도 잡혀요."
                : `한 대 맞으면 잡혀요. 늑대가 풀려난 뒤 ${rules?.guardSec ?? 30}초 동안은 한 대까지 버텨요.`}{" "}
              부상을 입으면 잠깐 빨라지지만 {rules?.bleedSec ?? 12}초 동안 지나간 자리에 핏자국이 남아요.
            </li>
            <li>
              잡히면 유령이 돼요. <b>벽을 통과해서</b> 빠르게 다닐 수 있어요. 임무도 도울 수 있고(오래 걸리고, 보상은 적어요), 한 번에 {rules?.ghostTaskCutSec ?? 1}초씩(한 판 최대 {rules?.ghostCutMaxSec ?? 40}초) 줄어요.
            </li>
            <li>
              유령은 {key("sprint", "가짜 신호")} <b>가짜 신호</b>로 늑대에게 엉뚱한 곳을 표시하고({rules?.fakeCooldown ?? 25}초마다, 마지막 1분엔 못 써요), 임무 {rules?.lightsTasks ?? 2}개를 끝낼 때마다{" "}
              {key("item", "불 끄기")} <b>불 끄기</b>로 늑대 시야를 {rules?.lightsSec ?? 3}초 동안 좁힐 수 있어요. <b>문</b>도 {rules?.ghostDoorCooldown ?? 20}초마다 한 번 여닫을 수 있어요.
            </li>
            <li>맵은 판마다 학교·병원·감옥·저택 중 하나가 무작위로 나와요.</li>
          </ul>
        </section>
      </div>
    </Modal>
  );
}

// 내 캐릭터 — 무대 오른쪽에 크게 세우고, 아래 "옷장" 버튼으로 꾸미기 창을 엶
function MyLook({ assets, isWolf }: { assets: Assets; isWolf: boolean }) {
  const [look, setLook] = useState<Look>(savedLook);
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.myLook}>
      <div className={styles.stagePad}>
        <Sprite look={look} scale={3.5} />
        <span className={`${styles.myTag} ${isWolf ? styles.myTagWolf : ""}`}>{isWolf ? "늑대" : "나"}</span>
      </div>
      <button type="button" className={styles.closetBtn} onClick={() => setOpen(true)}>
        <Shirt size={18} aria-hidden="true" />
        옷장 열기
      </button>
      <Closet
        assets={assets}
        open={open}
        look={look}
        onClose={() => setOpen(false)}
        onPick={(next) => {
          setLook(next);
          saveLook(next);
        }}
      />
    </div>
  );
}

// 옷장 — 왼쪽에 지금 모습(방향을 돌려볼 수 있음), 오른쪽에 부위별 탭.
// 머리·옷·액세서리는 "모양"을 고르고 아래 "색"에서 같은 모양의 다른 색을 고름. 피부·눈은 한 번에 펼쳐 놓음.
// 지금은 캐릭터 생성기 전부가 기본 제공. 나중에 포인트로 사는 외형이 생기면 안 가진 칸에 잠금 표시만 붙이면 됨.
type ClosetTab = AnyPart | "color";
const CLOSET_TABS: { key: ClosetTab; label: string }[] = [
  { key: "hair", label: "머리" },
  { key: "outfit", label: "옷" },
  { key: "acc", label: "액세서리" },
  { key: "color", label: "색상" },
  { key: "body", label: "피부" },
  { key: "eyes", label: "눈" },
  { key: "skin", label: "스페셜" },
];
const STYLED: Part[] = ["hair", "outfit", "acc"];
const DIR_LABEL = ["오른쪽", "뒤", "왼쪽", "앞"];
function Closet({
  assets,
  open,
  look,
  onClose,
  onPick,
}: {
  assets: Assets;
  open: boolean;
  look: Look;
  onClose: () => void;
  onPick: (l: Look) => void;
}) {
  const [tabSel, setTab] = useState<ClosetTab>("hair");
  const colorTab = tabSel === "color";
  // 색상 탭은 부위가 아니라서 아래 계산에는 머리 탭 값을 그냥 씀(화면엔 안 나옴)
  const tab: AnyPart = colorTab ? "hair" : tabSel;
  const [dir, setDir] = useState(3);
  const [walk, setWalk] = useState(false);
  const admin = useWolf().admin;
  const items = (tab === "skin" ? assets.chars.parts.skin : assets.chars.parts[tab]) ?? [];
  const cur = look[tab];
  // 다른 부위를 고르면 스페셜 외형은 벗음(스페셜은 통째로 입는 거라 겹치지 않음)
  const pick = (i: number) => onPick({ ...look, [tab]: i, ...(tab === "skin" ? {} : { skin: -1 }) });

  // 모양별로 묶기: 모양 번호 → 그 모양의 항목 번호들(색 순서)
  const styles_ = useMemo(() => {
    const m = new Map<number, number[]>();
    items.forEach((it, i) => m.set(it.s, [...(m.get(it.s) ?? []), i]));
    return [...m.entries()];
  }, [items]);
  const curStyle = cur >= 0 ? items[cur]?.s : undefined;
  const curVariant = cur >= 0 ? items[cur]?.v : 1;
  // 모양 칸에는 지금 고른 색 번호와 같은 색(없으면 첫 색)으로 보여줌
  const styleRep = (idxs: number[]) => idxs.find((i) => items[i].v === curVariant) ?? idxs[0];
  const styled = STYLED.includes(tab as Part);
  const skinTab = tab === "skin";

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="옷장"
      subtitle="눌러서 바로 갈아입어요. 게임 안에서도 이 모습으로 나와요."
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => onPick(DEFAULT_LOOK)}>
            처음 모습으로
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            다 골랐어요
          </button>
        </>
      }
    >
      <div className={styles.closet}>
        <div className={styles.closetPreview}>
          <div className={styles.closetStage}>
            <Sprite look={look} scale={4} dir={dir} walk={walk} />
          </div>
          <div className={styles.closetTurn}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDir((d) => (d + 1) % 4)} aria-label="돌리기">
              <RotateCw size={16} aria-hidden="true" />
              {DIR_LABEL[dir]}
            </button>
            <button type="button" className={`btn btn-sm ${walk ? "btn-primary" : "btn-ghost"}`} onClick={() => setWalk((w) => !w)} aria-pressed={walk}>
              {walk ? "걷는 중" : "걸어보기"}
            </button>
          </div>
        </div>
        <div className={styles.closetSide}>
          <div className={styles.closetTabs} role="tablist">
            {CLOSET_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tabSel === t.key}
                className={`${styles.closetTab} ${tabSel === t.key ? styles.closetTabOn : ""}`}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {colorTab && <ClosetColors assets={assets} look={look} onPick={onPick} />}
          {skinTab && (
            <p className={styles.skinNote}>
              {admin ? "관리자는 스페셜 외형을 모두 입을 수 있어요." : skinFree() ? "오늘 방송 특별 개방! 오늘 자정까지 스페셜 외형을 누구나 입을 수 있어요." : "스페셜 외형은 곧 포인트로 열 수 있어요."} 스페셜 외형을 입으면 머리·옷·액세서리 대신 이 모습으로 나와요.
            </p>
          )}

          {!colorTab && (
          <div className={styles.closetScroll}>
            <ul className={`${styles.closetGrid} ${tab === "hair" || tab === "eyes" || tab === "acc" ? styles.closetGridHead : ""}`}>
              {(tab === "acc" || skinTab) && (
                <li>
                  <button
                    type="button"
                    className={`${styles.closetItem} ${styles.closetNone} ${cur < 0 ? styles.closetItemOn : ""}`}
                    aria-pressed={cur < 0}
                    onClick={() => pick(-1)}
                  >
                    없음
                  </button>
                </li>
              )}
              {(styled
                ? styles_.map(([st, idxs]) => ({ key: st, i: styleRep(idxs), on: st === curStyle && (look.skin ?? -1) < 0, colors: idxs.map((k) => items[k].c) }))
                : items.map((_, i) => ({ key: i, i, on: cur === i && (skinTab || (look.skin ?? -1) < 0), colors: [] as string[] }))
              ).map((it) => {
                const locked = skinTab && !admin && !skinFree();
                return (
                  <li key={it.key}>
                    <button
                      type="button"
                      className={`${styles.closetItem} ${it.on ? styles.closetItemOn : ""} ${locked ? styles.closetLocked : ""}`}
                      aria-pressed={it.on}
                      aria-disabled={locked}
                      aria-label={`${CLOSET_TABS.find((t) => t.key === tab)!.label} ${items[it.i].n ?? it.key}${locked ? " (판매 예정)" : ""}`}
                      onClick={() => !locked && pick(it.i)}
                    >
                      {locked && (
                        <span className={styles.lockTag} aria-hidden="true">
                          판매 예정
                        </span>
                      )}
                      <span className={styles.closetPic}>
                        <Thumb assets={assets} look={{ ...look, [tab]: it.i }} focus={tab} scale={2} />
                      </span>
                      {items[it.i].n && <span className={styles.itemName}>{items[it.i].n}</span>}
                      {it.colors.length > 1 && (
                        <span className={styles.itemColors} aria-hidden="true">
                          {it.colors.map((c, k) => (
                            <i key={k} style={{ background: c }} />
                          ))}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

// 옷장 "색상" 탭 — 머리·옷·액세서리마다 팩에 원래 있는 색(지금 모양의 색들)과 물들이기 색을 따로 고름
const COLOR_PARTS: { p: "hair" | "outfit" | "acc"; label: string; key: "hc" | "oc" | "ac" }[] = [
  { p: "hair", label: "머리", key: "hc" },
  { p: "outfit", label: "옷", key: "oc" },
  { p: "acc", label: "액세서리", key: "ac" },
];
function ClosetColors({ assets, look, onPick }: { assets: Assets; look: Look; onPick: (l: Look) => void }) {
  return (
    <div className={`${styles.closetScroll} ${styles.colorPanel}`}>
      {look.skin >= 0 && <p className={styles.skinNote}>스페셜 외형을 입고 있어요. 색을 고르면 스페셜 외형은 벗어요.</p>}
      {COLOR_PARTS.map(({ p, label, key }) => {
        const items = assets.chars.parts[p];
        const cur = look[p];
        if (cur < 0)
          return (
            <section key={p} className={styles.colorBlock}>
              <h4>{label}</h4>
              <p className={styles.colorEmpty}>고른 액세서리가 없어요</p>
            </section>
          );
        const style = items[cur]?.s;
        const variants = items.map((it, i) => (it.s === style ? i : -1)).filter((i) => i >= 0);
        const dye = look[key] ?? 0;
        return (
          <section key={p} className={styles.colorBlock}>
            <h4>
              <span className={styles.colorPic}>
                <Thumb assets={assets} look={look} focus={p} scale={1} />
              </span>
              {label}
            </h4>
            {variants.length > 1 && (
              <div className={styles.colorLine}>
                <span>기본 색</span>
                <ul>
                  {variants.map((i) => {
                    const on = cur === i && dye === 0;
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          className={`${styles.colorChip} ${on ? styles.colorChipOn : ""}`}
                          style={{ background: items[i].c }}
                          aria-pressed={on}
                          aria-label={`${label} 기본 색 ${items[i].v}`}
                          onClick={() => onPick({ ...look, [p]: i, [key]: 0, skin: -1 })}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <div className={styles.colorLine}>
              <span>물들이기</span>
              <ul>
                {DYES.map((d, k) =>
                  d.rgb ? (
                    <li key={k}>
                      <button
                        type="button"
                        className={`${styles.colorChip} ${dye === k ? styles.colorChipOn : ""}`}
                        style={{ background: `rgb(${d.rgb.join(",")})` }}
                        aria-pressed={dye === k}
                        aria-label={`${label} 물들이기 ${d.name}`}
                        title={d.name}
                        onClick={() => onPick({ ...look, [key]: dye === k ? 0 : k, skin: -1 })}
                      />
                    </li>
                  ) : null,
                )}
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}

// 옷장 칸 그림 — 부위마다 "앞을 보고 선 첫 칸"만 모은 작은 그림을 겹쳐서 보여줌(파일 다섯 장으로 모든 칸을 그림).
// 옷·머리는 고른 물들이기 색을 입힌 묶음을 씀. 스페셜 외형 칸은 그 그림 하나만
function Thumb({ assets, look, scale, focus }: { assets: Assets; look: Look; scale: number; focus: AnyPart }) {
  useCharLoads();
  const cols = assets.chars.cols;
  const skinOn = focus === "skin" ? look.skin >= 0 : false;
  const layers: AnyPart[] = skinOn ? ["skin"] : PARTS.filter((p) => !(p === "acc" && look.acc < 0)).reverse(); // 위에 올 것부터(CSS 배경 순서)
  const count = (p: AnyPart) => (p === "skin" ? (assets.chars.parts.skin?.length ?? 1) : assets.chars.parts[p].length);
  const pos = (p: AnyPart) => {
    const i = look[p];
    return `${-(i % cols) * 32 * scale}px ${-(Math.floor(i / cols) * 64 + 14) * scale}px`;
  };
  const size = (p: AnyPart) => `${cols * 32 * scale}px ${Math.ceil(count(p) / cols) * 64 * scale}px`;
  const url = (p: AnyPart) => thumbSheetUrl(p, p === "outfit" ? look.oc : p === "hair" ? look.hc : p === "acc" ? look.ac : 0);
  return (
    <span
      className={styles.thumb}
      data-focus={focus}
      aria-hidden="true"
      style={{
        width: 32 * scale,
        height: 50 * scale,
        backgroundImage: layers.map((p) => `url(${url(p)})`).join(","),
        backgroundPosition: layers.map(pos).join(","),
        backgroundSize: layers.map(size).join(","),
      }}
    />
  );
}

// 캐릭터 그림 — 부위 그림 다섯 장을 CSS 배경으로 겹치고, 6칸을 돌려서 숨 쉬듯(걷기면 걷듯) 움직임.
// dir: 0 오른쪽 · 1 뒤 · 2 왼쪽 · 3 앞, still: 움직이지 않음
function Sprite({ look, scale, dir = 3, walk = false, still = false }: { look: Look; scale: number; dir?: number; walk?: boolean; still?: boolean }) {
  useCharLoads();
  // 물들이기·스페셜 외형까지 합친 한 장(다 받기 전엔 부위 그림을 그냥 겹쳐서)
  const merged = characterSheetUrl(look);
  const layers = PARTS.filter((p) => !(p === "acc" && look.acc < 0)).reverse();
  return (
    <span
      className={`${styles.sprite} ${still ? styles.spriteStill : ""}`}
      aria-hidden="true"
      style={
        {
          width: 32 * scale,
          height: 50 * scale,
          backgroundImage: merged ? `url(${merged})` : layers.map((p) => `url(${partUrl(p, look[p])})`).join(","),
          backgroundSize: `${SHEET_W * scale}px ${SHEET_H * scale}px`,
          "--from": `${-dir * 6 * 32 * scale}px`,
          "--to": `${-(dir * 6 + 6) * 32 * scale}px`,
          backgroundPositionX: `${-dir * 6 * 32 * scale}px`,
          backgroundPositionY: `${-(walk ? 64 + 14 : 14) * scale}px`,
          animationDuration: walk ? "0.6s" : undefined,
        } as CSSProperties
      }
    />
  );
}

// ── 결과 ───────────────────────────────────────────────
function ResultBox() {
  const st = useWolf();
  const r = st.result!;
  const sheep = r.players.filter((p) => p.role === "sheep");
  const alive = sheep.filter((p) => p.survived).length;
  const mine = r.players.find((p) => p.id === st.myId);
  const win = mine?.reward ?? 0;
  const quest = mine?.bonus ?? 0;
  // 임무 몫 = 받은 보상 - 기본 보상(유령일 때 끝낸 임무는 안 치므로 임무 수로 계산하지 않음)
  const tasks = win ? Math.max(0, win - ((mine?.survived ? st.rules?.winReward : st.rules?.ghostReward) ?? win)) : 0;
  const myReward = win + quest;
  const looks = new Map(st.players.map((p) => [p.id, p.look]));
  const wolfWin = r.winner === "wolf";
  const sorted = [...sheep].sort((a, b) => Number(b.survived) - Number(a.survived) || b.tasks - a.tasks);
  return (
    <section className={`${styles.result} ${wolfWin ? styles.resultWolf : ""}`}>
      <header className={styles.resultHead}>
        <div className={styles.resultTitle}>
          <small>{r.practice ? "연습 판 결과" : st.phase === "end" ? "이번 판 결과" : "지난 판 결과"}</small>
          <strong>{wolfWin ? "늑대 승리" : "플레이어 승리"}</strong>
          <p>
            살아남은 플레이어 <b className="num">{alive}</b> / {sheep.length}
            {" "}· 잡힌 플레이어 <b className="num">{sheep.length - alive}</b>
          </p>
        </div>
        {myReward > 0 ? (
          <div className={styles.resultMine}>
            <small>내 보상</small>
            <b className="num">+{fmt(myReward)}P</b>
            {quest + tasks > 0 && (
              <span className={styles.resultSplit}>
                {[win > 0 && `승리 ${fmt(win - tasks)}`, tasks > 0 && `임무 ${fmt(tasks)}`, quest > 0 && `퀘스트 ${fmt(quest)}`].filter(Boolean).join(" · ")}
              </span>
            )}
          </div>
        ) : r.practice ? (
          <div className={`${styles.resultMine} ${styles.resultMineMuted}`}>
            <small>연습 판은</small>
            <b>보상 없음</b>
          </div>
        ) : null}
      </header>
      <NewAchievements ids={st.newAch} />
      <ul className={styles.resultGrid}>
        {sorted.map((p) => {
          const look = looks.get(p.id);
          return (
            <li key={p.id} className={p.survived ? styles.resultAlive : styles.resultCaught}>
              <span className={styles.resultAvatar}>{look && <Sprite look={look} scale={1.1} still />}</span>
              <div>
                <b>{p.name}</b>
                <span>
                  {p.survived ? "생존" : "잡힘"} · 임무 {p.tasks}
                  {!!p.bonus && " · 퀘스트"}
                </span>
              </div>
              {(p.reward ?? 0) + (p.bonus ?? 0) > 0 && <em className="num">+{fmt((p.reward ?? 0) + (p.bonus ?? 0))}P</em>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// 폰 세로 화면 여부(돌리면 바로 바뀜)
const portraitMq = typeof matchMedia !== "undefined" ? matchMedia("(pointer: coarse) and (orientation: portrait)") : null;
function usePortraitTouch() {
  return useSyncExternalStore(
    (cb) => {
      portraitMq?.addEventListener("change", cb);
      return () => portraitMq?.removeEventListener("change", cb);
    },
    () => !!portraitMq?.matches,
  );
}
// 판이 시작됐는데 폰이 세로면 — 가로로 돌리게 안내. 안드로이드는 버튼으로 전체 화면 + 가로 고정까지 해 줌
// (아이폰 사파리는 웹에서 화면 방향을 못 바꿔서 회전 잠금 끄고 돌려 달라고만 안내)
function RotateGate() {
  const portrait = usePortraitTouch();
  const [skip, setSkip] = useState(false);
  const canLock = typeof document !== "undefined" && !!document.documentElement.requestFullscreen && !!(screen.orientation as { lock?: unknown } | undefined)?.lock;
  if (!portrait || skip) return null;
  const goLandscape = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      await (screen.orientation as unknown as { lock: (o: string) => Promise<void> }).lock("landscape");
    } catch {
      // 안 되는 기기면 손으로 돌리면 됨
    }
  };
  return (
    <div className={styles.rotate} role="dialog" aria-label="가로로 돌려주세요">
      <RotateCw className={styles.rotateIcon} size={44} aria-hidden />
      <strong>가로로 돌려서 하세요</strong>
      <p>{canLock ? "가로 화면이 더 넓게 보이고 조작도 편해요." : "폰의 화면 회전 잠금을 끄고 가로로 돌려주세요. 가로 화면이 더 넓게 보여요."}</p>
      {canLock && (
        <button type="button" className="btn btn-primary" onClick={goLandscape}>
          가로 화면으로 하기
        </button>
      )}
      <button type="button" className={`btn btn-ghost btn-sm ${styles.rotateSkip}`} onClick={() => setSkip(true)}>
        세로로 할게요
      </button>
    </div>
  );
}

// 스페셜 외형 무료 개방(2026-12-23 00:00 한국 시간까지) — 게임 서버도 같은 시각으로 막음
const SKIN_FREE_UNTIL = Date.parse("2026-12-22T15:00:00Z");
const skinFree = () => Date.now() < SKIN_FREE_UNTIL;

// ── 게임 화면 + 위에 겹치는 표시들 ─────────────────────
const touchDevice = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches; // 폰이면 키 대신 버튼 이름으로 안내
type Toast = { id: number; title: string; sub?: string; tone?: "red" | "gold"; icon?: "hook" | "mask" | "heal" | "trap" | "free" | "eye" | "hide" | "search" | "warn" | "quest" | "ghost" | "lights" };
const TOAST_ICON = { hook: Link2, mask: VenetianMask, heal: HeartPulse, trap: Target, free: HandHelping, eye: Eye, hide: EyeOff, search: Search, warn: TriangleAlert, quest: Trophy, ghost: Ghost, lights: LightbulbOff };
// 화면 위 가운데에 크게 뜨는 알림(임무 완료·잡힘·늑대 출발)
type Banner = { id: number; tone: "gold" | "red" | "plain"; label: string; title: string; cut?: number; mine?: boolean };

function GameView({ assets }: { assets: Assets }) {
  const st = useWolf();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [cutFlash, setCutFlash] = useState<{ id: number; cut: number } | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(1);
  const names = useMemo(() => new Map(st.players.map((p) => [p.i, p.n])), [st.players]);
  const namesRef = useRef(names);
  namesRef.current = names;
  const me = st.players.find((p) => p.id === st.myId);

  const push = (title: string, opt: { sub?: string; tone?: Toast["tone"]; icon?: Toast["icon"] } = {}) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, title, ...opt }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  };
  const show = (b: Omit<Banner, "id">, ms = 2600) => {
    const id = nextId.current++;
    setBanner({ ...b, id });
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), ms);
  };
  const youRef = useRef(st.you);
  youRef.current = st.you;
  // 시작 알림이 끝나면 이번 판 늑대 스킬을 모두에게 알려 줌(늑대 없는 연습 판은 빼고)
  const phase = st.phase, skill = st.skill, hasWolf = st.players.some((p) => p.r === "wolf"), wolfMe = me?.r === "wolf";
  useEffect(() => {
    if (phase !== "release" || !hasWolf) return;
    const id = setTimeout(() => show({ tone: "red", label: `이번 판 늑대 스킬 · ${SKILL_INFO[skill].name}`, title: wolfMe ? SKILL_INFO[skill].desc : SKILL_INFO[skill].tip }, 4500), 3200);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, skill, hasWolf, wolfMe]);
  const onEvent = (e: GameEvent) => {
    const n = (i: number) => namesRef.current.get(i) ?? "누군가";
    const mine = "i" in e && e.i === youRef.current;
    if (e.e === "hunt") playSfx("hunt", 0.9);
    else if (e.e === "catch") playSfx("caught", mine ? 1 : 0.6);
    else if (e.e === "task") playSfx("task-done", mine ? 1 : 0.55);
    if (e.e === "quest") {
      if (mine && !st.watch) {
        playSfx("item-get", 1);
        push("퀘스트 완료", { sub: st.practice ? "연습 판은 보너스가 없어요" : `이기면 보너스 +${st.rules?.questReward ?? 100}P`, tone: "gold", icon: "quest" });
      }
    } else if (e.e === "start") show({ tone: "plain", label: "판 시작", title: "늑대가 곧 풀려나요. 흩어지세요!" }, 3000);
    else if (e.e === "hookhit" && !st.watch && !st.spec) {
      if (e.v === youRef.current) push("갈고리에 걸렸어요", { sub: "끌려가고 나면 바로 도망치세요", tone: "red", icon: "hook" });
    } else if (e.e === "mask" && mine) push(`${n(e.as)} 님으로 변장했어요`, { sub: "공격이나 스킬 키를 누르면 탈을 벗어요", tone: "gold", icon: "mask" });
    else if (e.e === "heal" && !st.watch && !st.spec) {
      if (e.to === youRef.current) push("치료됐어요", { sub: e.i === e.to ? "한 대 더 버틸 수 있어요" : `${n(e.i)} 님이 치료해 줬어요`, tone: "gold", icon: "heal" });
      else if (mine) push("치료해 줬어요", { sub: `${n(e.to)} 님`, tone: "gold", icon: "heal" });
    }
    else if (e.e === "hunt") show({ tone: "red", label: "사냥 시작", title: "늑대가 풀려났어요" });
    else if (e.e === "catch")
      show({ tone: "red", label: mine ? "잡혔어요" : "플레이어가 잡혔어요", title: mine ? "벽을 통과해 다니며 동료를 돕고 늑대를 방해해요" : `${n(e.i)} 님` }, 3000);
    else if (e.e === "hurt")
      show(
        mine
          ? { tone: "red", label: "부상", title: "도망치세요! 한 대 더 맞으면 잡혀요" }
          : { tone: "red", label: "부상당한 플레이어", title: `${n(e.i)} 님` },
        2200,
      );
    else if (e.e === "task") {
      const task = assets.info.tasks[e.k]?.name ?? "임무";
      show({ tone: "gold", label: mine ? "임무 완료!" : `${n(e.i)} 님 임무 완료`, title: task, cut: e.cut, mine });
      setCutFlash({ id: nextId.current++, cut: e.cut });
    } else if (e.e === "empty") push("아무도 없었어요", { sub: "빈 숨는 곳", icon: "search" });
    else if (e.e === "hide" && mine) setTimeout(() => push("숨었어요", { sub: `숨기 남은 횟수 ${wolfState().lockersLeft}번`, icon: "hide" }), 450);
    else if (e.e === "out" && mine && e.forced) push("튕겨 나왔어요", { sub: "너무 오래 숨어 있었어요", tone: "red", icon: "warn" });
    else if (e.e === "trapped" && !st.watch && !st.spec) {
      const iAmWolf = st.players.find((p) => p.id === st.myId)?.r === "wolf";
      if (e.i === youRef.current) push("덫에 걸렸어요", { sub: `동료가 풀어 줄 수 있어요 · ${st.rules?.trapEscapeSec ?? 10}초 뒤 빠져나와요`, tone: "red", icon: "trap" });
      else if (iAmWolf) push("덫에 걸렸어요", { sub: `${n(e.i)} 님 · 위치가 보여요`, tone: "red", icon: "trap" });
      else push(`${n(e.i)} 님이 덫에 걸렸어요`, { sub: touchDevice ? "가까이 가서 임무 버튼으로 풀어 줄 수 있어요" : `가까이 가서 ${keyLabel(getSettings().keys.act)}로 풀어 줄 수 있어요`, tone: "red", icon: "trap" });
    } else if (e.e === "freed" && !st.watch) {
      if (e.i === youRef.current) push("풀려났어요", { sub: e.by >= 0 ? `${n(e.by)} 님이 구해 줬어요` : "혼자 빠져나왔어요", tone: "gold", icon: "free" });
      else if (e.by === youRef.current) push("구해 줬어요", { sub: `${n(e.i)} 님`, tone: "gold", icon: "free" });
    } else if (e.e === "disarm" && !st.watch && !st.spec) {
      const iAmWolf = st.players.find((p) => p.id === st.myId)?.r === "wolf";
      if (e.i === youRef.current) push("덫을 해체했어요", { tone: "gold", icon: "free" });
      else if (iAmWolf) push("덫이 해체됐어요", { sub: `${n(e.i)} 님`, tone: "red", icon: "trap" });
    } else if (e.e === "fake" && e.i === youRef.current) {
      push("가짜 신호를 보냈어요", { sub: "늑대 화면에 여기가 표시돼요", tone: "gold", icon: "ghost" });
    } else if (e.e === "lights") {
      const wolfSide = st.players.find((p) => p.id === (st.watch ? st.followId : st.myId))?.r === "wolf";
      push(e.i === youRef.current ? "불을 껐어요" : wolfSide ? "불이 꺼졌어요" : `${n(e.i)} 님이 불을 껐어요`, {
        sub: wolfSide ? "유령이 방해하고 있어요" : `늑대 앞이 ${st.rules?.lightsSec ?? 3}초 동안 잘 안 보여요`,
        tone: wolfSide ? "red" : "gold",
        icon: "lights",
      });
    } else if (e.e === "reveal" && !st.watch && !st.spec) {
      const iAmWolf = st.players.find((p) => p.id === st.myId)?.r === "wolf";
      const myRow = live.snaps[live.snaps.length - 1]?.p.find((r) => r[0] === youRef.current);
      if (iAmWolf || (myRow && !(myRow[4] & 2))) push(iAmWolf ? "플레이어 위치가 보여요" : "위치가 드러났어요", { sub: iAmWolf ? "마지막 1분 · 잠깐 동안" : "늑대에게 잠깐 보였어요", tone: "red", icon: "eye" });
    }
  };

  return (
    <div className={`${styles.game} ${st.watch ? styles.watchUi : ""}`}>
      <GameCanvas assets={assets} onEvent={onEvent} />
      {st.spec && <SpecBar />}
      <Hud role={(st.watch ? st.players.find((p) => p.id === st.followId)?.r : me?.r) ?? null} total={assets.info.tasks.length} cutFlash={cutFlash} mapName={assets.info.name} />
      {banner && (
        <div key={banner.id} className={`${styles.banner2} ${styles["b_" + banner.tone]} ${banner.mine ? styles.bMine : ""}`}>
          <div className={styles.bText}>
            <small>{banner.label}</small>
            <strong>{banner.title}</strong>
          </div>
          {banner.cut != null && (
            <div className={styles.bCut}>
              <b className="num">−{banner.cut}</b>
              <small>초</small>
            </div>
          )}
        </div>
      )}
      {!st.watch && <SettingsButton className={styles.gameGear} />}
      {!st.watch && (me?.r || st.spec) && <RotateGate />}
      <div className={styles.toasts} aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`${styles.toast} ${t.tone ? styles[t.tone] : ""}`}>
            {t.icon &&
              (() => {
                const I = TOAST_ICON[t.icon];
                return (
                  <span className={styles.toastIcon} aria-hidden>
                    <I />
                  </span>
                );
              })()}
            <span className={styles.toastText}>
              <strong>{t.title}</strong>
              {t.sub && <small>{t.sub}</small>}
            </span>
          </div>
        ))}
      </div>
      {st.admin && !st.watch && (
        <button type="button" className={`btn btn-danger btn-sm ${styles.abort}`} onClick={() => send({ t: "admin", cmd: "abort" })}>
          판 중단
        </button>
      )}
      {st.admin && !st.watch && st.practice && st.phase === "play" && (
        <div className={styles.testItems} aria-label="연습용 아이템 받기">
          <small>연습용</small>
          {me?.r === "wolf" ? (
            <>
              {SKILLS.map((k) => (
                <button key={k} type="button" title={`늑대 스킬 바꾸기 — ${SKILL_INFO[k].name}`} onClick={() => send({ t: "admin", cmd: "give", k })}>
                  {SKILL_INFO[k].icon}
                </button>
              ))}
              <button type="button" title="불 꺼짐 보기" onClick={() => send({ t: "admin", cmd: "give", k: "lights" })}>
                💡
              </button>
              <button type="button" title="가짜 신호 보기" onClick={() => send({ t: "admin", cmd: "give", k: "fake" })}>
                ❗
              </button>
            </>
          ) : (
            <>
              {ITEMS.filter((k) => k !== "med" || st.hits === 2).map((k) => (
                <button key={k} type="button" title={ITEM_INFO[k].name} onClick={() => send({ t: "admin", cmd: "give", k })}>
                  {ITEM_INFO[k].icon}
                </button>
              ))}
              <button type="button" title="유령 체험" onClick={() => send({ t: "admin", cmd: "give", k: "ghost" })}>
                👻
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// 구경 중 아래쪽 막대 — 따라가는 플레이어 바꾸기(좌우 키도), 다음 판 신청, 나가기.
// 살아 있는 플레이어만 따라감(늑대 눈으로는 못 봄). 보던 사람이 잡히면 잠깐 뒤 다음 사람으로
function SpecBar() {
  const st = useWolf();
  const [alive, setAlive] = useState<string[]>([]);
  useEffect(() => {
    const read = () => {
      const rows = live.snaps[live.snaps.length - 1]?.p ?? [];
      const ids = wolfState()
        .players.filter((p) => rows.some((r) => r[0] === p.i && !(r[4] & 10))) // 8 늑대 · 2 유령
        .map((p) => p.id);
      setAlive((a) => (a.join() === ids.join() ? a : ids));
    };
    read();
    const t = window.setInterval(read, 400);
    return () => window.clearInterval(t);
  }, []);
  const at = alive.indexOf(st.spec ?? "");
  const step = (d: number) => {
    if (alive.length) spectate(alive[(Math.max(0, at) + d + alive.length) % alive.length]);
  };
  const stepRef = useRef(step);
  stepRef.current = step;
  const gone = alive.length > 0 && at < 0;
  useEffect(() => {
    if (!gone) return;
    const t = window.setTimeout(() => stepRef.current(0), 2500);
    return () => window.clearTimeout(t);
  }, [gone]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const a = actionOf(e.code);
      if (a !== "left" && a !== "right") return;
      e.preventDefault();
      stepRef.current(a === "left" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const p = st.players.find((x) => x.id === st.spec);
  const me = st.players.find((x) => x.id === st.myId);
  return (
    <div className={styles.specBar}>
      <button type="button" className={styles.specArrow} onClick={() => step(-1)} aria-label="이전 플레이어" disabled={alive.length < 2}>
        <ChevronLeft />
      </button>
      <div className={styles.specWho}>
        <small>{gone ? "잡혔어요" : `구경 중 ${at + 1}/${alive.length}`}</small>
        <strong>{p?.n ?? "플레이어"}</strong>
      </div>
      <button type="button" className={styles.specArrow} onClick={() => step(1)} aria-label="다음 플레이어" disabled={alive.length < 2}>
        <ChevronRight />
      </button>
      <button type="button" className={`${styles.specBtn} ${me?.j ? styles.specOn : ""}`} onClick={() => send({ t: "join", on: !me?.j })}>
        {me?.j ? "다음 판 신청됨" : "다음 판 신청"}
      </button>
      <button type="button" className={styles.specBtn} onClick={() => spectate(null)}>
        나가기
      </button>
    </div>
  );
}

// 설정 — 효과음 크기, 단축키. 게임 화면 오른쪽 위와 대기실 무대에서 열 수 있음
function SettingsButton({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          unlockSfx();
          setOpen(true);
        }}
      >
        <Gear size={16} aria-hidden="true" />
        <span>설정</span>
      </button>
      <SettingsDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const st = useSettings();
  const [listening, setListening] = useState<Action | null>(null);

  // 창을 닫으면 "키 기다리는 중"도 끝냄 — 안 그러면 게임에서 처음 누른 키(방향키 등)를 이 창이 가로채서 안 움직였음
  useEffect(() => {
    if (!open) setListening(null);
  }, [open]);

  // "바꾸기"를 누르면 다음에 누르는 키를 그 동작에 붙임(Esc는 취소). 이미 다른 동작에 쓰던 키면 서로 바꿈
  useEffect(() => {
    if (!listening || !open) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== "Escape") {
        const keys = { ...getSettings().keys };
        const other = (Object.keys(keys) as Action[]).find((a) => a !== listening && keys[a] === e.code);
        if (other) keys[other] = keys[listening];
        keys[listening] = e.code;
        setSettings({ keys });
      }
      setListening(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listening, open]);

  const slider = (label: string, key: "sfx" | "heartbeat" | "bgm", sample: () => void) => (
    <div className={styles.setRow}>
      <label htmlFor={`wolf-${key}`}>{label}</label>
      <input
        id={`wolf-${key}`}
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(st[key] * 100)}
        className={styles.range}
        style={{ "--v": `${st[key] * 100}%` } as CSSProperties}
        onChange={(e) => setSettings({ [key]: Number(e.target.value) / 100 })}
        onPointerUp={sample}
        onKeyUp={sample}
      />
      <span className={`num ${styles.setVal}`}>{st[key] === 0 ? "끔" : `${Math.round(st[key] * 100)}%`}</span>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={() => {
        setListening(null);
        onClose();
      }}
      title="설정"
      subtitle="이 기기에만 저장돼요."
      actions={
        <>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setListening(null);
              setSettings(DEFAULT_SETTINGS);
            }}
          >
            기본값으로
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            닫기
          </button>
        </>
      }
    >
      <section className={styles.setSection}>
        <h4>{canVibrate ? "소리와 진동" : "소리"}</h4>
        {slider("효과음", "sfx", () => playSfx("skill-warn"))}
        {slider("심장 박동", "heartbeat", () => playSfx("heartbeat"))}
        {slider("배경음악", "bgm", previewBgm)}
        {canVibrate && (
          <div className={styles.setRow}>
            <span>진동</span>
            <p className={styles.setNote}>켜면 지금 한 번 울려요. 안 느껴지면 폰의 무음·방해 금지·절전을 확인해 주세요.</p>
            <label className="switch">
              <input
                type="checkbox"
                role="switch"
                aria-label="진동"
                checked={st.vibrate}
                onChange={(e) => {
                  setSettings({ vibrate: e.target.checked });
                  if (e.target.checked) heartVibrate(1);
                }}
              />
              <span className="slider" />
            </label>
          </div>
        )}
        <p className={styles.setNote}>심장 박동은 늑대가 가까이 오면 들려요. 효과음 크기에 한 번 더 곱해져요. 이때 배경음악은 저절로 작아져요.</p>
      </section>
      <section className={styles.setSection}>
        <h4>단축키</h4>
        <ul className={styles.keyList}>
          {ACTIONS.map((a) => (
            <li key={a.id}>
              <span>{a.label}</span>
              <button
                type="button"
                className={`${styles.keyCap} ${listening === a.id ? styles.keyCapOn : ""}`}
                onClick={() => setListening(listening === a.id ? null : a.id)}
              >
                {listening === a.id ? "키를 누르세요" : keyLabel(st.keys[a.id])}
              </button>
            </li>
          ))}
        </ul>
        <p className={styles.setNote}>방향키(↑↓←→)는 언제나 이동으로 같이 돼요. 이미 쓰던 키를 고르면 두 동작의 키가 서로 바뀌어요.</p>
      </section>
    </Modal>
  );
}

// 위쪽 가운데 시계판(남은 플레이어 · 남은 시간 · 내 임무/잡은 수), 왼쪽 위 내 역할 칩
function Hud({ role, total, cutFlash, mapName }: { role: "sheep" | "wolf" | null; total: number; cutFlash: { id: number; cut: number } | null; mapName: string }) {
  const st = useWolf();
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const snap = live.snaps[live.snaps.length - 1];
  if (!snap) return null;
  const release = snap.ph === "release";
  // 풀려나기 전엔 풀려날 때까지 남은 초, 그다음부턴 판 남은 시간
  const left = release ? snap.pu : snap.tl;
  const full = release ? (st.rules?.releaseSec ?? 10) : (st.total ?? st.rules?.gameSec ?? 300);
  const sec = Math.max(0, Math.ceil(left));
  const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const sheep = snap.p.filter((r) => !(r[4] & 8));
  const sheepLeft = sheep.filter((r) => !(r[4] & 2)).length;
  const caught = sheep.length - sheepLeft;
  const rage = snap.ph === "play" && snap.tl <= (st.rules?.rageSec ?? 60);
  const myRow = snap.p.find((r) => r[0] === st.you);
  const ghost = !!myRow && (myRow[4] & 2) !== 0;
  const lockerMax = st.rules?.lockerUses ?? 3;
  const hurt = !!myRow && (myRow[4] & 256) !== 0;
  const guard = snap.gd ?? 0; // 한 대 버티기 — 남은 초, -1이면 2대 규칙
  return (
    <>
      <div className={`${styles.clock} ${rage ? styles.clockRage : ""} ${release ? styles.clockRelease : ""}`}>
        <div className={styles.clockSide}>
          <small>남은 플레이어</small>
          <span className="num">
            <b>{sheepLeft}</b>/{sheep.length}
          </span>
        </div>
        <div className={styles.clockCore}>
          <small>
            {release ? (
              <>
                {mapName}
                <span className={styles.clockSub}> · 늑대가 풀려나기까지</span>
              </>
            ) : rage ? (
              <>
                마지막 1분<span className={styles.clockSub}> · {st.hits === 2 ? "한 대면 잡혀요" : "늑대가 빨라져요"}</span>
              </>
            ) : (
              "남은 시간"
            )}
          </small>
          <span className={styles.hudTimeWrap}>
            <span key={cutFlash?.id ?? 0} className={`num ${styles.clockTime} ${cutFlash ? styles.timeCut : ""}`}>
              {time}
            </span>
            {cutFlash && (
              <span key={`c${cutFlash.id}`} className={`num ${styles.cutFloat}`}>
                −{cutFlash.cut}초
              </span>
            )}
          </span>
          <span className={styles.clockBar}>
            <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, left / full))})` }} />
          </span>
        </div>
        <div className={styles.clockSide}>
          {role === "wolf" ? (
            <>
              <small>잡은 플레이어</small>
              <span className="num">
                <b>{caught}</b>
              </span>
            </>
          ) : role ? (
            <>
              <small>내 임무</small>
              <span className="num">
                <b>{st.done.length}</b>/{total}
              </span>
            </>
          ) : (
            <>
              <small>잡힌 플레이어</small>
              <span className="num">
                <b>{caught}</b>
              </span>
            </>
          )}
        </div>
      </div>
      {role === "sheep" && st.quest && (snap.ph === "release" || snap.ph === "play") && (
        <QuestCard q={st.quest} intro={release} reward={st.practice ? undefined : st.rules?.questReward} />
      )}
      {role && (
        <div className={`${styles.roleChip} ${role === "wolf" ? styles.chipWolf : hurt ? styles.chipHurt : ghost ? styles.chipGhost : styles.chipSheep}`}>
          <span className={styles.chipDot} />
          <div>
            <strong>
              {role === "wolf" ? "늑대" : ghost ? "유령" : hurt ? "부상" : "플레이어"}
              {role === "sheep" && !ghost && snap.ph !== "end" && (st.hits === 2 || guard > 0) && (
                <span className={`${styles.life} ${hurt ? styles.lifeHurt : ""}`} aria-label={hurt || guard === 0 ? "한 대 맞으면 잡혀요" : "한 대까지 버틸 수 있어요"}>
                  <i />
                  <i className={hurt || (guard === 0 && !release) ? styles.lifeOff : ""} />
                  {guard > 0 && !hurt && <em className="num">보호 {guard}초</em>}
                </span>
              )}
            </strong>
            <small>
              {role === "wolf" ? (
                "플레이어를 모두 잡으면 승리"
              ) : ghost ? (
                "잡혔어요 · 남은 임무를 도와요"
              ) : (
                <>
                  숨기
                  <span className={styles.pips} aria-label={`숨기 ${st.lockersLeft}번 남음`}>
                    {Array.from({ length: lockerMax }, (_, i) => (
                      <i key={i} className={i < st.lockersLeft ? styles.pipOn : ""} />
                    ))}
                  </span>
                </>
              )}
            </small>
          </div>
        </div>
      )}
    </>
  );
}

// 방송용 대기·결과 화면(OBS, 1920×1080) — 맵을 흐리게 깐 무대에 참가자들이 줄지어 서 있음
// 방송 대기 화면 문구 — 참가 경로
const JOIN_PATH = "eugene4lpha.com → 미니게임 → 늑대와 양떼 → 참가하기";

// 관전 대기 화면 배경 — 어두운 바닥을 손전등 불빛 세 줄기가 훑음. 불빛 안에서만 바닥 무늬·먼지가 보이고,
// 가끔(약 30초마다) 가장자리가 붉게 두근거림(늑대 접근 느낌). 모양·움직임은 전부 CSS(Wolf.module.css .torch*)
const MOTES = Array.from({ length: 46 }, (_, k) => ({
  x: (k * 47.3) % 100,
  y: (k * 29.7 + (k % 3) * 11) % 100,
  s: 2 + (k % 3),
  d: -((k * 1.7) % 14),
  t: 12 + (k % 5) * 3,
}));
function WatchBg() {
  return (
    <div className={styles.torch} aria-hidden="true">
      <div className={styles.torchFloor} />
      <div className={styles.torchMotes}>
        {MOTES.map((m, k) => (
          <i key={k} style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.s, height: m.s, animationDelay: `${m.d}s`, animationDuration: `${m.t}s` }} />
        ))}
      </div>
      <div className={styles.torchDark} />
      <div className={styles.torchGlow} />
      <div className={styles.torchDanger} />
      <div className={styles.torchGrain} />
    </div>
  );
}

function WatchLobby() {
  const st = useWolf();
  const rules = st.rules;
  const joined = st.players.filter((p) => p.j);
  const wolf = st.players.find((p) => p.id === st.wolf);
  const sheep = joined.filter((p) => p.id !== st.wolf);
  // 방송 대기 화면은 결과를 40초 보여 주고, 다시 하는 법·보상 안내로 돌아감
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    setFresh(true);
    const t = window.setTimeout(() => setFresh(false), 40_000);
    return () => window.clearTimeout(t);
  }, [st.result?.at]);
  const r = fresh ? st.result : null;
  const looks = new Map(st.players.map((p) => [p.id, p.look]));
  return (
    <div className={styles.wl}>
      <WatchBg />
      <header className={styles.wlHead}>
        <div>
          <span className={styles.heroTag}>시청자 참여 게임</span>
          <h1 className={styles.wlTitle}>늑대와 양떼</h1>
        </div>
        <div className={styles.wlStatus}>
          <span className={`${styles.liveDot} ${r ? styles.liveRed : ""}`} />
          {r ? "판이 끝났어요" : "참가자 모집 중"}
        </div>
      </header>

      {r ? (
        <section className={styles.wlResult}>
          <strong className={r.winner === "wolf" ? styles.wlWinWolf : styles.wlWinSheep}>{r.winner === "wolf" ? "늑대 승리" : "플레이어 승리"}</strong>
          <span>
            살아남은 플레이어 <b className="num">{r.players.filter((p) => p.role === "sheep" && p.survived).length}</b> /{" "}
            {r.players.filter((p) => p.role === "sheep").length}
          </span>
          <ul className={styles.wlRow}>
            {r.players
              .filter((p) => p.role === "sheep")
              .sort((a, b) => Number(b.survived) - Number(a.survived) || b.tasks - a.tasks)
              .map((p) => (
                <li key={p.id} className={p.survived ? "" : styles.wlDown}>
                  {looks.get(p.id) && <Sprite look={looks.get(p.id)!} scale={3} still={!p.survived} />}
                  <span className={styles.wlName}>{p.name}</span>
                  <small>
                    {p.survived ? "생존" : "잡힘"} · 임무 {p.tasks}
                  </small>
                  {(p.reward ?? 0) + (p.bonus ?? 0) > 0 && <b className={`${styles.wlGain} num`}>+{fmt((p.reward ?? 0) + (p.bonus ?? 0))}P</b>}
                </li>
              ))}
          </ul>
        </section>
      ) : (
        <div className={styles.wlMain}>
          <aside className={styles.wlSide}>
            <div className={styles.wlCard}>
              <h2 className={styles.wlCardTitle}>하는 법</h2>
              <ol className={styles.wlSteps}>
                <li>
                  <span className={styles.wlKey}>목표</span>
                  <p>
                    늑대를 피해 <b>시간이 다 갈 때까지</b> 버티면 플레이어 승리
                  </p>
                </li>
                <li>
                  <kbd>{keyLabel(DEFAULT_SETTINGS.keys.act)}</kbd>
                  <p>
                    임무·<b>문</b>·숨기·상자를 이 키 하나로 — 가까이 가면 뜨는 안내대로 누르기
                  </p>
                </li>
                <li>
                  <span className={styles.wlKey}>임무</span>
                  <p>
                    끝낼 때마다 남은 시간이 <b>줄어요</b> · 원이 뜨면 바늘이 금색 칸에 올 때 {keyLabel(DEFAULT_SETTINGS.keys.act)}
                  </p>
                </li>
                <li>
                  <span className={styles.wlKey}>숨기</span>
                  <p>
                    사물함·옷장·관에 한 판 <b>{rules?.lockerUses ?? 3}번</b>, 한 번에 {rules?.lockerMaxSec ?? 12}초까지
                  </p>
                </li>
                <li>
                  <kbd>{keyLabel(DEFAULT_SETTINGS.keys.sprint)}</kbd>
                  <p>
                    질주 — {rules?.sprintSec ?? 2}초 동안 빨라져요 ({rules?.sprintCooldown ?? 12}초마다)
                  </p>
                </li>
                <li>
                  <kbd>{keyLabel(DEFAULT_SETTINGS.keys.item)}</kbd>
                  <p>
                    아이템 — 벽 쪽 나무 상자를 열면 하나 나와요 (🧯🥤🥽🧿 등)
                  </p>
                </li>
                <li>
                  <span className={styles.wlKey}>늑대</span>
                  <p>
                    판마다 스킬이 달라요 — <b>덫 · 갈고리 · 양의 탈</b> 중 하나
                  </p>
                </li>
                <li>
                  <span className={styles.wlKey}>잡히면</span>
                  <p>유령이 되어 벽을 통과해 다니며 임무를 돕고 늑대를 방해해요</p>
                </li>
              </ol>
            </div>
            <div className={styles.wlReward}>
              <span>
                플레이어 승리 보상
                <small>
                  잡혔으면 +{fmt(rules?.ghostReward ?? 150)}P · 임무마다 +{fmt(rules?.taskReward ?? 10)}P (유령은 +{fmt(rules?.ghostTaskReward ?? 5)}P)
                </small>
              </span>
              <b className="num">+{fmt(rules?.winReward ?? 300)}P</b>
            </div>
          </aside>
          {/* 참가자는 인원에 맞춰 크기를 줄여 위쪽부터 채움 — 오른쪽 아래(버츄얼 자리)로 내려오지 않게 */}
          <section className={styles.wlStage}>
            {wolf && (
              <div className={styles.wlWolf}>
                <Sprite look={wolf.look} scale={4.5} />
                <span className={`${styles.wlName} ${styles.wlNameWolf}`}>{wolf.n}</span>
                <small>늑대</small>
              </div>
            )}
            <div className={styles.wlCrowd}>
              {sheep.length === 0 ? (
                <p className={styles.wlEmpty}>
                  아직 참가한 플레이어가 없어요
                  <br />
                  <span>지금 들어와서 첫 번째 플레이어가 되어주세요</span>
                </p>
              ) : (
                <ul
                  className={`${styles.wlRow} ${sheep.length > 14 ? styles.wlRowSmall : ""}`}
                  style={{ "--cw": `${sheep.length <= 14 ? 100 : sheep.length <= 24 ? 84 : 72}px` } as CSSProperties}
                >
                  {sheep.map((p) => (
                    <li key={p.id}>
                      <Sprite look={p.look} scale={sheep.length <= 7 ? 2.5 : sheep.length <= 14 ? 2.2 : sheep.length <= 24 ? 1.8 : 1.5} />
                      <span className={styles.wlName}>{p.n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      <footer className={styles.wlFoot}>
        <div>
          <small>참가 방법</small>
          <strong>{JOIN_PATH}</strong>
        </div>
        <div className={styles.wlCount}>
          <small>참가</small>
          <b className="num">{joined.length}</b>
          <small>명</small>
        </div>
      </footer>
    </div>
  );
}
