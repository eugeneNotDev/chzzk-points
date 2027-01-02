// 시참 게임 방의 공통 부분 — 연결·로그인 확인·옷 확인·명단 보내기·보상 보내기. 규칙과 판정은 게임마다 따로(bomb/game.ts, mugung/game.ts).
// 서울 서버(server/main.ts)에서 늑대와 양떼 방과 나란히 돎.
import type { Env } from "./index";
import { DYE_COUNT, LOOK_LIMITS, wearable } from "./looks";

export type Look = { body: number; eyes: number; outfit: number; hair: number; acc: number; skin: number; oc: number; hc: number; ac: number };
export const DEFAULT_LOOK: Look = { body: 0, eyes: 0, outfit: 0, hair: 0, acc: -1, skin: -1, oc: 0, hc: 0, ac: 0 };
// 연습 상대 이름과 옷 — 옷 번호는 chars/index.json에 있는 범위 안에서만
export const BOT_NAMES = ["졸린감자", "삐약이집사", "대나무숲", "토깽이", "여우비", "왕밤빵", "송곳니", "천사표", "라면국물", "귤까먹는중", "밤샘알바", "퇴근요정"];
export const botLook = (i: number): Look => {
  const hood = [132, 133, 134, 135];
  return { ...DEFAULT_LOOK, body: i % 4, hair: (i * 23 + 9) % 150, outfit: i % 3 === 0 ? hood[Math.floor(i / 3) % 4] : (i * 31 + 7) % 130, oc: i % 5 === 4 ? 1 + (i % 11) : 0 };
};

export type Stats = Record<string, number>;
export type PartyResult = { practice: boolean; players: { id: string; place: number; bot: boolean; reward: number }[] };
export interface PartyGame {
  t: number;
  phase: string;
  readonly running: boolean;
  noReward: string;
  result: PartyResult | null;
  players: Map<string, unknown>;
  join(id: string, name: string): unknown;
  disconnect(id: string): void;
  setJoined(id: string, on: boolean): void;
  setLook(id: string, look: Look): void;
  prune(): boolean;
  isLive(ownerId: string): boolean;
  tick(dt: number): void;
  abort(): void;
  snapshot(): unknown;
  roster(): object;
  statsOf(id: string): Stats; // 업적용 기록
}
type Store = { get<T>(k: string): Promise<T | undefined>; put(k: string, v: unknown): Promise<void> };
export type Conn = { ws: WebSocket; id: string | null; watch: boolean; admin: boolean; owned?: { at: number; set: Set<string> }; lookSeq: number };

export abstract class PartyRoom<G extends PartyGame> {
  conns = new Set<Conn>();
  timer: ReturnType<typeof setInterval> | null = null;
  dirty = false;
  last = 0;
  acc = 0;
  watchSound = false; // 방송 화면에서도 소리를 낼지(주인이 고름)

  constructor(
    public game: G,
    private kind: "bomb" | "mugung",
    private label: string,
    private rules: { tickHz: number },
    private store: Store,
    protected env: Env,
  ) {
    game.noReward = env.OWNER_ID;
    void store.get<boolean>(`${kind}Sound`).then((v) => (this.watchSound = v === true));
  }

  // 게임마다 다른 조작
  protected abstract act(conn: Conn, id: string, m: Record<string, unknown>): void;
  // 관리자 단추 — 시작이 안 됐으면 이유를 돌려줌
  protected abstract command(id: string, cmd: string): string | null;

  attach(ws: WebSocket) {
    const conn: Conn = { ws, id: null, watch: false, admin: false, lookSeq: 0 };
    this.conns.add(conn);
    const wait = setTimeout(() => {
      if (!conn.id && !conn.watch) ws.close(4001, "auth_timeout");
    }, 10_000);
    ws.addEventListener("message", (ev) => {
      this.onMessage(conn, ev.data).catch((e) => console.error(`${this.label} 메시지 오류`, e));
    });
    const bye = () => {
      clearTimeout(wait);
      if (!this.conns.delete(conn)) return;
      if (conn.id && ![...this.conns].some((c) => c.id === conn.id)) {
        this.game.disconnect(conn.id);
        this.dirty = true;
      }
    };
    ws.addEventListener("close", bye);
    ws.addEventListener("error", bye);
    if (!this.timer) {
      this.last = performance.now();
      this.timer = setInterval(() => this.loop(), 1000 / this.rules.tickHz);
    }
  }

