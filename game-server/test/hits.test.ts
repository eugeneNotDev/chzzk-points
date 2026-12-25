// 몇 대 맞으면 잡히는지 — 1대 규칙(초반 30초 보호)·2대 규칙(마지막 1분은 한 대)
import { Game, type MapData } from "../src/game";
import { RULES, RULES2 } from "../src/rules";
import map from "./test-map.json";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const run = (g: Game, s: number) => { for (let i = 0; i < Math.round(s * RULES.tickHz); i++) g.tick(1 / RULES.tickHz); };
const mk = (hits = 1) => {
  const g = new Game(map as MapData, "OWNER");
  for (const id of ["OWNER", "a", "b"]) { g.join(id, id); g.setJoined(id, true); }
  g.setHits(hits); g.start(); run(g, 10.2);
  const w = g.players.get("OWNER")!, a = g.players.get("a")!;
  const near = () => { w.x = 8.5; w.y = 8.5; a.x = 9.5; a.y = 8.5; a.trail = []; w.want = a.want = null; };
  // 늑대가 실제로 E를 누름
  const hit = () => { near(); w.stunUntil = 0; w.catchReadyAt = 0; g.act("OWNER", true); };
  const flag = () => ((g.snapshot() as any).p.find((r: number[]) => r[0] === a.idx)[4] & 256) !== 0;
  return { g, w, a, hit, flag, near };
};
{ const { g, w, a, hit, flag, near } = mk();
  ok((g.snapshot() as any).gd === 30, "1대: 보호 30초부터");
  hit(); const ev = (g.snapshot() as any).ev; ok(a.hurt && !a.ghost && ev.some((e: any) => e.e === "hurt" && e.i === a.idx) && !ev.some((e: any) => e.e === "catch"), "보호 중 첫 대는 부상");
  ok(flag() && a.pingUntil - g.t > 2.9 && w.stunUntil - g.t > 1.4 && a.sprintUntil - g.t > 1.9, "위치 3초 · 늑대 1.5초 멈춤 · 2초 빨라짐");
  near(); g.act("OWNER", true); ok(!a.ghost, "멈춘 동안은 또 못 때림");
  run(g, 1.6); near(); g.act("OWNER", true); ok(a.ghost, "멈춤이 풀린 뒤 한 대 더면 잡힘"); }
{ const { g, a, hit } = mk(2); hit(); const go = (s: number) => { a.x = 3.5; a.y = 5.5; a.budget = 0; a.want = null; a.wantAt = -99; a.dx = 1; a.dy = 0; const x = a.x; run(g, s); return (a.x - x) / s; };
  const fast = go(0.4); ok(Math.abs(fast - RULES.sheepSpeed * RULES.hurtMul) < 0.3, "맞은 직후 속도 " + fast.toFixed(2)); a.dx = 0; run(g, 2); const norm = go(0.4); ok(Math.abs(norm - RULES.sheepSpeed) < 0.3, "2초 뒤 평소 속도 " + norm.toFixed(2));
  a.sprintReadyAt = 0; g.sprint("a"); const sp = go(0.4); ok(Math.abs(sp - RULES.sheepSpeed * RULES.sprintMul) < 0.3, "질주 속도 " + sp.toFixed(2)); }
{ const { g, a, hit } = mk(); run(g, 30); ok((g.snapshot() as any).gd === 0, "30초 뒤 보호 끝"); hit(); ok(a.ghost && !a.hurt, "그 뒤엔 한 대"); }
{ const { g, a, hit, flag } = mk(); hit(); run(g, 31); ok(!flag(), "보호가 끝나면 부상 표시도 없음(모두 한 대)"); }
{ const { g, a, hit, flag } = mk(2); ok(g.totalSec === RULES2.gameSec - RULES.timeSwingSec && g.timeLeft > g.totalSec - 1 && g.R.taskSec === 20, "2대: 6분(2명이라 5분)·임무 20초");
  run(g, 100); hit(); ok(a.hurt && flag() && (g.snapshot() as any).gd === -1, "2대: 늦게 맞아도 부상"); run(g, 30); ok(flag(), "부상은 안 나음"); hit(); ok(a.ghost, "두 대째 잡힘"); }
{ const { g, a, hit } = mk(2); g.timeLeft = 59; hit(); ok(a.ghost, "2대: 마지막 1분은 한 대"); }
{ const { a, hit } = mk(2); a.item = "charm"; hit(); ok(a.hurt && a.item === "charm", "부상으로 버틸 땐 부적 안 깨짐"); hit(); ok(!a.ghost && a.item === null, "잡힐 때 부적이 대신 깨짐"); hit(); ok(a.ghost, "그다음엔 잡힘"); }
{ const { g, w, a, near } = mk(2); const l = (map as MapData).lockers[0]; a.x = l.x + 0.5; a.y = l.y + 1.2; g.locker("a"); ok(a.locker >= 0, "숨음"); w.x = l.x + 0.5; w.y = l.y + 1.3; w.catchReadyAt = 0; g.locker("OWNER"); ok(a.hurt && a.locker < 0 && !a.ghost, "숨은 곳에서 걸려도 부상만 입고 나옴"); }
{ const { g, a, hit } = mk(2); (g as any).traps.push({ x: a.x, y: a.y, at: 0, by: a.idx }); a.trapUntil = g.t + 9; hit(); ok(a.trapUntil === 0 && (g as any).traps.length === 0, "덫에 걸린 채 맞으면 풀려남"); }
{ const { g, a } = mk(2); g.setHits(1); ok(g.hits === 2, "판 중엔 규칙 못 바꿈"); for (let i = 0; i < 9; i++) a.taskCount++; g.timeLeft = 0; run(g, 0.2); const r = g.result!.players.find((p) => p.id === "a")!; ok(r.reward === 580, "보상 상한 580P(한도 600P 안) " + r.reward); run(g, 15); g.setHits(1); ok(g.hits === 1 && g.R.gameSec === 300, "대기실에선 바꿀 수 있음"); }
if (bad) process.exit(1);
