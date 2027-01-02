// 시참 게임(폭탄 돌리기·무궁화)의 서버 연결 — 접속·재접속·시각 맞추기만 맡고, 받은 내용을 어떻게 쓸지는 게임마다(bomb.ts, mugung.ts).
import { getToken } from "./auth";
import type { Look } from "./wolf";

const DEV_NAME = import.meta.env.VITE_WOLF_DEV === "1" ? new URLSearchParams(location.search).get("dev") : null;
export const GAME_HTTP: string = import.meta.env.VITE_WOLF_HTTP || "https://game.eugene4lpha.com";

// 연결 상태 — 게임 상태(State)에 같이 들어감
export type Link = {
  status: "idle" | "connecting" | "open" | "closed" | "error";
  error: string | null;
  watch: boolean;
};
export const LINK_ERROR: Record<string, string> = {
  unauthorized: "로그인 정보를 확인하지 못했어요. 다시 로그인해 주세요.",
  banned: "이용이 제한된 계정이에요.",
  replaced: "다른 탭에서 게임에 들어와서 이 화면은 연결을 끊었어요.",
  bad_key: "방송 화면 주소가 맞지 않아요. 관리자 화면에서 다시 복사해 주세요.",
  auth_timeout: "연결이 늦어졌어요. 새로고침해 주세요.",
};
export type SeatedPlayer = { i: number; id: string; n: string; look: Look; j: boolean; c: boolean; in: boolean; bot: boolean };

// 서버 시각 맞추기 — 가장 빨리 온 것을 기준으로 삼음
export class Clock {
  raws: number[] = [];
  base = 0; // 서버 초 → 내 시각(ms)
  late = 0; // 요즘 가장 늦게 온 정도(ms)
  note(at: number) {
    const raw = performance.now() - at * 1000;
    this.raws.push(raw);
    if (this.raws.length > 200) this.raws.shift();
    this.base = Math.min(...this.raws);
    this.late = Math.min(300, Math.max(raw - this.base, this.late * 0.99));
  }
  reset() {
    this.raws = [];
    this.late = 0;
  }
  now = () => (performance.now() - this.base) / 1000;
}

export function partySocket(path: string, get: () => Link, set: (p: Partial<Link>) => void, onMessage: (m: Record<string, unknown>) => void) {
  let ws: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let wantOpen = false;
  let args: [boolean, string | null] = [false, null];
  // key: 방송용 주소의 열쇠 — 있으면 로그인 없이 방송 화면으로 들어감(OBS 브라우저용)
  function connect(watch = false, key: string | null = null) {
    wantOpen = true;
    args = [watch, key];
    if (ws && ws.readyState <= 1) return;
    const token = getToken();
    if (!token && !watch) return set({ status: "error", error: "login" });
    set({ status: "connecting", error: null, watch });
    const sock = new WebSocket(GAME_HTTP.replace(/^http/, "ws") + path);
    ws = sock;
    sock.onopen = () => sock.send(JSON.stringify(watch ? { t: "auth", watch: true, key } : { t: "auth", token, ...(DEV_NAME ? { dev: DEV_NAME } : {}) }));
    sock.onmessage = (ev) => {
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      onMessage(m);
    };
    sock.onclose = (ev) => {
      if (ws !== sock) return;
      ws = null;
      if (ev.code === 4000) return set({ status: "closed", error: "replaced" });
      if (ev.code === 4003) return set({ status: "error", error: get().error ?? (ev.reason === "bad_key" ? "bad_key" : "unauthorized") });
      set({ status: "closed" });
      if (wantOpen) retry = setTimeout(() => connect(...args), 2000);
    };
  }
  // 폰에서 다른 앱에 갔다 오면 바로 다시 붙음
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || !wantOpen || (ws && ws.readyState <= 1) || get().error === "replaced") return;
      if (retry) clearTimeout(retry);
      retry = null;
      connect(...args);
    });
  }
  return {
    connect,
    disconnect() {
      wantOpen = false;
      if (retry) clearTimeout(retry);
      retry = null;
      const s = ws;
      ws = null;
      s?.close();
    },
    send(msg: Record<string, unknown>) {
      if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
    },
  };
}

// 메뉴의 "진행 중" 표시
export async function fetchLive(game: string) {
  const res = await fetch(`${GAME_HTTP}/${game}/live`);
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { live: boolean }).live;
}
