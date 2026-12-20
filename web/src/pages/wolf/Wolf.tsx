// 늑대와 양떼 — 베타 전용 시참 게임. 유진(늑대)이 네루(양)를 쫓고, 네루는 임무를 끝내 시간을 줄이며 버팀.
// 주소 뒤에 ?watch=1을 붙이면 방송 화면(OBS)용 관전 화면(주인 계정만, 사이드바 없이 맵 전체).
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../lib/auth";
import { LoginNeeded, PageHead } from "../../components/ui";
import {
  connect,
  disconnect,
  ERROR_TEXT,
  LOOK_LIMITS,
  live,
  saveLook,
  savedLook,
  send,
  useWolf,
  type GameEvent,
  type Look,
} from "../../lib/wolf";
import { GameCanvas } from "./GameCanvas";
import { characterSheet, loadAssets, type Assets } from "./sprites";
import styles from "./Wolf.module.css";

const PHASE_TEXT = { lobby: "대기 중", release: "늑대가 풀려나는 중", play: "진행 중", end: "판 끝" } as const;

export default function Wolf() {
  const { isLoggedIn } = useAuth();
  const watch = new URLSearchParams(location.search).get("watch") === "1";
  const st = useWolf();
  const [assets, setAssets] = useState<Assets | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoggedIn) return;
    connect(watch);
    loadAssets().then(setAssets, (e: Error) => setLoadErr(e.message));
    return () => disconnect();
  }, [isLoggedIn, watch]);

  if (!isLoggedIn) {
    return (
      <>
        <PageHead title="늑대와 양떼" desc="늑대를 피해 임무를 끝내고 끝까지 살아남는 방송 참여 게임이에요." />
        <LoginNeeded />
      </>
    );
  }

  const me = st.players.find((p) => p.id === st.myId);
  const inGame = st.phase !== "lobby" && st.phase !== "end";
  const showGame = assets && (watch || (inGame && me?.r != null));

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
      <PageHead
        title="늑대와 양떼"
        desc="늑대를 피해 임무를 끝내고 끝까지 살아남으세요. 늑대에게 잡히면 유령이 되어 남은 임무를 도울 수 있어요."
      />
      {loadErr && <p className={styles.banner}>{loadErr} 잠시 뒤 새로고침해 주세요.</p>}
      {st.error && <p className={styles.banner}>{ERROR_TEXT[st.error] ?? "문제가 생겼어요: " + st.error}</p>}
      {st.status === "connecting" && <p className={styles.status}>게임 서버에 연결하는 중…</p>}
      {st.status === "closed" && !st.error && <p className={styles.status}>연결이 끊겼어요. 다시 연결하는 중…</p>}
      {showGame ? <GameView assets={assets!} /> : st.status === "open" && <Lobby assets={assets} />}
    </>
  );
}

