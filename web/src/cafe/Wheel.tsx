// 룰렛 원판(팬카페 스타일). 어디서 멈출지는 서버가 준 배율대로고, 여기선 그 칸이 바늘 밑에 오게 돌리기만 함.
// 칸 수는 보기 좋게 나눈 것일 뿐 실제 확률이 아님.
import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { showStage } from "./on";
import grain from "./img/wheel-grain.webp";
import back from "./img/wheel-back.webp";

export type WheelHandle = { spin: (mult: number, ms: number) => Promise<void> };

const COUNT: Record<string, number> = { "0": 3, "0.5": 4, "1": 6, "1.2": 4, "1.5": 2, "2": 2, "3": 1, "5": 1, "10": 1 };
const paint = (m: number): [string, string] =>
  m >= 10 ? ["#e9b93a", "#231803"] : m >= 5 ? ["#d42c3a", "#fff"] : m >= 2 ? ["#a01e29", "#fff"] : m > 1 ? ["#dcd8cf", "#a51f2a"] : m === 1 ? ["#8b8985", "#141415"] : m > 0 ? ["#39393c", "#d5d3ce"] : ["#151516", "#ff5c66"];

// 지금 배율 9가지일 때의 칸 순서(x10과 x5가 마주 보고, 같은 색이 붙지 않게)
const ORDER = [10, 0.5, 1.2, 1, 2, 0, 1.2, 1, 0.5, 3, 1, 1.5, 5, 0.5, 1.2, 1, 0, 1.5, 1, 2, 0.5, 1.2, 1, 0];
// 서버 배율이 바뀌면 같은 배율이 한쪽에 몰리지 않게 고루 흩어 놓음
function layout(mults: number[]) {
  if (mults.length === new Set(ORDER).size && mults.every((m) => ORDER.includes(m))) return ORDER;
  const list = mults.map((m) => [m, COUNT[String(m)] ?? 1] as const).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const n = list.reduce((s, [, c]) => s + c, 0);
  const seg: (number | null)[] = Array(n).fill(null);
  list.forEach(([m, c], k) => {
    for (let i = 0; i < c; i++) {
      let p = Math.round((i * n) / c + k * 2.6) % n;
      while (seg[p] !== null) p = (p + 1) % n;
      seg[p] = m;
    }
  });
  return seg as number[];
}

const R = 470;
const pt = (deg: number, r: number) => `${500 + r * Math.sin((deg * Math.PI) / 180)} ${500 - r * Math.cos((deg * Math.PI) / 180)}`;
const wedge = (a: number, b: number, r = R) => `M500 500L${pt(a, r)}A${r} ${r} 0 0 1 ${pt(b, r)}Z`;

