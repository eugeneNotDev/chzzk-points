// 늑대와 양떼 — 베타 전용 시참 게임. 유진(늑대)이 네루(양)를 쫓고, 네루는 임무를 끝내 시간을 줄이며 버팀.
// 주소 뒤에 ?watch=1을 붙이면 방송 화면(OBS)용 관전 화면(주인 계정만, 사이드바 없이 맵 전체).
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { RotateCw, Shirt, Volume2, VolumeX } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { LoginNeeded, Modal, PageHead } from "../../components/ui";
import { useSkelAlign } from "../../components/Skeleton";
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
  WOLF_HTTP,
  type GameEvent,
  type Look,
} from "../../lib/wolf";
import { GameCanvas } from "./GameCanvas";
import { characterSheet, loadAssets, type Assets } from "./sprites";
import { isMuted, playSfx, setMuted, unlockSfx } from "./sfx";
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
// 위: 맵 그림을 깐 큰 무대(제목·참가 버튼·내 캐릭터와 꾸미기) / 아래: 참가자 줄, 규칙, 관리자 버튼
function Lobby({ assets }: { assets: Assets | null }) {
  const st = useWolf();
  const me = st.players.find((p) => p.id === st.myId);
  const joined = st.players.filter((p) => p.j);
  const running = st.phase === "release" || st.phase === "play";
  // 참가한 사람 먼저, 그다음 구경하는 사람
  const ordered = [...st.players].sort((a, b) => Number(b.j) - Number(a.j) || Number(st.wolf === b.id) - Number(st.wolf === a.id));

  return (
    <div className={styles.lobby}>
      <section className={styles.hero} style={{ backgroundImage: `url(${WOLF_HTTP}/maps/school.png)` }}>
        <div className={styles.heroShade} aria-hidden="true" />
        <div className={styles.heroMain}>
          <span className={styles.heroTag}>시청자 참여 게임</span>
          <h2 className={styles.heroTitle}>늑대와 양떼</h2>
          <p className={styles.heroDesc}>밤의 학교에 늑대가 풀렸어요. 임무를 끝내 시간을 줄이고, 끝까지 살아남으세요.</p>
          <div className={styles.heroStatus}>
            <span className={`${styles.liveDot} ${running ? styles.liveRed : ""}`} />
            {running ? "판 진행 중" : st.phase === "end" ? "판이 끝났어요" : "참가자 모집 중"}
            <span className={styles.heroCount}>
              참가 <b className="num">{joined.length}</b> · 접속 <b className="num">{st.players.length}</b>
            </span>
          </div>
          {running ? (
            <p className={styles.heroNote}>이번 판이 끝나면 다음 판에 참가할 수 있어요.</p>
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
        </div>
        {assets && <MyLook assets={assets} isWolf={st.wolf === st.myId} />}
      </section>

      {st.phase === "end" && st.result && <ResultBox />}

      <div className={styles.lobbyGrid}>
        <section className={`card ${styles.rosterCard}`}>
          <div className={styles.cardHead}>
            <h3>참가자</h3>
            <span className="num">
              {joined.length}
              <small> / {st.players.length}명 접속</small>
            </span>
          </div>
          {st.players.length === 0 ? (
            <p className={styles.empty}>아직 아무도 없어요.</p>
          ) : (
            <ul className={styles.lineup}>
              {ordered.map((p) => {
                const wolf = st.wolf === p.id;
                return (
                  <li key={p.id} className={`${styles.tile} ${p.j ? "" : styles.tileIdle} ${wolf ? styles.tileWolf : ""}`}>
                    {assets && <Sprite assets={assets} look={p.look} scale={2} />}
                    <span className={styles.tileName}>{p.n}</span>
                    <span className={`${styles.tileRole} ${wolf ? styles.roleWolf : p.j ? styles.roleSheep : ""}`}>
                      {wolf ? "늑대" : p.j ? "네루" : "구경"}
                    </span>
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
        </section>

        <div className={styles.sideCol}>
          <HowTo />
          {st.admin && <AdminBar />}
        </div>
      </div>
    </div>
  );
}

// 불러오는 동안 대기실 모양 그대로 자리표시(무대 + 참가자 칸 + 옆 카드)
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
        </div>
        <span className={`skeleton ${styles.heroSkelChar}`} />
        <p className={styles.heroSkelText}>게임 서버에 연결하는 중…</p>
      </div>
      <div className={styles.lobbyGrid}>
        <div className={`card ${styles.rosterCard}`}>
          <span className="skeleton" style={{ width: 80, height: 20, marginBottom: 12 }} />
          <div className={styles.lineup}>
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} className="skeleton" style={{ height: 160, borderRadius: 12 }} />
            ))}
          </div>
        </div>
        <div className={styles.sideCol}>
          <span className="skeleton" style={{ height: 260, borderRadius: 16 }} />
          <span className="skeleton" style={{ height: 150, borderRadius: 16 }} />
        </div>
      </div>
    </div>
  );
}

function AdminBar() {
  const st = useWolf();
  const running = st.phase === "release" || st.phase === "play";
  const [copied, setCopied] = useState(false);
  const watchUrl = `${location.origin}${location.pathname}?watch=1`;
  return (
    <section className={`card ${styles.admin}`}>
      <div className={styles.cardHead}>
        <h3>진행</h3>
        <small>관리자만 보여요</small>
      </div>
      <div className={styles.adminBtns}>
        <button type="button" className="btn btn-primary" disabled={running} onClick={() => send({ t: "admin", cmd: "start" })}>
          판 시작
        </button>
        <button type="button" className="btn btn-danger" disabled={!running} onClick={() => send({ t: "admin", cmd: "abort" })}>
          판 중단
        </button>
      </div>
      <button type="button" className="btn btn-ghost btn-sm btn-block" disabled={running} onClick={() => send({ t: "admin", cmd: "practice" })}>
        혼자 연습 (늑대 없이 전원 네루로)
      </button>
      <button
        type="button"
        className="link-btn"
        onClick={() => {
          navigator.clipboard?.writeText(watchUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "복사했어요" : "방송용 관전 화면 주소 복사"}
      </button>
    </section>
  );
}

function HowTo() {
  return (
    <section className={`card ${styles.howto}`}>
      <div className={styles.cardHead}>
        <h3>하는 법</h3>
      </div>
      <div className={styles.role}>
        <h4 className={styles.roleSheepTitle}>네루</h4>
        <ul className={styles.keys2}>
          <li>
            <kbd>E</kbd> 빛나는 물건 앞에서 임무 시작
          </li>
          <li>
            <kbd>Space</kbd> 원이 뜨면 바늘이 금색 칸에 올 때
          </li>
          <li>
            <kbd>Q</kbd> 복도 사물함에 숨기(3번)
          </li>
        </ul>
      </div>
      <div className={styles.role}>
        <h4 className={styles.roleWolfTitle}>늑대</h4>
        <ul className={styles.keys2}>
          <li>
            <kbd>E</kbd> 가까운 네루 잡기
          </li>
          <li>
            <kbd>Q</kbd> 사물함 열어보기
          </li>
        </ul>
      </div>
      <p className={styles.howtoFoot}>
        전부 잡으면 늑대 승리, 시간이 다 가면 네루 승리. 임무 하나에 4초씩 줄어들고, 마지막 1분엔 늑대가 빨라져요.
      </p>
    </section>
  );
}

// 내 캐릭터 — 무대 오른쪽에 크게 세우고, 아래 "옷장" 버튼으로 꾸미기 창을 엶
function MyLook({ assets, isWolf }: { assets: Assets; isWolf: boolean }) {
  const [look, setLook] = useState<Look>(savedLook);
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.myLook}>
      <div className={styles.stagePad}>
        <Sprite assets={assets} look={look} scale={3.5} />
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

// 옷장 — 왼쪽에 지금 모습(방향을 돌려볼 수 있음), 오른쪽에 머리·옷·피부별로 가진 것을 전부 펼쳐 놓고 눌러서 바로 입음.
// 지금은 전부 기본 제공. 나중에 포인트로 사는 외형이 생기면 owned에 없는 건 잠금 표시로 보여주면 됨.
const CLOSET_TABS: { key: keyof Look; label: string }[] = [
  { key: "hair", label: "머리" },
  { key: "outfit", label: "옷" },
  { key: "body", label: "피부" },
];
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
  const [tab, setTab] = useState<keyof Look>("hair");
  const [dir, setDir] = useState(3);
  const [walk, setWalk] = useState(false);
  const count = LOOK_LIMITS[tab];
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="옷장"
      subtitle="눌러서 바로 갈아입어요. 게임 안에서도 이 모습으로 나와요."
      actions={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          다 골랐어요
        </button>
      }
    >
      <div className={styles.closet}>
        <div className={styles.closetPreview}>
          <div className={styles.closetStage}>
            <Sprite assets={assets} look={look} scale={4} dir={dir} walk={walk} />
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
                aria-selected={tab === t.key}
                className={`${styles.closetTab} ${tab === t.key ? styles.closetTabOn : ""}`}
                onClick={() => setTab(t.key)}
              >
                {t.label}
                <small className="num">{LOOK_LIMITS[t.key]}</small>
              </button>
            ))}
          </div>
          <ul className={`${styles.closetGrid} ${tab === "hair" ? styles.closetGridHead : ""}`}>
            {Array.from({ length: count }, (_, i) => {
              const next = { ...look, [tab]: i };
              const on = look[tab] === i;
              return (
                <li key={i}>
                  <button
                    type="button"
                    className={`${styles.closetItem} ${on ? styles.closetItemOn : ""}`}
                    aria-pressed={on}
                    aria-label={`${CLOSET_TABS.find((t) => t.key === tab)!.label} ${i + 1}`}
                    onClick={() => onPick(next)}
                  >
                    <Sprite assets={assets} look={next} scale={2} still />
                    {on && <span className={styles.closetCheck}>입는 중</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Modal>
  );
}

// 캐릭터 그림 — 합친 캐릭터 묶음에서 "아래를 보고 서 있기" 6칸을 CSS로 돌려서 숨 쉬듯 움직임
const sheetUrls = new Map<string, string>();
function sheetUrl(assets: Assets, look: Look) {
  const key = `${look.body}-${look.hair}-${look.outfit}`;
  let u = sheetUrls.get(key);
  if (!u) {
    u = characterSheet(assets, look).toDataURL();
    sheetUrls.set(key, u);
  }
  return u;
}
// dir: 0 오른쪽 · 1 뒤 · 2 왼쪽 · 3 앞, walk: 걷기 줄, still: 움직이지 않음(옷장 칸처럼 많이 늘어놓을 때)
function Sprite({
  assets,
  look,
  scale,
  dir = 3,
  walk = false,
  still = false,
}: {
  assets: Assets;
  look: Look;
  scale: number;
  dir?: number;
  walk?: boolean;
  still?: boolean;
}) {
  const url = useMemo(() => sheetUrl(assets, look), [assets, look]);
  return (
    <span
      className={`${styles.sprite} ${still ? styles.spriteStill : ""}`}
      aria-hidden="true"
      style={
        {
          width: 32 * scale,
          height: 50 * scale,
          backgroundImage: `url(${url})`,
          backgroundSize: `${768 * scale}px ${128 * scale}px`,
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
  return (
    <section className={`${styles.result} ${r.winner === "wolf" ? styles.resultWolf : ""}`}>
      <div className={styles.resultHead}>
        <strong>{r.winner === "wolf" ? "늑대 승리" : "네루 승리"}</strong>
        <span>
          살아남은 네루 <b className="num">{alive}</b> / {sheep.length}
        </span>
      </div>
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
    </section>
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
    if (e.e === "hunt") playSfx("hunt", 0.9);
    else if (e.e === "catch") playSfx("caught", mine ? 1 : 0.6);
    else if (e.e === "task") playSfx("task-done", mine ? 1 : 0.55);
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
      <SoundToggle />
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

function SoundToggle() {
  const [off, setOff] = useState(isMuted);
  return (
    <button
      type="button"
      className={styles.soundBtn}
      aria-label={off ? "효과음 켜기" : "효과음 끄기"}
      aria-pressed={!off}
      onClick={() => {
        unlockSfx();
        setMuted(!off);
        setOff(!off);
      }}
    >
      {off ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      <span>{off ? "소리 꺼짐" : "소리 켜짐"}</span>
    </button>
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
