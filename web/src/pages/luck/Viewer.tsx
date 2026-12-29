// 네루 화면 — 신청 → 기다리기 → 카드 고르기 → 방송을 들으며 쪽지 보내기. 다른 네루의 물건은 안 보이게 차례가 아닐 땐 문이 닫혀 있음.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PageHead } from "../../components/ui";
import { toast } from "../../lib/dialog";
import { isNewYear, luckCall, luckErr, luckTitle, MAX_NOTE, type MyState, type Pub } from "../../lib/luck";
import { CREDITS, imgOf, ITEMS } from "./items";
import { useQueryClient } from "@tanstack/react-query";
import { Deck } from "./Deck";
import { Stage } from "./Stage";
import styles from "./Luck.module.css";

export function useCall() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const call = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      await luckCall(payload);
      return true;
    } catch (e) {
      toast(luckErr(e), "error");
      return false;
    } finally {
      await qc.invalidateQueries({ queryKey: ["luck"] });
      setBusy(false);
    }
  };
  return { busy, call };
}

export function Viewer({ pub, st }: { pub: Pub; st: MyState }) {
  const { busy, call } = useCall();
  // 신청 목록이 화면보다 한발 늦게 와도 차례가 헷갈리지 않게, 둘이 같은 차례를 가리킬 때만 내 차례로 봄
  const mine = st.mine?.status === "now" && st.turn === pub.turn;
  const picking = mine && pub.phase === "pick";
  useEffect(() => {
    if (!mine) return;
    const old = document.title;
    document.title = "내 차례예요! 운세";
    ITEMS.forEach((_, i) => void (new Image().src = imgOf(i)));
    return () => void (document.title = old);
  }, [mine]);

  return (
    <>
      <PageHead title="운세" desc="징표 세 개를 뽑으면 유진 알파가 방송에서 풀이해드려요." />
      {picking ? (
        <div className={styles.cabinet}><Deck key={pub.turn} busy={busy} onDone={(cards) => call({ action: "choose", cards })} /></div>
      ) : (
        <div className={styles.cabinet}>
          <Stage pub={pub} closed={!mine} />
          <div className={styles.side}>{mine ? <Letters st={st} busy={busy} call={call} /> : <Join pub={pub} st={st} busy={busy} call={call} />}</div>
        </div>
      )}
      <p className={styles.credit}>3D 모델: {CREDITS}</p>
    </>
  );
}

type Call = ReturnType<typeof useCall>["call"];

function Join({ pub, st, busy, call }: { pub: Pub; st: MyState; busy: boolean; call: Call }) {
  const s = st.mine?.status;
  const [head, desc] =
    s === "wait" ? [st.mine!.ahead ? `앞에 ${st.mine!.ahead}명 있어요` : "바로 다음 차례예요", "차례가 되면 카드 고르는 화면으로 바뀌어요.\n이 화면을 켜두고 방송을 봐주세요."]
    : s === "now" ? ["곧 시작해요", "잠시만 기다려 주세요."]
    : s === "done" ? ["오늘 운세를 봤어요", "하루에 한 번 볼 수 있어요.\n내일 아침 6시부터 다시 신청할 수 있어요."]
    : pub.taking ? [`${isNewYear() ? "올해" : "오늘의"} 운세,\n징표 세 개로 봐드려요`, `${st.waiting ? `지금 ${st.waiting}명이 기다리고 있어요.` : "아직 기다리는 네루가 없어요."}\n차례가 되면 카드 36장 중 3장을 골라요.\n카드마다 징표가 하나씩 숨어 있어요.`]
    : ["지금은 신청을 받지 않아요", "유진 알파가 방송에서 신청을 열면\n이 화면에서 바로 신청할 수 있어요."];
  return (
    <div className={styles.panel}>
      <b className={styles.nameplate}>{luckTitle()}</b>
      <div className={styles.join}>
        <p className={styles.joinHead}>{head}</p>
        <p className={styles.joinDesc}>{desc}</p>
        {s === "wait" && <button type="button" className={styles.paperBtn} disabled={busy} onClick={() => call({ action: "leave" })}>신청 취소</button>}
        {!s && pub.taking && <button type="button" className={styles.redBtn} disabled={busy} onClick={() => call({ action: "join" })}>운세 신청하기</button>}
      </div>
    </div>
  );
}

const QUICK = ["네", "아니요", "잘 모르겠어요", "비밀이에요"];
function Letters({ st, busy, call }: { st: MyState; busy: boolean; call: Call }) {
  const [text, setText] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const fresh = useRef<number | null>(null); // 화면을 열었을 때 이미 있던 쪽지는 안 떨어뜨림
  if (fresh.current === null) fresh.current = st.notes.at(-1)?.id ?? 0;
  const sealed = useRef<Set<number> | null>(null);
  if (!sealed.current) sealed.current = new Set(st.notes.filter((n) => n.seen).map((n) => n.id));
  const count = st.notes.length;
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [count]);
  const send = async (x: string) => {
    if (!x.trim() || busy) return false;
    return call({ action: "note", text: x });
  };
  return (
    <div className={styles.panel}>
      <b className={styles.nameplate}>유진 알파에게</b>
      <div ref={log} className={styles.log} aria-live="polite">
        <p className={styles.tip}>
          방송을 들으면서 <b>여기</b>로 답해주세요.{"\n"}웬만하면 대답은 <b>한 번에</b> 보내주세요.{"\n"}<b>도장</b>이 찍힌 쪽지는 방송에 나온 쪽지예요.
        </p>
        {st.notes.map((n) => (
          <p key={n.id} className={`${styles.letter} ${n.id > fresh.current! ? styles.drop : ""} ${n.seen ? styles.sealed : ""} ${n.seen && !sealed.current!.has(n.id) ? styles.press : ""}`}>
            {n.x}
            {n.seen && <span className="sr-only"> (방송에 나온 쪽지)</span>}
          </p>
        ))}
      </div>
      <div className={styles.quick}>
        {QUICK.map((q) => <button key={q} type="button" className={styles.paperBtn} disabled={busy} onClick={() => send(q)}>{q}</button>)}
      </div>
      <form
        className={styles.write}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await send(text)) setText("");
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_NOTE} placeholder="쪽지 쓰기" aria-label="유진 알파에게 보낼 쪽지" autoComplete="off" />
        <button type="submit" className={styles.redBtn} disabled={busy}>보내기</button>
      </form>
    </div>
  );
}
