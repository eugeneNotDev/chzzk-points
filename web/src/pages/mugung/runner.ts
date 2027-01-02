// 무궁화 꽃이 피었습니다 — 내 네루 움직이기(달리기·미끄러짐·중심 잡기). 화면에서 바로 움직이고 위치를 서버에 알림.
import type { Rules } from "../../lib/mugung";
import { clamp } from "../bomb/util";

export type Keys = { go: boolean; run: boolean; left: boolean; right: boolean };
// 중심 잡기 — 가만두면 한쪽으로 점점 기울고, 반대쪽을 눌러 되돌림
const TIP = 1.1, PUSH = 2.3, SWAY = 0.5, DAMP = 1.1;
export function stepBalance(b: number, v: number, press: number, t: number, seed: number, dt: number): [number, number] {
  const wind = Math.sin(t * 1.7 + seed) * 0.6 + Math.sin(t * 3.1 + seed * 2.3) * 0.4;
  v += (b * TIP + wind * SWAY * (1 + t * 0.05) + press * PUSH - v * DAMP) * dt;
  return [b + v * dt, v];
}

export class Runner {
  x = 0;
  d = 100;
  v = 0; // 앞으로 가는 빠르기
  b = 0; // 기울기 -1~1 (+가 화면 오른쪽)
  running = false;
  moving = false;
  movedAt = 0; // 멈춰! 뒤 마지막으로 움직인 시간 — 이걸로 판정받음(보내는 시각으로 하면 제때 멈춰도 걸림)
  fallT = 0; // 넘어져 있는 남은 시간
  private bv = 0;
  private was = false; // 지난번에 눈을 뜨고 있었는지
  private seed = 0;

  constructor(x: number, d: number) {
    this.x = x;
    this.d = d;
  }
  // open: 술래가 눈을 떴는지, u: 그 뒤 지난 시간. 넘어진 순간 true
  step(dt: number, k: Keys, R: Rules, open: boolean, u: number): boolean {
    this.fallT = Math.max(0, this.fallT - dt);
    const ox = this.x, od = this.d, want = this.fallT ? 0 : k.run ? R.run : k.go ? R.walk : 0;
    // 멈추는 데 걸리는 시간: 걷다가는 거의 바로, 전력질주는 미끄러짐
    const brake = this.v > R.walk + 0.2 ? R.run / R.stopRun : this.running ? R.run / R.stopRun : R.walk / R.stopWalk;
    if (want > this.v) this.v = Math.min(want, this.v + 15 * dt);
    else this.v = Math.max(want, this.v - brake * dt);
    if (this.v > R.walk + 0.2) this.running = true;
    else if (this.v < 0.05 || want > 0) this.running = false; // 걷기로 바꿔서 느려졌으면 그때부턴 안 미끄러짐
    this.d = Math.max(-0.01, this.d - this.v * dt);
    // 화면 오른쪽이 x의 - 방향(결승선을 보고 달리므로)
    const lean = Number(k.right) - Number(k.left);
    if (!open && !this.fallT) this.x = clamp(this.x - lean * R.side * dt, -R.half, R.half);
    this.moving = Math.hypot(this.x - ox, this.d - od) > 0.004;
    if (this.moving || !open) this.movedAt = open ? u : 0;
    let fell = false;
    if (open) {
      if (!this.was) {
        this.seed = Math.random() * 20;
        // 달리던 기세만큼 처음에 더 흔들림
        this.b = (Math.random() < 0.5 ? -1 : 1) * (0.12 + Math.random() * 0.12 + (this.running ? 0.16 : 0));
        this.bv = 0;
      }
      if (u > R.balanceFrom && !this.fallT) [this.b, this.bv] = stepBalance(this.b, this.bv, lean, u - R.balanceFrom, this.seed, dt);
      if (Math.abs(this.b) >= 1) {
        fell = true;
        this.fallT = 1.1;
        this.b = this.bv = 0;
      }
    } else this.b = this.bv = 0;
    this.was = open;
    return fell;
  }
}
