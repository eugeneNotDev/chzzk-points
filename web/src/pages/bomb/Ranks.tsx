// 폭탄 돌리기 — 순위. 판이 끝나면 무대 왼쪽에 한 줄씩 밀려 들어오고, 대기실에선 지난 판 전체 순위로 보임.
import { useEffect, useRef, type CSSProperties } from "react";
import { useBomb, type Result } from "../../lib/bomb";
import { DEFAULT_LOOK, type Look } from "../../lib/wolf";
import { sheetOf } from "./art";
import { plain } from "./font";
import { NewAchievements } from "../wolf/Achieve";
import { BOMB_ACH } from "./goals";
import styles from "./Bomb.module.css";

type P = Result["players"][number];

// 허리까지 나온 내 캐릭터(옷장 모습 그대로, 숨 쉬듯 움직임)
export function Bust({ look, className = styles.bust }: { look: Look; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext("2d")!;
    let k = 0, last = "";
    const draw = () => {
      const sh = sheetOf(look), f = k++ % 6;
      if (!sh || last === `${f}`) return;
      last = `${f}`;
      g.clearRect(0, 0, 16, 23);
      g.drawImage(sh, (18 + f) * 16, 4, 16, 23, 0, 0, 16, 23);
    };
    draw();
    const id = setInterval(draw, 135);
    return () => clearInterval(id);
  }, [look]);
  return <canvas ref={ref} width={16} height={23} className={className} aria-hidden="true" />;
}

function Rank({ p, me, n }: { p: P; me: boolean; n: number }) {
  return (
    <li className={styles.rank} data-place={p.place} data-me={me || undefined} style={{ "--n": n } as CSSProperties}>
      {p.place === 1 && <i className={styles.shine} />}
      <b>{p.place}</b>
      <Bust look={p.look ?? DEFAULT_LOOK} />
      <span className={plain(p.name) ? styles.plain : undefined}>{p.name}</span>
      <em>
        {me && <i>나</i>}
        {p.reward ? `+${p.reward}P` : p.place === 1 ? "우승" : ""}
      </em>
    </li>
  );
}

export function ResultPanel() {
  const st = useBomb(), r = st.result!, top = r.players.slice(0, 3), mine = r.players.find((p) => p.id === st.myId);
  const list = mine && !top.includes(mine) ? [...top, mine] : top;
  return (
    <div className={styles.result}>
      <h3 className={styles.resultHead}>{r.practice ? "연습 판 순위" : "이번 판 순위"}</h3>
      <ol className={styles.ranks}>
        {list.map((p, i) => (
          <Rank key={p.id} p={p} me={p.id === st.myId} n={list.length - 1 - i} />
        ))}
      </ol>
      {st.fresh.length > 0 && (
        <div className={styles.fresh}>
          <NewAchievements ids={st.fresh} list={BOMB_ACH} />
        </div>
      )}
    </div>
  );
}

export function LastResult() {
  const st = useBomb(), r = st.result!, top = r.players.slice(0, 3), rest = r.players.slice(3);
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h3>{r.practice ? "지난 연습 판 순위" : "지난 판 순위"}</h3>
      </div>
      <div className={styles.last} data-few={!rest.length || undefined}>
        <ol className={styles.ranks}>
          {top.map((p) => (
            <Rank key={p.id} p={p} me={p.id === st.myId} n={0} />
          ))}
        </ol>
        {rest.length > 0 && (
          <ol className={`${styles.ranks} ${styles.rest}`} start={4}>
            {rest.map((p) => (
              <Rank key={p.id} p={p} me={p.id === st.myId} n={0} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
