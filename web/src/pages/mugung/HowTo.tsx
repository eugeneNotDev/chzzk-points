// 무궁화 꽃이 피었습니다 — 하는 법. 규칙마다 게임 속 캐릭터로 짧은 장면을 되풀이해 보여 줌.
import { useEffect, useRef } from "react";
import { useMugung } from "../../lib/mugung";
import { DEFAULT_LOOK, savedLook, type Look } from "../../lib/wolf";
import { disc, ROW, sheetOf } from "../bomb/art";
import { TOUCH } from "../bomb/settings";
import { clamp, easeOut, hash, mix, smooth } from "../bomb/util";
import { SHOUT } from "./set";
import styles from "./Mugung.module.css";

const W = 96, H = 72, K = 5; // 96×72 도트 장면을 5배로 그림
const A: Look = { ...DEFAULT_LOOK, hair: 32, outfit: 7 }, B: Look = { ...DEFAULT_LOOK, body: 1, hair: 55, outfit: 38 }, WOLF: Look = { ...DEFAULT_LOOK, outfit: 132 };
type G = CanvasRenderingContext2D;

const rect = (g: G, c: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
};
// 옆에서 본 목장. dusk: 눈을 뜬 동안의 붉은 어둠 0~1, roll: 달리는 만큼 바닥이 흐름
function field(g: G, dusk: number, roll = 0) {
  const sky = ["#7fb5dd", "#a3cce3", "#cddcd6", "#f0dfb8", "#f8d79c"];
  sky.forEach((c, i) => rect(g, c, 0, i * 8, W, 8));
  for (let x = 0; x < W; x++) rect(g, x & 1 ? "#86ab78" : "#8fb47e", x, 30 + Math.round(Math.sin(x * 0.11) * 2 + Math.sin(x * 0.23) * 1.5), 1, 20);
  for (let i = -1; i < 8; i++) {
    const x = i * 15 - (roll % 15);
    rect(g, "#b0805a", x, 38, 2, 10);
  }
  rect(g, "#c99a68", 0, 40, W, 2);
  rect(g, "#c99a68", 0, 44, W, 1);
  rect(g, "#76ae58", 0, 47, W, 25);
  for (let i = 0; i < 46; i++) {
    const x = (((hash(i) * 130 - roll) % 130) + 130) % 130 - 10;
    rect(g, i % 3 ? "#8cc064" : "#609650", x, 48 + hash(i + 60) * 23, 2, 1);
  }
  if (!dusk) return;
  g.globalCompositeOperation = "multiply";
  g.fillStyle = `rgba(214,92,84,${dusk})`;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
}
function who(g: G, look: Look, x: number, y: number, t: number, o: { dir?: number; walk?: boolean; tilt?: number; hurt?: boolean; still?: boolean; up?: number } = {}) {
  const sh = sheetOf(look);
  if (!sh) return;
  const d = o.dir ?? 0, f = o.still ? 0 : Math.floor(t * (o.walk ? 11 : 6)) % 6, row = o.hurt ? ROW.hurt : o.walk ? ROW.walk : ROW.idle, n = o.hurt ? 3 : 6;
  rect(g, "rgba(30,50,30,.35)", x - 6, y - 2, 12, 3);
  g.save();
  g.translate(Math.round(x), Math.round(y - (o.up ?? 0)));
  if (o.tilt) g.rotate(o.tilt);
  g.drawImage(sh, (d * n + (o.hurt ? 2 : f)) * 16, row * 32, 16, 32, -8, -31, 16, 32);
  g.restore();
}
const label = (g: G, s: string, y: number, px: number, c: string, halo: string) => {
  g.font = `900 ${px}px "Noto Serif KR", serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = px * 0.28;
  g.strokeStyle = halo;
  g.strokeText(s, W / 2, y);
  g.fillStyle = c;
  g.fillText(s, W / 2, y);
};
const fluff = (g: G, x: number, y: number, a: number) => {
  for (let i = 0; i < 18; i++) {
    const z = i * 2.4, d = easeOut(a / 0.7) * (8 + hash(i) * 14), r = 2.8 * clamp(1.4 - a);
    if (r > 0.6) disc(g, x + Math.cos(z) * d, y + Math.sin(z) * d * 0.7 + a * 8, r, i % 3 ? "#ffffff" : "#d5cde6");
  }
};

const SCENES: { title: string; text: string; loop: number; draw: (g: G, t: number, me: Look) => void }[] = [
  {
    title: "외치는 동안 달리기", text: "유진이 눈을 감고 열 글자를 외쳐요. 글자가 차오르는 속도를 보면서 달리세요.", loop: 3.4,
    draw(g, t, me) {
      const n = Math.floor(t / 0.3);
      field(g, 0, t * 34);
      who(g, B, 24, 62, t + 0.2, { walk: true });
      who(g, me, 54, 68, t, { walk: true });
      g.font = '900 8.5px "Noto Serif KR", serif';
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 2.4;
      g.lineJoin = "round";
      SHOUT.forEach((c, i) => {
        const x = 9 + i * 8.2 + (i > 2 ? 2 : 0) + (i > 4 ? 2 : 0);
        g.strokeStyle = "rgba(40,16,20,.85)";
        g.strokeText(c, x, 11);
        g.fillStyle = i < n ? "#ffe6b4" : "rgba(255,255,255,.4)";
        g.fillText(c, x, 11);
      });
    },
  },
  {
    title: "멈춰! 하면 그대로", text: "눈을 뜨면 0.4초 안에 멈추세요. 전력질주는 빠르지만 미끄러져서 일찍 손을 떼야 해요.", loop: 3.6,
    draw(g, t, me) {
      const at = 1.1, op = t > at, d = op ? smooth((t - at) / 0.15) * 0.75 : 0, slide = op ? easeOut((t - at) / 0.7) * 14 : 0;
      field(g, d, op ? 37 : t * 34);
      who(g, me, 32, 62, t, { walk: !op, still: op });
      const hit = t - at - 1.5;
      if (hit < 0) who(g, B, 58 + slide, 68, t, { walk: !op || t - at < 0.7, still: op, tilt: op ? -0.16 * (1 - clamp((t - at) / 1)) : 0 });
      else {
        who(g, B, 72, 68, t, { hurt: true, up: Math.sin(clamp(hit / 0.5) * 3.14) * 12, tilt: clamp(hit / 0.5) * 1.3 });
        fluff(g, 72, 52, hit);
      }
      if (op) label(g, "멈춰!", 16, 15 * (1 + 0.5 * clamp(1 - (t - at) / 0.15)), "#fff", "#8e1020");
    },
  },
  {
    title: "중심 잡기", text: "멈춰 있는 동안 몸이 기울어요. 반대쪽을 눌러서 막대를 가운데로 되돌리세요. 넘어지면 들켜요.", loop: 3.2,
    draw(g, t, me) {
      const b = Math.sin((t / 3.2) * 6.283) * 0.72;
      field(g, 0.7);
      who(g, me, 48, 58, t, { dir: 1, still: true, tilt: b * 0.34 });
      rect(g, "#0b0810", 0, 60, W, 12);
      for (const [x, w, c] of [[14, 10, "#ff3a48"], [24, 9, "#ffb14a"], [33, 30, "#f4f2f6"], [63, 9, "#ffb14a"], [72, 10, "#ff3a48"]] as const) rect(g, c, x, 66, w, 1);
      rect(g, Math.abs(b) > 0.5 ? "#ffb14a" : "#fff", 47 + b * 34, 62, 2, 9);
      const key = (x: number, on: boolean, dir: number) => {
        rect(g, on ? "#ffe2a6" : "#3a3448", x, 62, 9, 8);
        g.fillStyle = on ? "#231a10" : "#fff";
        for (let i = 0; i < 3; i++) g.fillRect(x + 4 + dir * (1 - i), 66 - i, 1, 1 + i * 2);
      };
      key(2, b > 0.25, -1);
      key(85, b < -0.25, 1);
    },
  },
  {
    title: "안 움직였으면 안전", text: "가만히 있었다면 총에 맞아도 괜찮아요. 유진이 그렇게 3번 잘못 쏘면 남은 네루가 모두 통과해요.", loop: 3.6,
    draw(g, t, me) {
      field(g, 0.6);
      who(g, WOLF, 82, 58, t, { dir: 2, still: true });
      rect(g, "#2a2638", 60, 42, 20, 2);
      rect(g, "#4a4e68", 70, 40, 7, 2);
      const q = t - 1.2, hop = q > 0 && q < 0.45 ? Math.sin((q / 0.45) * 3.14) * 6 : 0;
      who(g, me, 22, 64, t, { still: true, hurt: hop > 0, up: hop });
      if (q > 0 && q < 0.12) rect(g, "#fff3c0", 30, 42, 30, 1), disc(g, 58, 43, 3.4, "#ffe08a");
      for (let i = 0; i < 3; i++) {
        const on = i === 0 ? true : i === 1 ? q > 0.2 : false, s = i === 1 && on ? 1 + 0.8 * clamp(1 - (q - 0.2) * 3) : 1;
        g.save();
        g.translate(36 + i * 12, 12);
        g.rotate(Math.PI / 4);
        g.scale(s, s);
        rect(g, on ? "#ff4350" : "rgba(30,16,24,.55)", -3, -3, 6, 6);
        g.restore();
      }
    },
  },
  {
    title: "100m 결승선", text: "3분 안에 체크무늬 선을 넘으면 통과예요. 먼저 들어올수록 많이 받아요.", loop: 3.6,
    draw(g, t, me) {
      field(g, 0, 20);
      for (let y = 0; y < 12; y++) for (let x = 0; x < 3; x++) rect(g, (x + y) & 1 ? "#d8424a" : "#f8f2e4", 62 + x * 2, 48 + y * 2, 2, 2);
      const go = clamp(t / 1.5), x = mix(8, 80, go), done = go >= 1;
      who(g, A, mix(-20, 40, clamp(t / 3)), 58, t, { walk: true });
      who(g, me, x, 68, t, done ? { dir: 3, up: Math.abs(Math.sin(t * 7)) * 5 } : { walk: true });
      if (done) for (let i = 0; i < 20; i++) rect(g, ["#ffd24a", "#ff6070", "#5cd89a", "#5cb8ff"][i % 4], 50 + hash(i) * 46, ((hash(i + 9) * 60 + (t - 1.5) * 34) % 62) - 2, 2, 2);
    },
  },
];

function Scene({ i }: { i: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!, s = SCENES[i], still = matchMedia("(prefers-reduced-motion: reduce)").matches, born = performance.now();
    let on = true, n = 0, me = savedLook();
    // 화면에 보일 때만 움직임
    const io = new IntersectionObserver(([e]) => (on = e.isIntersecting));
    io.observe(c);
    const paint = () => {
      if (!on) return;
      if (n++ % 24 === 0) me = savedLook(); // 옷장에서 갈아입으면 따라 바뀌게
      g.setTransform(K, 0, 0, K, 0, 0);
      g.imageSmoothingEnabled = false;
      s.draw(g, still ? 1.9 : ((performance.now() - born) / 1000) % s.loop, me);
    };
    paint();
    const id = setInterval(paint, 1000 / 24);
    return () => {
      clearInterval(id);
      io.disconnect();
    };
  }, [i]);
  return <canvas ref={ref} width={W * K} height={H * K} aria-hidden="true" />;
}

export function HowTo() {
  const r = useMugung().rules, prizes = [...(r?.rewards ?? [300, 200]).map((v, i) => [`${i + 1}등 통과`, v] as const), ["통과", r?.passReward ?? 100] as const, ["참가", r?.joinReward ?? 50] as const];
  const keys = TOUCH ? [[["걷기"], "천천히 가기"], [["전력질주"], "빠르게 가기"], [["◀", "▶"], "옆으로 · 중심 잡기"]] as const : [[["W"], "걷기"], [["Shift"], "전력질주"], [["A", "D"], "옆으로 · 중심 잡기"]] as const;
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h3>하는 법</h3>
        <div className={styles.keys}>
          {keys.map(([k, l]) => (
            <span key={l}>
              {k.map((x) => (
                <kbd key={x}>{x}</kbd>
              ))}
              {l}
            </span>
          ))}
        </div>
      </div>
      <ul className={styles.how}>
        {SCENES.map((s, i) => (
          <li key={s.title}>
            <Scene i={i} />
            <b>{s.title}</b>
            <p>{s.text}</p>
          </li>
        ))}
      </ul>
      <div className={styles.prize}>
        <b>보상</b>
        {prizes.map(([l, v]) => (
          <span key={l}>
            {l} <em className="num">{v}P</em>
          </span>
        ))}
        <small>네루가 {r?.podiumFrom ?? 5}명보다 적으면 2등 보상은 없어요. 한 번도 안 움직이면 못 받아요.</small>
      </div>
    </section>
  );
}
