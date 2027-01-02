// 유진 화면 — 왼쪽은 풀이(읽을 문장), 오른쪽은 신청 목록·쪽지·진행 버튼. 방송엔 안 나가는 화면.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PageHead } from "../../components/ui";
import { confirmDialog } from "../../lib/dialog";
import { isFirst, toggleNote, type OwnerState, type Pub } from "../../lib/luck";
import { ITEMS, read, TOPICS } from "./items";
import { useCall } from "./Viewer";
import styles from "./Luck.module.css";

const draw = () => {
  const p = ITEMS.map((_, i) => i);
  return [0, 1, 2].map(() => p.splice(Math.floor(Math.random() * p.length), 1)[0]);
};
const MOOD = { good: "좋은 편", soso: "보통", bad: "조심할 편" };

export function Console({ pub, st }: { pub: Pub; st: OwnerState }) {
  const [topic, setTopic] = useState(0);
  const [practice, setPractice] = useState(draw);
  const items = pub.phase === "open" && st.turn === pub.turn ? st.items : pub.phase === "idle" ? practice : null;
  const r = items && read(items, topic);
  return (
    <>
      <PageHead title="운세" desc="이 화면은 유진 알파만 볼 수 있어요. 방송에는 OBS 화면만 나가요." />
      <div className={styles.console}>
        <section className={styles.reading}>
          <div className={styles.topics}>
            <h2>{pub.phase === "idle" ? "연습하기" : `${pub.nick} 님 풀이`}</h2>
            <div className={styles.tabs}>
              {TOPICS.map((t, i) => <button key={t} type="button" aria-pressed={i === topic} onClick={() => setTopic(i)}>{t}</button>)}
            </div>
            {pub.phase === "idle" && <button type="button" className={styles.plain} onClick={() => setPractice(draw())}>다른 징표 뽑기</button>}
          </div>
          {!items || !r ? (
            <p className={styles.empty}>네루가 카드를 고르면 여기에 풀이가 나와요</p>
          ) : (
            <>
              <div className={styles.three}>
                {items.map((v, i) => (
                  <div key={i} className={pub.phase === "open" && pub.items.length === i + 1 && !pub.chat ? styles.nowItem : ""}>
                    <b>{ITEMS[v].name}</b>
                    <strong>{ITEMS[v].key}</strong>
                    <p>{ITEMS[v].line}</p>
                  </div>
                ))}
              </div>
              <div className={styles.say}>
                <h3>이렇게 말하면 돼요 · <span data-mood={r.mood}>{MOOD[r.mood]}</span></h3>
                <p>{r.say}</p>
                {r.tip && <p className={styles.sayTip}>{r.tip}</p>}
              </div>
              <div className={styles.two}>
                <div>
                  <h3>가운데 징표로 보면</h3>
                  <p><small>{r.center.name}</small>{r.center.say}</p>
                </div>
                <div>
                  <h3>시간 순서로 보면</h3>
                  {r.time.map((p) => <p key={p.name}><small>{p.name}</small>{p.say}</p>)}
                </div>
                <div>
                  <h3>조언해줄 때</h3>
                  {r.advice.map((p) => <p key={p.name}><small>{p.name}</small>{p.say}</p>)}
                </div>
                <div>
                  <h3>말로 물어보세요</h3>
                  {items.map((v) => <p key={v}><small>{ITEMS[v].name}</small>{ITEMS[v].ask}</p>)}
                </div>
              </div>
            </>
          )}
        </section>
        <Control pub={pub} st={st} />
      </div>
    </>
  );
}

