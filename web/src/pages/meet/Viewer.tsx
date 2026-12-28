// 네루 화면 — 결재판 신청서에 안건을 써서 올리고, 다른 안건에 찬성 도장을 찍음.
// 넓으면 한 책상 위에 결재판과 안건판이 나란히(그림 한 장), 좁으면 결재판 아래에 안건판.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PageHead } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { toast } from "../../lib/dialog";
import { kstToday } from "../../lib/format";
import { addDays, DAYS, fitText, MAX_TITLE, meetCall, meetErr, shortDay, type ListItem, type Pub } from "../../lib/meet";
import { useMe } from "../../lib/queries";
import { readStorage, writeStorage } from "../../lib/storage";
import { FORM_BUTTON, FORM_PAPER, WIDE_BUTTON, WIDE_LIST, WIDE_PAPER } from "./geo";
import { useFit } from "./Console";
import formBg from "./form.webp";
import wideBg from "./form-wide.webp";
import ring from "./ring.webp";
import yes from "./yes.webp";
import okInk from "./ok.webp";
import noInk from "./no.webp";
import styles from "./Meet.module.css";

const ANON_KEY = "meet_anon";

export function Viewer({ pub, items }: { pub: Pub; items: ListItem[] }) {
  const qc = useQueryClient();
  const { channelName } = useAuth();
  const hidden = useMe().data?.isPublic === false; // 마이페이지에서 이름을 숨긴 네루는 늘 익명
  const { ref, scale: width } = useFit(1); // 자리 폭(px)
  const wide = width >= 780;
  const past = (i: number) => addDays(pub.week, i) < kstToday();
  const [title, setTitle] = useState("");
  const [day, setDay] = useState<number | null>(null);
  const [anonPick, setAnonPick] = useState(() => readStorage(ANON_KEY) === "1");
  const anon = hidden || anonPick;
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
    if (await call({ action: "propose", week: pub.week, day, title, anon }, "안건을 올렸어요.")) {
      setTitle("");
      setDay(null);
    }
  }

  const form = (
    <>
      <div className={styles.form} style={{ transform: wide ? WIDE_PAPER : FORM_PAPER }}>
        <div className={styles.fHead}><span>주간 방송 안건</span><span>{shortDay(pub.week)} ~ {shortDay(addDays(pub.week, 6))}</span></div>
        <label className={styles.fLabel} htmlFor="meet-title">하고 싶은 방송</label>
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
        <div className={styles.fFoot}>
          <label>
            <input
              type="checkbox"
              checked={anon}
              disabled={hidden}
              onChange={(e) => {
                setAnonPick(e.target.checked);
                writeStorage(ANON_KEY, e.target.checked ? "1" : "0");
              }}
            />
            익명으로
          </label>
          <b title="방송에 이 이름으로 나와요">{anon ? "익명의 네루" : channelName || "네루"}</b>
        </div>
      </div>
      <button type="button" className={styles.leather} style={{ width: 342, height: 62, borderRadius: 12, transform: wide ? WIDE_BUTTON : FORM_BUTTON }} aria-label="결재 올리기" disabled={busy} onClick={submit} />
    </>
  );

  const sorted = [...items.filter((x) => x.status === "open"), ...items.filter((x) => x.status !== "open")];
  const list = (
    <>
      <div className={styles.boardHead}>
        <span aria-live="polite">{pub.open ? "지금 방송에서 결재 중이에요" : "올라온 안건"}</span>
        <span>{items.length}개</span>
      </div>
      {items.length === 0 && <p className={styles.none}>아직 안건이 없어요.<br />첫 번째 안건을 올려주세요.</p>}
      <ul>
        {sorted.map((x) => (
          <Slip key={x.id} x={x} busy={busy} onDesk={pub.cur?.id === x.id} vote={() => call({ action: "vote", id: x.id })} remove={() => call({ action: "remove", id: x.id }, "안건을 지웠어요.")} />
        ))}
      </ul>
    </>
  );

  const w = Math.min(width, wide ? 1040 : 460);
  return (
    <div className="page">
      <PageHead title="스케줄 회의" desc="하고 싶은 방송을 안건으로 올리면 유진이 방송에서 승인하거나 거절해요." />
      <div ref={ref}>
        {wide ? (
          <div className={styles.neru} style={{ width: w, height: (w * 608) / 892 }}>
            <div className={styles.wideStage} style={{ transform: `scale(${w / 892})` }}>
              <img src={wideBg} alt="" />
              {form}
              <div className={styles.wideList} style={{ transform: WIDE_LIST }}>{list}</div>
            </div>
          </div>
        ) : (
          <div className={styles.neru} style={{ width: w || undefined }}>
            <div className={styles.formBox}>
              <div className={styles.formStage} style={{ transform: `scale(${w / 390})` }}>
                <img src={formBg} alt="" />
                {form}
              </div>
            </div>
            <div className={styles.board}>{list}</div>
          </div>
        )}
      </div>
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
          <span>{DAYS[x.day]}요일 · 찬성 {x.n}명{x.mine && closed ? " · 내 안건" : ""}</span>
        </span>
        {closed ? <img src={x.status === "ok" ? okInk : noInk} alt={x.status === "ok" ? "승인됨" : "거절됨"} /> : x.me ? <img className={styles.yes} src={yes} alt="찬성함" /> : <span className={styles.yesEmpty}>찬성</span>}
      </button>
      {x.mine && !closed && !onDesk && <button type="button" className={styles.slipDel} disabled={busy} onClick={remove}>지우기</button>}
    </li>
  );
}
