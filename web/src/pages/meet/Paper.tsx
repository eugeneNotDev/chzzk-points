// 결재판 종이에 적히는 안건 한 장(큰 장면·작은 결재판 공용)과 도장 자국
import type { CSSProperties } from "react";
import { DAYS, fitText, longDay, type Desk, type Item } from "../../lib/meet";
import { DESK_PAPER, LIVE_PAPER } from "./geo";
import okInk from "./ok.webp";
import noInk from "./no.webp";
import styles from "./Meet.module.css";

export { okInk };

function Paper({ item, week, big, cls, stamp, pressing }: { item: Item; week: string; big: boolean; cls?: string; stamp?: Desk["stamp"]; pressing?: boolean }) {
  const style: CSSProperties = { transform: big ? LIVE_PAPER : DESK_PAPER };
  return (
    <div className={`${big ? styles.bigPaper : styles.smallPaper} ${cls ?? ""}`} style={style}>
      <div className={styles.pHead}>
        <span>{big ? "주간 방송 안건" : "네루가 올린 안건"}</span>
        <span>{big ? longDay(week, item.day) : `${DAYS[item.day]}요일`}</span>
      </div>
      <div className={styles.pTitle} style={{ fontSize: big ? fitText(item.title, 585, 660, 156, 40) : fitText(item.title, 370, 215, 66, 24) }}>{item.title}</div>
      <div className={styles.pFoot}>
        올린 사람 <b>{item.nick ?? "이름 숨긴 네루"}</b>
        <br />
        찬성 <b>{item.n}명</b>
      </div>
      {stamp && <img src={stamp === "ok" ? okInk : noInk} alt={stamp === "ok" ? "승인" : "거절"} className={`${styles.ink} ${pressing ? styles.inkOn : ""}`} />}
    </div>
  );
}

// 다음 안건으로 넘어갈 땐 종이는 그대로 두고 앞 내용이 지워지며 새 내용이 뒤따라 써짐
export function Papers({ desk, week, big }: { desk: Desk; week: string; big: boolean }) {
  if (!desk.item) return null;
  return (
    <>
      {desk.next && <Paper key={desk.next.id} item={desk.next} week={week} big={big} cls={styles.writeIn} />}
      <Paper key={`c${desk.item.id}`} item={desk.item} week={week} big={big} cls={desk.next ? styles.wipeOut : ""} stamp={desk.stamp} pressing={desk.hit} />
    </>
  );
}
