// 유진 화면 — 책상 위 스케줄표에 바로 쓰고, 안건 보기를 눌러 승인/거절. 여기서 누르면 방송 화면(Live)이 따라 움직임.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "../../components/Card";
import { PageHead } from "../../components/ui";
import { confirmDialog, copyDialog, toast } from "../../lib/dialog";
import { addDays, DAYS, fitText, MAX_TITLE, meetCall, meetErr, shortDay, STAMP_LEAD, thisMonday, useDesk, type Day, type ListItem, type Pub } from "../../lib/meet";
import { DESK_BUTTONS, DESK_CONFIRM, DESK_DAYS, DESK_OPEN } from "./geo";
import { okInk, Papers } from "./Paper";
import weekBg from "./desk-week.webp";
import base from "./desk-base.webp";
import sheet from "./desk-sheet.webp";
import clip from "./desk-clip.webp";
import buttons from "./desk-buttons.webp";
import stampFrames from "./desk-stamp.webp";
import styles from "./Meet.module.css";

const LIVE_URL = `${location.origin}${import.meta.env.BASE_URL}meet.html?live=1`;

// "19" "1930" "7:30" → "19:00" "19:30" "07:30", 비우면 시간 미정(null), 모르겠으면 undefined
function readTime(raw: string, done: boolean): string | null | undefined {
  const t = raw.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2}):?(\d{2})$/) ?? (done ? t.match(/^(\d{1,2})시?$/) : null);
  if (!m) return undefined;
  const [h, min] = [Number(m[1]), Number(m[2] ?? 0)];
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : undefined;
}

// 1920×1080 그림을 자리 폭에 맞춰 통째로 줄임
export function useFit(width: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => setScale(el.clientWidth / width);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return { ref, scale };
}

