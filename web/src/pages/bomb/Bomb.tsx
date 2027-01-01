// 폭탄 돌리기 — 베타 전용 시참 게임. 터지기 전에 폭탄을 부딪혀서 넘기고, 마지막 한 명이 이김.
// 대기실부터 게임까지 무대 하나(engine.ts)로 이어짐: 참가하면 무대 위에 내 캐릭터가 올라서고, 시작하면 그 자리에서 바로 판이 열림.
// 주소 뒤에 ?watch=1&key=열쇠를 붙이면 방송 화면(OBS 1920×1080, 로그인 없이).
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Settings as Gear, Shirt, Volume2, VolumeX } from "lucide-react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { LoginNeeded, Modal, PageHead } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { connect, disconnect, send, useBomb } from "../../lib/bomb";
import { BombEngine } from "./engine";
import { getSettings, setSettings, TOUCH, useSettings } from "./settings";
import { setSilent, unlock } from "./sound";
import "@fontsource/black-han-sans";
import styles from "./Bomb.module.css";

const ERROR: Record<string, string> = {
  unauthorized: "로그인 정보를 확인하지 못했어요. 다시 로그인해 주세요.",
  banned: "이용이 제한된 계정이에요.",
  replaced: "다른 탭에서 게임에 들어와서 이 화면은 연결을 끊었어요.",
  bad_key: "방송 화면 주소가 맞지 않아요. 관리자 화면에서 다시 복사해 주세요.",
  auth_timeout: "연결이 늦어졌어요. 새로고침해 주세요.",
};

export default function Bomb() {
  const { isLoggedIn } = useAuth();
  const q = new URLSearchParams(location.search), watch = q.get("watch") === "1", key = watch ? q.get("key") : null;
  const canEnter = isLoggedIn || !!key;
  const st = useBomb();
  useEffect(() => {
    if (!canEnter) return;
    connect(watch, key);
    return () => disconnect();
  }, [canEnter, watch, key]);
  // 방송 화면은 켜 둔 경우에만 소리(게임하는 화면 소리와 겹치지 않게)
  useEffect(() => {
    setSilent(watch && !st.watchSound);
    if (watch) unlock();
  }, [watch, st.watchSound]);

  if (!canEnter)
    return (
      <>
        <PageHead title="폭탄 돌리기" desc="터지기 전에 폭탄을 넘기고 마지막까지 살아남는 방송 참여 게임이에요." />
        <LoginNeeded />
      </>
    );
  const error = st.error && st.error !== "login" ? (ERROR[st.error] ?? `문제가 생겼어요: ${st.error}`) : null;
  if (watch)
    return (
      <div className={styles.obs}>
        <StageView watch />
        {error && <p className={styles.wait}>{error}</p>}
      </div>
    );
  const running = st.phase === "draw" || st.phase === "play" || st.phase === "break";
  return (
    <div className={styles.page}>
      {error && <p className={styles.banner}>{error}</p>}
      <StageView />
      {st.admin && <AdminBar />}
      {!running && (
        <div className={styles.cols}>
          <Rules />
          {st.result ? <LastResult /> : <Keys />}
        </div>
      )}
    </div>
  );
}