export const Wheel = forwardRef<WheelHandle, { mults: number[]; net: number | null }>(function Wheel({ mults, net }, ref) {
  const key = mults.join();
  const seg = useMemo(() => layout(key.split(",").map(Number)), [key]);
  const step = 360 / seg.length;
  const disc = useRef<HTMLDivElement>(null);
  const needle = useRef<SVGSVGElement>(null);
  const num = useRef<HTMLElement>(null);
  const angle = useRef(0);
  const [hit, setHit] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);

  useImperativeHandle(ref, () => ({
    spin(mult, ms) {
      setHit(null);
      setSpinning(true);
      showStage(disc.current?.closest(".cf-wheel"));
      const spots = seg.flatMap((m, i) => (m === mult ? [i] : []));
      const idx = spots.length ? spots[Math.floor(Math.random() * spots.length)] : 0;
      const from = angle.current;
      const stop = -(idx + 0.5 + (Math.random() - 0.5) * 0.66) * step;
      const to = stop + 360 * (Math.ceil((from - stop) / 360) + (ms > 3000 ? 6 : 1));
      return new Promise<void>((done) => {
        let t0 = 0;
        let last = -1;
        let kick = 0;
        const frame = (t: number) => {
          if (!disc.current) return done();
          t0 ||= t;
          const p = Math.min(1, (t - t0) / ms);
          const a = from + (to - from) * (1 - Math.pow(1 - p, 3.6));
          angle.current = a;
          disc.current.style.transform = `rotate(${a}deg)`;
          const i = Math.floor((((-a % 360) + 360) % 360) / step) % seg.length;
          if (i !== last) {
            if (last >= 0) kick = 1;
            last = i;
            if (num.current) num.current.textContent = `x${seg[i]}`;
          }
          kick *= 0.86;
          if (needle.current) needle.current.style.transform = `rotate(${p < 1 ? -17 * kick : 0}deg)`;
          if (p < 1) return void requestAnimationFrame(frame);
          setHit(i);
          setSpinning(false);
          done();
        };
        requestAnimationFrame(frame);
      });
    },
  }), [seg, step]);

  const won = hit !== null && net !== null ? (net > 0 ? "win" : net < 0 ? "lose" : "even") : undefined;
  return (
    <div className="cf-wheel" data-spin={spinning || undefined} data-end={won}>
      <div className="cf-wheel-box">
        <img className="cf-wheel-back" src={back} alt="" />
        <div className="cf-wheel-disc" ref={disc}>
          <svg viewBox="0 0 1000 1000" aria-hidden="true">
            <circle cx="500" cy="500" r="499" fill="#0e0e0f" />
            <circle cx="500" cy="500" r="497" fill="none" stroke="#d9d5cc" strokeWidth="3" />
            {seg.map((m, i) => (
              <path key={i} d={wedge(i * step, (i + 1) * step)} fill={paint(m)[0]} stroke="#0e0e0f" strokeWidth="5" />
            ))}
            <image href={grain} x="30" y="30" width="940" height="940" />
            {seg.map((m, i) => (
              <g key={i} transform={`rotate(${(i + 0.5) * step} 500 500)`} opacity={hit !== null && hit !== i ? 0.35 : 1}>
                <text x="500" y="138" textAnchor="middle" fill={paint(m)[1]} fontSize={String(m).length > 2 ? 62 : 78}>
                  <tspan fontSize="42">x</tspan>
                  {m}
                </text>
              </g>
            ))}
            {hit !== null &&
              seg.map((_, i) => (i === hit ? null : <path key={i} d={wedge(i * step, (i + 1) * step)} fill="#0b0b0c" opacity=".5" />))}
            {hit !== null && <path className="cf-wheel-hit" d={wedge(hit * step, (hit + 1) * step)} />}
            {seg.map((_, i) => (
              <circle key={i} cx="500" cy="16" r="7.5" fill="#ecebe8" transform={`rotate(${i * step} 500 500)`} />
            ))}
          </svg>
        </div>
        <div className="cf-wheel-hub" aria-hidden="true">
          <small>{spinning ? "지금" : hit === null ? "최대" : "결과"}</small>
          <b ref={num}>x{hit === null ? Math.max(...mults) : seg[hit]}</b>
        </div>
        <svg className="cf-wheel-needle" ref={needle} viewBox="0 0 100 150" aria-hidden="true">
          <path d="M9 12L88 5L95 62L55 147L6 66Z" fill="#ecebe8" />
          <path d="M18 21L80 15L86 60L54 129L15 63Z" fill="#c4303c" />
          <circle cx="50" cy="42" r="10" fill="#ecebe8" />
        </svg>
        {won === "win" && (
          <div className="cf-wheel-bits" aria-hidden="true">
            {Array.from({ length: 26 }, (_, i) => (
              <i key={i} style={{ "--a": `${i * 13.85 + (i % 3) * 5}deg`, "--d": `${46 + ((i * 37) % 24)}cqw`, "--z": `${9 + ((i * 7) % 13)}px`, "--t": `${(i % 5) * 0.03}s` } as React.CSSProperties} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
