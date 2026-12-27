// 유진 화면 — 판 진행과 정답 입력. 서버가 이 계정에는 금지어·후보를 안 내려줘서, 화면을 방송에 띄워도 새지 않음.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { confirmDialog, copyDialog, toast } from "../../lib/dialog";
import { clock, ms, secondsLeft, tabooCall, tabooErr, type AdminState, type Pub } from "../../lib/taboo";
import { readStorage, writeStorage } from "../../lib/storage";
import { Tape } from "./Tape";
import eugene from "./eugene.webp";
import styles from "./Taboo.module.css";

const LIVE_URL = `${location.origin}${import.meta.env.BASE_URL}taboo.html?live=1`;

export function Console({ pub, state, now, refresh }: { pub: Pub; state: AdminState; now: number; refresh: () => void }) {
  const g = state.game;
  const [pay, setPay] = useState(false);
  const [voteSec, setVoteSec] = useTime("taboo_vote_sec", VOTE);
  const [playMin, setPlayMin] = useTime("taboo_play_min", PLAY);
  const [busy, setBusy] = useState(false);
  const status = g ? g.status : "none";
  const run = async (payload: Record<string, unknown>) => {
    if (busy) return null;
    setBusy(true);
    try {
      return await tabooCall<{ correct?: boolean }>({ ...payload, gameId: g?.id });
    } catch (err) {
      toast(tabooErr(err), "error");
      return null;
    } finally {
      setBusy(false);
      refresh();
    }
  };
  const ask = async (message: string, payload: Record<string, unknown>, okText: string) => {
    if (await confirmDialog(message, { okText, danger: true })) await run(payload);
  };
  const redraw = () => ask("지금 금지어를 버리고 투표를 다시 열까요? 적발 횟수도 처음부터예요.", { action: "redraw" }, "다시 뽑기");
  const left = secondsLeft(pub, now);
  const live = status === "play";
  const won = status === "end" && g?.winner === "eugene";

  return (
    <section className={styles.console}>
      <div className={styles.stage}>
        <div className={styles.scene}>
          <img src={eugene} alt="" />
          <Tape key={won ? "won" : g?.word ?? "hidden"} peeled={won} red={status === "end" && !won}>{status === "none" ? <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span> : g?.word ?? "? ? ?"}</Tape>
        </div>
      </div>
      <div className={styles.panel}>
        {(live || status === "end") && (
          <div className={styles.score}>
            <p><span>적발 <b className="num">{pub.catches}</b> / {pub.max_catches}</span>{live && <span className="num">{clock(left)}</span>}</p>
            <div className={styles.pips} data-red aria-hidden="true">{Array.from({ length: pub.max_catches }, (_, i) => <i key={i} data-on={i < pub.catches || undefined} />)}</div>
          </div>
        )}

        {(status === "none" || status === "end") && (
          <>
            <div>
              <h2 className={styles.ctitle}>{status === "none" ? "입을 막을 준비가 됐나요?" : won ? "정답! 입이 풀렸습니다" : "네루 승리"}</h2>
              <p className={styles.csub}>{status === "end" ? `금지어는 ‘${g?.word}’였어요.` : `네루가 몰래 제보한 단어가 ${state.suggestCount}개 있어요. 투표를 열면 네루들이 금지어를 골라요.`}</p>
            </div>
            <div className={styles.times}>
              <TimeField label="투표 시간" unit="초" range={VOTE} value={voteSec} onChange={setVoteSec} />
              <TimeField label="저챗 시간" unit="분" range={PLAY} value={playMin} onChange={setPlayMin} />
            </div>
            <label className={styles.check}>
              <input type="checkbox" checked={pay} onChange={(e) => setPay(e.target.checked)} />
              <span><b>포인트 지급하기</b><small>끄면 테스트 판이에요. 보상은 후보 100P, 선정 300P, 네루 승리 시 참가자 전원 500P</small></span>
            </label>
            <button type="button" className={styles.cta} disabled={busy} onClick={() => run({ action: "new", pay, voteSec, playSec: playMin * 60 })}>{status === "none" ? "투표 열기" : "한 판 더"}</button>
            <button type="button" className={styles.minor} onClick={() => copyDialog("OBS 브라우저 소스에 넣을 주소예요. 크기는 1920×1080으로 맞춰주세요.", LIVE_URL)}>방송 화면 주소 복사</button>
          </>
        )}

        {status === "vote" && (
          <>
            <div>
              <h2 className={styles.ctitle}>네루들이 고르는 중 <span className="num">{left}초</span></h2>
              <p className={styles.csub}>{g!.seen}명이 보고 있고, {g!.votes}명이 투표했어요. 단어는 이 화면에 안 나와요.</p>
            </div>
            <button type="button" className={styles.minor} disabled={busy} onClick={() => ask("이번 투표를 취소할까요?", { action: "cancel" }, "취소하기")}>투표 취소</button>
          </>
        )}

        {status === "ready" && (
          <>
            <div>
              <h2 className={styles.ctitle}>금지어가 정해졌습니다</h2>
              <p className={styles.csub}>시작을 누르면 {Math.round(g!.playSec / 60)}분 동안 신고를 받아요. 10번 걸리거나 시간이 끝나면 네루 승리예요.</p>
            </div>
            <button type="button" className={styles.cta} disabled={busy} onClick={() => run({ action: "start" })}>저챗 시작</button>
            <button type="button" className={styles.minor} disabled={busy} onClick={redraw}>금지어 다시 뽑기</button>
          </>
        )}

        {live && <Guess pub={pub} g={g!} now={now} busy={busy} run={run} />}
        {live && (
          <div className={styles.row3}>
            <button type="button" className={styles.minor} disabled={busy} onClick={() => run({ action: "pause", on: pub.paused_left === null })}>{pub.paused_left === null ? "일시정지" : "이어서 하기"}</button>
            <button type="button" className={styles.minor} disabled={busy} onClick={redraw}>금지어 다시 뽑기</button>
            <button type="button" className={`${styles.minor} ${styles.danger}`} disabled={busy} onClick={() => ask("포기하면 네루 승리로 끝나고 금지어가 공개돼요.", { action: "giveup" }, "포기하기")}>포기하고 공개</button>
          </div>
        )}
        {status !== "none" && status !== "end" && !g!.pay && <p className={styles.test}>테스트 판이라 포인트는 안 나가요.</p>}
      </div>
    </section>
  );
}