function StageView({ watch = false }: { watch?: boolean }) {
  const st = useBomb(), set = useSettings();
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<BombEngine | null>(null);
  const [failed, setFailed] = useState(false);
  const [gear, setGear] = useState(false);
  const me = st.players.find((p) => p.id === st.myId), joined = !!me?.j;
  const inGame = st.phase !== "lobby", running = inGame && st.phase !== "end", playing = inGame && !!me?.in;
  const count = st.players.filter((p) => p.j).length, max = st.rules?.maxPlayers ?? 20;
  // 화면 품질을 바꾸면 무대를 새로 만듦
  useEffect(() => {
    try {
      engine.current = new BombEngine(host.current!, watch);
      setFailed(false);
    } catch (e) {
      console.error("무대를 못 만들었어요", e);
      setFailed(true);
    }
    return () => {
      engine.current?.dispose();
      engine.current = null;
    };
  }, [watch, set.quality]);
  const box = useRef<HTMLElement>(null);
  // 폰에서 화면을 가득 채운 동안 뒤 페이지가 밀리지 않게
  useEffect(() => {
    if (!TOUCH || !playing) return;
    const old = document.body.style.overflow, el = box.current;
    document.body.style.overflow = "hidden";
    // 메뉴 막대보다 위(맨 위 층)로 올림 — 안 되는 옛 브라우저에선 그냥 화면 위에 덮임
    if (el && "showPopover" in el) {
      el.setAttribute("popover", "manual");
      el.showPopover();
    }
    return () => {
      document.body.style.overflow = old;
      if (!el?.hasAttribute("popover")) return;
      el.hidePopover();
      el.removeAttribute("popover");
    };
  }, [playing]);

  // 판이 시작되면 무대가 상단 메뉴 바로 아래에 꽉 차게 옮겨 줌
  useEffect(() => {
    if (!inGame || watch) return;
    (document.activeElement as HTMLElement | null)?.blur(); // 누른 단추가 스페이스에 또 눌리지 않게
    const id = setTimeout(() => box.current?.scrollIntoView({ block: "start", behavior: "instant" }), 50);
    return () => clearTimeout(id);
  }, [inGame, watch]);

  const muted = set.bgm === 0 && set.sfx === 0;
  return (
    <section ref={box} className={`${styles.stage} ${inGame ? styles.stagePlay : ""} ${playing ? styles.stageFull : ""}`} aria-label="폭탄 돌리기 무대">
      <div ref={host} className={styles.canvasHost} />
      {failed && <p className={styles.wait}>이 기기에서는 3D 화면을 켤 수 없어요. 다른 브라우저로 열어 주세요.</p>}
      {st.status !== "open" && !st.error && !failed && !st.players.length && <p className={styles.wait}>게임 서버에 연결하는 중…</p>}
      {playing && running && TOUCH && !watch && <Stick onMove={(v) => engine.current?.setStick(v)} />}
      {st.phase === "end" && st.result && <ResultPanel />}
      {watch && !inGame && (
        <div className={styles.obsInfo}>
          <strong>폭탄 돌리기 참가자 모집 중</strong>
          <span>유진 팬보드 → 게임 → 폭탄 돌리기에서 참가하기</span>
        </div>
      )}
      {!watch && !(playing && TOUCH) && (
        <>
          <div className={styles.tools}>
            {!playing && (
              <Link to="/wolf.html" className={styles.tool}>
                <Shirt size={17} aria-hidden="true" />
                옷장
              </Link>
            )}
            <button
              type="button"
              className={styles.tool}
              aria-label={muted ? "소리 켜기" : "소리 끄기"}
              onClick={() => {
                unlock();
                setSettings(muted ? { bgm: 0.6, sfx: 0.8 } : { bgm: 0, sfx: 0 });
              }}
            >
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button type="button" className={styles.tool} aria-label="설정" onClick={() => setGear(true)}>
              <Gear size={17} />
            </button>
          </div>
          {st.status === "open" && !playing && st.phase !== "end" && (
            <div className={styles.lobbyBar}>
              <div className={styles.lobbyText} role="status">
                {running ? (
                  <>
                    <strong>지금 판이 진행 중이에요</strong>
                    <span>{joined ? "신청했어요. 다음 판이 시작되면 자동으로 들어가요." : "참가를 눌러 두면 다음 판에 자동으로 들어가요."}</span>
                  </>
                ) : (
                  <>
                    <strong>{joined ? "무대에 올라왔어요!" : "무대에 올라가 볼까요?"}</strong>
                    <span>
                      {joined ? "유진이 시작하면 바로 폭탄이 떨어져요." : "참가하면 내 캐릭터가 무대에 서요."}
                      <br />
                      지금 {count}명 · 최대 {max}명
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                className={`${styles.join} ${joined ? styles.joined : ""}`}
                disabled={!joined && count >= max}
                onClick={() => {
                  unlock();
                  send({ t: "join", on: !joined });
                }}
              >
                {joined ? "참가 취소" : count >= max ? "자리 없음" : running ? "다음 판 참가" : "참가하기"}
              </button>
            </div>
          )}
        </>
      )}
      <SettingsDialog open={gear} onClose={() => setGear(false)} />
    </section>
  );
}

function Stick({ onMove }: { onMove: (v: { x: number; y: number } | null) => void }) {
  const ref = useRef<HTMLDivElement>(null), id = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  useEffect(() => () => onMove(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const on = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") {
      unlock();
      id.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (id.current !== e.pointerId) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      id.current = null;
      setKnob({ x: 0, y: 0 });
      return onMove(null);
    }
    const r = ref.current!.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width * 0.38), y = (e.clientY - r.top - r.height / 2) / (r.height * 0.38);
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    setKnob({ x, y });
    onMove({ x, y });
  };
  return (
    <div ref={ref} className={styles.stick} onPointerDown={on} onPointerMove={on} onPointerUp={on} onPointerCancel={on} aria-hidden="true">
      <span style={{ transform: `translate(${knob.x * 40}px, ${knob.y * 40}px)` }} />
    </div>
  );
}

// 판이 끝나고 무대 왼쪽에 뜨는 순위
function ResultPanel() {
  const st = useBomb(), r = st.result!, top = r.players.slice(0, 3), mine = r.players.find((p) => p.id === st.myId);
  const list = mine && !top.includes(mine) ? [...top, mine] : top;
  return (
    <div className={styles.result}>
      <h3>{r.practice ? "연습 판 순위" : "이번 판 순위"}</h3>
      <ol>
        {list.map((p) => (
          <li key={p.id} data-me={p.id === st.myId || undefined}>
            <span>{p.place}등</span>
            {p.name}
          </li>
        ))}
      </ol>
    </div>
  );
}
function LastResult() {
  const st = useBomb(), r = st.result!;
  return (
    <section className="card">
      <h3>{r.practice ? "지난 연습 판 순위" : "지난 판 순위"}</h3>
      <ol className={styles.ranks}>
        {r.players.map((p) => (
          <li key={p.id} data-first={p.place === 1 || undefined} data-me={p.id === st.myId || undefined}>
            <b>{p.place}등</b>
            {p.name}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Rules() {
  return (
    <section className="card">
      <h3>하는 법</h3>
      <ul className={styles.rules}>
        <li>
          <b>넘기기</b>
          <span>머리 위에 폭탄이 뜨면 아무나 부딪혀서 넘기세요. 방금 넘겨준 사람에게는 바로 돌려줄 수 없어요.</span>
        </li>
        <li>
          <b>터지면 탈락</b>
          <span>폭탄은 15~30초 사이에 터져요. 째깍 소리가 빨라질수록 위험하고, 바로 옆에 있는 사람도 같이 휘말려요.</span>
        </li>
        <li>
          <b>폭탄 두 개</b>
          <span>8명 이상 남아 있으면 폭탄이 두 개 돌아요.</span>
        </li>
        <li>
          <b>좁아지는 무대</b>
          <span>5명, 3명이 남을 때마다 가장자리 바닥이 떨어져요.</span>
        </li>
        <li>
          <b>유령 바나나</b>
          <span>탈락하면 유령이 돼요. 30초마다 무대에 바나나 껍질을 던져서 미끄러뜨릴 수 있어요.</span>
        </li>
      </ul>
    </section>
  );
}
function Keys() {
  return (
    <section className="card">
      <h3>조작</h3>
      <div className={styles.keys}>
        {TOUCH ? (
          <>
            <div>움직이기 <b>왼쪽 아래 조이스틱</b></div>
            <div>대시 <b>오른쪽 아래 버튼</b></div>
            <div>바나나 던지기 <b>무대 바닥 누르기</b></div>
          </>
        ) : (
          <>
            <div>
              움직이기
              <span>
                <kbd>W</kbd>
                <kbd>A</kbd>
                <kbd>S</kbd>
                <kbd>D</kbd>
              </span>
            </div>
            <div>
              방향키로도 돼요
              <span>
                <kbd>←</kbd>
                <kbd>↑</kbd>
                <kbd>↓</kbd>
                <kbd>→</kbd>
              </span>
            </div>
            <div>
              대시
              <span>
                <kbd>Space</kbd>
              </span>
            </div>
            <div>
              바나나 던지기
              <span>
                <kbd>바닥 클릭</kbd>
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function AdminBar() {
  const st = useBomb(), qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const running = st.phase === "draw" || st.phase === "play" || st.phase === "break", mine = st.players.some((p) => p.id === st.myId && p.j);
  useEffect(() => void qc.invalidateQueries({ queryKey: ["bomb", "live"] }), [qc, mine, st.phase]);
  const url = st.watchKey ? `${location.origin}${location.pathname}?watch=1&key=${st.watchKey}` : "";
  const cmd = (c: string, more = {}) => {
    unlock();
    send({ t: "admin", cmd: c, ...more });
  };
  return (
    <section className={`card ${styles.admin}`} aria-label="진행 (관리자만 보여요)">
      <span className={styles.adminLabel}>
        진행 <small>관리자만 보여요</small>
      </span>
      <button type="button" className="btn btn-primary btn-sm" disabled={running} onClick={() => cmd("start")}>
        판 시작
      </button>
      <button type="button" className="btn btn-sm" disabled={running} title="빈자리를 봇으로 채워서 10명 판을 혼자 해 봐요" onClick={() => cmd("practice")}>
        봇이랑 연습
      </button>
      <button type="button" className="btn btn-danger btn-sm" disabled={!running} onClick={() => cmd("abort")}>
        판 중단
      </button>
      <button
        type="button"
        className="btn btn-sm"
        disabled={!url}
        title="OBS 브라우저 소스(1920×1080)에 넣으면 무대 전체가 보여요. 주소는 다른 사람에게 보이지 않게 해 주세요."
        onClick={() =>
          void navigator.clipboard?.writeText(url).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          })
        }
      >
        {copied ? "복사했어요" : "방송 화면 주소 복사"}
      </button>
      <label className={styles.check} title="게임하는 화면 소리가 이미 방송에 나가고 있으면 꺼 두세요. 켜면 두 번 겹쳐 들려요.">
        <input type="checkbox" checked={st.watchSound} onChange={(e) => cmd("sound", { on: e.target.checked })} />
        방송 화면에서도 소리 내기
      </label>
      {st.note && <p className={styles.adminNote}>{st.note}</p>}
    </section>
  );
}

function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSettings();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Modal open={open} onClose={onClose} title="폭탄 돌리기 설정">
      <label className={styles.setRow}>
        배경음악
        <input type="range" min={0} max={1} step={0.05} value={s.bgm} onChange={(e) => setSettings({ bgm: Number(e.target.value) })} />
        <output>{pct(s.bgm)}</output>
      </label>
      <label className={styles.setRow}>
        효과음
        <input type="range" min={0} max={1} step={0.05} value={s.sfx} onChange={(e) => setSettings({ sfx: Number(e.target.value) })} />
        <output>{pct(s.sfx)}</output>
      </label>
      <div className={styles.setRow}>
        화면 품질
        <div className={styles.seg} role="group" aria-label="화면 품질">
          {(["auto", "high", "low"] as const).map((k) => (
            <button key={k} type="button" className={`btn btn-sm ${getSettings().quality === k ? "btn-primary" : ""}`} aria-pressed={s.quality === k} onClick={() => setSettings({ quality: k })}>
              {{ auto: "자동", high: "높음", low: "가볍게" }[k]}
            </button>
          ))}
        </div>
      </div>
      <p className={styles.setNote}>화면이 끊기면 ‘가볍게’로 바꿔 보세요. 자동이면 폰은 가볍게, 컴퓨터는 높음으로 나와요.</p>
    </Modal>
  );
}
