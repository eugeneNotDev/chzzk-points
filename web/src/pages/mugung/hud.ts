// 무궁화 꽃이 피었습니다 — 3D 화면 위의 글자와 계기(2D 캔버스). 상자 없이 빛과 글자로 보여 줌.
// 크기는 1280×720 화면 기준 숫자로 적고, 화면에 맞춰 통째로 늘이거나 줄임(LW×LH).
import { clamp, easeOut, hash, smooth } from "../bomb/util";
import { SHOUT } from "./set";

export type Button = "left" | "right" | "go" | "run";
export type Feed = { age: number; name: string; tag: string; sub: string; tone: "bad" | "good" | "plain" };
export type Common = {
  u: number; // 이 단계가 시작된 뒤 지난 시간
  syl: number[]; // 외친 글자마다 지난 시간
  left: number; passed: number; strikes: number; strikeAge: number; time: number; // 남은 시간(초)
  feed: Feed[];
  owner: string;
};
export type RunnerHud = Common & {
  phase: "intro" | "shut" | "open" | "over";
  cam: { name: string; d: number; alive: boolean } | null; // 지금 화면이 따라가는 사람
  mine: boolean; // 그게 나인지
  near: number; // 겨눠지는 정도
  grace: boolean; moved: boolean; fallen: boolean; b: number; keys: Record<Button, boolean>;
  me: [number, number, number] | null; // 내 캐릭터의 화면 위치(가운데 x, 가운데 y, 키) 0~1
  others: { d: number; out: boolean }[]; dist: number;
  end: { age: number; kind: "out" | "gone" | "pass"; sec: number; d: number; place: number; stops: number; time: number } | null;
  names: { x: number; y: number; n: string }[];
  touch: boolean; watch: boolean; spectate: boolean;
};
export type ShooterHud = Common & {
  phase: "intro" | "shut" | "open" | "over";
  eye: number; openLeft: number; canClose: boolean; canFire: boolean; on: number; kick: number; hold: number; breath: number; zoom: number;
  target: { name: string; dist: number } | null; steps: { x: number; near: number; ph: number }[];
  locked: boolean; press: number; radius: number; touch: boolean;
};

