// 못 움직일 때 아래쪽에 뜨는 알림판 — 이유, 남은 시간(숫자·줄어드는 막대).
import { useEffect, useRef, type CSSProperties } from "react";
import { HandHelping, Hammer, Hand, DoorClosed, FireExtinguisher, Link2, ShieldCheck, VenetianMask, Crosshair, type LucideIcon } from "lucide-react";
import styles from "./Wolf.module.css";

export type StuckIcon = "miss" | "hit" | "hook" | "trap" | "door" | "hammer" | "ext" | "charm" | "mask" | "help";
// tone: bad 당함(붉은색) · wait 내 행동의 대가나 준비(노란색) · good 도움 받는 중(초록)
// end: 끝나는 시각(performance.now 기준). null이면 시간을 모름
export type Stuck = { title: string; sub: string; icon: StuckIcon; tone: "bad" | "wait" | "good"; end: number | null; dur: number };

const ICON: Record<StuckIcon, LucideIcon | null> = { miss: Hand, hit: Crosshair, hook: Link2, trap: null, door: DoorClosed, hammer: Hammer, ext: FireExtinguisher, charm: ShieldCheck, mask: VenetianMask, help: HandHelping };

export function StuckCard({ s }: { s: Stuck }) {
  const num = useRef<HTMLElement>(null), bar = useRef<HTMLElement>(null);
  const Icon = ICON[s.icon];
  useEffect(() => {
    const { end, dur } = s;
    if (end === null) return;
    let raf = 0;
    const tick = () => {
      const left = Math.max(0, end - performance.now()) / 1000;
      // 짧은 건 0.1초 단위, 긴 건 초 단위
      const t = dur >= 4 ? String(Math.ceil(left)) : left.toFixed(1);
      if (num.current && num.current.textContent !== t) num.current.textContent = t;
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, left / dur)})`;
      if (left > 0) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [s]);
  return (
    <div className={styles.stuck} data-tone={s.tone} role="status">
      <span className={styles.stuckIcon}>
        {Icon ? (
          <Icon size={23} strokeWidth={2.2} aria-hidden="true" />
        ) : (
          // 덫 — 맞는 아이콘이 없어서 이빨 달린 덫을 선으로
          <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 15a9 9 0 0 1 18 0H3l3-3 3 3 3-3 3 3 3-3 3 3M5 19h14" />
          </svg>
        )}
      </span>
      <div className={styles.stuckText}>
        <strong>{s.title}</strong>
        <small>{s.sub}</small>
      </div>
      {s.end !== null && (
        <span className={styles.stuckTime} aria-hidden="true">
          <b ref={num} />초
        </span>
      )}
      {s.end !== null && (
        <span className={styles.stuckBar} aria-hidden="true">
          <i ref={bar} style={{ transform: "scaleX(1)" } as CSSProperties} />
        </span>
      )}
    </div>
  );
}