  live() {
    return this.game.isLive(this.env.OWNER_ID);
  }

  // 타이머가 조금 밀려도 게임 시간이 진짜 시간과 어긋나지 않게 밀린 만큼 더 돌림
  loop() {
    const now = performance.now(), step = 1 / this.rules.tickHz;
    this.acc = Math.min(this.acc + (now - this.last) / 1000, 0.5);
    this.last = now;
    const phase = this.game.phase;
    let ran = false;
    while (this.acc >= step - 0.001) {
      this.acc -= step;
      this.game.tick(step);
      ran = true;
    }
    if (!ran) return;
    if (phase !== "end" && this.game.phase === "end" && this.game.result) void this.pay(this.game.result);
    if (this.game.phase !== phase || this.game.prune()) this.dirty = true;
    if (this.game.phase !== "lobby") this.broadcast(this.game.snapshot());
    if (this.dirty) {
      this.dirty = false;
      this.broadcast(this.roster());
    }
    // 아무도 없고 판도 안 돌면 쉼 — 자리 비운 사람 정리까지 끝나야 멈춤
    if (!this.conns.size && !this.game.running && !this.game.players.size) {
      clearInterval(this.timer!);
      this.timer = null;
    }
  }
  // 판 결과 보내기 — 팬보드 party-reward 함수가 판 번호로 한 번만 지급(두 번 보내도 중복 없음). 연습 판은 안 보냄.
  // 새로 달성한 업적을 돌려주면 그 사람 화면에 알려 줌
  async pay(result: PartyResult) {
    const real = result.players.filter((p) => !p.bot);
    const players = real.map((p) => ({ id: p.id, place: p.place, amount: p.reward, stats: this.game.statsOf(p.id) }));
    if (result.practice || !players.length) return;
    if (!this.env.REWARD_SECRET) return console.error(`REWARD_SECRET이 없어 ${this.label} 보상을 보내지 않았어요`);
    const body = JSON.stringify({ game: this.kind, gameId: crypto.randomUUID(), players });
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(this.env.REWARD_URL.replace(/wolf-reward$/, "party-reward"), {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-wolf-secret": this.env.REWARD_SECRET },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) {
          const out = (await res.json().catch(() => null)) as { achieved?: Record<string, string[]> } | null;
          for (const c of this.conns) {
            const ids = c.id ? out?.achieved?.[c.id] : undefined;
            if (ids?.length) this.send(c.ws, { t: "ach", ids });
          }
          return;
        }
        console.error(`${this.label} 보상 실패 ${res.status}: ${await res.text()}`);
        if (res.status < 500) return;
      } catch (e) {
        console.error(`${this.label} 보상 요청 오류`, e);
      }
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  roster() {
    return { ...this.game.roster(), at: this.game.t, ws: this.watchSound };
  }

  send(ws: WebSocket, m: unknown) {
    try {
      ws.send(typeof m === "string" ? m : JSON.stringify(m));
    } catch {
      /* 끊긴 연결 — close에서 정리됨 */
    }
  }
  broadcast(m: unknown) {
    const s = JSON.stringify(m);
    for (const c of this.conns) if (c.id || c.watch) this.send(c.ws, s);
  }

  async onMessage(conn: Conn, data: unknown) {
    if (typeof data !== "string" || data.length > 2000) return;
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (m.t === "auth") return this.auth(conn, m);
    const id = conn.id;
    if (!id) return;
    switch (m.t) {
      case "join":
        this.game.setJoined(id, m.on === true);
        this.dirty = true;
        return;
      case "look":
        return this.look(conn, id, m.look as Record<string, unknown> | undefined);
      case "admin": {
        if (!conn.admin) return;
        if (m.cmd === "abort") this.game.abort();
        else if (m.cmd === "sound") {
          this.watchSound = m.on === true;
          await this.store.put(`${this.kind}Sound`, this.watchSound);
        } else {
          const err = this.command(id, String(m.cmd));
          if (err) this.send(conn.ws, { t: "err", error: err });
        }
        this.dirty = true;
        return;
      }
      default:
        this.act(conn, id, m);
    }
  }

  private async look(conn: Conn, id: string, v: Record<string, unknown> | undefined) {
    const num = (k: string, lo: number, hi: number, none: number) => {
      const n = Number(v?.[k]);
      return Number.isInteger(n) && n >= lo && n < hi ? n : none;
    };
    const L = LOOK_LIMITS;
    const want: Look = {
      body: num("body", 0, L.body, 0), eyes: num("eyes", 0, L.eyes, 0), outfit: num("outfit", 0, L.outfit, 0), hair: num("hair", 0, L.hair, 0), acc: num("acc", -1, L.acc, -1), skin: num("skin", -1, L.skin, -1),
      oc: num("oc", 0, DYE_COUNT, 0), hc: num("hc", 0, DYE_COUNT, 0), ac: num("ac", 0, DYE_COUNT, 0),
    };
    const seq = ++conn.lookSeq;
    const ok = await this.allowed(conn, id, want, seq);
    if (seq !== conn.lookSeq || conn.id !== id) return;
    this.game.setLook(id, ok);
    this.dirty = true;
  }
  // 옷장에 없는 옷이면 기본 옷으로 — 늑대와 양떼 방과 같은 규칙(옷장을 같이 씀)
  private async allowed(conn: Conn, id: string, want: Look, seq: number): Promise<Look> {
    if (conn.admin || !this.env.REWARD_SECRET) return want;
    const same = (a: Look) => (Object.keys(want) as (keyof Look)[]).every((k) => a[k] === want[k]);
    if (same(wearable(want, new Set()))) return want;
    const had = conn.owned && wearable(want, conn.owned.set);
    if (had && same(had)) return had;
    const wait = conn.owned ? conn.owned.at + 2000 - Date.now() : 0;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (seq !== conn.lookSeq) return want;
    try {
      const res = await fetch(this.env.REWARD_URL.replace(/wolf-reward$/, "wolf-closet"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-wolf-secret": this.env.REWARD_SECRET },
        body: JSON.stringify({ action: "owned", id }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(String(res.status));
      conn.owned = { at: Date.now(), set: new Set(((await res.json()) as { owned: string[] }).owned) };
      return wearable(want, conn.owned.set);
    } catch (e) {
      console.error("옷장 확인 실패", e);
      return had ?? want;
    }
  }

  // 방송 화면(OBS) 주소의 열쇠 — 게임마다 따로 둠
  private async watchKey() {
    const name = `${this.kind}WatchKey`;
    let key = await this.store.get<string>(name);
    if (!key) {
      key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" })[c]!);
      await this.store.put(name, key);
    }
    return key;
  }

  private async auth(conn: Conn, m: Record<string, unknown>) {
    if (conn.id || conn.watch) return;
    const { env } = this, hello = { t: "hello", rules: this.rules, owner: env.OWNER_ID };
    if (m.watch === true) {
      if (typeof m.key !== "string" || m.key !== (await this.watchKey())) return conn.ws.close(4003, "bad_key");
      conn.watch = true;
      this.send(conn.ws, { ...hello, id: null, admin: false });
      return this.send(conn.ws, this.roster());
    }
    let id = "", name = "";
    if (env.DEV_AUTH === "1" && typeof m.dev === "string") {
      id = m.dev === "owner" ? env.OWNER_ID : `dev-${m.dev}`;
      name = m.dev === "owner" ? "유진 알파" : m.dev;
    } else {
      const res = await fetch(env.ME_URL, { headers: { Authorization: `Bearer ${typeof m.token === "string" ? m.token : ""}`, Origin: "https://eugene4lpha.com" } }).catch(() => null);
      const me = res?.ok ? ((await res.json()) as { channelId?: string; channelName?: string }) : null;
      if (!me?.channelId) {
        this.send(conn.ws, { t: "err", error: res?.status === 403 ? "banned" : "unauthorized" });
        return conn.ws.close(4003, "unauthorized");
      }
      id = me.channelId;
      name = me.channelName ?? "플레이어";
    }
    // 확인하는 사이 끊겼거나 두 번 보낸 경우
    if (!this.conns.has(conn) || conn.id) return;
    for (const c of this.conns)
      if (c !== conn && c.id === id) {
        c.id = null;
        c.ws.close(4000, "replaced");
      }
    conn.id = id;
    conn.admin = id === env.OWNER_ID;
    this.game.join(id, name);
    this.send(conn.ws, { ...hello, id, admin: conn.admin, watchKey: conn.admin ? await this.watchKey() : undefined });
    this.send(conn.ws, this.roster());
    this.dirty = true;
  }
}