type Range = { min: number; max: number; step: number; base: number };
const VOTE: Range = { min: 10, max: 300, step: 10, base: 60 };
const PLAY: Range = { min: 1, max: 180, step: 5, base: 30 };
const fit = (v: number, r: Range) => Math.min(r.max, Math.max(r.min, Math.round(v)));

// 마지막에 쓴 시간을 이 브라우저에 기억
function useTime(key: string, range: Range) {
  const [v, setV] = useState(() => fit(Number(readStorage(key)) || range.base, range));
  return [v, (n: number) => { setV(n); writeStorage(key, String(n)); }] as const;
}

// − / + 로 조절하거나 숫자를 눌러 직접 입력
function TimeField({ label, unit, range, value, onChange }: { label: string; unit: string; range: Range; value: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  // 1분에서 +를 누르면 6분이 아니라 5분으로 가게 step 배수에 맞춤
  const move = (d: 1 | -1) => onChange(fit((d > 0 ? Math.floor(value / range.step) + 1 : Math.ceil(value / range.step) - 1) * range.step, range));
  const type = (raw: string) => {
    const t = raw.replace(/\D/g, "").slice(0, 3);
    setDraft(t);
    if (t) onChange(fit(Number(t), range));
  };
  return (
    <div className={styles.time}>
      <span>{label}</span>
      <button type="button" aria-label={`${label} 줄이기`} disabled={value <= range.min} onClick={() => move(-1)}>−</button>
      <label><input className="num" inputMode="numeric" aria-label={`${label}(${unit})`} value={draft ?? value} style={{ width: `${Math.max(1, String(draft ?? value).length) + 0.3}ch` }} onChange={(e) => type(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => setDraft(null)} />{unit}</label>
      <button type="button" aria-label={`${label} 늘리기`} disabled={value >= range.max} onClick={() => move(1)}>+</button>
    </div>
  );
}

function Guess({ pub, g, now, busy, run }: { pub: Pub; g: NonNullable<AdminState["game"]>; now: number; busy: boolean; run: (p: Record<string, unknown>) => Promise<{ correct?: boolean } | null> }) {
  const [text, setText] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const lockSent = useRef(0);
  const lockLeft = Math.ceil((ms(pub.lock_until) - now) / 1000);
  const chances = 3 - g.guesses.length;
  // 치는 동안 신고 멈춤(20초짜리를 8초마다 다시 걺)
  const type = (v: string) => {
    setText(v);
    if (!v.trim() || Date.now() - lockSent.current < 8000) return;
    lockSent.current = Date.now();
    tabooCall({ action: "lock", gameId: g.id }).catch(() => (lockSent.current = 0));
  };
  const wrong = useRef(g.guesses.length);
  useEffect(() => {
    if (g.guesses.length > wrong.current)
      form.current?.animate([0, -12, 10, -5, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 360, easing: "ease-out" });
    wrong.current = g.guesses.length;
  }, [g.guesses.length]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (await run({ action: "guess", text })) setText("");
  };
  return (
    <>
      <div>
        <h2 className={styles.ctitle}>{chances > 0 ? "무슨 말이 막혔을까요?" : "기회를 다 썼습니다"}</h2>
        <p className={styles.csub}>{lockLeft > 0 ? `신고가 멈춰 있어요. ${lockLeft}초 뒤에 다시 받아요.` : chances > 0 ? "입력을 시작하면 신고가 잠깐 멈춰요. 말하면서 맞혀도 안 걸려요." : "이제 끝까지 버티는 수밖에 없어요."}</p>
      </div>
      {chances > 0 && (
        <form ref={form} className={styles.guess} onSubmit={submit}>
          <input aria-label="정답" placeholder="정답 입력" maxLength={20} autoComplete="off" value={text} onChange={(e) => type(e.target.value)} />
          <button type="submit" className={styles.cta} disabled={busy || !text.trim()}>떼어내기</button>
        </form>
      )}
      <div className={styles.row3} aria-label={`남은 기회 ${chances}번`}>
        {[0, 1, 2].map((i) => <div key={i} className={styles.try} data-used={i < g.guesses.length || undefined}>{g.guesses[i] ?? "남은 기회"}</div>)}
      </div>
    </>
  );
}
