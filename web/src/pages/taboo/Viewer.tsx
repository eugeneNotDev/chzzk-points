// 시청자 화면 — 제보 → 투표 → 대기 → 신고 → 결과. 가운데 그림은 유진 얼굴, 입에 금지어 테이프가 붙음.
import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { toast } from "../../lib/dialog";
import { fmt } from "../../lib/format";
import { clock, ms, MAX_WORD, REWARD, secondsLeft, tabooCall, tabooErr, useFlash, windowCount, type Pub, type ViewerGame, type ViewerState } from "../../lib/taboo";
import { Tape } from "./Tape";
import eugene from "./eugene.webp";
import styles from "./Taboo.module.css";

type Props = { pub: Pub; state: ViewerState; now: number; refresh: () => void };

export function Viewer({ pub, state, now, refresh }: Props) {
  const g = state.game;
  const [closedResult, setClosedResult] = useState<number | null>(null); // 결과를 닫고 제보로 넘어간 판
  if (g && g.id === pub.game_id && g.status === pub.status) {
    if (g.status === "vote") return <Vote key={g.id} pub={pub} g={g} now={now} refresh={refresh} />;
    if (g.status === "ready") return <Ready g={g} />;
    if (g.status === "play") return <Report key={g.id} pub={pub} g={g} now={now} />;
    if (closedResult !== g.id) return <Result pub={pub} g={g} onNext={() => setClosedResult(g.id)} />;
  }
  return <Suggest state={state} refresh={refresh} />;
}

function Scene({ big, shake, head, children }: { big?: boolean; shake?: boolean; head?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`${styles.stage} ${big ? styles.stageBig : ""}`}>
      <div className={`${styles.scene} ${shake ? styles.shake : ""}`}>
        <img src={eugene} alt="유진 알파" draggable={false} />
        {children}
      </div>
      {head && <div className={styles.head}>{head}</div>}
    </div>
  );
}

// "아니, 진짜 제가…"에서 금지어만 빨갛게
function Line({ word, line }: { word: string; line?: string | null }) {
  const i = line ? line.indexOf(word) : -1;
  if (!line || i < 0) return <>“<em>{word}</em>” 하고 말하는 순간</>;
  return <>{line.slice(0, i)}<em>{word}</em>{line.slice(i + word.length)}</>;
}

// ── 제보 ─────────────────────────────
function Suggest({ state, refresh }: { state: ViewerState; refresh: () => void }) {
  const [word, setWord] = useState("");
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!word.trim() || busy) return;
    setBusy(true);
    try {
      await tabooCall({ action: "suggest", word, line });
      toast("몰래 제보했어요. 유진에게는 안 보여요.");
      setWord("");
      setLine("");
      refresh();
    } catch (err) {
      toast(tabooErr(err), "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: number) => {
    try {
      await tabooCall({ action: "unsuggest", id });
      refresh();
    } catch (err) {
      toast(tabooErr(err), "error");
    }
  };
  return (
    <form className={styles.card} onSubmit={submit}>
      <Scene head={<><b>금지어 제보</b><span className={styles.pill}>모인 단어 {state.suggestCount}개</span></>}>
        <Tape>
          <input
            className={styles.tapeInput}
            aria-label="금지어"
            placeholder="여기에 쓰기"
            maxLength={MAX_WORD}
            autoComplete="off"
            enterKeyHint="done"
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
        </Tape>
      </Scene>
      <div className={styles.body}>
        <h2 className={styles.title}>유진이 방송에서{" "}<br />자주 하는 말은?</h2>
        <p className={styles.sub}>후보에 뽑히면 {REWARD.candidate}P, 금지어로 선정되면 {REWARD.pick}P</p>
        <label className={styles.field}>
          <span>유진이라면 이렇게 말할걸요 <small>(안 써도 돼요)</small></span>
          <input className={styles.input} maxLength={40} autoComplete="off" placeholder={`${word.trim() || "금지어"}가 들어간 문장`} value={line} onChange={(e) => setLine(e.target.value)} />
        </label>
        {state.mine.length > 0 && (
          <ul className={styles.mine} aria-label="내가 제보한 단어">
            {state.mine.map((m) => (
              <li key={m.id}>
                {m.word}
                {m.picked ? <small>후보였음</small> : <button type="button" aria-label={`${m.word} 지우기`} onClick={() => remove(m.id)}><X size={14} aria-hidden="true" /></button>}
              </li>
            ))}
          </ul>
        )}
        <button type="submit" className={styles.cta} disabled={!word.trim() || busy}>몰래 제보하기</button>
        <p className={styles.note}>제보한 단어는 유진에게 안 보여요.<br />방송에서 투표 후보로 나올 수 있어요.</p>
      </div>
    </form>
  );
}

