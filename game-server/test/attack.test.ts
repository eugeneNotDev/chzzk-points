// 2026-12-29: 쫓아가며 때릴 때 화면 속 위치로 판정하는지 · 유령 임무는 보상에서 빠지는지
import { Game, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import map from "./test-map.json";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const run = (g: Game, s: number) => { for (let i = 0; i < Math.round(s * RULES.tickHz); i++) g.tick(1 / RULES.tickHz); };
const mk = (hits = 1) => {
  const g = new Game(map as unknown as MapData, "OWNER");
  g.join("OWNER", "O"); g.setJoined("OWNER", true);
  for (const id of ["a0", "a1", "a2"]) { g.join(id, id); g.setJoined(id, true); }
  g.guardSec = -99; g.setHits(hits); g.start(); run(g, 10.2);
  return { g, w: g.players.get("OWNER")!, a: g.players.get("a0")!, b: g.players.get("a1")!, c: g.players.get("a2")! };
};
{
  const { g, w, a } = mk(); w.x = 6; w.y = 13.5; a.x = 7.5; a.y = 13.5; a.trail = []; w.budget = 1; w.want = null;
  g.act("OWNER", true, undefined, 6.35, 13.5); ok(a.ghost, "서버가 아는 자리에선 1.5칸이지만 화면 속 자리(0.35칸 앞)에서 닿으면 잡힘");
}
{
  const { g, w, a } = mk(); w.x = 6; w.y = 13.5; a.x = 9; a.y = 13.5; a.trail = []; w.budget = 1; w.want = null;
  g.act("OWNER", true, undefined, 8.5, 13.5); ok(!a.ghost && w.x === 6, "너무 멀리 뛴 위치는 무시(순간이동 공격 안 됨)");
}
{
  const { g, w, a } = mk(); w.x = 6; w.y = 13.5; w.budget = 1; w.stunUntil = g.t + 1; w.want = null; a.x = 25; a.y = 15;
  g.act("OWNER", true, undefined, 6.4, 13.5); ok(w.x === 6, "멈춰 있을 땐 공격으로 못 움직임");
}
for (const h of [1, 2]) {
  const { g, a, b, c } = mk(h); a.taskCount = 5; b.taskCount = 6; b.stats.ghostTasks = 4; b.ghost = true; c.taskCount = 20;
  (g as any).finish("sheep"); const r = new Map(g.result!.players.map((p) => [p.id, p.reward]));
  ok(r.get("a0") === 350 && r.get("a1") === 190 && r.get("a2") === 380, `${h}대: 생존 임무 5개 350P · 잡히기 전 2개+유령 4개 190P · 최대 8개 380P`);
}
if (bad) process.exit(1);
