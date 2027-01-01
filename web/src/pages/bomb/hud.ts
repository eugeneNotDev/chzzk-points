// 폭탄 돌리기 — 게임 위에 뜨는 글자들(자막 띠, 폭탄 든 사람, 생존 수, 화면 밖 폭탄, 대시·바나나 버튼).
// 매 프레임 바뀌는 게 많아서 React 대신 직접 요소를 만들어 고침. 모양은 Bomb.module.css
import { plain } from "./font";
import styles from "./Bomb.module.css";

export type Part = { s: string; z: number; c?: "gold" | "soft" | "red" | "brown"; thin?: boolean };
export type Cap = { key: string; parts: Part[]; tone: "red" | "cyan" | "yellow" | "dark"; at: string; bomb?: boolean; tick?: number; small?: boolean };
// 값이 눈에 띄게 달라졌을 때만 고침
const setVar = (e: HTMLElement, k: string, v: string) => {
  if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v);
};
const level = (v: number) => (Math.round(v * 8) / 8).toString();
const el = (tag: string, cls: string, parent?: HTMLElement) => {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.appendChild(e);
  return e;
};

export class Hud {
  root: HTMLDivElement;
  private caps = new Map<string, { key: string; box: HTMLElement }>();
  private aliveBox: HTMLElement;
  private aliveNum: HTMLElement;
  private chips: HTMLElement;
  private chipList: { box: HTMLElement; name: HTMLElement; key: string }[] = [];
  private arrows: HTMLElement[] = [];
  private red: HTMLElement;
  readonly action: HTMLButtonElement;
  private actionText: HTMLElement;
  private actionKey: HTMLElement;
  private mode = "";

  constructor(host: HTMLElement, bombUrl: (lit: boolean) => string, touch: boolean) {
    this.root = el("div", styles.hud, host) as HTMLDivElement;
    this.root.style.setProperty("--bomb", `url(${bombUrl(false)})`);
    this.root.style.setProperty("--bomb-lit", `url(${bombUrl(true)})`);
    this.red = el("div", styles.redEdge, this.root);
    this.aliveBox = el("div", styles.alive, this.root);
    el("span", "", this.aliveBox).textContent = "생존";
    this.aliveNum = el("b", "", this.aliveBox);
    this.chips = el("div", styles.chips, this.root);
    this.action = el("button", `${styles.action} ${touch ? styles.actionTouch : ""}`, this.root) as HTMLButtonElement;
    this.action.type = "button";
    this.actionText = el("b", "", this.action);
    this.actionKey = el("small", "", this.action);
  }
  // 1920×1080에서 1 — 화면 크기에 맞춰 글자도 같이 커지고 작아짐
  scale(w: number, h: number) {
    this.root.style.setProperty("--u", `${Math.max(0.36, Math.min(1.2, Math.sqrt((w * h) / (1920 * 1080)), w / 1000))}px`);
  }
  setCaps(list: Record<string, Cap | null>) {
    for (const [slot, c] of Object.entries(list)) {
      const had = this.caps.get(slot);
      if (had && had.key !== c?.key) {
        this.caps.delete(slot);
        had.box.classList.add(styles.capOut);
        setTimeout(() => had.box.remove(), 160);
      }
      if (!c) continue;
      let cur = this.caps.get(slot);
      if (!cur) {
        const box = el("div", `${styles.cap} ${styles[`cap_${c.tone}`]} ${c.small ? styles.capSmall : ""}`, this.root);
        box.dataset.at = c.at;
        el("i", styles.capBand, box);
        const row = el("div", styles.capRow, box);
        if (c.bomb) el("span", styles.capBomb, row);
        c.parts.forEach((p, i) => {
          const s = el("span", `${p.thin ? styles.capThin : ""} ${p.c ? styles[`c_${p.c}`] : ""}`, row);
          s.textContent = p.s;
          if (!p.thin && plain(p.s)) s.classList.add(styles.plain);
          s.style.fontSize = `calc(${p.z} * var(--u))`;
          s.style.animationDelay = `${0.06 + i * 0.05}s`;
        });
        this.caps.set(slot, (cur = { key: c.key, box }));
      }
      if (c.tick !== undefined) setVar(cur.box, "--tick", level(c.tick));
    }
  }
  setAlive(n: number | null) {
    this.aliveBox.hidden = n === null;
    if (n !== null && this.aliveNum.textContent !== String(n)) this.aliveNum.textContent = String(n);
  }
  setChips(list: { key: string; name: string; me: boolean; tick: number }[]) {
    while (this.chipList.length > list.length) this.chipList.pop()!.box.remove();
    list.forEach((c, i) => {
      let q = this.chipList[i];
      if (!q) {
        const box = el("div", styles.chip, this.chips);
        el("i", styles.chipBomb, box);
        this.chipList[i] = q = { box, name: el("span", "", box), key: "" };
      }
      if (q.key !== c.key) {
        q.key = c.key;
        q.name.textContent = c.name;
        q.name.classList.toggle(styles.plain, plain(c.name));
        q.box.classList.toggle(styles.chipMe, c.me);
        q.box.getAnimations().forEach((a) => a.cancel());
        q.box.animate([{ scale: "0.8", filter: "brightness(2.2)" }, { scale: "1.06", offset: 0.5 }, { scale: "1", filter: "none" }], { duration: 420, easing: "ease-out" });
      }
      setVar(q.box, "--tick", level(c.tick));
    });
  }
  setArrows(list: { x: number; y: number; a: number; tick: number }[]) {
    while (this.arrows.length > list.length) this.arrows.pop()!.remove();
    list.forEach((c, i) => {
      let q = this.arrows[i];
      if (!q) {
        this.arrows[i] = q = el("div", styles.arrow, this.root);
        el("i", "", q);
        el("span", "", q);
      }
      q.style.transform = `translate(${c.x}px, ${c.y}px)`;
      q.style.setProperty("--a", `${c.a}rad`);
      setVar(q, "--tick", level(c.tick));
    });
  }
  setRed(k: number) {
    const v = (Math.round(k * 12) / 12).toFixed(2);
    if (this.red.style.opacity !== v) this.red.style.opacity = v;
  }
  // cool: 남은 쿨타임 비율(0이면 쓸 수 있음), left: 가운데에 보일 남은 초
  setAction(mode: "dash" | "peel" | null, cool = 0, left = "", key = "") {
    this.action.hidden = !mode;
    if (!mode) return;
    if (this.mode !== mode) {
      this.mode = mode;
      this.action.dataset.mode = mode;
    }
    const label = left || (mode === "dash" ? "대시" : "바나나");
    if (this.actionText.textContent !== label) this.actionText.textContent = label;
    if (this.actionKey.textContent !== key) this.actionKey.textContent = key;
    this.action.classList.toggle(styles.actionReady, cool <= 0);
    setVar(this.action, "--p", (Math.round((1 - cool) * 60) / 60).toFixed(3));
  }
  dispose() {
    this.root.remove();
  }
}
