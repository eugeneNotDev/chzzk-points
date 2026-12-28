// 장식장 — 방송 화면(full: 간판과 아래 쪽지 칸까지)과 네루 화면(위쪽 세 칸만)이 같이 씀.
// 배경·문·물건은 렌더링한 그림이고, 문이 오르내리고 물건이 흔들리는 건 매 프레임 직접 계산.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Pub } from "../../lib/luck";
import { luckTitle } from "../../lib/luck";
import { NICHES, SIGN } from "./geo";
import { imgOf, ITEMS } from "./items";
import room from "./room.webp";
import door from "./door.webp";
import open1 from "./open.mp3";
import open2 from "./open2.mp3";
import open3 from "./open3.mp3";
import shut from "./shut.mp3";
import styles from "./Luck.module.css";

const NTH = ["첫 번째", "두 번째", "세 번째"];
const NOTE_AFTER = 2100; // 칸을 연 뒤 뜻 쪽지가 떨어지기까지(ms)
const LONG_AGO = -1e6;
const SOUNDS = [open1, open2, open3, shut]; // 문마다 종 음이 올라가고, 마지막은 닫히는 소리
const VOLUME = 0.64; // 스케줄 회의 도장 소리와 같은 크기
const BELL = 1.74; // 문이 열리기 시작해 종이 울리기까지(초). 빛도 여기에 맞춤

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
// 문 높이(0 닫힘 ~ 1 열림). t: 바뀐 뒤 지난 초
function lift(open: boolean, t: number) {
  if (!open) {
    const x = t / 0.42;
    if (x < 1) return 1 - x * x;
    return 0.018 * Math.abs(Math.sin((t - 0.42) * 17)) * Math.exp(-(t - 0.42) * 9);
  }
  return t < 0.16 ? -0.006 * Math.sin((t / 0.16) * Math.PI) : ease(clamp((t - 0.16) / 1.3));
}

