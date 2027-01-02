// 늑대와 양떼 게임 서버 — 서울(AWS Lightsail)에서 도는 쪽. 규칙·판정은 전부 src/의 것을 그대로 씀.
// 앞에 Caddy가 https를 맡고, 여기는 127.0.0.1에서만 받음.
// - 폭탄 돌리기(/bomb/…, src/bomb/)와 무궁화 꽃이 피었습니다(/mugung/…, src/mugung/)는 같은 서버의 다른 방
// - GET /health → "ok" · GET /live → {live} · GET /ws → 웹소켓(허용한 사이트에서만)
// 그림 파일(맵·캐릭터)은 예전처럼 Cloudflare(workers.dev)에서 받음 — 여기엔 없음.
import { createServer } from "node:http";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { WebSocketServer, type WebSocket as NodeSocket } from "ws";
import { Room, type Env } from "../src/index";
import { BombRoom } from "../src/bomb/room";
import { MugungRoom } from "../src/mugung/room";

const PORT = Number(process.env.PORT || 8787);
const DATA = process.env.DATA_FILE || "./data.json"; // 방송 관전 주소 열쇠, 고른 규칙(1대·2대)
const need = (k: string) => {
  const v = process.env[k]?.trim();
  if (!v) throw new Error(`${k} 값이 없어요`);
  return v;
};
const env = {
  ME_URL: need("ME_URL"),
  REWARD_URL: need("REWARD_URL"),
  OWNER_ID: need("OWNER_ID"),
  ALLOWED_ORIGINS: need("ALLOWED_ORIGINS"),
  REWARD_SECRET: process.env.REWARD_SECRET?.trim(),
  DEV_AUTH: process.env.DEV_AUTH,
} as unknown as Env;

const store: Record<string, unknown> = existsSync(DATA) ? JSON.parse(readFileSync(DATA, "utf8")) : {};
const ctx = {
  storage: {
    get: async (k: string) => store[k],
    put: async (k: string, v: unknown) => {
      store[k] = v;
      // 쓰는 도중 꺼져도 파일이 깨지지 않게 옆에 쓰고 바꿔 끼움
      writeFileSync(`${DATA}.tmp`, JSON.stringify(store), { mode: 0o600 });
      renameSync(`${DATA}.tmp`, DATA);
    },
  },
  blockConcurrencyWhile: <T>(fn: () => Promise<T>) => fn(),
  waitUntil: (p: Promise<unknown>) => void p.catch((e) => console.error(e)),
};
const room = new Room(ctx as never, env);
// 주소 앞부분 → 방
const rooms: Record<string, { attach(ws: WebSocket): void; live(): boolean }> = {
  "": room,
  "/bomb": new BombRoom(ctx.storage as never, env),
  "/mugung": new MugungRoom(ctx.storage as never, env),
};
const roomAt = (path: string, end: string) => (path.endsWith(end) ? rooms[path.slice(0, -end.length)] : undefined);

const http = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  if (path === "/health") return void res.end("ok");
  const at = roomAt(path, "/live");
  if (at) {
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" });
    return void res.end(JSON.stringify({ live: at.live() }));
  }
  res.writeHead(404).end("not found");
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());
const alive = new WeakSet<NodeSocket>();
http.on("upgrade", (req, socket, head) => {
  socket.on("error", () => socket.destroy());
  const at = roomAt((req.url ?? "/").split("?")[0], "/ws");
  if (!at || (env.DEV_AUTH !== "1" && !allowed.includes(req.headers.origin ?? "")) || wss.clients.size >= 200) {
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    alive.add(ws);
    ws.on("pong", () => alive.add(ws));
    // ws 패키지의 소켓도 addEventListener·send·close가 브라우저 것과 같아서 그대로 넘김
    at.attach(ws as unknown as WebSocket);
  });
});
// 인터넷이 말없이 끊긴 연결 정리(20초마다 확인)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) {
      ws.terminate();
      continue;
    }
    alive.delete(ws);
    ws.ping();
  }
}, 20_000);

process.on("uncaughtException", (e) => console.error("처리 못 한 오류", e));
process.on("unhandledRejection", (e) => console.error("처리 못 한 오류", e));
http.listen(PORT, "127.0.0.1", () => console.log(`게임 서버 시작 (포트 ${PORT})`));
