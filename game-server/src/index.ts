// 늑대와 양떼 게임 서버 (Cloudflare Worker + Durable Object).
// - GET /ws        → 웹소켓. 연결 후 첫 메시지로 {t:"auth", token} 을 보내야 함(팬보드 로그인 토큰)
// - GET /health    → "ok"
// - GET /live      → {live} 주인이 참가를 눌러 모집 중이거나 판이 진행 중인지(사이트 메뉴의 "진행 중" 표시용, 로그인 없이)
// - 그 밖의 경로   → assets/ 폴더의 그림 파일(맵·캐릭터). 구매한 도트라 git에는 안 올리고 배포할 때만 같이 올림.
// 방(판)은 하나뿐이라 Durable Object 하나("main")가 모든 연결과 판정을 맡음.
import { DurableObject } from "cloudflare:workers";
import { Game, type MapData, type Result } from "./game";
import { RULES, RULES2 } from "./rules";
import { DYE_COUNT, LOOK_LIMITS, wearable } from "./looks";
import { MAPS } from "./maps";

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ME_URL: string; // 팬보드 me 함수 주소 — 로그인 토큰 확인용
  OWNER_ID: string; // 주인(유진 알파) channelId
  ALLOWED_ORIGINS: string; // 쉼표로 구분. 웹소켓을 열 수 있는 사이트 주소
  DEV_AUTH?: string; // "1"이면 로컬 테스트용 가짜 로그인 허용(배포에선 절대 켜지 말 것)
  REWARD_URL: string; // 팬보드 wolf-reward 함수 주소 — 승리 보상 지급
  REWARD_SECRET?: string; // wolf-reward 함수와 같은 비밀값(wrangler secret put REWARD_SECRET). 없으면 보상 안 보냄
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/health") return new Response("ok");
    if (url.pathname === "/live") {
      const live = await env.ROOM.get(env.ROOM.idFromName("main")).live();
      return Response.json({ live }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/ws") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
      const origin = req.headers.get("Origin") ?? "";
      const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());
      if (env.DEV_AUTH !== "1" && !allowed.includes(origin)) return new Response("forbidden", { status: 403 });
      return env.ROOM.get(env.ROOM.idFromName("main")).fetch(req);
    }
    return new Response("not found", { status: 404 });
  },
};

type Conn = { ws: WebSocket; id: string | null; name: string; watch: boolean; admin: boolean; owned?: { at: number; set: Set<string> }; lookSeq: number };

