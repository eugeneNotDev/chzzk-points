// 무궁화 꽃이 피었습니다 — 시참 게임. 유진(술래)이 눈 감고 외치는 동안 네루가 100m를 달리고, 눈을 뜬 뒤 움직인 네루를 유진이 저격함.
// 대기실부터 결과까지 무대 하나(engine.ts)로 이어짐. 주소 뒤에 ?watch=1&key=열쇠를 붙이면 방송 화면(OBS 1920×1080, 로그인 없이).
import { useEffect, useRef, useState } from "react";
import { Settings as Gear, Volume2, VolumeX } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { LoginNeeded, Modal, PageHead } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { connect, disconnect, send, useMugung } from "../../lib/mugung";
import { LINK_ERROR } from "../../lib/party";
import { getSettings, setSettings, TOUCH, useSettings } from "../bomb/settings";
import { PartyAchieve } from "../wolf/Achieve";
import { PartyCloset } from "../wolf/PartyCloset";
import { MugungEngine } from "./engine";
import { MUGUNG_ACH } from "./goals";
import { HowTo } from "./HowTo";
import { LastResult, ResultPanel } from "./Ranks";
import { setAim, useAim } from "./settings";
import { setSilent, unlock } from "./sound";
import "@fontsource/noto-serif-kr/900.css";
import styles from "./Mugung.module.css";

export default function Mugung() {
  const { isLoggedIn } = useAuth();
  const q = new URLSearchParams(location.search), watch = q.get("watch") === "1", key = watch ? q.get("key") : null;
  const canEnter = isLoggedIn || !!key;
  const st = useMugung();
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
        <PageHead title="무궁화 꽃이 피었습니다" desc="유진이 눈을 감은 동안 달려서 100m 앞 결승선을 넘는 방송 참여 게임이에요." />
        <LoginNeeded />
      </>
    );
  const error = st.error && st.error !== "login" ? (LINK_ERROR[st.error] ?? `문제가 생겼어요: ${st.error}`) : null;
  if (watch)
    return (
      <div className={styles.obs}>
        <StageView watch />
        {error && <p className={styles.wait}>{error}</p>}
      </div>
    );
  const running = st.phase !== "lobby" && st.phase !== "end";
  return (
    <div className={styles.page}>
      {error && <p className={styles.banner}>{error}</p>}
      <StageView />
      {st.admin && <AdminBar />}
      {!running && (
        <>
          {st.result && <LastResult />}
          <HowTo />
        </>
      )}
    </div>
  );
}