export function Stage({ pub, full = false, closed = false }: { pub: Pub; full?: boolean; closed?: boolean }) {
  const items = closed ? NONE : pub.items;
  const n = items.length;
  const box = useRef<HTMLDivElement>(null);
  const cam = useRef<HTMLDivElement>(null);
  const niches = useRef<(HTMLDivElement | null)[]>([]);
  const plates = useRef<(HTMLDivElement | null)[]>([]);
  const doors = useRef<{ o: boolean; t: number }[] | null>(null);
  const wake = useRef(0);
  const sounds = useRef<HTMLAudioElement[]>([]);
  // 문이 닫히는 동안 물건이 먼저 바뀌어 보이지 않게, 칸이 새로 열릴 때만 바꿈
  const [vis, setVis] = useState<(number | null)[]>([null, null, null]);
  if (items.some((v, i) => vis[i] !== v)) setVis(vis.map((v, i) => items[i] ?? v));

  useLayoutEffect(() => {
    const now = performance.now();
    if (!doors.current) doors.current = NICHES.map((_, i) => ({ o: i < n, t: LONG_AGO }));
    let moved = -1;
    for (const [i, d] of doors.current.entries()) {
      if (d.o === i < n) continue;
      Object.assign(d, { o: i < n, t: now });
      moved = i < n ? i : 3;
    }
    wake.current = now;
    // 세 문이 같이 닫혀도 한 번만 남
    const a = sounds.current[moved];
    if (a) {
      a.currentTime = 0;
      a.play().catch(() => {});
    }
  }, [n]);

  // 문 소리는 방송 화면에서만(네루 화면에서도 나면 두 번 들림)
  useEffect(() => {
    if (!full) return;
    sounds.current = SOUNDS.map((src) => Object.assign(new Audio(src), { preload: "auto", volume: VOLUME }));
    return () => {
      sounds.current = [];
    };
  }, [full]);

  useEffect(() => {
    let raf = 0;
    let last = "";
    const parts = niches.current.map((e) => {
      const q = (c: string) => e!.querySelector<HTMLElement>(`.${c}`)!;
      return { ob: q(styles.ob), dk: q(styles.dark), sp: q(styles.spill), dr: q(styles.door), gl: q(styles.glow) };
    });
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches && !full;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const T = performance.now();
      const w = box.current?.clientWidth ?? 0;
      // 네루 화면은 움직임이 끝나면 쉼(폰 배터리). 폭이 바뀌면 다시 그림
      if (!full && T - wake.current > 9000 && last === String(w)) return;
      last = String(w);
      let zoom = 0;
      doors.current!.forEach((d, i) => {
        const e = parts[i];
        const t = still ? 1e3 : (T - d.t) / 1e3;
        const y = lift(d.o, t);
        const on = d.o ? clamp((t - 0.75) / 0.5) : clamp(1 - t / 0.4);
        const flash = d.o ? Math.exp(-(((t - BELL) / 0.34) ** 2)) : 0;
        e.dr.style.transform = `translateY(${10 - y * 670}px)`;
        e.dr.style.visibility = y > 0.999 ? "hidden" : "";
        e.dk.style.opacity = String(0.62 * (1 - on));
        e.gl.style.opacity = String(0.1 * on + 0.42 * flash);
        e.sp.style.opacity = String(y > 0 && y < 1 ? 0.85 * Math.min(1, y * 9) * (1 - on) : 0);
        const k = t - 0.3;
        const sway = still || e.ob.dataset.hang !== "1" ? 0 : 0.35 * Math.sin(T / 1700 + i) + (d.o && k > 0 ? 5 * Math.exp(-0.75 * k) * Math.sin(k * 3.3) : 0);
        e.ob.style.transform = sway ? `rotate(${sway}deg)` : "";
        const ink = d.o ? clamp((t - BELL + 0.06) / 0.4) : clamp(1 - t / 0.3);
        const [nth, name] = plates.current[i]!.children as unknown as HTMLElement[];
        name.style.opacity = String(ink);
        nth.style.transform = `translateY(${17 * (1 - ink)}px) scale(${1 + 0.35 * (1 - ink)})`;
        if (d.o) {
          const z = clamp(t / 0.9) * (1 - clamp((t - 1.9) / 1.1));
          zoom = Math.max(zoom, z * z * (3 - 2 * z));
        }
      });
      const k0 = w / (full ? 1920 : 1478);
      const k = full ? k0 * (1 + 0.028 * zoom) : k0;
      cam.current!.style.transform = `translate(${1915 * (k0 - k)}px,${380 * (k0 - k)}px) scale(${k})`;
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [full]);

  return (
    <div ref={box} className={`${styles.stage} ${full ? styles.stageFull : ""}`}>
      <div ref={cam} className={styles.cam} style={{ backgroundImage: `url(${room})` }}>
        {NICHES.map((g, i) => {
          const at = { left: g.left, top: g.top, width: g.width, height: g.height };
          const it = vis[i];
          return (
            <div key={i} ref={(e) => void (niches.current[i] = e)} className={styles.niche} style={{ clipPath: g.clip }}>
              <i className={styles.glow} style={{ left: g.cx - 330 }} />
              <div className={styles.ob} data-hang={it !== null && ITEMS[it].hang ? "1" : "0"} style={at}>
                {it !== null && <img src={imgOf(it)} alt="" className={styles.shade} />}
                {it !== null && <img src={imgOf(it)} alt={i < n ? ITEMS[it].name : ""} />}
              </div>
              <i className={styles.dark} />
              <i className={styles.spill} />
              <img src={door} alt="" className={styles.door} style={at} />
              <svg viewBox="0 0 1920 1080"><path d={g.path} fill="none" stroke="#000" strokeWidth="46" opacity=".62" /></svg>
            </div>
          );
        })}
        {NICHES.map((g, i) => (
          <div key={i} ref={(e) => void (plates.current[i] = e)} className={styles.plate} style={{ transform: g.plate }}>
            <i>{NTH[i]}</i>
            <b>{vis[i] !== null ? ITEMS[vis[i]!].name : ""}</b>
          </div>
        ))}
        {full && (
          <>
            <div className={styles.signText} style={{ transform: SIGN }}>
              <i>{luckTitle()}</i>
              <SignName text={pub.nick ? `${pub.nick} 님` : "유진 알파"} />
            </div>
          </>
        )}
        <Slot pub={pub} vis={vis} n={n} keysOnly={!full} />
      </div>
    </div>
  );
}
const NONE: number[] = [];

// 긴 닉네임은 간판 안에 들어가게 줄임
function SignName({ text }: { text: string }) {
  const units = [...text].reduce((n, c) => n + (/[ -~]/.test(c) ? 0.6 : 0.96), 0);
  return <b style={{ fontSize: Math.min(44, Math.floor(300 / units)) }}>{text}</b>;
}

// 아래 긴 칸 — 물건 뜻 세 장, 또는 유진이 띄운 쪽지 한 장(네루 화면은 뜻만)
function Slot({ pub, vis, n, keysOnly }: { pub: Pub; vis: (number | null)[]; n: number; keysOnly: boolean }) {
  const [shown, setShown] = useState(n);
  useEffect(() => {
    if (n <= shown) return void setShown(n);
    const t = setTimeout(() => setShown(n), NOTE_AFTER);
    return () => clearTimeout(t);
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  const wait = (t: string) => <div className={styles.slot}><div key={t.replace(/\d/g, "")} className={`${styles.note} ${styles.noteWait}`}>{t}</div></div>;
  if (!keysOnly && pub.phase === "idle") return pub.taking ? wait("팬보드에서 운세를 신청해 주세요") : null;
  if (!keysOnly && pub.phase === "pick") return wait(`${pub.nick} 님이 카드를 고르고 있어요 (${pub.picks}/3)`);
  if (!keysOnly && pub.chat) return pub.air.length ? <div className={styles.slot}><AirNote air={pub.air} /></div> : wait(`${pub.nick} 님의 쪽지를 기다리고 있어요`);
  return (
    <div className={styles.slot}>
      {vis.map((v, i) => <div key={i} className={`${styles.note} ${styles.noteKey} ${i < Math.min(shown, n) ? styles.go : ""}`}>{v !== null ? ITEMS[v].key : ""}</div>)}
    </div>
  );
}

function AirNote({ air }: { air: Pub["air"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef<{ ids: number[]; key: number }>({ ids: [], key: 0 });
  // 이어 붙일 땐 그대로 두고, 전혀 다른 쪽지로 바뀔 때만 새로 떨어뜨림
  const ids = air.map((a) => a.i);
  if (!ids.some((i) => prev.current.ids.includes(i))) prev.current.key++;
  prev.current.ids = ids;
  useLayoutEffect(() => {
    // 넘치면 글자를 줄이고, 그래도 넘치면 앞말부터 내림
    const fit = () => {
      const e = ref.current;
      if (!e) return;
      const parts = [...e.children] as HTMLElement[];
      parts.forEach((p) => (p.hidden = false));
      for (let k = 0; ; k++) {
        const last = k >= parts.length - 1;
        let z = 42;
        e.style.fontSize = `${z}px`;
        while (e.offsetHeight > 158 && z > (last ? 20 : 27)) e.style.fontSize = `${--z}px`;
        if (e.offsetHeight <= 158 || last) break;
        parts[k].hidden = true;
      }
    };
    fit();
    void document.fonts.ready.then(fit);
  }, [air]);
  return (
    <div key={prev.current.key} ref={ref} className={`${styles.note} ${styles.noteAir}`}>
      {air.map((a) => <span key={a.i}>{a.x} </span>)}
    </div>
  );
}
