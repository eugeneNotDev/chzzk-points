import { Game, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import map from "./test-map.json";
// 한 대 버티기는 hits.test.ts에서 따로 확인 — 여기선 맞으면 바로 잡히게
const oneHit = (g: Game) => { g.guardSec = -99; return g; };
const ok = (c: unknown, m: string) => console.log(c ? "ok - " + m : "FAIL - " + m);
const run = (g: Game, sec: number) => { const n = Math.round(sec * RULES.tickHz); for (let i = 0; i < n; i++) g.tick(1 / RULES.tickHz); };
const g = oneHit(new Game(map as MapData, "OWNER"));
g.join("OWNER", "유진"); g.join("a", "양1"); g.join("b", "양2");
for (const id of ["OWNER","a","b"]) g.setJoined(id, true);
g.nextSkill = "trap"; g.start(); run(g, RULES.releaseSec + 0.2);
const w = g.players.get("OWNER")!, a = g.players.get("a")!, b = g.players.get("b")!;
w.x = 6.5; w.y = 6.5; g.sprint("OWNER"); ok(g.traps.length === 1, "덫 깔림");
g.sprint("OWNER"); ok(g.traps.length === 1, "쿨타임");
run(g, 1.2); w.x = 20.5; w.y = 3.5;
a.x = 6.5; a.y = 7.6; g.input("a", 0, -1); run(g, 0.6); g.input("a", 0, 0); run(g, 0.1);
ok(a.trapUntil > 0, "밟으면 걸림");
const ax = a.x; g.input("a", 1, 0); run(g, 0.5); g.input("a", 0, 0); ok(Math.abs(a.x - ax) < 0.01, "걸리면 못 움직임");
b.x = a.x + 1; b.y = a.y; g.act("b", true); run(g, RULES.trapRescueSec + 0.2);
ok(a.trapUntil === 0 && g.traps.length === 0, "동료가 풀어 줌");
// 혼자 빠져나오기
w.x = 3.5; w.y = 3.5; w.sprintReadyAt = 0; w.stunUntil = 0; g.sprint("OWNER"); run(g, 1.2); w.x = 20.5;
b.x = 3.5; b.y = 4.6; g.input("b", 0, -1); run(g, 0.6); g.input("b", 0, 0);
ok(b.trapUntil > 0, "둘째 덫 걸림"); run(g, RULES.trapEscapeSec + 0.2); ok(b.trapUntil === 0, "10초 뒤 혼자 빠져나옴");
const sn = g.snapshot() as any; ok(Array.isArray(sn.tr), "스냅샷에 덫");