export class Room extends DurableObject<Env> {
  game: Game;
  conns = new Set<Conn>();
  timer: ReturnType<typeof setInterval> | null = null;
  rosterDirty = false;
  tickCount = 0;
  startedAt = Date.now(); // 상태마다 보낸 시각을 붙여서, 인터넷이 밀려도 화면이 원래 간격대로 이어 그리게

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.game = new Game(MAPS, env.OWNER_ID);
    // 고른 규칙(1대·2대)은 모두 나갔다 와도 그대로
    void ctx.blockConcurrencyWhile(async () => this.game.setHits((await ctx.storage.get<number>("hits")) ?? 1));
  }

  async fetch(_req: Request): Promise<Response> {
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    this.attach(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  // 새로 들어온 연결 하나를 맡음 — 서울 서버(server/main.ts)도 이걸 부름
  attach(server: WebSocket) {
    const conn: Conn = { ws: server, id: null, name: "", watch: false, admin: false, lookSeq: 0 };
    this.conns.add(conn);
    // 10초 안에 로그인 확인이 안 되면 끊음
    const authTimeout = setTimeout(() => {
      if (!conn.id && !conn.watch) server.close(4001, "auth_timeout");
    }, 10_000);
    server.addEventListener("message", (ev) => {
      this.onMessage(conn, ev.data).catch((err) => console.error("message error", err));
    });
    const onClose = () => {
      clearTimeout(authTimeout);
      this.conns.delete(conn);
      if (conn.id && ![...this.conns].some((c) => c.id === conn.id && !c.watch)) {
        this.game.disconnect(conn.id);
        this.rosterDirty = true;
      }
      if (this.conns.size === 0) this.stopLoop();
    };
    server.addEventListener("close", onClose);
    server.addEventListener("error", onClose);
    this.startLoop();
  }

  // 메뉴 "진행 중" — 주인이 참가를 눌러 둔 상태(모집 중)이거나 판이 도는 중. 혼자 하는 연습은 빼고.
  // 아무도 없으면 loop가 멈춰 있어서, 자리 비운 사람 정리를 여기서도 함
  live(): boolean {
    if (this.game.pruneAway()) this.rosterDirty = true;
    return this.game.isLive(this.env.OWNER_ID, this.conns.size > 0);
  }

  startLoop() {
    if (this.timer) return;
    this.timer = setInterval(() => this.loop(), 1000 / RULES.tickHz);
  }

  stopLoop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  loop() {
    this.tickCount++;
    const wasPhase = this.game.phase;
    this.game.tick(1 / RULES.tickHz);
    if (this.game.phase !== wasPhase) this.rosterDirty = true;
    if (this.tickCount % 40 === 0 && this.game.pruneAway()) this.rosterDirty = true;
    if (wasPhase !== "end" && this.game.phase === "end" && this.game.result) this.ctx.waitUntil(this.payRewards(this.game.result));
    if (this.rosterDirty) {
      this.rosterDirty = false;
      this.broadcast(this.game.roster());
    }
    if (this.game.phase !== "lobby") {
      this.broadcast({ ...this.game.snapshot(), ts: Date.now() - this.startedAt });
      if (this.tickCount % 5 === 0) this.sendPrivate();
    }
  }

  // 판 결과 보내기 — 팬보드 wolf-reward 함수가 네루 승리 보상을 판 번호로 한 번만 지급하고 전적도 남김
  // 퀘스트 보너스·업적도 같이 처리하고, 이번 판에 새로 달성한 업적을 돌려주면 그 사람 화면에 알려 줌
  // (두 번 보내도 중복 없음). 연습 판은 보상·전적 모두 없음.
  async payRewards(result: Result) {
    if (result.practice) return;
    const rewards = result.players.filter((p) => p.reward > 0).map((p) => ({ id: p.id, amount: p.reward }));
    const players = result.players.map((p) => ({ id: p.id, role: p.role, survived: p.survived, tasks: p.tasks, reward: p.reward, quest: p.quest, bonus: p.bonus, stats: p.stats }));
    if (!players.length) return;
    if (!this.env.REWARD_SECRET) {
      console.error("REWARD_SECRET이 없어 승리 보상을 보내지 않았어요");
      return;
    }
    const body = JSON.stringify({ gameId: crypto.randomUUID(), rewards, result: { map: result.map, winner: result.winner, players } });
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(this.env.REWARD_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-wolf-secret": this.env.REWARD_SECRET },
          body,
        });
        if (res.ok) {
          const out = (await res.json().catch(() => null)) as { achieved?: Record<string, string[]> } | null;
          for (const c of this.conns) {
            const ids = c.id && !c.watch ? out?.achieved?.[c.id] : undefined;
            if (ids?.length) this.send(c.ws, JSON.stringify({ t: "ach", ids }));
          }
          return;
        }
        console.error(`승리 보상 실패 ${res.status}: ${await res.text()}`);
        if (res.status < 500) return;
      } catch (e) {
        console.error("승리 보상 요청 오류", e);
      }
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }

  broadcast(msg: unknown) {
    const s = JSON.stringify(msg);
    for (const c of this.conns) if (c.id || c.watch) this.send(c.ws, s);
  }

  sendPrivate() {
    let owner: string | null | undefined; // 방송 관전 화면은 주인 시점 — 주인의 끝낸 임무·숨기 횟수 등을 같이 받음(HUD "내 임무"·안내 문구용)
    for (const c of this.conns) {
      if (c.watch) {
        if (owner === undefined) {
          const st = this.game.privateState(this.env.OWNER_ID);
          owner = st ? JSON.stringify(st) : null;
        }
        if (owner) this.send(c.ws, owner);
        continue;
      }
      if (!c.id) continue;
      const st = this.game.privateState(c.id);
      if (st) this.send(c.ws, JSON.stringify(st));
    }
  }

  send(ws: WebSocket, s: string) {
    try {
      ws.send(s);
    } catch {
      /* 끊긴 연결 — close 이벤트에서 정리됨 */
    }
  }

  async onMessage(conn: Conn, data: string | ArrayBuffer) {
    if (typeof data !== "string" || data.length > 2000) return;
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (m.t === "auth") return this.auth(conn, m);
    if (!conn.id) return;
    const id = conn.id;
    switch (m.t) {
      case "in":
        this.game.input(id, Number(m.x), Number(m.y));
        break;
      case "pos":
        this.game.pos(id, Number(m.x), Number(m.y));
        break;
      case "act":
        this.game.act(id, m.on === true, typeof m.k === "string" ? m.k : undefined, typeof m.x === "number" ? m.x : undefined, typeof m.y === "number" ? m.y : undefined);
        break;
      case "skill":
        this.game.skill(id, m.ok === true);
        break;
      case "locker":
        this.game.locker(id);
        break;
      case "sprint":
        this.game.sprint(id, typeof m.d === "number" ? m.d : undefined, typeof m.x === "number" ? m.x : undefined, typeof m.y === "number" ? m.y : undefined);
        break;
      case "emote":
        this.game.emote(id, Number(m.k));
        break;
      case "item":
        this.game.useItem(id, typeof m.d === "number" ? m.d : undefined);
        break;
      case "join":
        this.game.setJoined(id, m.on === true);
        this.rosterDirty = true;
        break;
      case "look": {
        const look = m.look as Record<string, unknown> | undefined;
        const pick = (k: keyof typeof LOOK_LIMITS, none = 0) => {
          const v = Number(look?.[k]);
          return Number.isInteger(v) && v >= (k === "acc" || k === "skin" ? -1 : 0) && v < LOOK_LIMITS[k] ? v : none;
        };
        const dye = (k: "oc" | "hc" | "ac") => {
          const v = Number(look?.[k]);
          return Number.isInteger(v) && v >= 0 && v < DYE_COUNT ? v : 0;
        };
        const want = { body: pick("body"), eyes: pick("eyes"), outfit: pick("outfit"), hair: pick("hair"), acc: pick("acc", -1), skin: pick("skin", -1), oc: dye("oc"), hc: dye("hc"), ac: dye("ac") };
        const seq = ++conn.lookSeq;
        const ok = await this.allowedLook(conn, id, want, seq);
        if (seq !== conn.lookSeq || conn.id !== id) return; // 확인하는 사이 다시 갈아입었거나 나감
        this.game.setLook(id, ok);
        this.rosterDirty = true;
        break;
      }
      case "admin": {
        if (!conn.admin) return;
        if (m.cmd === "start" || m.cmd === "practice" || m.cmd === "wolfpractice") {
          const err = this.game.start(m.cmd === "practice", m.cmd === "wolfpractice");
          if (err) this.send(conn.ws, JSON.stringify({ t: "err", error: err }));
        } else if (m.cmd === "abort") this.game.abort();
        else if (m.cmd === "hits") {
          this.game.setHits(Number(m.n));
          await this.ctx.storage.put("hits", this.game.hits);
        }
        else if (m.cmd === "wolf" && typeof m.id === "string") this.game.setWolf(m.id);
        else if (m.cmd === "give" && typeof m.k === "string") this.game.giveTest(id, m.k);
        this.rosterDirty = true;
        break;
      }
    }
  }

  // 옷장에 없는 옷이면 기본 옷으로. 관리자는 전부 입을 수 있음
  // 방금 상자에서 뽑은 옷일 수 있어서, 목록에 없으면 다시 받아 봄(2초에 한 번까지 — 그 안이면 기다렸다가)
  private async allowedLook<T extends Parameters<typeof wearable>[0]>(conn: Conn, id: string, want: T, seq: number): Promise<T> {
    if (conn.admin || !this.env.REWARD_SECRET) return want;
    const same = (a: T) => a.hair === want.hair && a.outfit === want.outfit && a.acc === want.acc && a.skin === want.skin;
    const had = conn.owned && wearable(want, conn.owned.set);
    if (had && same(had)) return had;
    if (same(wearable(want, new Set()))) return want; // 기본 옷뿐이면 물어볼 것도 없음
    const wait = conn.owned ? conn.owned.at + 2000 - Date.now() : 0;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (seq !== conn.lookSeq) return want; // 기다리는 사이 또 갈아입음 — 부른 쪽에서 버림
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
      return had ?? want; // 팬보드가 잠깐 안 될 때 다 같이 옷이 벗겨지지 않게
    }
  }

  // 방송용 관전 주소의 열쇠 — OBS 브라우저는 팬보드 로그인이 없어서, 주소에 붙은 이 값으로 관전만 허용.
  // 처음 필요할 때 무작위로 만들어 이 방 저장소에 보관(주인에게만 알려줌)
  private async watchKey() {
    let key = await this.ctx.storage.get<string>("watchKey");
    if (!key) {
      const b = crypto.getRandomValues(new Uint8Array(18));
      key = btoa(String.fromCharCode(...b)).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" })[c]!);
      await this.ctx.storage.put("watchKey", key);
    }
    return key;
  }

  async auth(conn: Conn, m: Record<string, unknown>) {
    if (conn.id || conn.watch) return;
    // 관전 열쇠로 들어오는 방송 화면(OBS) — 로그인 없이 보기만
    if (m.watch === true && typeof m.key === "string" && m.key.length > 0) {
      if (m.key !== (await this.watchKey())) return conn.ws.close(4003, "bad_key");
      conn.watch = true;
      // 방송 화면은 주인 캐릭터를 따라감(follow)
      this.send(conn.ws, JSON.stringify({ t: "hello", you: null, id: null, admin: false, rules: RULES, rules2: RULES2, follow: this.env.OWNER_ID }));
      this.send(conn.ws, JSON.stringify(this.game.roster()));
      return;
    }
    const token = typeof m.token === "string" ? m.token : "";
    let channelId = "";
    let channelName = "";
    if (this.env.DEV_AUTH === "1" && typeof m.dev === "string") {
      // 로컬 테스트용: dev 이름 그대로 사람 하나로 취급("owner"는 주인 취급)
      channelId = m.dev === "owner" ? this.env.OWNER_ID : `dev-${m.dev}`;
      channelName = m.dev;
    } else {
      const res = await fetch(this.env.ME_URL, {
        headers: { Authorization: `Bearer ${token}`, Origin: "https://eugene4lpha.com" },
      }).catch(() => null);
      if (!res || !res.ok) {
        this.send(conn.ws, JSON.stringify({ t: "err", error: res?.status === 403 ? "banned" : "unauthorized" }));
        conn.ws.close(4003, "unauthorized");
        return;
      }
      const me = (await res.json()) as { channelId?: string; channelName?: string };
      if (!me.channelId) return conn.ws.close(4003, "unauthorized");
      channelId = me.channelId;
      channelName = me.channelName ?? "플레이어";
    }
    conn.admin = channelId === this.env.OWNER_ID;
    if (m.watch === true) {
      // 방송용 관전 화면은 주인만
      if (!conn.admin) return conn.ws.close(4003, "forbidden");
      conn.watch = true;
    } else {
      // 같은 사람이 다른 탭으로 다시 들어오면 예전 연결은 끊음
      for (const c of this.conns) {
        if (c !== conn && c.id === channelId && !c.watch) {
          c.id = null;
          c.ws.close(4000, "replaced");
        }
      }
      conn.id = channelId;
      conn.name = channelName;
      this.game.join(channelId, channelName);
    }
    const me = conn.id ? this.game.players.get(conn.id) : null;
    const watchKey = conn.admin ? await this.watchKey() : undefined;
    this.send(conn.ws, JSON.stringify({ t: "hello", you: me ? me.idx : null, id: conn.id, admin: conn.admin, rules: RULES, rules2: RULES2, watchKey, follow: this.env.OWNER_ID }));
    this.send(conn.ws, JSON.stringify(this.game.roster()));
    this.rosterDirty = true;
  }
}