export function Console({ pub, days, items }: { pub: Pub; days: Day[]; items: ListItem[] }) {
  const qc = useQueryClient();
  const { ref, scale } = useFit(1920);
  const desk = useDesk(pub);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const { edits, change, leave, flush, drop } = useDrafts(pub.week, days);
  const open = items.filter((x) => x.status === "open");
  const mon = thisMonday();
  const changed = Object.keys(pub.draft).length > 0 || Object.keys(edits).length > 0;

  const run = useCallback(
    async (payload: Record<string, unknown>) => {
      setBusy(true);
      try {
        await flush();
        await meetCall(payload.action === "decide" ? { ...payload, at: Date.now() + STAMP_LEAD } : payload);
        return true;
      } catch (e) {
        toast(meetErr(e), "error");
        return false;
      } finally {
        await qc.invalidateQueries({ queryKey: ["meet"] });
        setBusy(false);
      }
    },
    [flush, qc],
  );

  const cur = desk.item;
  const ready = desk.scene === "desk" && !desk.hit && !desk.next && !busy && !!cur && pub.cur?.id === cur.id;
  const old = cur ? days[cur.day] : null;
  const taken = old ? (old.off ? "휴방" : old.title) : "";
  const decide = (ok: boolean) => {
    setAsk(false);
    void run({ action: "decide", id: cur!.id, ok });
  };

  async function confirm() {
    const ok = await confirmDialog(`${shortDay(pub.week)} ~ ${shortDay(addDays(pub.week, 6))} 스케줄을 확정할까요?\n팬보드 방송 스케줄에 바로 올라가서 네루가 볼 수 있어요.`, { okText: "확정" });
    if (ok && (await run({ action: "confirm", week: pub.week }))) {
      void qc.invalidateQueries({ queryKey: ["schedule"] });
      toast("방송 스케줄에 올렸어요.");
    }
  }
  // 비운 요일에 방송 스케줄 일정이 원래 있었으면, 확정할 때 거기서도 지워짐
  async function clearAll() {
    if (await confirmDialog("7일 모두 비울까요?\n이미 방송 스케줄에 있던 일정은 확정을 눌러야 지워져요.", { danger: true, okText: "비우기" })) void run({ action: "clear", week: pub.week, day: null });
  }
  async function changeWeek(week: string) {
    if (week === pub.week) return;
    if (changed && !(await confirmDialog("아직 확정하지 않은 내용이 사라져요. 다른 주로 바꿀까요?", { danger: true, okText: "바꾸기" }))) return;
    void run({ action: "week", week });
  }

  return (
    <div className="page">
      <PageHead
        title="스케줄 회의"
        desc="여기서 쓰고 누르는 대로 방송 화면이 따라 움직여요."
        actions={<button type="button" className="btn btn-sm" onClick={() => copyDialog("OBS 브라우저 소스에 넣을 주소예요. 크기는 1920×1080으로 맞춰주세요.", LIVE_URL)}>방송 화면 주소 복사</button>}
      />
      <div className={styles.bar}>
        <div className="segment">
          {[mon, addDays(mon, 7)].map((w, i) => (
            <button key={w} type="button" aria-selected={pub.week === w} disabled={busy || pub.open} onClick={() => changeWeek(w)}>
              {i ? "다음 주" : "이번 주"} {shortDay(w)}
            </button>
          ))}
        </div>
        <p className="muted" aria-live="polite">{changed ? "아직 확정 전이에요. 확정해야 팬보드 방송 스케줄에 올라가요." : pub.confirmed_at ? "확정했어요. 팬보드 방송 스케줄에 올라가 있어요." : "종이를 눌러 시간과 방송을 써주세요."}</p>
        <button type="button" className={`btn btn-sm ${styles.barEnd}`} disabled={busy || pub.open || days.every((d) => !d.off && !d.title && !d.time && !d.memo)} onClick={clearAll}>전체 비우기</button>
      </div>

      <div className={styles.deskScroll}>
        <div ref={ref} className={`${styles.deskBox} ${styles.motion}`}>
          <div className={styles.deskStage} style={{ transform: `scale(${scale})` }}>
            <img src={weekBg} alt="" className={styles.full} />
            {days.map((d, i) => (
              <DeskDay
                key={i}
                i={i}
                d={edits[i] ?? { ...d, time: d.time ?? "" }}
                date={shortDay(addDays(pub.week, i))}
                seal={pub.seals.includes(i)}
                order={desk.scene === "week" ? desk.sealed.indexOf(i) : -1}
                onChange={(v) => change(i, v)}
                onLeave={() => leave(i)}
                onClear={() => {
                  drop(i);
                  void run({ action: "clear", week: pub.week, day: i });
                }}
              />
            ))}
            <button type="button" className={styles.leather} style={{ width: 420, height: 136, transform: DESK_OPEN }} aria-label={`안건 보기, ${open.length}개`} disabled={busy || !open.length || desk.scene !== "week"} onClick={() => run({ action: "open" })}>
              <span className={styles.count}>{open.length}</span>
            </button>
            <button type="button" className={styles.leather} style={{ width: 420, height: 136, transform: DESK_CONFIRM }} aria-label="확정" disabled={busy || !changed || desk.scene !== "week"} onClick={confirm} />

            {desk.scene !== "week" && (
              <>
                <div className={`${styles.full} ${styles.dim} ${desk.scene === "in" ? styles.fadeIn : desk.scene === "out" ? styles.fadeOut : ""}`} />
                <div className={styles.folder}>
                  <div className={`${styles.fl} ${desk.scene === "in" ? styles.rise : desk.scene === "out" ? styles.sink : ""}`}>
                    <div className={`${styles.fl} ${desk.hit ? styles.shake : ""}`}>
                      <img src={base} alt="" className={`${styles.fl} ${styles.folderShadow}`} />
                      <img src={sheet} alt="" className={styles.fl} />
                      <Papers desk={desk} week={pub.week} big={false} />
                      <img src={clip} alt="" className={styles.fl} />
                    </div>
                    {desk.hit && <div className={styles.smallStamp} style={{ backgroundImage: `url(${stampFrames})` }} />}
                  </div>
                </div>
                <div className={`${styles.pads} ${desk.scene === "in" ? styles.fadeIn : desk.scene === "out" ? styles.fadeOut : ""}`}>
                  <img src={buttons} alt="" style={{ opacity: ask ? 0 : 1 }} />
                  {!ask && (
                    <>
                      <button type="button" className={styles.leather} style={{ width: 400, height: 170, transform: DESK_BUTTONS.ok }} aria-label="승인" disabled={!ready} onClick={() => (taken ? setAsk(true) : decide(true))} />
                      <button type="button" className={styles.leather} style={{ width: 400, height: 170, transform: DESK_BUTTONS.no }} aria-label="거절" disabled={!ready} onClick={() => decide(false)} />
                      <button type="button" className={styles.leather} style={{ width: 400, height: 110, transform: DESK_BUTTONS.later }} aria-label="나중에" disabled={!ready} onClick={() => run({ action: "close" })} />
                    </>
                  )}
                  {ask && cur && (
                    <div role="alertdialog" aria-label="일정 바꾸기" className={styles.ask}>
                      <p>{DAYS[cur.day]}요일에는 이미</p>
                      <strong>{taken}</strong>
                      <p>일정이 있어요. 바꿀까요?</p>
                      <div>
                        <button type="button" autoFocus onClick={() => decide(true)}>바꾸기</button>
                        <button type="button" onClick={() => setAsk(false)}>그대로 두기</button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <Agenda items={items} week={pub.week} busy={busy} run={run} />
    </div>
  );
}

type Draft = Omit<Day, "time"> & { time: string };

// 쓰는 동안은 내가 쓴 글이 먼저. 잠깐 멈추거나 다른 데를 누르면 저장하고, 저장이 끝나면 서버 값으로 돌아감
function useDrafts(week: string, days: Day[]) {
  const qc = useQueryClient();
  const [edits, setEdits] = useState<Record<number, Draft>>({});
  const now = useRef(edits);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const focus = useRef<number | null>(null);
  const put = (next: Record<number, Draft>) => {
    now.current = next;
    setEdits(next);
  };
  useEffect(() => {
    Object.values(timers.current).forEach(clearTimeout);
    timers.current = {};
    put({});
  }, [week]);

  const save = useCallback(
    async (i: number, done: boolean) => {
      clearTimeout(timers.current[i]);
      const e = now.current[i];
      if (!e) return;
      let time = readTime(e.time, done);
      if (time === undefined) {
        if (!done) return;
        toast("시간은 19:00처럼 써주세요.", "error");
        time = days[i].time;
      }
      try {
        await meetCall({ action: "day", week, day: i, off: e.off, time, title: e.title, memo: e.memo });
        await qc.invalidateQueries({ queryKey: ["meet", "pub"] });
        if (now.current[i] === e && focus.current !== i) {
          const { [i]: _, ...restEdits } = now.current;
          put(restEdits);
        }
      } catch (err) {
        toast(meetErr(err), "error");
      }
    },
    [days, qc, week],
  );
  const change = (i: number, v: Partial<Draft>) => {
    focus.current = i;
    const d = days[i];
    put({ ...now.current, [i]: { ...(now.current[i] ?? { ...d, time: d.time ?? "" }), ...v } });
    clearTimeout(timers.current[i]);
    timers.current[i] = setTimeout(() => void save(i, false), 700);
  };
  const leave = (i: number) => {
    focus.current = null;
    void save(i, true);
  };
  const flush = useCallback(async () => {
    focus.current = null;
    await Promise.all(Object.keys(now.current).map((k) => save(Number(k), true)));
  }, [save]);
  // 쓰던 내용을 저장하지 않고 버림
  const drop = (i: number) => {
    clearTimeout(timers.current[i]);
    focus.current = null;
    const { [i]: _, ...restEdits } = now.current;
    put(restEdits);
  };
  return { edits, change, leave, flush, drop };
}

function DeskDay({ i, d, date, seal, order, onChange, onLeave, onClear }: { i: number; d: Draft; date: string; seal: boolean; order: number; onChange: (v: Partial<Draft>) => void; onLeave: () => void; onClear: () => void }) {
  const name = `${DAYS[i]}요일`;
  const one = (s: string) => s.replace(/\n/g, "");
  const fresh = order >= 0;
  const at = (s: number): CSSProperties | undefined => (fresh ? { animationDelay: `${s + order * 0.75}s` } : undefined);
  return (
    <div className={`${styles.day} ${styles.edit}`} style={{ transform: DESK_DAYS[i] }} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onLeave()}>
      <div className={styles.dHead}><b>{DAYS[i]}</b><span>{date}</span></div>
      {d.off ? (
        <div className={styles.dOff}>휴<br />방</div>
      ) : (
        <div className={`${styles.dBody} ${fresh ? styles.writeDay : ""}`} style={at(0.2)}>
          <input className={styles.dTime} aria-label={`${name} 시간`} placeholder="시간" inputMode="numeric" maxLength={5} value={d.time} onChange={(e) => onChange({ time: e.target.value })} />
          <textarea className={styles.dTitle} aria-label={`${name} 방송`} placeholder="방송 쓰기" maxLength={30} value={d.title} style={{ fontSize: d.title ? fitText(d.title, 194, 236, 53, 22) : 45 }} onChange={(e) => onChange({ title: one(e.target.value) })} />
          <textarea className={styles.dMemo} aria-label={`${name} 메모`} placeholder={d.title ? "한 줄 메모" : ""} maxLength={200} value={d.memo} onChange={(e) => onChange({ memo: one(e.target.value) })} />
        </div>
      )}
      {seal && !d.off && <img src={okInk} alt="승인된 안건" className={`${styles.dSeal} ${fresh ? styles.sealOn : ""}`} style={at(0.75)} />}
      <div className={styles.tools}>
        <button type="button" onClick={() => onChange({ off: !d.off })}>{d.off ? "방송하기" : "쉬는 날로"}</button>
        {(d.off || d.title || d.time || d.memo) && <button type="button" aria-label={`${name} 비우기`} onMouseDown={(e) => e.preventDefault()} onClick={onClear}>비우기</button>}
      </div>
    </div>
  );
}

// 올라온 안건 미리 보기 — 방송에 띄우기 전에 빼거나, 채팅에 나온 안건을 대신 적음
function Agenda({ items, week, busy, run }: { items: ListItem[]; week: string; busy: boolean; run: (p: Record<string, unknown>) => Promise<boolean> }) {
  const [day, setDay] = useState(4);
  const [title, setTitle] = useState("");
  const open = items.filter((x) => x.status === "open");
  const done = items.filter((x) => x.status !== "open");
  return (
    <Card className={styles.agenda}>
      <h2 className={styles.agendaTitle}>남은 안건 {open.length}개</h2>
      <p className="muted">찬성이 많은 순서로 나와요. 방송에 띄우기 곤란한 안건은 여기서 미리 빼주세요.</p>
      <form
        className={styles.addRow}
        onSubmit={async (e) => {
          e.preventDefault();
          if (title.trim() && (await run({ action: "propose", week, day, title }))) setTitle("");
        }}
      >
        <select className="select" aria-label="요일" value={day} onChange={(e) => setDay(Number(e.target.value))}>
          {DAYS.map((d, i) => <option key={d} value={i}>{d}요일</option>)}
        </select>
        <input className="input" aria-label="안건" placeholder="채팅에 나온 안건 대신 적기" maxLength={MAX_TITLE} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="submit" className="btn" disabled={busy || !title.trim()}>올리기</button>
      </form>
      {open.length > 0 && (
        <ul className={styles.rows}>
          {open.map((x) => (
            <li key={x.id}>
              <span className={styles.rowDay}>{DAYS[x.day]}</span>
              <b>{x.title}</b>
              <span className="muted">{x.nick ?? "익명의 네루"} · 찬성 {x.n}명</span>
              <button type="button" className="btn btn-ghost icon-btn" aria-label={`${x.title} 빼기`} title="빼기" disabled={busy} onClick={() => run({ action: "remove", id: x.id })}><X size={18} /></button>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <div className={styles.doneRow}>
          <p className="muted">처리한 안건: {done.map((x) => `${x.title}(${x.status === "ok" ? "승인" : "거절"})`).join(", ")}</p>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run({ action: "sweep", week })}>목록 비우기</button>
        </div>
      )}
    </Card>
  );
}
