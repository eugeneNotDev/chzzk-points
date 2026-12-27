// 입에 붙는 테이프. slap: 붙는 순간의 움직임, peeled: 떨어지는 중(유진이 맞혔을 때)
import type { ReactNode } from "react";
import styles from "./Taboo.module.css";

export function Tape({ children, big, red, slap, peeled }: { children: ReactNode; big?: boolean; red?: boolean; slap?: boolean; peeled?: boolean }) {
  const len = typeof children === "string" ? [...children].length : 0;
  return (
    <div className={`${styles.tape} ${big ? styles.tapeBig : ""} ${slap && !peeled ? styles.slap : ""} ${peeled ? styles.peeled : ""}`}>
      <div className={styles.paper} data-red={red || undefined} data-long={len > 3 || undefined}>{children}</div>
    </div>
  );
}