// ── 투표 ─────────────────────────────
function Vote({ pub, g, now, refresh }: { pub: Pub; g: ViewerGame; now: number; refresh: () => void }) {
  const list = g.candidates ?? [];
  const [picked, setPicked] = useState<number | null>(g.myVote ?? null);
  const [voted, setVoted] = useState<number | null>(g.myVote ?? null);
  const [busy, setBusy] = useState(false);
  const cur = list.find((c) => c.id === picked) ?? list[0];
  // 내가 고른 단어가 빠졌으면 다시 투표하게
  const mine = list.some((c) => c.id === voted) ? voted : null;
  const left = secondsLeft(pub, now);
  if (!cur) return null;
  const run = async (action: "vote" | "flag") => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await tabooCall<{ removed?: boolean }>({ action, gameId: g.id, wordId: cur.id });
      if (action === "vote") {
        setVoted(cur.id);
        toast(`‘${cur.word}’에 투표했어요. 끝나기 전까지 바꿀 수 있어요.`);
      } else {
        toast(r.removed ? "후보에서 빠졌어요." : "빼기를 눌렀어요. 몇 명이 더 누르면 빠져요.");
        refresh();
      }
    } catch (err) {
      toast(tabooErr(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.card}>
      <Scene head={<><b>유진 입막음 투표</b><span className={`${styles.pill} num`}>{left}초</span></>}>
        <Tape key={cur.id} slap>{cur.word}</Tape>
      </Scene>
      <div className={styles.body}>
        <p className={styles.sub}>이렇게 말하면 걸려요</p>
        <h2 className={`${styles.title} ${styles.line}`}><Line word={cur.word} line={cur.line} /></h2>
        <div className={styles.chips}>
          {list.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === cur.id} className={styles.chip} onClick={() => setPicked(c.id)}>
              {c.word}
              {mine === c.id && <small>내 투표</small>}
            </button>
          ))}
        </div>
        <button type="button" className={styles.cta} disabled={busy || left <= 0 || mine === cur.id} onClick={() => run("vote")}>
          {left <= 0 ? "투표 마감!" : mine === cur.id ? "투표했어요" : mine ? "이걸로 바꾸기" : "이걸로 입막기"}
        </button>
        <p className={`${styles.note} ${styles.noteRow}`}>
          <span>채팅에 쓰면 유진이 봐요!</span>
          <button type="button" disabled={busy || cur.flagged || left <= 0} onClick={() => run("flag")}>{cur.flagged ? "빼기 누름" : "이 단어 빼기"}</button>
        </p>
      </div>
    </div>
  );
}

function Ready({ g }: { g: ViewerGame }) {
  return (
    <div className={styles.card}>
      <Scene head={<b>금지어가 정해졌어요</b>}>
        <Tape slap>{g.word}</Tape>
      </Scene>
      <div className={styles.body}>
        <p className={styles.sub}>이렇게 말하면 걸려요</p>
        <h2 className={`${styles.title} ${styles.line}`}><Line word={g.word ?? ""} line={g.line} /></h2>
        <p className={styles.wait}>유진이 시작하면 신고 버튼이 나와요.<br />채팅에는 쓰지 말아 주세요!</p>
      </div>
    </div>
  );
}

