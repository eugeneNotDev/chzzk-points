// 2026-12-25 방송 피드백 반영분 — 덫 판정·해체, 유령 문, 헛손질, 인원별 시간, 아이템 교체, 마지막 1분 위치 공개
import { Game, type MapData } from "../src/game";
import { RULES, RULES2 } from "../src/rules";
import map from "./test-map.json";
import hospital from "../src/maps/hospital.json";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const run = (g: Game, s: number) => { for (let i = 0; i < Math.round(s * RULES.tickHz); i++) g.tick(1 / RULES.tickHz); };
const mk = (n = 3, m: unknown = map, hits = 1) => {
  const g = new Game(m as MapData, "OWNER"); g.doorMax = 99;
  g.join("OWNER", "O"); g.setJoined("OWNER", true);
  for (let i = 0; i < n; i++) { g.join("a" + i, "a" + i); g.setJoined("a" + i, true); }
  g.guardSec = -99; g.setHits(hits); g.start(); run(g, 10.2);
  return { g, w: g.players.get("OWNER")!, a: g.players.get("a0")!, b: g.players.get("a1")! };
};
const put = (g: Game, x: number, y: number) => { const t = { x, y, at: 0, by: -1 }; g.traps.push(t); return t; };
{ // 가장 빠르게 달려도(초당 10번만 위치를 보내도) 덫을 못 뚫음 — 살짝 옆으로 지나가도
  for (const off of [0, 0.4, 0.7]) {
    const { g, a } = mk(); put(g, 8.5, 13.5); a.x = 4.5; a.y = 13.5 + off; a.sprintUntil = g.t + 9; a.dx = 1;
    let x = a.x; for (let i = 0; i < 40 && a.trapUntil === 0; i++) { if (i % 3 === 0) { x += RULES.sheepSpeed * RULES.sprintMul * 0.2; g.pos("a0", x, a.y); } g.tick(1 / RULES.tickHz); }
    ok(a.trapUntil > 0, `질주로 ${off}칸 옆을 지나가도 걸림`);
  }
  const { g, a } = mk(); put(g, 8.5, 13.5); a.x = 4.5; a.y = 14.5; g.input("a0", 1, 0); run(g, 2.5); ok(a.trapUntil === 0 && a.x > 10, "1칸 떨어져 지나가면 안 걸림");
}
{ // 해체
  const { g, a, w } = mk(); w.x = 25; w.y = 15; put(g, 8.5, 13.5); a.x = 7.2; a.y = 13.5; a.want = null;
  g.act("a0", true); run(g, 1.5); const tr = (g.snapshot() as any).tr; ok(tr[2] === 1 && tr[3] > 40 && tr[3] < 60, "해체 진행이 화면으로 감 " + tr[3]);
  g.input("a0", -1, 0); run(g, 0.2); g.input("a0", 0, 0); ok(!a.disarm && g.traps.length === 1, "움직이면 멈춤");
  a.x = 7.2; g.act("a0", true); run(g, RULES.trapDisarmSec + 0.2); ok(g.traps.length === 0 && a.trapUntil === 0, "3초 뒤 덫이 사라짐");
  ok((g.snapshot() as any).ev.some((e: any) => e.e === "disarm"), "해체 알림");
  a.x = 7.2; g.act("a0", true); ok(!a.disarm, "덫이 없으면 아무 일 없음"); }
{ // 유령 문
  const { g, a, w } = mk(3, hospital); a.ghost = true; const c = g.boardCenter(0); a.x = c.x; a.y = c.y; w.x = c.x; w.y = c.y; w.want = null;
  g.act("a0", true, "board"); ok(g.boards[0] === 1, "유령이 문 닫음"); ok(w.stunUntil <= g.t, "유령이 닫은 문엔 늑대가 안 멈춤"); ok(!g.hitFor(w, w.x, w.y, 0.25), "늑대는 문 밖으로 밀려남");
  run(g, 1); g.act("a0", true, "board"); ok(g.boards[0] === 1, "쿨타임 안엔 다시 못 씀"); run(g, RULES.ghostDoorCooldown); g.act("a0", true, "board"); ok(g.boards[0] === 0, "그 뒤엔 다시 엶"); }
{ // 헛손질
  const { g, a, w } = mk(); a.x = 25; a.y = 15; w.x = 8.5; w.y = 13.5; g.act("OWNER", true); ok(w.stunUntil - g.t > 1.4, "헛손질 1.5초 멈춤");
  g.input("OWNER", 1, 0); const x = w.x; run(g, 1.3); ok(w.x === x, "멈춘 동안 못 움직임"); run(g, 0.5); ok(w.x > x, "그 뒤엔 움직임"); }
{ // 공격 거리
  const { g, a, w } = mk(); const at = (dx: number, dy: number) => { a.ghost = false; w.x = 8.5; w.y = 13.5; a.x = 8.5 + dx; a.y = 13.5 + dy; a.trail = []; w.stunUntil = w.catchReadyAt = 0; g.act("OWNER", true); return a.ghost; };
  ok(at(1.15, 0) && !at(1.35, 0) && at(0, 1.2) && !at(0, 1.5), "잡는 거리 가로 1.2 · 세로 1.3"); }
{ // 인원별 시간
  const T = (n: number, h = 1) => mk(n, map, h).g.totalSec; ok(T(8) === 300 && T(3) === 240 && T(6) === 270 && T(10) === 330 && T(15) === 360, "1대: 3명 4분 · 8명 5분 · 15명 6분"); ok(T(8, 2) === RULES2.gameSec, "2대: 8명 6분");
  const g = mk(3).g; ok((g.roster() as any).total === 240, "화면에 전체 시간 전달"); }
{ // 새 아이템으로 바뀜
  const { g, a } = mk(); const R = Math.random; Math.random = () => 0.01; a.item = "charm"; const t = (map as MapData).tasks[0]; a.x = t.x + 0.5; a.y = t.y + 0.5; g.act("a0", true, "task"); run(g, RULES.taskSec + 0.3); Math.random = R; ok(a.taskCount === 1 && a.item === "ext", "들고 있던 게 새 아이템으로 " + a.item); }
{ // 마지막 1분 위치 공개
  const { g, a, b } = mk(); b.ghost = true; g.timeLeft = 62; b.sprintReadyAt = 0; g.sprint("a1"); const ping = (p: any) => ((g.snapshot() as any).p.find((r: number[]) => r[0] === p.idx)[4] & 16) !== 0; ok(ping(b), "1분 전엔 가짜 신호 됨");
  run(g, 2.2); ok(ping(a) && !ping(b), "마지막 1분 공개엔 산 사람만"); b.sprintReadyAt = 0; (g as any).fakeReadyAt = 0; g.sprint("a1"); ok(!ping(b), "마지막 1분엔 가짜 신호 못 씀"); run(g, 7); ok(!ping(a), "그사이엔 안 보임"); run(g, 3.3); ok(ping(a), "10초마다"); }
if (bad) process.exit(1);