function Control({ pub, st }: { pub: Pub; st: OwnerState }) {
  const { busy, call } = useCall();
  const [ready, setReady] = useState<{ turn: number | null; ids: number[] }>({ turn: null, ids: [] }); // 아직 안 넘어갔을 때 미리 골라 둔 쪽지
  const pending = ready.turn === pub.turn ? ready.ids : [];
  const on = pub.chat ? pub.air.map((a) => a.i) : pending;
  const notes = st.turn === pub.turn ? st.notes : [];
  const log = useRef<HTMLDivElement>(null);
  const count = notes.length;
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [count]);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!st.done.length) setDone(false);
  }, [st.done.length]);

  const doors = pub.items.length;
  const next = async (id: number | null) => {
    if (pub.phase === "pick" && !(await confirmDialog(`${pub.nick} 님이 아직 카드를 고르는 중이에요. 넘어갈까요?\n이 네루는 다시 신청할 수 있어요.`, { okText: "넘어가기" }))) return;
    await call({ action: "call", id });
  };
  const step = () =>
    doors < 3 ? call({ action: "door", turn: pub.turn, n: doors }) : call({ action: "chat", turn: pub.turn, on: !pub.chat, ids: pub.chat ? [] : pending });
  const tap = (id: number) => {
    const ids = toggleNote(notes, on, id);
    if (pub.chat) void call({ action: "air", turn: pub.turn, ids });
    else setReady({ turn: pub.turn, ids });
  };
  return (
    <aside className={styles.control}>
      <div className={styles.who}>
        <b>{pub.nick ? `${pub.nick} 님` : "차례 없음"}</b>
        <button type="button" disabled={busy || !st.queue.length} onClick={() => next(null)}>다음 네루</button>
      </div>
      <div className={styles.queue}>
        <div className={styles.queueHead}>
          <h3>신청한 네루 {st.queue.length}명</h3>
          <button type="button" aria-pressed={pub.taking} disabled={busy} onClick={() => call({ action: "taking", on: !pub.taking })}>{pub.taking ? "신청 마감하기" : "신청 받기"}</button>
        </div>
        <div className={styles.rows}>
          {!st.queue.length && <p>{pub.taking ? "아직 신청한 네루가 없어요" : "신청 받기를 누르면 네루가 신청할 수 있어요"}</p>}
          {st.queue.map((q, i) => (
            <div key={q.id}>
              <button type="button" disabled={busy} onClick={() => next(q.id)} title="누르면 먼저 불러요"><small>{i ? `${i + 1}번째` : "다음"}</small>{q.nick}</button>
              <button type="button" disabled={busy} onClick={() => call({ action: "drop", id: q.id })} aria-label={`${q.nick} 신청 빼기`}>빼기</button>
            </div>
          ))}
          {!!st.done.length && <button type="button" className={styles.doneToggle} aria-expanded={done} onClick={() => setDone(!done)}>오늘 본 네루 {st.done.length}명 {done ? "접기" : "보기"}</button>}
          {done && st.done.map((q) => (
            <div key={q.id}>
              <span>{q.nick}</span>
              <button type="button" disabled={busy} onClick={() => call({ action: "drop", id: q.id })} aria-label={`${q.nick} 다시 신청할 수 있게 풀기`}>한 번 더 허용</button>
            </div>
          ))}
        </div>
      </div>
      <div ref={log} className={styles.inbox} aria-live="polite">
        <p>{pub.phase === "open" ? "쪽지로 넘어간 뒤 누르면 방송에 나가요. 잇달아 보낸 말은 마지막 말을 누르면 돼요" : "네루가 보낸 쪽지가 여기에 쌓여요"}</p>
        {notes.map((n, i) => {
          const sel = on.includes(n.id);
          const tail = sel && !on.includes(notes[i + 1]?.id);
          return (
            <button key={n.id} type="button" disabled={busy} aria-pressed={sel} data-first={isFirst(notes, i)} data-seen={n.seen && !sel} onClick={() => tap(n.id)}>
              {n.x}
              {tail && <em>{pub.chat ? "방송에 나가는 중" : "넘어가면 방송에 나가요"}</em>}
            </button>
          );
        })}
      </div>
      {pub.phase !== "idle" && (
        <div className={styles.steps}>
          {pub.phase === "pick" ? (
            <>
              <button type="button" className={styles.step} disabled>카드 고르는 중 {pub.picks} / 3</button>
              <button type="button" disabled={busy} onClick={() => call({ action: "auto" })}>대신 뽑아주기</button>
            </>
          ) : (
            <>
              <button type="button" className={pub.chat ? "" : styles.step} disabled={busy} onClick={step}>
                {doors < 3 ? `${["첫", "두", "세"][doors]} 번째 칸 열기` : pub.chat ? "징표 뜻으로 돌아가기" : "쪽지로 넘어가기"}
              </button>
              {pub.chat && <button type="button" disabled={busy || !on.length} onClick={() => call({ action: "air", turn: pub.turn, ids: [] })}>쪽지 내리기</button>}
            </>
          )}
          <button type="button" disabled={busy} onClick={async () => (await confirmDialog("지금 차례를 끝내고 문을 닫을까요?", { okText: "마치기" })) && call({ action: "finish" })}>이번 차례 마치기</button>
        </div>
      )}
    </aside>
  );
}
