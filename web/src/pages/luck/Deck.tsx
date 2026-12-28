// 카드 36장 펼쳐 놓고 3장 고르기. 폭에 따라 12·9·6장씩 놓고, 고른 카드는 위쪽 자리로 올라감.
// 어느 자리에 무슨 물건이 있는지는 서버만 알고, 방송에서 칸이 열릴 때 처음 보임.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { luckCall } from "../../lib/luck";
import card from "./card.webp";
import styles from "./Luck.module.css";

const N = 36;
export function Deck({ busy, onDone }: { busy: boolean; onDone: (cards: number[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  const [dealt, setDealt] = useState(0); // 0 뭉치 → 1 펼치는 중 → 2 다 펼침
  useLayoutEffect(() => {
    const fit = () => setW(box.current!.clientWidth);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const a = setTimeout(() => setDealt(1), 60);
    const b = setTimeout(() => setDealt(2), 1400);
    return () => (clearTimeout(a), clearTimeout(b));
  }, []);
  const change = (next: number[]) => {
    setPicks(next);
    void luckCall({ action: "picking", n: next.length }).catch(() => undefined); // 방송에 보일 숫자라 실패해도 고르기는 계속
  };

  const C = W >= 820 ? 12 : W >= 520 ? 9 : 6;
  const sw = Math.min(96, W * 0.23);
  const sh = sw * 1.59;
  const cw = Math.min(84, (W - 8) / (C * 0.84 + 0.16));
  const ch = cw * 1.59;
  const stepX = (Math.min(W - 8, cw * C * 1.02) - cw) / (C - 1);
  const stepY = ch * (C === 12 ? 0.8 : C === 9 ? 0.74 : 0.7);
  const x0 = (W - stepX * (C - 1) - cw) / 2;
  const top = sh + 26;
  const bow = C === 12 ? 26 : C === 9 ? 14 : 6;
  const slotX = (i: number) => W / 2 + (i - 1) * (sw + 16) - sw / 2;
  const place = (i: number) => {
    const k = picks.indexOf(i);
    if (!dealt) return `translate(${W / 2 - cw / 2}px,${top}px)`;
    if (k >= 0) return `translate(${slotX(k) + (sw - cw) / 2}px,${2 + (sh - ch) / 2}px) scale(${sw / cw})`;
    const c = i % C;
    const u = c - (C - 1) / 2;
    return `translate(${x0 + c * stepX}px,${top + Math.floor(i / C) * stepY + bow * (u / (C / 2)) ** 2}px) rotate(${u * (C === 12 ? 1.5 : 1)}deg)`;
  };
  return (
    <div className={`${styles.panel} ${styles.deck}`}>
      <b className={styles.nameplate}>세 장을 골라주세요</b>
      <div ref={box} className={styles.table} style={{ height: top + (N / C - 1) * stepY + ch + bow + 8 }}>
        {W > 0 && [0, 1, 2].map((i) => <div key={i} className={styles.spot} style={{ width: sw, height: sh, transform: `translate(${slotX(i)}px,2px)` }}>{["첫", "두", "세"][i]} 번째</div>)}
        {W > 0 && Array.from({ length: N }, (_, i) => {
          const k = picks.indexOf(i);
          return (
            <button
              key={i}
              type="button"
              className={`${styles.card} ${k >= 0 ? styles.picked : ""}`}
              style={{ width: cw, height: ch, zIndex: k >= 0 ? 50 : i, transform: place(i), transitionDelay: dealt === 1 && k < 0 ? `${i * 0.018}s` : "0s", backgroundImage: `url(${card})` }}
              aria-label={k >= 0 ? `${k + 1}번째로 고른 카드, 누르면 다시 놓기` : `${i + 1}번 카드`}
              aria-pressed={k >= 0}
              disabled={busy || (k < 0 && picks.length === 3)}
              onClick={() => change(k >= 0 ? picks.filter((x) => x !== i) : [...picks, i])}
            />
          );
        })}
      </div>
      <div className={styles.deckBar}>
        <span>{picks.length < 3 ? `${3 - picks.length}장 더 골라주세요` : "고른 카드를 누르면 다시 놓을 수 있어요"}</span>
        <button type="button" className={styles.redBtn} disabled={busy || picks.length < 3} onClick={() => onDone(picks)}>이대로 정하기</button>
      </div>
    </div>
  );
}