const SERIF = '900 %px "Noto Serif KR", serif', SANS = "Pretendard, sans-serif";
const S = (px: number) => SERIF.replace("%", String(px));
const F = (w: number, px: number) => `${w} ${px}px ${SANS}`;
const wash = "rgba(8,7,16,";
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export class Hud {
  private g: CanvasRenderingContext2D;
  private k = 1; // 화면 px / 기준 px
  private LW = 1280;
  private LH = 720;
  private tall = false; // 세로 화면
  private bars = 0; // 위아래 검은 띠가 내려온 정도
  private widths = new Map<string, number>(); // 글자 폭은 재는 게 느려서 기억해 둠
  private plain = false; // 폰: 번지는 그림자가 느려서 어두운 테두리로 대신함
  constructor(private cv: HTMLCanvasElement) {
    this.g = cv.getContext("2d")!;
  }
  resize(cw: number, ch: number, touch: boolean) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 2600 / cw);
    this.cv.width = Math.round(cw * dpr);
    this.cv.height = Math.round(ch * dpr);
    this.tall = ch > cw;
    this.plain = touch;
    this.k = touch ? clamp(Math.min(cw / 1180, ch / 560), 0.62, 1.1) : clamp(Math.min(cw / 1280, ch / 720), 0.5, 3);
    this.LW = cw / this.k;
    this.LH = ch / this.k;
  }
  private begin() {
    const s = this.cv.width / this.LW;
    this.g.setTransform(s, 0, 0, s, 0, 0);
    this.g.globalAlpha = 1;
    this.g.clearRect(0, 0, this.LW, this.LH);
  }
  clear() {
    this.begin();
  }
  // 글꼴이 늦게 받아지면 폭을 다시 잼
  fontsReady() {
    this.widths.clear();
  }

  // ── 손으로 누르는 단추(폰) ──
  buttons(): { id: Button; x: number; y: number; r: number }[] {
    const { LW: w, LH: h } = this, b = this.tall ? h - 150 : h - 96;
    return [
      { id: "left", x: 92, y: b, r: 58 }, { id: "right", x: 222, y: b, r: 58 },
      { id: "run", x: w - (this.tall ? 100 : 118), y: this.tall ? h - 175 : h - 116, r: 78 }, { id: "go", x: w - (this.tall ? 250 : 272), y: this.tall ? h - 128 : h - 84, r: 54 },
    ];
  }
  // 화면 px 위치에 있는 단추
  hit(x: number, y: number): Button | null {
    let best: Button | null = null, bd = 1;
    for (const q of this.buttons()) {
      const d = Math.hypot(x / this.k - q.x, y / this.k - q.y) / (q.r * 1.3);
      if (d < bd) [bd, best] = [d, q.id];
    }
    return best;
  }

  // ── 그리기 도구 ──
  private text(s: string, x: number, y: number, f: string, c: string, al: CanvasTextAlign = "left", sh = 0.85) {
    const g = this.g;
    g.font = f;
    g.textAlign = al;
    g.textBaseline = "middle";
    if (sh && this.plain) {
      g.lineJoin = "round";
      g.lineWidth = 3.5;
      g.strokeStyle = `rgba(8,7,16,${sh * 0.7})`;
      g.strokeText(s, x, y);
    } else if (sh) {
      g.shadowColor = `rgba(0,0,0,${sh})`;
      g.shadowBlur = 6 * (this.cv.width / this.LW);
      g.shadowOffsetY = 1;
    }
    g.fillStyle = c;
    g.fillText(s, x, y);
    this.off();
  }
  private width(s: string, f: string) {
    const key = f + s, old = this.widths.get(key);
    if (old !== undefined) return old;
    if (this.widths.size > 400) this.widths.clear();
    this.g.font = f;
    const w = this.g.measureText(s).width;
    this.widths.set(key, w);
    return w;
  }
  private glow(c: string, b: number, always = false) {
    if (this.plain && !always) return;
    this.g.shadowColor = c;
    this.g.shadowBlur = b * (this.cv.width / this.LW);
  }
  private off() {
    this.g.shadowBlur = 0;
    this.g.shadowOffsetY = 0;
    this.g.shadowColor = "transparent";
  }
  private grad(x0: number, y0: number, x1: number, y1: number, a: string, b: string) {
    const q = this.g.createLinearGradient(x0, y0, x1, y1);
    q.addColorStop(0, a);
    q.addColorStop(1, b);
    return q;
  }
  private box(x: number, y: number, w: number, h: number, c: string | CanvasGradient, r = 0) {
    this.g.fillStyle = c;
    if (!r) return this.g.fillRect(x, y, w, h);
    this.g.beginPath();
    this.g.roundRect(x, y, w, h, r);
    this.g.fill();
  }
  private big(s: string, x: number, y: number, px: number, c: string, halo: string, blur: number, scale = 1, al: CanvasTextAlign = "center") {
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    g.font = S(px);
    g.textAlign = al;
    g.textBaseline = "middle";
    this.glow(halo, blur, true);
    g.fillStyle = c;
    g.fillText(s, 0, 0);
    g.fillText(s, 0, 0);
    this.off();
    g.restore();
  }
  private keycap(x: number, y: number, w: number, s: string, on: boolean) {
    const g = this.g, d = on ? 2 : 0;
    g.lineWidth = 2;
    g.strokeStyle = on ? "#ffe2a6" : "rgba(255,255,255,.62)";
    g.fillStyle = on ? "#ffe2a6" : "rgba(10,9,18,.55)";
    g.beginPath();
    g.roundRect(x, y + d, w, 30, 5);
    g.fill();
    g.stroke();
    if (!on) this.box(x + 5, y + 30, w - 10, 2, "rgba(255,255,255,.62)");
    this.text(s, x + w / 2, y + 16 + d, F(700, 14), on ? "#231a10" : "#fff", "center", 0);
  }
  // 키 안내 줄 — 가운데 정렬
  private keyRow(cy: number, list: { keys: string[]; label: string; on?: boolean }[]) {
    const wOf = (c: string) => (c.length > 1 ? 16 + c.length * 9.5 : 34);
    const ws = list.map((q) => q.keys.reduce((n, c) => n + wOf(c) + 6, 0) + 4 + this.width(q.label, F(600, 16)) + 30);
    let x = this.LW / 2 - (ws.reduce((a, b) => a + b, 0) - 30) / 2;
    list.forEach((q, i) => {
      let X = x;
      for (const c of q.keys) {
        this.keycap(X, cy - 16, wOf(c), c, !!q.on);
        X += wOf(c) + 6;
      }
      this.text(q.label, X + 4, cy, F(600, 16), q.on ? "#ffe2a6" : "#fff");
      x += ws[i];
    });
  }
  private strikes(x: number, y: number, n: number, age: number, max: number) {
    const g = this.g, hit = Math.exp(-age * 3);
    for (let i = 0; i < max; i++) {
      const on = i < n, s = on && i === n - 1 ? 1 + hit * 1.3 : 1;
      g.save();
      g.translate(x + i * 16, y);
      g.scale(s, s);
      g.rotate(Math.PI / 4);
      g.lineWidth = 2;
      if (on) {
        this.glow("rgba(255,50,64,.95)", 9 + 24 * (s - 1));
        g.fillStyle = "#ff4350";
        g.fillRect(-4.5, -4.5, 9, 9);
      } else {
        g.strokeStyle = "rgba(255,255,255,.55)";
        g.strokeRect(-3.5, -3.5, 7, 7);
      }
      this.off();
      g.restore();
    }
  }
  private feed(list: Feed[], x: number, y: number, alpha: number) {
    const g = this.g;
    list.slice(-3).reverse().forEach((f, i) => {
      const a = easeOut(f.age / 0.18) * (1 - clamp((f.age - 3) / 0.4)), X = x - (1 - easeOut(f.age / 0.18)) * 24, Y = y + i * (f.sub ? 68 : 48), h = f.sub ? 58 : 38, c = { bad: "#ff5560", good: "#7dffc4", plain: "#fff" }[f.tone];
      if (a <= 0) return;
      g.globalAlpha = alpha * a * (i ? 0.75 : 1);
      this.box(X - 2, Y - 20, 290, h, this.grad(X, 0, X + 280, 0, "rgba(7,6,12,.8)", "rgba(7,6,12,0)"));
      this.box(X - 2, Y - 20, 3, h, c);
      const nw = f.name ? this.width(f.name, F(800, 20)) + 8 : 0;
      if (f.name) this.text(f.name, X + 14, Y - 1, F(800, 20), "#fff", "left", 0);
      this.text(f.tag, X + 14 + nw, Y - 1, F(700, f.name ? 17 : 18), f.name ? c : "#fff", "left", 0);
      if (f.sub) this.text(f.sub, X + 14, Y + 23, F(500, 15), "rgba(255,255,255,.8)", "left", 0);
      g.globalAlpha = alpha;
    });
  }
  private shout(h: Common, live: boolean, cy: number) {
    const g = this.g, n = h.syl.length, px = this.tall ? 46 : 40, gap = px * 1.075, sp = px * 0.45;
    let x = this.LW / 2 - (10 * gap + 2 * sp) / 2;
    SHOUT.forEach((c, i) => {
      if (i === 3 || i === 5) x += sp;
      const on = i < n, l = on ? Math.exp(-h.syl[i] * 4.5) : 0;
      g.save();
      g.translate(x + gap / 2, cy + 6 - l * 3);
      g.scale(1 + l * 0.42, 1 + l * 0.42);
      g.font = S(px);
      g.textAlign = "center";
      g.textBaseline = "middle";
      this.glow(on ? "rgba(255,176,72,.95)" : "rgba(0,0,0,.8)", on ? 6 + 26 * l : 5);
      g.fillStyle = on ? "#ffe6b4" : `rgba(255,255,255,${live ? 0.3 : 0.45})`;
      if (this.plain) {
        g.lineJoin = "round";
        g.lineWidth = 4;
        g.strokeStyle = on ? `rgba(120,44,20,${0.55 + 0.45 * l})` : "rgba(8,7,16,.45)";
        g.strokeText(c, 0, 0);
      }
      g.fillText(c, 0, 0);
      this.off();
      g.restore();
      x += gap;
    });
  }
  // 가운데를 가로지르는 띠(탈락·통과·판 끝)
  private banner(age: number, title: string, color: string, halo: string, sub: string, cells: [string, string, string][], foot: string) {
    const g = this.g, { LW: w, LH: hh, tall } = this, a = smooth(age / 0.3), h = (tall ? 330 : 212) * a, Y = hh * (tall ? 0.42 : 0.5);
    g.globalAlpha = 1;
    this.box(0, Y - h / 2, w, h, "rgba(7,6,12,.9)");
    const lw = w * easeOut((age - 0.05) / 0.5);
    this.box(w / 2 - lw / 2, Y - h / 2, lw, 2, color);
    this.box(w / 2 - lw / 2, Y + h / 2 - 2, lw, 2, color);
    const b1 = clamp((age - 0.2) / 0.2), b2 = clamp((age - 0.42) / 0.25), s = 1.5 - 0.5 * easeOut((age - 0.2) / 0.2);
    const body = Math.max(this.width(sub, F(700, 24)), cells.length * 168), tw = this.width(title, S(tall ? 104 : 108)), total = tall ? 0 : tw + 92 + body, left = w / 2 - total / 2;
    g.globalAlpha = b1;
    this.big(title, tall ? w / 2 : left + tw / 2, tall ? Y - 84 : Y, tall ? 104 : 108, "#fff", halo, 34, s);
    g.globalAlpha = b2;
    const x0 = tall ? w / 2 - (cells.length * 168) / 2 + 14 : left + tw + 92 + (1 - b2) * 24;
    if (!tall) this.box(left + tw + 45, Y - 60, 1, 120, "rgba(255,255,255,.22)");
    const y0 = cells.length ? (tall ? Y + 8 : Y - 46) : tall ? Y + 40 : Y;
    this.text(sub, tall ? w / 2 : x0, y0, F(700, 24), color, tall ? "center" : "left", 0);
    cells.forEach(([l, v, u], i) => {
      const X = x0 + i * 168;
      this.text(l, X, y0 + 44, F(600, 16), "rgba(255,255,255,.72)", "left", 0);
      const vw = this.width(v, F(800, 42));
      this.text(v, X, y0 + 82, F(800, 42), "#fff", "left", 0);
      this.text(u, X + vw + 5, y0 + 89, F(700, 19), "rgba(255,255,255,.75)", "left", 0);
    });
    if (foot) this.text(foot, w / 2, Y + h / 2 + 32, F(600, 17), "#fff", "center");
    g.globalAlpha = 1;
  }

  // ═══ 네루(와 구경·방송) 화면 ═══
  runner(h: RunnerHud, dt: number, R: { strikes: number; balance: number }) {
    this.begin();
    const g = this.g, { LW: w, LH: H, tall } = this, op = h.phase === "open", live = h.phase === "shut";
    this.bars += ((op ? 1 : 0) - this.bars) * Math.min(1, dt * 14);
    const bar = this.bars, small = H < 620 && !tall, bt = (tall ? 84 : small ? 54 : 72) * bar, bb = (h.watch ? 0 : tall ? 96 : small ? 74 : 92) * bar;
    this.box(0, 0, w, 150, this.grad(0, 0, 0, 150, wash + ".72)", wash + "0)"));
    this.box(0, H - 150, w, 150, this.grad(0, H - 150, 0, H, wash + "0)", wash + ".7)"));
    if (bar > 0.01) {
      this.box(0, 0, w, bt, "#07060c");
      this.box(0, H - bb, w, bb, "#07060c");
      const c = `rgba(255,58,72,${0.75 * bar})`;
      this.box(0, bt, w, 2, c);
      if (bb) this.box(0, H - bb - 2, w, 2, c);
    }
    // 사람 이름
    for (const n of h.names) this.text(n.n, n.x * w, n.y * H, F(700, h.watch ? 19 : 15), "rgba(255,255,255,.92)", "center", 0.95);

    // 가운데 위: 외치는 말 ↔ 멈춤
    const cy = tall ? 44 : small ? 29 : 38;
    if (live) this.shout(h, true, cy);
    else if (op) {
      g.globalAlpha = clamp((h.u - 0.45) / 0.2);
      this.text("움직이면 탈락", w / 2, cy, S(small ? 27 : 32), "#fff", "center", 0);
      g.globalAlpha = 1;
      if (h.u < 0.75) {
        const u = h.u, f = 1 - clamp((u - 0.45) / 0.28);
        g.globalAlpha = f * clamp(u / 0.05);
        this.big("멈춰", w / 2, H * 0.4, 150, "#fff", "rgba(255,30,48,.95)", 50, u < 0.12 ? 2.1 - 1.1 * easeOut(u / 0.12) : 1 + (u - 0.12) * 0.05);
        g.globalAlpha = 1;
      }
    } else if (h.phase === "intro") this.intro(h);

    // 왼쪽 위: 남은 거리(구경할 땐 그 사람 이름)
    const top = (tall ? 104 : 54) + (tall ? 0 : bt * 0.82);
    if (h.phase !== "intro") {
      if (h.cam && !h.watch) {
        const [a, b] = Math.max(0, h.cam.d).toFixed(1).split(".");
        this.text(a, 34, top, F(800, 58), "#fff");
        const w1 = this.width(a, F(800, 58)), w2 = this.width("." + b, F(800, 30));
        this.text("." + b, 34 + w1, top + 10, F(800, 30), "#fff");
        this.text("m", 38 + w1 + w2, top + 12, F(700, 20), "rgba(255,255,255,.8)");
        if (!h.mine) this.text(h.cam.name, 62 + w1 + w2, top + 10, F(700, 20), "#ffe2a6");
      }
      const y = h.watch ? top - 8 : top + 47, big = F(h.watch ? 700 : 600, h.watch ? 20 : 17);
      let x = 36;
      for (const [s, c] of [[`${h.left}명 남음`, "#fff"], [clockText(h.time), h.time < 20 ? "#ff8d92" : "#fff"], [`${h.owner} 오발`, h.strikes ? "#ff8d92" : "rgba(255,255,255,.75)"]]) {
        this.text(s, x, y, big, c);
        x += this.width(s, big) + 16;
      }
      this.strikes(x - 2, y, h.strikes, h.strikeAge, R.strikes);
      this.feed(h.feed, 36, y + 46, 1);
    }
    // 오른쪽: 거리 눈금(방송 화면에선 채팅·버추얼 자리라 안 그림)
    if (!h.watch && h.phase !== "intro") this.ruler(h, bt, bb, tall, small);
    // 내 상태
    if (op && h.me && h.mine) this.state(h, bt, bb);
    // 아래: 중심 잡기 ↔ 키 안내
    const playing = h.mine && !h.end;
    if (op && playing && !h.fallen) this.balance(h, H - (tall ? 48 : small ? 36 : 44), tall, R.balance);
    else if (live && playing && !h.touch)
      this.keyRow(H - 34, [{ keys: ["W"], label: "걷기", on: h.keys.go && !h.keys.run }, { keys: ["Shift"], label: "전력질주", on: h.keys.run }, { keys: ["A", "D"], label: "옆으로", on: h.keys.left || h.keys.right }]);
    if (playing && h.touch && (live || op)) this.pads(h);
    if (h.spectate && !h.watch && (live || op) && h.end && h.end.age > 3.4) this.text(h.touch ? "화면을 누르면 다음 네루로 넘어가요" : "화면을 클릭하면 다음 네루로 넘어가요", w / 2, H - (tall ? 60 : 30), F(600, 16), "#fff", "center");
    // 내 탈락·통과
    const e = h.end;
    if (e && e.age > 0.75 && e.age < 4.6 && h.phase !== "over") {
      g.globalAlpha = 1;
      const a = e.age - 0.75, cells: [string, string, string][] = [["간 거리", (h.dist - e.d).toFixed(1), "m"], ["결승선까지", e.d.toFixed(1), "m"], ["버틴 횟수", String(e.stops), "번"]], foot = "끝날 때까지 다른 네루를 구경할 수 있어요";
      if (e.kind === "pass") this.banner(a, "통과", "#ffd98a", "rgba(255,180,72,.8)", `${e.place}등으로 결승선을 넘었어요`, [["걸린 시간", String(e.time), "초"], ["버틴 횟수", String(e.stops), "번"]], foot);
      else this.banner(a, "탈락", "#ff7a84", "rgba(255,40,56,.75)", e.kind === "gone" ? "오래 가만히 있어서 빠졌어요" : `멈춰 뒤에 ${Math.max(0.1, e.sec).toFixed(1)}초 움직였어요`, cells, foot);
    }
  }
  private intro(h: Common) {
    const { LW: w, LH: H, g, tall } = this, a = clamp((h.u - 0.3) / 0.35) * (1 - clamp((h.u - 5.9) / 0.4));
    g.globalAlpha = a;
    const y = H * (tall ? 0.3 : 0.34), px = tall ? 60 : 84;
    if (tall) {
      this.big("무궁화 꽃이", w / 2, y - 42, px + 14, "#ffe6b4", "rgba(255,120,60,.85)", 30);
      this.big("피었습니다", w / 2, y + 44, px + 14, "#ffe6b4", "rgba(255,120,60,.85)", 30);
    } else this.big("무궁화 꽃이 피었습니다", w / 2, y, px, "#ffe6b4", "rgba(255,120,60,.85)", 34);
    g.globalAlpha = a * clamp((h.u - 1.2) / 0.4);
    const y2 = y + (tall ? 136 : 92);
    for (const [i, s] of (tall ? ["외치는 동안 달리고,", "멈춰! 하면 그대로 멈추세요"] : ["외치는 동안 달리고, 멈춰! 하면 그대로 멈추세요"]).entries()) this.text(s, w / 2, y2 + i * 36, F(700, 25), "#fff", "center", 0.95);
    g.globalAlpha = 1;
  }
  private ruler(h: RunnerHud, bt: number, bb: number, tall: boolean, small: boolean) {
    const g = this.g, { LW: w, LH: H } = this, X = w - 36, y0 = tall ? 190 : small ? 92 : 124, y1 = tall ? H - 360 : small ? H - 232 : H - 150, yy = (d: number) => y0 + (y1 - y0) * clamp(d / h.dist);
    this.box(w - 130, bt + 2, 130, H - bt - bb - 4, this.grad(w - 130, 0, w, 0, wash + "0)", wash + ".5)"));
    this.box(X, y0, 2, y1 - y0, "rgba(255,255,255,.3)");
    const my = h.cam ? yy(h.cam.d) : -99;
    for (let m = 0; m <= h.dist; m += 10) {
      const Y = yy(m), big = m % 50 === 0 || (!small && m % 20 === 0);
      this.box(X - (big ? 10 : 5), Y - 1, big ? 10 : 5, 2, `rgba(255,255,255,${big ? 0.7 : 0.35})`);
      if (big && Math.abs(Y - my) > 16) this.text(m ? String(m) : "결승", X - 17, Y + 1, F(600, 14), m ? "rgba(255,255,255,.72)" : "#fff", "right");
    }
    for (const o of h.others) {
      g.save();
      g.translate(X + 10, yy(o.d));
      g.fillStyle = o.out ? "#ff4350" : "#fff";
      g.globalAlpha = o.out ? 0.6 : 0.95;
      if (o.out) {
        g.rotate(Math.PI / 4);
        g.fillRect(-5, -1, 10, 2);
        g.fillRect(-1, -5, 2, 10);
      } else {
        g.beginPath();
        g.moveTo(-6, 0);
        g.lineTo(3, -4);
        g.lineTo(3, 4);
        g.fill();
      }
      g.restore();
    }
    if (!h.cam) return;
    this.box(X, my, 2, y1 - my, "#ffe2a6");
    this.glow("rgba(255,190,90,.95)", 12);
    g.fillStyle = "#ffe2a6";
    g.save();
    g.translate(X + 1, my);
    g.rotate(Math.PI / 4);
    g.fillRect(-6, -6, 12, 12);
    g.restore();
    this.off();
    this.text(h.cam.d.toFixed(0), X - 17, my + 1, F(800, 22), "#ffe2a6", "right");
  }
  private state(h: RunnerHud, bt: number, bb: number) {
    const g = this.g, { LW: w, LH: H } = this, [cx0, cy0, hh0] = h.me!, cx = cx0 * w, cy = cy0 * H, hh = hh0 * H, aimed = h.near > 0.5;
    const s = h.fallen ? "넘어졌어요" : h.grace ? "손 떼세요" : h.moved ? (aimed ? "들켰어요" : "움직였어요") : aimed ? "가만히 있어요" : "잘 멈췄어요";
    const c = h.grace ? "#ffd27a" : h.moved || h.fallen ? "#ff7680" : aimed ? "#fff" : "#8dffcf", sub = h.grace ? "" : h.moved || h.fallen ? "맞으면 탈락" : aimed ? "안 움직였으면 맞아도 안전" : "";
    const wide = Math.max(this.width(s, F(800, 23)), sub ? this.width(sub, F(500, 15)) : 0) + 30, X = this.tall ? clamp(cx - wide / 2 + 14, 30, w - wide - 90) : Math.min(cx + hh * 0.34 + 22, w - wide - 120), bh = sub ? 56 : 38, Y = this.tall ? cy - hh * 0.62 - bh : cy + 4;
    this.box(X - 14, Y - 20, wide + 30, bh, this.grad(X - 14, 0, X + wide + 16, 0, "rgba(7,6,12,.78)", "rgba(7,6,12,0)"));
    this.box(X - 14, Y - 20, 3, bh, c);
    this.text(s, X, Y, F(800, 23), c, "left", 0);
    if (sub) this.text(sub, X, Y + 23, F(500, 15), "rgba(255,255,255,.85)", "left", 0);
    if (h.near < 0.15) return;
    // 겨눠지면 네 귀퉁이 꺾쇠가 조여 옴
    const a = smooth((h.near - 0.15) / 0.6), m = 64 - 56 * a, L = 26, W = hh * 0.43 + m, Hh = hh * 0.6 + m, Y0 = cy - hh * 0.07;
    g.save();
    g.beginPath();
    g.rect(0, bt + 4, w, H - bt - bb - 8);
    g.clip();
    g.globalAlpha = a;
    g.strokeStyle = h.moved ? "#ff3a48" : "#fff";
    g.lineWidth = 4;
    if (h.moved) this.glow("rgba(255,40,56,.9)", 12);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      g.beginPath();
      g.moveTo(cx + sx * W, Y0 + sy * (Hh - L));
      g.lineTo(cx + sx * W, Y0 + sy * Hh);
      g.lineTo(cx + sx * (W - L), Y0 + sy * Hh);
      g.stroke();
    }
    this.off();
    g.restore();
  }
  private balance(h: RunnerHud, gy: number, tall: boolean, from: number) {
    const g = this.g, w = this.LW, a = clamp((h.u - from + 0.35) / 0.25), B = h.b, W = tall ? 210 : 250, bad = Math.abs(B) > 0.72, warn = Math.abs(B) > 0.46;
    g.globalAlpha = a;
    const seg = (x0: number, x1: number, c: string) => this.box(w / 2 + x0 * W, gy - 2, (x1 - x0) * W, 4, c);
    seg(-1, -0.72, "#ff3a48");
    seg(0.72, 1, "#ff3a48");
    seg(-0.72, -0.46, "#ffb14a");
    seg(0.46, 0.72, "#ffb14a");
    seg(-0.46, 0.46, "rgba(255,255,255,.85)");
    for (let i = -10; i <= 10; i++) this.box(w / 2 + (i / 10) * W - 1, gy + 9, 2, i % 5 ? 5 : 9, `rgba(255,255,255,${i % 5 ? 0.3 : 0.6})`);
    const c = bad ? "#ff3a48" : warn ? "#ffb14a" : "#fff";
    this.glow(bad ? "rgba(255,40,56,1)" : "rgba(255,255,255,.8)", 12);
    this.box(w / 2 + clamp(B, -1, 1) * W - 3, gy - 16, 6, 32, c);
    this.off();
    if (h.touch || tall) this.text("중심 잡기", w / 2, gy - 28, F(700, 15), "rgba(255,255,255,.85)", "center", 0);
    else {
      this.text("중심 잡기", w / 2 - W - 74, gy + 1, F(700, 16), "rgba(255,255,255,.85)", "right", 0);
      this.keycap(w / 2 - W - 56, gy - 16, 34, "A", h.keys.left || (B > 0.3 && !h.keys.right && Math.sin(h.u * 12) > 0));
      this.keycap(w / 2 + W + 22, gy - 16, 34, "D", h.keys.right || (B < -0.3 && !h.keys.left && Math.sin(h.u * 12) > 0));
    }
    g.globalAlpha = 1;
  }
  private pads(h: RunnerHud) {
    const g = this.g, op = h.phase === "open";
    for (const q of this.buttons()) {
      if (op && (q.id === "go" || q.id === "run")) continue;
      const on = h.keys[q.id], hint = op && ((q.id === "left" && h.b > 0.3) || (q.id === "right" && h.b < -0.3));
      g.lineWidth = 2.5;
      g.fillStyle = on ? "rgba(255,226,166,.92)" : hint ? "rgba(255,177,74,.42)" : "rgba(10,9,18,.42)";
      g.strokeStyle = on ? "#fff" : hint ? "#ffb14a" : "rgba(255,255,255,.65)";
      if (on) this.glow("rgba(255,190,90,.8)", 18);
      g.beginPath();
      g.arc(q.x, q.y, q.r, 0, 7);
      g.fill();
      this.off();
      g.stroke();
      const c = on ? "#2a1d0c" : "#fff";
      g.strokeStyle = c;
      g.lineCap = g.lineJoin = "round";
      if (q.id === "left" || q.id === "right") {
        const d = q.id === "left" ? -1 : 1;
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(q.x - d * 8, q.y - 17);
        g.lineTo(q.x + d * 9, q.y);
        g.lineTo(q.x - d * 8, q.y + 17);
        g.stroke();
      } else {
        const n = q.id === "run" ? 2 : 1;
        g.lineWidth = 5;
        for (let i = 0; i < n; i++) {
          const Y = q.y - 14 - (n - 1) * 7 + i * 14;
          g.beginPath();
          g.moveTo(q.x - 14, Y + 7);
          g.lineTo(q.x, Y - 6);
          g.lineTo(q.x + 14, Y + 7);
          g.stroke();
        }
        this.text(n > 1 ? "전력질주" : "걷기", q.x, q.y + q.r * 0.46, F(700, n > 1 ? 18 : 16), c, "center", 0);
      }
      g.lineCap = "butt";
      g.lineJoin = "miter";
    }
  }
  over(age: number, title: string, sub: string, good: boolean) {
    this.banner(age, title, good ? "#ffd98a" : "#ff7a84", good ? "rgba(255,180,72,.8)" : "rgba(255,40,56,.75)", sub, [], "");
  }

  // ═══ 술래(유진) 화면 ═══
  shooter(h: ShooterHud, t: number, R: { strikes: number; syllables: number }) {
    this.begin();
    const g = this.g, { LW: w, LH: H } = this, n = h.syl.length;
    if (h.phase === "intro") {
      this.box(0, 0, w, H, wash + ".35)");
      const a = clamp((h.u - 0.3) / 0.35) * (1 - clamp((h.u - 5.9) / 0.4));
      g.globalAlpha = a;
      this.big("무궁화 꽃이 피었습니다", w / 2, H * 0.3, 84, "#ffe6b4", "rgba(255,120,60,.85)", 34);
      g.globalAlpha = a * clamp((h.u - 1.1) / 0.4);
      this.text("눈을 뜬 뒤 움직인 네루만 쏘세요. 안 움직인 네루를 3번 맞히면 져요.", w / 2, H * 0.3 + 92, F(700, 24), "#fff", "center", 0.95);
      this.keyRow(H * 0.3 + 152, [{ keys: ["Space"], label: "외치기(꾹 누르면 쭉)" }, { keys: ["오른쪽 클릭"], label: "조준경" }, { keys: ["왼쪽 클릭"], label: "쏘기" }, { keys: ["Shift"], label: "숨 참기" }, { keys: ["휠"], label: "배율" }]);
      g.globalAlpha = 1;
    }
    if (h.phase === "shut" && h.eye < 0.5) {
      // 감은 눈 속: 외친 글자가 달아오름
      const sz = Math.min(104, w / 12.3), gp = sz * 0.33;
      let x = w / 2 - (10 * sz * 0.95 + 2 * gp) / 2;
      SHOUT.forEach((c, i) => {
        if (i === 3 || i === 5) x += gp;
        const X = x + sz * 0.475;
        x += sz * 0.95;
        if (i >= n) return;
        const d = h.syl[i], k = easeOut(d / 0.16), hot = i === n - 1 ? Math.exp(-d * 1.3) : 0;
        g.globalAlpha = k * (0.55 + 0.45 * hot);
        this.big(c, X, H * 0.47 - (1 - k) * 16, sz, `rgb(255,${Math.round(196 + 50 * hot)},${Math.round(176 + 58 * hot)})`, "rgba(255,92,60,.95)", 10 + 40 * hot, 1 + 0.34 * (1 - k));
      });
      g.globalAlpha = clamp(h.u / 0.4);
      const dn = h.press < 0.09 ? 1 : h.press < 0.18 ? 1 - (h.press - 0.09) / 0.09 : 0, ky = H * 0.65 + dn * 4;
      this.box(w / 2 - 84, H * 0.65 + 6, 168, 38, "#2a1216", 7);
      this.box(w / 2 - 84, ky, 168, 36, dn > 0.3 ? "#ffb59a" : "#6b3335", 7);
      this.text("SPACE", w / 2, ky + 19, F(800, 15), dn > 0.3 ? "#3a1010" : "#ffd8c8", "center", 0);
      this.text("톡 누르면 한 글자, 꾹 누르면 쭉", w / 2, H * 0.65 + 66, F(600, 15), "rgba(255,206,190,.85)", "center", 0);
      // 발소리: 소리 나는 쪽이 솟고, 가까울수록 높고 밝음
      const N = 128;
      for (let j = 0; j < N; j++) {
        const X = ((j + 0.5) / N) * w;
        let a = 0;
        for (const p of h.steps) {
          const sx = w / 2 + p.x * w * 0.47, pw = clamp(p.near, 0.12, 1.15), st = (t * 3.1 + p.ph) % 1;
          a += Math.exp(-(((X - sx) / (20 + 20 * pw)) ** 2)) * pw * Math.exp(-st * 4.2);
        }
        const hh = Math.round((3 + Math.min(1.5, a) * 92 * (0.55 + 0.45 * hash(j + Math.floor(t * 24) * 7))) / 4) * 4 + 2;
        g.globalAlpha = clamp(0.16 + a, 0, 0.95);
        this.box(X - 3, H - 78 - hh / 2, 6, hh, a > 0.75 ? "#ffd9bd" : a > 0.35 ? "#ff9f7c" : "#a8483f");
      }
      g.globalAlpha = 1;
      this.text("발소리", 28, H - 136, F(700, 15), "rgba(255,200,180,.85)", "left", 0);
      this.text(`${h.left}명 남음   ${clockText(h.time)}`, 28, 36, F(700, 18), "rgba(255,214,198,.9)", "left", 0);
      return;
    }
    const al = h.phase === "intro" ? 0 : clamp((h.eye - 0.55) / 0.3);
    if (al > 0) {
      g.globalAlpha = al;
      this.box(0, 0, w, 150, this.grad(0, 0, 0, 150, wash + ".62)", wash + "0)"));
      this.text(String(h.left), 34, 56, F(800, 58), "#fff");
      this.text("명 남음", 42 + this.width(String(h.left), F(800, 58)), 68, F(700, 20), "rgba(255,255,255,.85)");
      let x = 36;
      for (const [s, c] of [[`통과 ${h.passed}`, h.passed ? "#8dffcf" : "rgba(255,255,255,.8)"], [clockText(h.time), h.time < 20 ? "#ff8d92" : "rgba(255,255,255,.8)"], ["오발", h.strikes ? "#ff8d92" : "rgba(255,255,255,.8)"]]) {
        this.text(s, x, 104, F(600, 17), c);
        x += this.width(s, F(600, 17)) + 16;
      }
      this.strikes(x, 104, h.strikes, h.strikeAge, R.strikes);
      this.feed(h.feed, 36, 152, al);
      if (h.phase === "open") {
        // 눈 뜰 수 있는 시간: 양끝에서 가운데로 줄어드는 빛줄
        const f = clamp(h.openLeft), lo = f < 0.28, W = 190;
        this.box(w / 2 - W - 4, 20, W * 2 + 8, 12, "rgba(7,6,12,.6)");
        this.box(w / 2 - W, 25, W * 2, 2, "rgba(255,255,255,.2)");
        this.glow(lo ? "rgba(255,50,64,.95)" : "rgba(255,214,140,.8)", 12);
        g.globalAlpha = al * (lo ? 0.55 + 0.45 * Math.abs(Math.sin(t * 7)) : 1);
        this.box(w / 2 - W * f, 24, W * 2 * f, 4, lo ? "#ff4350" : "#ffe2a6");
        this.off();
        g.globalAlpha = al;
        if (h.canClose) this.keyRow(H - 34, [{ keys: ["Space"], label: "눈 감기" }, ...(h.on < 0.5 ? [{ keys: ["오른쪽 클릭"], label: "조준경" }] : [])]);
        if (h.on > 0.995) this.reticle(h);
        else if (h.on < 0.05) {
          this.box(w / 2 - 1, H / 2 - 1, 3, 3, "#fff");
          for (const [a, b, c, d] of [[-14, 0, 8, 1], [7, 0, 8, 1], [0, -14, 1, 8], [0, 7, 1, 8]]) this.box(w / 2 + a, H / 2 + b, c, d, "rgba(255,255,255,.8)");
        }
      }
      g.globalAlpha = 1;
    }
    if (!h.locked && !h.touch && h.phase !== "over") {
      this.box(0, H * 0.5 - 30, w, 60, this.grad(0, 0, w, 0, "rgba(7,6,12,.82)", "rgba(7,6,12,.82)"));
      this.text("화면을 클릭하면 마우스로 조준할 수 있어요", w / 2, H * 0.5 + 1, F(700, 22), "#ffe2a6", "center", 0);
    }
  }
  private reticle(h: ShooterHud) {
    const g = this.g, { LW: w, LH: H } = this, r = h.radius * H * (1 + h.kick * 0.05), K = "rgba(6,7,12,.95)";
    g.save();
    g.translate(w / 2, H / 2);
    const bar = (x: number, y: number, a: number, b: number) => this.box(Math.round(x), Math.round(y), Math.round(a), Math.round(b), K);
    for (let k = 0; k < 4; k++) {
      g.save();
      g.rotate((k * Math.PI) / 2);
      if (k !== 3) {
        g.fillStyle = K;
        g.beginPath();
        for (const [x, y] of [[0.97, -4], [0.56, -4], [0.52, -1], [0.52, 1], [0.56, 4], [0.97, 4]]) g.lineTo(r * x, y);
        g.fill();
      } else bar(r * 0.52, -1, r * 0.45, 2);
      bar(16, -1, r * 0.52 - 16, 2);
      g.restore();
    }
    for (let i = 1; i <= 5; i++) {
      const d = i * 30, m = [0, 30, 24, 18, 13, 9][i];
      for (const s of [-1, 1]) {
        bar(s * d - 1, -(i % 5 ? 6 : 10), 2, i % 5 ? 12 : 20);
        bar(s * m - 1, d - 4, 2, 8);
      }
      bar(-m, d - 1, m * 2, 2);
    }
    const hot = h.canFire ? "#ff3b45" : "#9aa0b4";
    if (h.canFire) this.glow("rgba(255,50,60,.9)", 5 + 7 * h.hold);
    for (const [x, y, a, b] of [[-2, -2, 4, 4], [-13, -1, 7, 2], [6, -1, 7, 2], [-1, -13, 2, 7], [-1, 6, 2, 7]]) this.box(x, y, a, b, hot);
    this.off();
    g.restore();
    const X = w / 2 - r * 1.13 - 30;
    this.text("거리", X, H / 2 - 42, F(600, 15), "#b3b8d8", "right", 0);
    this.text(h.target ? `${h.target.dist.toFixed(1)}m` : "—", X, H / 2 - 14, F(800, 27), h.target ? "#fff" : "#7c81a0", "right", 0);
    this.text("숨", X, H / 2 + 38, F(600, 15), h.hold > 0.1 ? "#9fd8ff" : "#b3b8d8", "right", 0);
    this.box(X - 120, H / 2 + 58, 120, 7, "rgba(255,255,255,.14)", 3.5);
    this.box(X - 120 * h.breath, H / 2 + 58, 120 * h.breath, 7, h.breath < 0.2 ? "#ff7680" : h.hold > 0.1 ? "#9fd8ff" : "#d5d9ee", 3.5);
    this.text(`${h.zoom}배`, X, H / 2 + 92, F(700, 17), "#b3b8d8", "right", 0);
    if (h.target) this.text(h.target.name, w / 2, H / 2 + r * 0.68, F(800, 21), "#fff", "center", 0.95);
  }
}
