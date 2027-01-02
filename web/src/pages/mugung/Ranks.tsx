// 무궁화 꽃이 피었습니다 — 순위. 판이 끝나면 무대 왼쪽에, 대기실에선 지난 판 전체 순위로 보임.
import { useMugung, type Result } from "../../lib/mugung";
import { DEFAULT_LOOK } from "../../lib/wolf";
import { Bust } from "../bomb/Ranks";
import { NewAchievements } from "../wolf/Achieve";
import { MUGUNG_ACH } from "./goals";
import styles from "./Mugung.module.css";

type P = Result["players"][number];

function Row({ p, me, i, why }: { p: P; me: boolean; i: number; why: Result["why"] }) {
  const how = p.pass ? (p.sec && !(why === "strike" && p.left > 0) ? `${p.sec}초에 통과` : "오발 덕에 통과") : why === "time" && p.left > 0 ? `${p.left.toFixed(1)}m 남음` : `${p.left.toFixed(1)}m 앞에서 탈락`;
  return (
    <li className={styles.row} data-pass={p.pass || undefined} data-place={p.pass ? p.place : undefined} data-me={me || undefined} style={{ animationDelay: `${0.5 + i * 0.09}s` }}>
      <b className="num">{p.place}</b>
      <Bust look={p.look ?? DEFAULT_LOOK} className={styles.bust} />
      <span className={styles.who}>
        <strong>
          {p.name}
          {me && <i>나</i>}
        </strong>
        <small>{how}</small>
      </span>
      {!!p.reward && <em className="num">+{p.reward}P</em>}
    </li>
  );
}

const headline = (r: Result) => {
  const n = r.players.filter((p) => p.pass).length;
  if (r.why === "strike") return ["네루 승리", "유진이 안 움직인 네루를 3번 맞혔어요"];
  return n ? [`${n}명 통과`, `${r.players.length}명 가운데 ${n}명이 결승선을 넘었어요`] : ["유진 승리", "결승선을 넘은 네루가 없어요"];
};

export function ResultPanel() {
  const st = useMugung(), r = st.result!, mine = r.players.find((p) => p.id === st.myId), top = r.players.slice(0, 5), list = mine && !top.includes(mine) ? [...r.players.slice(0, 4), mine] : top;
  const [a, b] = headline(r);
  return (
    <div className={styles.result}>
      <h3>{a}</h3>
      <p>{r.practice ? `연습 판 · ${b}` : b}</p>
      <ol>
        {list.map((p, i) => (
          <Row key={p.id} p={p} me={p.id === st.myId} i={i} why={r.why} />
        ))}
      </ol>
      {st.fresh.length > 0 && <NewAchievements ids={st.fresh} list={MUGUNG_ACH} />}
    </div>
  );
}

export function LastResult() {
  const st = useMugung(), r = st.result!;
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h3>{r.practice ? "지난 연습 판" : "지난 판"}</h3>
        <p>{headline(r).join(" · ")}</p>
      </div>
      <ol className={styles.last}>
        {r.players.map((p) => (
          <Row key={p.id} p={p} me={p.id === st.myId} i={0} why={r.why} />
        ))}
      </ol>
    </section>
  );
}