function StageView({ watch = false }: { watch?: boolean }) {
  const st = useMugung(), set = useSettings();
  const host = useRef<HTMLDivElement>(null), box = useRef<HTMLElement>(null);
  const engine = useRef<MugungEngine | null>(null);
  const [failed, setFailed] = useState(false);
  const [gear, setGear] = useState(false);
  const me = st.players.find((p) => p.id === st.myId), isOwner = !!st.myId && st.myId === st.owner, joined = !!me?.j;
  const inGame = st.phase !== "lobby", running = inGame && st.phase !== "end", playing = running && (!!me?.in || (isOwner && !st.botShooter));
  const runners = st.players.filter((p) => p.j && p.id !== st.owner).length, max = st.rules?.maxPlayers ?? 20, full = !joined && !isOwner && runners >= max;
  // 화면 품질을 바꾸면 무대를 새로 만듦
  useEffect(() => {
    try {
      engine.current = new MugungEngine(host.current!, watch);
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
  }, [inGame, watch, st.phase === "end"]); // 폰은 판이 끝나면 꽉 찬 화면에서 돌아오므로 그때도 한 번 더
  // 술래는 시작하자마자 마우스로 조준(시작 단추를 누른 직후라 바로 됨)
  useEffect(() => {
    if (running && isOwner && !st.botShooter && !watch) engine.current?.lock();
  }, [running, isOwner, st.botShooter, watch]);

  const muted = set.bgm === 0 && set.sfx === 0;
  const text = running
    ? ["지금 판이 진행 중이에요", joined ? "다음 판이 시작되면 자동으로 들어가요." : "눌러 두면 다음 판에 자동으로 들어가요."]
    : isOwner
      ? joined
        ? ["단상에 올라왔어요", "네루가 모이면 아래에서 판을 시작해요."]
        : ["술래 자리가 비어 있어요", "올라가면 메뉴에 ‘진행 중’이 떠서 네루가 알 수 있어요."]
      : joined
        ? ["출발 준비가 됐어요", "유진이 시작하면 바로 100m 앞 출발선으로 가요."]
        : ["유진 몰래 100m, 가 볼까요?", "참가하면 내 캐릭터가 단상 앞에 서요."];
  return (
    <section ref={box} className={`${styles.stage} ${inGame ? styles.stagePlay : ""} ${playing ? styles.stageFull : ""}`} aria-label="무궁화 꽃이 피었습니다 무대">
      <div ref={host} className={styles.canvasHost} />
      {failed && <p className={styles.wait}>이 기기에서는 3D 화면을 켤 수 없어요. 다른 브라우저로 열어 주세요.</p>}
      {st.status !== "open" && !st.error && !failed && !st.players.length && <p className={styles.wait}>게임 서버에 연결하는 중…</p>}
      {st.phase === "end" && st.result && <ResultPanel />}
      {watch && !inGame && (
        <div className={styles.obsInfo}>
          <strong>참가자 모집 중</strong>
          <span>유진 팬보드 → 게임 → 무궁화 꽃이 피었습니다</span>
        </div>
      )}
      {!watch && !playing && (
        <div className={styles.tools}>
          <PartyAchieve game="mugung" list={MUGUNG_ACH} className={styles.tool} fresh={st.fresh} />
          <PartyCloset admin={st.admin} className={styles.tool} ticketClass={styles.toolFree} onLook={(look) => send({ t: "look", look })} />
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
      )}
      {!watch && st.status === "open" && !playing && st.phase !== "end" && (
        <div className={`${styles.lobbyBar} ${running ? styles.lobbyBarSmall : ""}`}>
          <div className={styles.lobbyText} role="status">
            <strong>{text[0]}</strong>
            <span>{text[1]}</span>
          </div>
          <p className={styles.seats} aria-label={`참가한 네루 ${runners}명, 최대 ${max}명`}>
            <b>{runners}</b>/{max}명
          </p>
          <button
            type="button"
            className={`${styles.join} ${joined ? styles.joined : ""}`}
            disabled={full}
            onClick={() => {
              unlock();
              send({ t: "join", on: !joined });
            }}
          >
            {isOwner ? (joined ? "단상에서 내려오기" : "단상에 올라가기") : joined ? "참가 취소" : full ? "자리 없음" : running ? "다음 판 참가" : "참가하기"}
          </button>
        </div>
      )}
      <SettingsDialog open={gear} onClose={() => setGear(false)} shooter={isOwner} />
    </section>
  );
}

function AdminBar() {
  const st = useMugung(), qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const running = st.phase !== "lobby" && st.phase !== "end", mine = st.players.some((p) => p.id === st.myId && p.j);
  useEffect(() => void qc.invalidateQueries({ queryKey: ["mugung", "live"] }), [qc, mine, st.phase]);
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
      <button type="button" className="btn btn-sm" disabled={running} title="봇 네루 12명을 상대로 혼자 저격해 봐요" onClick={() => cmd("practice")}>
        술래 연습
      </button>
      <button type="button" className="btn btn-sm" disabled={running} title="봇이 술래를 맡고, 네루가 되어 달려 봐요" onClick={() => cmd("practice-run")}>
        네루 연습
      </button>
      <button type="button" className="btn btn-danger btn-sm" disabled={!running} onClick={() => cmd("abort")}>
        판 중단
      </button>
      <button
        type="button"
        className="btn btn-sm"
        disabled={!url}
        title="OBS 브라우저 소스(1920×1080)에 넣으면 네루 쪽 화면이 보여요. 주소는 다른 사람에게 보이지 않게 해 주세요."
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
      {TOUCH && <p className={styles.adminNote}>술래는 마우스가 필요해요. 컴퓨터에서 시작해 주세요.</p>}
      {st.note && <p className={styles.adminNote}>{st.note}</p>}
    </section>
  );
}

function SettingsDialog({ open, onClose, shooter }: { open: boolean; onClose: () => void; shooter: boolean }) {
  const s = useSettings(), a = useAim();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Modal open={open} onClose={onClose} title="무궁화 설정">
      {(["bgm", "sfx"] as const).map((k) => (
        <label key={k} className={styles.setRow}>
          {k === "bgm" ? "배경음악" : "효과음"}
          <input type="range" min={0} max={1} step={0.05} value={s[k]} onChange={(e) => setSettings({ [k]: Number(e.target.value) })} />
          <output>{pct(s[k])}</output>
        </label>
      ))}
      {shooter && (
        <>
          <label className={styles.setRow}>
            마우스 감도
            <input type="range" min={0.2} max={3} step={0.1} value={a.sens} onChange={(e) => setAim({ sens: Number(e.target.value) })} />
            <output>{a.sens.toFixed(1)}</output>
          </label>
          <div className={styles.setRow}>
            조준경
            <div className={styles.seg} role="group" aria-label="조준경">
              {[true, false].map((v) => (
                <button key={String(v)} type="button" className={`btn btn-sm ${a.hold === v ? "btn-primary" : ""}`} aria-pressed={a.hold === v} onClick={() => setAim({ hold: v })}>
                  {v ? "누르는 동안" : "한 번 눌러 켜기"}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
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
      <p className={styles.setNote}>소리와 화면 품질은 폭탄 돌리기와 같이 써요. 화면이 끊기면 ‘가볍게’로 바꿔 보세요.</p>
    </Modal>
  );
}
