// OBS 방송 화면(meet.html?live=1, 1920×1080 전체화면) — 평소엔 주간 스케줄표, 유진이 안건 보기를 누르면 큰 책상 장면으로 넘어감.
// 누구나 읽는 공개 상태만 쓰므로 로그인·열쇠가 필요 없음.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { addDays, DAYS, fitText, shortDay, useDesk, useMeetDays, useMeetPub, type Day } from "../../lib/meet";
import { LIVE_DAYS } from "./geo";
import { okInk, Papers } from "./Paper";
import weekBg from "./live-week.webp";
import base from "./live-base.webp";
import sheet from "./live-sheet.webp";
import clip from "./live-clip.webp";
import rest from "./live-rest.webp";
import holdImg from "./live-hold.webp";
import stampFrames from "./live-stamp.webp";
import thud from "./stamp.mp3";
import styles from "./Meet.module.css";

export function Live() {
  const pub = useMeetPub(true).data;
  const { days } = useMeetDays(pub);
  const sound = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    sound.current = new Audio(thud);
    sound.current.preload = "auto";
  }, []);
  const hit = useCallback(() => {
    const a = sound.current;
    if (!a) return;
    a.currentTime = 0;
    a.play().catch(() => undefined); // 일반 브라우저에선 화면을 한 번 눌러야 들림(OBS는 바로 남)
  }, []);
  const desk = useDesk(pub, { hold: 1250, onHit: hit });
  // OBS(1920×1080)에선 1배. 일반 브라우저로 열어도 창에 맞게 줄어듦
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(innerWidth / 1920, innerHeight / 1080));
    fit();
    addEventListener("resize", fit);
    document.documentElement.classList.add(styles.liveRoot);
    return () => {
      removeEventListener("resize", fit);
      document.documentElement.classList.remove(styles.liveRoot);
    };
  }, []);

  if (!pub || !days) return null;
  const { scene } = desk;
  const cine = scene !== "week";
  return createPortal(
    <div className={`${styles.live} ${styles.motion}`} style={{ transform: `scale(${scale})` }}>
      {(scene === "week" || scene === "in") && (
        <div className={`${styles.full} ${scene === "in" ? styles.weekOut : desk.sealed.length ? styles.weekIn : ""}`}>
          <img src={weekBg} alt="" className={styles.full} />
          {days.map((d, i) => <LiveDay key={i} i={i} d={d} date={shortDay(addDays(pub.week, i))} seal={pub.seals.includes(i)} order={desk.sealed.indexOf(i)} />)}
        </div>
      )}
      {/* 큰 장면 그림은 늘 깔아 둬서 넘어갈 때 비는 순간이 없게 함 */}
      <div className={`${styles.full} ${!cine ? styles.away : scene === "in" ? styles.cineIn : scene === "out" ? styles.cineOut : ""}`}>
        <div className={`${styles.full} ${desk.hit ? styles.quake : ""}`}>
          <img src={base} alt="" className={styles.full} />
          <img src={sheet} alt="" className={styles.full} />
          <Papers desk={desk} week={pub.week} big />
          <img src={clip} alt="" className={styles.full} />
          <img src={rest} alt="" className={`${styles.full} ${desk.hit ? styles.restHide : ""}`} />
          <img src={holdImg} alt="" className={`${styles.full} ${styles.hold} ${desk.hit ? styles.holdOn : ""}`} />
          <div className={`${styles.bigStamp} ${desk.hit ? styles.bigStampOn : ""}`} style={{ backgroundImage: `url(${stampFrames})` }} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function LiveDay({ i, d, date, seal, order }: { i: number; d: Day; date: string; seal: boolean; order: number }) {
  const at = (s: number): CSSProperties => ({ animationDelay: `${s + Math.max(0, order) * 0.75}s` });
  const fresh = order >= 0;
  return (
    <div className={styles.day} style={{ transform: LIVE_DAYS[i] }}>
      <div className={styles.dHead}><b>{DAYS[i]}</b><span>{date}</span></div>
      {d.off ? (
        <div className={styles.dOff}>휴<br />방</div>
      ) : (
        d.title && (
          <div className={`${styles.dBody} ${fresh ? styles.writeDay : ""}`} style={fresh ? at(0.5) : undefined}>
            <div className={styles.dTime}>{d.time ?? "시간 미정"}</div>
            <div className={styles.dTitle} style={{ fontSize: fitText(d.title, 194, 236, 53, 22) }}>{d.title}</div>
            <div className={styles.dMemo}>{d.memo}</div>
          </div>
        )
      )}
      {seal && !d.off && <img src={okInk} alt="승인된 안건" className={`${styles.dSeal} ${fresh ? styles.sealOn : ""}`} style={fresh ? at(1.05) : undefined} />}
    </div>
  );
}