// ── 신고 ─────────────────────────────
function Report({ pub, g, now }: { pub: Pub; g: ViewerGame; now: number }) {
  const hit = useFlash(pub.last_catch_at, 2600);
  const [sentAt, setSentAt] = useState(0); // 내가 이번에 누른 시각
  const locked = ms(pub.lock_until) > now;
  const paused = pub.paused_left !== null;
  const n = windowCount(pub, now);
  const waiting = sentAt > 0 && now - sentAt < 10_000 && !hit;
  useEffect(() => {
    if (hit) setSentAt(0);
  }, [hit]);
  const press = async () => {
    if (locked || paused || hit || waiting) return;
    setSentAt(now);
    navigator.vibrate?.(30);
    try {
      const r = await tabooCall<{ late?: boolean }>({ action: "report", gameId: g.id });
      if (r.late) setSentAt(0);
    } catch (err) {
      setSentAt(0);
      toast(tabooErr(err), "error");
    }
  };
  const need = pub.need - n;
  const title = hit ? "유진, 걸렸습니다!" : paused ? "잠깐 멈췄어요" : locked ? "유진이 정답을 맞히는 중" : n > 0 ? (need === 1 ? "한 명만 더 누르면 걸려요" : `${need}명 더 누르면 걸려요`) : "귀 기울여 들어주세요";
  return (
    <div className={`${styles.card} ${styles.report}`}>
      <Scene
        big
        shake={hit}
        head={
          <div className={styles.score}>
            <p><span>적발 <b className="num">{pub.catches}</b> / {pub.max_catches}</span><span className="num">{clock(secondsLeft(pub, now))}</span></p>
            <div className={styles.pips} aria-hidden="true">{Array.from({ length: pub.max_catches }, (_, i) => <i key={i} data-on={i < pub.catches || undefined} />)}</div>
          </div>
        }
      >
        <Tape key={hit ? "hit" : "word"} red={hit} slap={hit}>{hit ? "삐이이익" : g.word}</Tape>
      </Scene>
      <div className={styles.reportFoot}>
        <h2 className={styles.title} aria-live="polite">{title}</h2>
        <div className={styles.people} style={{ "--n": pub.need } as CSSProperties} aria-hidden="true">
          {Array.from({ length: pub.need }, (_, i) => <i key={i} data-on={hit || i < n || undefined} />)}
        </div>
        <button type="button" className={styles.beep} data-down={waiting || hit || undefined} disabled={locked || paused} onClick={press}>
          <b>{hit ? "적발!" : waiting ? "신고!" : "삐—"}</b>
          <span>{hit ? "방송 화면에 떴어요" : waiting ? "다른 네루를 기다리는 중" : `유진이 “${g.word}” 하면 누르기`}</span>
        </button>
      </div>
    </div>
  );
}

// ── 결과 ─────────────────────────────
function Result({ pub, g, onNext }: { pub: Pub; g: ViewerGame; onNext: () => void }) {
  const neru = g.winner === "neru";
  return (
    <div className={styles.card}>
      <Scene head={<b>{neru ? "네루 승리" : "유진 승리"}</b>}>
        <Tape red={neru} slap peeled={!neru}>{g.word}</Tape>
      </Scene>
      <div className={styles.body}>
        <h2 className={`${styles.title} ${styles.big} ${neru ? "" : styles.afterPeel}`}>{neru ? "입막음 성공!" : "유진이 맞혔어요"}</h2>
        <p className={styles.sub}>금지어는 ‘{g.word}’, 유진은 {pub.catches}번 걸렸어요</p>
        <dl className={styles.stats}>
          <div><dt>내가 잡은 횟수</dt><dd className="num">{g.myCaught ?? 0}번</dd></div>
          <div><dt>유진이 틀린 답</dt><dd>{g.guesses?.length ? g.guesses.join(", ") : "없음"}</dd></div>
          <div><dt>받은 포인트</dt><dd className="num" data-accent={g.reward ? true : undefined}>{g.pay ? `${fmt(g.reward ?? 0)}P` : "테스트 판"}</dd></div>
        </dl>
        <button type="button" className={styles.cta} onClick={onNext}>다음 금지어 제보하기</button>
      </div>
    </div>
  );
}