// ── 대기실 ─────────────────────────────────────────────
function Lobby({ assets }: { assets: Assets | null }) {
  const st = useWolf();
  const me = st.players.find((p) => p.id === st.myId);
  const joined = st.players.filter((p) => p.j);
  const running = st.phase === "release" || st.phase === "play";

  return (
    <div className={styles.lobby}>
      <section className={`card ${styles.lobbyMain}`}>
        {st.phase === "end" && st.result && <ResultBox />}
        {running ? (
          <div className={styles.lobbyNote}>
            <strong>판이 진행 중이에요.</strong>
            <span>이번 판이 끝나면 다음 판에 참가할 수 있어요.</span>
          </div>
        ) : (
          <div className={styles.joinRow}>
            <div>
              <strong className={styles.joinTitle}>{me?.j ? "참가 신청했어요" : "다음 판에 참가할까요?"}</strong>
              <span className={styles.joinSub}>
                {me?.j ? "유진이 시작하면 바로 게임 화면으로 바뀌어요." : "참가하면 시작할 때 자동으로 들어가요."}
              </span>
            </div>
            <button type="button" className={`btn ${me?.j ? "btn-ghost" : "btn-primary"} btn-lg`} onClick={() => send({ t: "join", on: !me?.j })}>
              {me?.j ? "참가 취소" : "참가하기"}
            </button>
          </div>
        )}
        <HowTo />
      </section>

      <section className={`card ${styles.side}`}>
        {assets && <LookPicker assets={assets} />}
        <div className={styles.roster}>
          <h3 className={styles.h3}>
            참가자 <span className="num">{joined.length}</span>
            <small> / 접속 {st.players.length}</small>
          </h3>
          <ul className={styles.rosterList}>
            {st.players.map((p) => (
              <li key={p.id} className={p.j ? styles.on : undefined}>
                {assets && <Avatar assets={assets} look={p.look} />}
                <span className={styles.rosterName}>{p.n}</span>
                {st.wolf === p.id && <em className={styles.wolfTag}>늑대</em>}
                {!p.j && <small>구경</small>}
                {st.admin && !running && st.wolf !== p.id && (
                  <button type="button" className="link-btn" onClick={() => send({ t: "admin", cmd: "wolf", id: p.id })}>
                    늑대로
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
        {st.admin && <AdminBar />}
      </section>
    </div>
  );
}

function AdminBar() {
  const st = useWolf();
  const running = st.phase === "release" || st.phase === "play";
  const watchUrl = `${location.origin}${location.pathname}?watch=1`;
  return (
    <div className={styles.admin}>
      <div className={styles.adminBtns}>
        <button type="button" className="btn btn-primary" disabled={running} onClick={() => send({ t: "admin", cmd: "start" })}>
          판 시작
        </button>
        <button type="button" className="btn btn-danger" disabled={!running} onClick={() => send({ t: "admin", cmd: "abort" })}>
          판 중단
        </button>
      </div>
      <button type="button" className="btn btn-ghost btn-sm" disabled={running} onClick={() => send({ t: "admin", cmd: "practice" })}>
        혼자 연습 (늑대 없이 전원 네루로)
      </button>
      <button type="button" className="link-btn" onClick={() => navigator.clipboard?.writeText(watchUrl)}>
        방송용 관전 화면 주소 복사
      </button>
    </div>
  );
}

function HowTo() {
  return (
    <div className={styles.howto}>
      <div>
        <h4>네루(양)</h4>
        <p>빛나는 임무 지점에서 <kbd>E</kbd>를 누르고 있으면 임무가 진행돼요. 중간에 뜨는 원에서 바늘이 노란 칸에 오면 <kbd>스페이스</kbd>. 실패하면 늑대에게 위치가 들켜요.</p>
        <p>복도 사물함 근처에서 <kbd>Q</kbd>로 숨을 수 있어요. 오래 숨어 있으면 저절로 나와요.</p>
      </div>
      <div>
        <h4>늑대</h4>
        <p>시작하고 몇 초 뒤에 풀려나요. 네루에게 다가가 <kbd>E</kbd>로 잡고, 사물함 앞에서 <kbd>Q</kbd>로 열어볼 수 있어요.</p>
        <p>마지막 1분엔 늑대가 빨라지고, 네루 화면에 늑대 위치가 보여요.</p>
      </div>
      <p className={styles.howtoFoot}>모든 네루를 잡으면 늑대 승리, 시간이 다 가면 네루 승리. 임무를 끝낼수록 남은 시간이 줄어요. 폰에선 화면 아래 버튼으로 움직여요.</p>
    </div>
  );
}

// 외형 고르기 — 몸·머리·옷을 화살표로 넘김(지금은 전부 무료)
function LookPicker({ assets }: { assets: Assets }) {
  const [look, setLook] = useState<Look>(savedLook);
  const parts: { key: keyof Look; label: string }[] = [
    { key: "hair", label: "머리" },
    { key: "outfit", label: "옷" },
    { key: "body", label: "피부" },
  ];
  const change = (key: keyof Look, d: number) => {
    const n = LOOK_LIMITS[key];
    const next = { ...look, [key]: (look[key] + d + n) % n };
    setLook(next);
    saveLook(next);
  };
  return (
    <div className={styles.picker}>
      <Avatar assets={assets} look={look} big />
      <div className={styles.pickerParts}>
        {parts.map((p) => (
          <div key={p.key} className={styles.part}>
            <button type="button" className="icon-btn" aria-label={`${p.label} 이전`} onClick={() => change(p.key, -1)}>
              ‹
            </button>
            <span>
              {p.label} <small className="num">{look[p.key] + 1}</small>
            </span>
            <button type="button" className="icon-btn" aria-label={`${p.label} 다음`} onClick={() => change(p.key, 1)}>
              ›
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Avatar({ assets, look, big = false }: { assets: Assets; look: Look; big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, c.width, c.height);
    // 아래 방향 서 있기 첫 칸, 위쪽 빈 공간은 잘라서 얼굴·몸만
    g.drawImage(characterSheet(assets, look), 18 * 32, 14, 32, 50, 0, 0, c.width, c.height);
  }, [assets, look]);
  return <canvas ref={ref} width={32} height={50} className={big ? styles.avatarBig : styles.avatar} />;
}

// ── 결과 ───────────────────────────────────────────────
function ResultBox() {
  const st = useWolf();
  const r = st.result!;
  const sheep = r.players.filter((p) => p.role === "sheep");
  const alive = sheep.filter((p) => p.survived).length;
  return (
    <div className={`${styles.result} ${r.winner === "wolf" ? styles.resultWolf : ""}`}>
      <strong>{r.winner === "wolf" ? "늑대 승리" : "네루 승리"}</strong>
      <span>
        살아남은 네루 <b className="num">{alive}</b> / {sheep.length}
      </span>
      <ul>
        {[...sheep]
          .sort((a, b) => Number(b.survived) - Number(a.survived) || b.tasks - a.tasks)
          .map((p) => (
            <li key={p.id} className={p.survived ? styles.alive : undefined}>
              <span>{p.name}</span>
              <small>
                {p.survived ? "생존" : "잡힘"} · 임무 {p.tasks}
              </small>
            </li>
          ))}
      </ul>
    </div>
  );
}

// ── 게임 화면 + 위에 겹치는 표시들 ─────────────────────
type Toast = { id: number; text: string; tone?: "red" | "gold" };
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

  const push = (text: string, tone?: Toast["tone"]) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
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
  const onEvent = (e: GameEvent) => {
    const n = (i: number) => namesRef.current.get(i) ?? "누군가";
    const mine = "i" in e && e.i === youRef.current;
    if (e.e === "start") show({ tone: "plain", label: "판 시작", title: "늑대가 곧 풀려나요. 흩어지세요!" }, 3000);
    else if (e.e === "hunt") show({ tone: "red", label: "사냥 시작", title: "늑대가 풀려났어요" });
    else if (e.e === "catch")
      show({ tone: "red", label: mine ? "잡혔어요" : "네루가 잡혔어요", title: mine ? "유령이 되어 남은 임무를 도와요" : `${n(e.i)} 님` }, 3000);
    else if (e.e === "task") {
      const task = assets.info.tasks[e.k]?.name ?? "임무";
      show({ tone: "gold", label: mine ? "임무 완료!" : `${n(e.i)} 님 임무 완료`, title: task, cut: e.cut, mine });
      setCutFlash({ id: nextId.current++, cut: e.cut });
    } else if (e.e === "empty") push("빈 사물함이었어요");
  };

  return (
    <div className={styles.game}>
      <GameCanvas assets={assets} onEvent={onEvent} />
      <Hud role={me?.r ?? null} total={assets.info.tasks.length} cutFlash={cutFlash} />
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
      <div className={styles.toasts} aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`${styles.toast} ${t.tone ? styles[t.tone] : ""}`}>
            {t.text}
          </div>
        ))}
      </div>
      {st.admin && !st.watch && (
        <button type="button" className={`btn btn-danger btn-sm ${styles.abort}`} onClick={() => send({ t: "admin", cmd: "abort" })}>
          판 중단
        </button>
      )}
    </div>
  );
}

// 위쪽 가운데: 남은 시간·남은 네루, 왼쪽 위: 내 역할·임무
function Hud({ role, total, cutFlash }: { role: "sheep" | "wolf" | null; total: number; cutFlash: { id: number; cut: number } | null }) {
  const st = useWolf();
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const snap = live.snaps[live.snaps.length - 1];
  if (!snap) return null;
  // 풀려나기 전엔 풀려날 때까지 남은 초, 그다음부턴 판 남은 시간
  const sec = Math.max(0, Math.ceil(snap.ph === "release" ? snap.pu : snap.tl));
  const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const sheepLeft = snap.p.filter((r) => !(r[4] & 8) && !(r[4] & 2)).length;
  const rage = snap.ph === "play" && snap.tl <= (st.rules?.rageSec ?? 60);
  const myRow = snap.p.find((r) => r[0] === st.you);
  const ghost = !!myRow && (myRow[4] & 2) !== 0;
  return (
    <>
      <div className={`${styles.hudTop} ${rage ? styles.rage : ""}`}>
        <span className={styles.hudPhase}>{snap.ph === "release" ? "늑대가 풀려나기까지" : PHASE_TEXT[snap.ph]}</span>
        <span className={styles.hudTimeWrap}>
          <span key={cutFlash?.id ?? 0} className={`num ${styles.hudTime} ${cutFlash ? styles.timeCut : ""}`}>
            {time}
          </span>
          {cutFlash && (
            <span key={`c${cutFlash.id}`} className={`num ${styles.cutFloat}`}>
              −{cutFlash.cut}초
            </span>
          )}
        </span>
        <span className={styles.hudCount}>
          남은 네루 <b className="num">{sheepLeft}</b>
        </span>
      </div>
      {role && !st.watch && (
        <div className={styles.hudMe}>
          <span className={role === "wolf" ? styles.meWolf : ghost ? styles.meGhost : styles.meSheep}>
            {role === "wolf" ? "나는 늑대" : ghost ? "잡혔어요 · 유령으로 임무를 도와요" : "나는 네루"}
          </span>
          {role === "sheep" && (
            <span>
              내 임무 <b className="num">{st.done.length}</b>/{total} · 사물함 {st.lockersLeft}번
            </span>
          )}
          <span className={styles.keys}>
            {role === "wolf" ? "E 잡기 · Q 사물함 열기" : "E 임무 · 스페이스 체크 · Q 숨기"}
          </span>
        </div>
      )}
    </>
  );
}

function WatchLobby() {
  const st = useWolf();
  const joined = st.players.filter((p) => p.j);
  return (
    <div className={styles.watchLobby}>
      {st.phase === "end" && st.result ? (
        <ResultBox />
      ) : (
        <>
          <strong>늑대와 양떼</strong>
          <span>
            참가자 <b className="num">{joined.length}</b>명 대기 중
          </span>
          <p>{joined.map((p) => p.n).join(", ")}</p>
        </>
      )}
    </div>
  );
}
