// 옷장(안 가진 옷 막기)과 새 업적 기록
import { Game, type MapData, type SkillKind } from "../src/game";
import { RULES } from "../src/rules";
import { MAPS } from "../src/maps";
import { LOOK_LIMITS, wearable } from "../src/looks";
import { Room } from "../src/index";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const L = (o: object) => ({ body: 2, eyes: 0, outfit: 0, hair: 0, acc: -1, skin: -1, oc: 0, hc: 0, ac: 0, ...o });
{ // 가진 옷만
  const none = new Set<string>();
  const a = wearable(L({ hair: 21 }), none); ok(a.outfit === 0 && a.hair === 21 && a.body === 2, "기본 옷·두 번째 기본 머리·두 번째 기본 피부는 그대로");
  const d = wearable(L({ outfit: 9, hair: 23, oc: 3, hc: 4, body: 7, eyes: 6 }), none); ok(d.outfit === 0 && d.hair === 21 && d.oc === 0 && d.hc === 0 && d.body === 0 && d.eyes === 0, "안 산 색·물들이기·피부·눈은 막힘");
  const e2 = wearable(L({ outfit: 9, hair: 23, oc: 3, hc: 3, body: 7, eyes: 6 }), new Set(["outfit:1#10", "hair:4#3", "dye:outfit#3", "body:8", "eyes:7"])); ok(e2.outfit === 9 && e2.hair === 23 && e2.oc === 3 && e2.hc === 0 && e2.body === 7 && e2.eyes === 6, "산 색만, 물들이기는 산 부위에만");
  const b = wearable(L({ outfit: 10, hair: 7, acc: 0, skin: 0 }), none); ok(b.outfit === 0 && b.hair === 0 && b.acc === -1 && b.skin === -1, "없는 옷은 기본으로");
  const c = wearable(L({ outfit: 13, acc: 0, skin: 38 }), new Set(["outfit:2", "acc:1", "skin:38"])); ok(c.outfit === 10 && c.acc === 0 && c.skin === 38, "가진 옷이라도 안 산 색이면 첫 번째 색으로");
  for (const p of ["hair", "outfit", "acc", "skin", "body", "eyes"] as const) { let e = 0; for (let i = 0; i < LOOK_LIMITS[p]; i++) try { wearable(L({ [p]: i }), none); } catch { e++; } ok(!e, p + " 번호 전부 확인됨"); }
}
const school = MAPS.find((m) => m.id === "school") as MapData;
const mk = (skill: SkillKind) => {
  const g = new Game(school, "O"); for (const i of ["O", "a", "b"]) { g.join(i, i); g.setJoined(i, true); }
  g.setHits(2); g.nextSkill = skill; g.boxCount = 0; g.start(); g.boards = g.boards.map(() => 0);
  const run = (s: number) => { for (let i = 0; i < Math.round(s * 15); i++) g.tick(1 / 15); }; run(10.2);
  const P = (i: string) => g.players.get(i)!, put = (i: string, x: number, y: number) => { const p = P(i); p.x = x; p.y = y; p.want = null; p.trail = []; };
  put("a", 40, 12); put("b", 42, 12); put("O", 8.5, 12.9); return { g, run, put, w: P("O"), a: P("a"), b: P("b") };
};
const FLY = RULES.hookWindSec + RULES.hookRange / RULES.hookSpeed + 0.2;
{ // 갈고리 업적
  const { g, run, put, w, a, b } = mk("hook");
  put("a", 11, 12.9); g.sprint("O", 0); put("a", 11, 14.2); run(FLY); ok(a.stats.hookDodge === 1 && a.stats.hooked === 0, "조준선 안에 있다 비키면 피함");
  run(1.2); w.sprintReadyAt = 0; put("a", 11, 14.2); g.sprint("O", 0); run(FLY); ok(a.stats.hookDodge === 1, "처음부터 밖에 있었으면 안 셈");
  run(1.2); w.sprintReadyAt = 0; put("a", 12.5, 12.9); put("b", 10.5, 12.9); g.sprint("O", 0); run(FLY + 1); ok(b.stats.hooked === 1 && a.stats.hookDodge === 1 && b.stats.hookDodge === 0, "앞사람이 대신 걸린 건 피한 게 아님");
  run(1.2); w.sprintReadyAt = 0; put("a", 11, 12.9); put("b", 42, 12); g.sprint("O", 0); a.locker = 0; a.lockerSince = g.t; run(FLY); ok(a.stats.hookDodge === 1, "숨은 건 안 셈"); a.locker = -1;
}
{ // 탈·치료·상자
  const { g, run, put, w, a, b } = mk("mask"); g.sprint("O"); run(1); ok(a.stats.copied + b.stats.copied === 1, "흉내 낸 사람 기록");
  put("a", 10, 12.9); a.item = "ext"; g.useItem("a", 2); ok(a.stats.unmask === 1, "소화기로 탈 벗김"); a.item = "ext"; g.useItem("a", 2); ok(a.stats.unmask === 1, "벗는 중에 또 맞혀도 한 번"); void w;
  put("a", 40, 12); put("b", 40.8, 12); b.hurt = true; a.item = "med"; g.useItem("a"); run(4.3); ok(!b.hurt && a.stats.heal === 1, "동료 치료"); a.hurt = true; a.item = "med"; g.useItem("a"); run(4.3); ok(!a.hurt && a.stats.heal === 1, "나를 치료한 건 안 셈");
}
// 서버가 옷장을 물어보는 흐름
(async () => {
  let owned: string[] = [], calls = 0, down = false;
  (globalThis as any).fetch = async (u: string, o: any) => { calls++; ok(u.endsWith("/wolf-closet") && o.headers["x-wolf-secret"] === "s" && JSON.parse(o.body).id === "dev-a", "요청 " + calls); if (down) throw new Error("down"); await new Promise((r) => setTimeout(r, 20)); return new Response(JSON.stringify({ owned })); };
  const st: any = { storage: { get: async () => undefined, put: async () => {} }, blockConcurrencyWhile: (f: any) => f(), waitUntil() {} };
  const mkRoom = () => new Room(st, { OWNER_ID: "O", DEV_AUTH: "1", REWARD_SECRET: "s", REWARD_URL: "https://x/functions/v1/wolf-reward" } as any);
  const room = mkRoom(); const conn = (id: string) => ({ ws: { send() {}, close() {} } as any, id: null, name: "", watch: false, admin: false, lookSeq: 0 }) as any;
  const c = conn("a"); await room.onMessage(c, JSON.stringify({ t: "auth", dev: "a" })); const send = (o: object) => room.onMessage(c, JSON.stringify({ t: "look", look: L(o) })), me = () => room.game.players.get("dev-a")!.look;
  await send({}); ok(calls === 0 && me().body === 2, "기본 옷이면 안 물어봄");
  await send({ outfit: 10 }); ok(me().outfit === 0 && calls === 1, "안 가진 옷은 막힘"); owned = ["skin:0", "hair:1#6", "body:4"]; const late = send({ skin: 0 }); await new Promise((r) => setTimeout(r, 300)); ok(me().skin === -1 && calls === 1, "2초 안엔 바로 다시 안 물어봄"); await late; ok(me().skin === 0 && calls === 2, "방금 뽑은 옷은 다시 확인해서 입음"); await send({ skin: 0, hair: 5 }); ok(calls === 2 && me().hair === 5, "가진 옷은 바로");
  c.owned.at -= 3000; const p1 = send({ outfit: 10 }), p2 = send({ body: 3 }); await Promise.all([p1, p2]); ok(me().body === 3, "늦게 온 옛 요청이 새 옷을 덮지 않음");
  c.owned = undefined; down = true; console.error = () => {}; await send({ outfit: 10 }); ok(me().outfit === 10, "팬보드가 안 되면 그대로 입힘");
  const o = conn("o"); await room.onMessage(o, JSON.stringify({ t: "auth", dev: "owner" })); const n = calls; await room.onMessage(o, JSON.stringify({ t: "look", look: L({ skin: 5, outfit: 50 }) })); ok(room.game.players.get("O")!.look.skin === 5 && calls === n, "관리자는 전부");
  room.stopLoop(); console.log(bad ? `FAIL ${bad}개` : "모두 통과"); process.exit(bad ? 1 : 0);
})();
