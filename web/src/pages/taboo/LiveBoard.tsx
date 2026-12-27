// OBS 방송 화면(taboo.html?live=1) — 투명 배경에 왼쪽 위 숫자판만. 1920×1080 기준.
// 누구나 읽는 공개 상태만 쓰므로 로그인·열쇠가 필요 없고, 금지어는 판이 끝나기 전엔 이 화면에 오지도 않음.
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { clock, ms, secondsLeft, useDeadlineTick, useFlash, useNow, usePub } from "../../lib/taboo";
import styles from "./LiveBoard.module.css";

const SHOW_RESULT_MS = 60_000;

export function LiveBoard() {
  const qc = useQueryClient();
  const pub = usePub(true).data;
  const now = useNow();
  useDeadlineTick(pub, now, useCallback(() => qc.invalidateQueries({ queryKey: ["taboo", "pub"] }), [qc]));
  const hit = useFlash(pub?.last_catch_at, 3000);
  useEffect(() => {
    if (hit) beep();
  }, [hit]);
  useLayoutEffect(() => {
    document.documentElement.classList.add(styles.root);
    return () => document.documentElement.classList.remove(styles.root);
  }, []);

  if (!pub) return null;
  const ended = pub.status === "end";
  // 마지막 적발로 끝난 판도 "삐이이익"을 먼저 보여준 뒤 공개
  if (ended && (!pub.word || now - ms(pub.ended_at) > SHOW_RESULT_MS)) return null;
  const word = hit ? "삐이이익" : ended ? pub.word! : "금지어?";
  const left = secondsLeft(pub, now);
  const digits = String(pub.status === "vote" ? Math.min(99, left) : pub.catches).padStart(2, "0");
  const label = pub.status === "vote" ? "투표 중" : pub.status === "ready" ? "곧 시작" : ended && !hit ? (pub.winner === "neru" ? "네루 승리" : "유진 승리") : "적발";
  const sub = pub.status === "play" ? (pub.paused_left !== null ? "일시정지" : ms(pub.lock_until) > now ? "정답 도전" : clock(left)) : ended ? `적발 ${pub.catches}번` : "팬보드";
  return createPortal(
    <div className={styles.board}>
      <div className={styles.row}>
        {[...word].filter((c) => c.trim()).map((ch, i) => <Flap key={i} ch={ch} tone={hit ? "red" : ended ? "ivory" : "base"} delay={i * 70} />)}
      </div>
      <div className={styles.row}>
        {[...digits].map((ch, i) => <Flap key={i} ch={ch} tone={i === 0 && ch === "0" ? "dim" : "base"} delay={pub.status === "vote" ? 0 : 260 + i * 70} />)}
        <p className={styles.side}><b>{label}</b><span data-num={/^\d/.test(sub) || undefined}>{sub}</span></p>
      </div>
    </div>,
    document.body,
  );
}

type Face = { ch: string; tone: "base" | "dim" | "red" | "ivory" };

// 숫자판 한 칸. 글자가 바뀌면 위 판이 넘어가며 새 글자가 내려옴.
// 방송 PC에서 애니메이션을 꺼 둬도 시청자에겐 보여야 해서 CSS가 아니라 animate()로 움직임
function Flap({ ch, tone, delay }: Face & { delay: number }) {
  const last = useRef<Face>({ ch, tone });
  const old = useRef<Face>({ ch, tone });
  if (last.current.ch !== ch || last.current.tone !== tone) {
    old.current = last.current;
    last.current = { ch, tone };
  }
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const a = top.current?.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(-90deg)" }], { duration: 150, delay, easing: "ease-in", fill: "both" });
    const b = bottom.current?.animate(
      [{ transform: "rotateX(90deg)" }, { transform: "rotateX(0)", offset: 0.7 }, { transform: "rotateX(14deg)", offset: 0.84 }, { transform: "rotateX(0)" }],
      { duration: 300, delay: delay + 150, easing: "ease-out", fill: "both" },
    );
    return () => {
      a?.cancel();
      b?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ch, tone]);
  const o = old.current;
  return (
    <div className={styles.flap}>
      <div className={styles.top} data-tone={tone}><Glyph ch={ch} /></div>
      <div className={styles.bottom} data-tone={o.tone}><Glyph ch={o.ch} /></div>
      <div ref={top} className={`${styles.top} ${styles.fold}`} data-tone={o.tone}><Glyph ch={o.ch} /></div>
      <div ref={bottom} className={`${styles.bottom} ${styles.land}`} data-tone={tone}><Glyph ch={ch} /></div>
    </div>
  );
}
const Glyph = ({ ch }: { ch: string }) => <span data-num={/\d/.test(ch) || undefined}>{ch}</span>;

// "삐—" 1kHz 소리. OBS 브라우저 소스는 바로 재생되고, 일반 브라우저에선 화면을 한 번 눌러야 들림
let audio: AudioContext | null = null;
function beep() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 1000;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.01);
    gain.gain.setValueAtTime(0.12, t + 0.75);
    gain.gain.linearRampToValueAtTime(0, t + 0.8);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.82);
  } catch {
    /* 소리를 못 내도 화면은 그대로 */
  }
}
