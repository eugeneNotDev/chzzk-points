// 네루 화면 — 결재판 신청서에 안건을 써서 올리고, 다른 안건에 찬성 도장을 찍음.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PageHead } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { toast } from "../../lib/dialog";
import { kstToday } from "../../lib/format";
import { addDays, DAYS, fitText, MAX_TITLE, meetCall, meetErr, shortDay, type ListItem, type Pub } from "../../lib/meet";
import { FORM_BUTTON, FORM_PAPER } from "./geo";
import { useFit } from "./Console";
import formBg from "./form.webp";
import ring from "./ring.webp";
import yes from "./yes.webp";
import okInk from "./ok.webp";
import noInk from "./no.webp";
import styles from "./Meet.module.css";

export function Viewer({ pub, items }: { pub: Pub; items: ListItem[] }) {
  const qc = useQueryClient();
  const { channelName } = useAuth();
  const { ref, scale } = useFit(390);
  const past = (i: number) => addDays(pub.week, i) < kstToday();
  const [title, setTitle] = useState("");
  const [day, setDay] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(payload: Record<string, unknown>, okText?: string) {
    setBusy(true);
    try {
      await meetCall(payload);
      if (okText) toast(okText);
      return true;
    } catch (e) {
      toast(meetErr(e), "error");
      return false;
    } finally {
      await qc.invalidateQueries({ queryKey: ["meet"] });
      setBusy(false);
    }
  }
  async function submit() {
    if (!title.trim()) return toast("하고 싶은 방송을 먼저 써주세요.", "error");
    if (day === null || past(day)) return toast("하고 싶은 요일을 골라주세요.", "error");
    if (await call({ action: "propose", week: pub.week, day, title }, "안건을 올렸어요.")) {
      setTitle("");
      setDay(null);
    }
  }
  const open = items.filter((x) => x.status === "open");
  const done = items.filter((x) => x.status !== "open");

  return (
    <div className="page">
      <PageHead title="스케줄 회의" desc="하고 싶은 방송을 안건으로 올리면 유진이 방송에서 승인하거나 거절해요." />
      <div className={styles.neruWrap}><div className={styles.neru}>
        <div ref={ref} className={styles.formBox}>
          <div className={styles.formStage} style={{ transform: `scale(${scale})` }}>
            <img src={formBg} alt="" />
            <div className={styles.form} style={{ transform: FORM_PAPER }}>
              <div className={styles.fHead}><span>주간 방송 안건</span><span>{shortDay(pub.week)} ~ {shortDay(addDays(pub.week, 6))}</span></div>
              <label htmlFor="meet-title">하고 싶은 방송</label>
              <textarea
                id="meet-title"
                maxLength={MAX_TITLE}
                placeholder="여기에 쓰세요"
                value={title}
                style={{ fontSize: title ? fitText(title, 286, 118, 50, 24) : 48 }}
                onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <span className={styles.fDayLabel} id="meet-day">하고 싶은 요일</span>
              <div className={styles.fDays} role="group" aria-labelledby="meet-day">
                {DAYS.map((d, i) => (
                  <button key={d} type="button" aria-label={`${d}요일`} aria-pressed={day === i} disabled={past(i)} onClick={() => setDay(i)}>
                    {day === i && <img src={ring} alt="" />}
                    <span>{d}</span>
                  </button>
                ))}
              </div>
              <div className={styles.fFoot}><span>방송에 이름이 나와요</span><b>{channelName || "네루"}</b></div>
            </div>
            <button type="button" className={styles.leather} style={{ width: 342, height: 62, borderRadius: 12, transform: FORM_BUTTON }} aria-label="결재 올리기" disabled={busy} onClick={submit} />
          </div>
        </div>

        <div className={styles.board}>
          <div className={styles.boardHead}>
            <span aria-live="polite">{pub.open ? "지금 방송에서 결재 중이에요" : "올라온 안건"}</span>
            <span>{open.length}개</span>
          </div>
          {items.length === 0 && <p className={styles.none}>아직 안건이 없어요.<br />첫 번째 안건을 올려주세요.</p>}
          <ul>
            {[...open, ...done].map((x) => (
              <Slip key={x.id} x={x} busy={busy} onDesk={pub.cur?.id === x.id} vote={() => call({ action: "vote", id: x.id })} remove={() => call({ action: "remove", id: x.id }, "안건을 지웠어요.")} />
            ))}
          </ul>
        </div>
      </div></div>
    </div>
  );
}

function Slip({ x, busy, onDesk, vote, remove }: { x: ListItem; busy: boolean; onDesk: boolean; vote: () => void; remove: () => void }) {
  const closed = x.status !== "open";
  return (
    <li className={`${styles.slip} ${closed ? styles.slipDone : ""}`}>
      <button type="button" className={styles.slipBtn} disabled={busy || closed} aria-pressed={x.me} aria-label={`${x.title} 찬성`} onClick={vote}>
        <span className={styles.slipText}>
          <b>{x.title}</b>
          <span>{DAYS[x.day]}요일 · 찬성 {x.n}명{x.mine ? " · 내 안건" : ""}</span>
        </span>
        {closed ? <img src={x.status === "ok" ? okInk : noInk} alt={x.status === "ok" ? "승인됨" : "거절됨"} /> : x.me ? <img className={styles.yes} src={yes} alt="찬성함" /> : <span className={styles.yesEmpty}>찬성</span>}
      </button>
      {x.mine && !closed && !onDesk && <button type="button" className={styles.slipDel} disabled={busy} onClick={remove}>지우기</button>}
    </li>
  );
}
