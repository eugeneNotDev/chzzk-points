// 2026-12-29 패치: 문 17개만 · 덫 순환 · 덫에 걸린 채 맞으면 한 방
import { Game, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import { MAPS } from "../src/maps";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const mk = (map: MapData, hits = 2) => {
  const g = new Game(map, "O"); for (const i of ["O", "a", "b", "c"]) { g.join(i, i); g.setJoined(i, true); } g.setHits(hits); g.nextSkill = "trap"; g.start();
  const run = (s: number) => { for (let i = 0; i < Math.round(s * 15); i++) g.tick(1 / 15); }; run(10.2);
  return { g, run, w: g.players.get("O")!, a: g.players.get("a")!, b: g.players.get("b")! };
};
for (const m of MAPS) {
  const sets = new Set<string>(); let n = 0;
  for (let i = 0; i < 20; i++) { const { g } = mk(m); n = g.boards.filter((x) => x === 0).length; if (n !== RULES.doorMax) break; sets.add(g.boards.join("")); }
  ok(n === 17 && sets.size > 10, `${m.id} 문 17개, 판마다 다른 자리`);
}
const free = (g: Game, n: number) => { const r: [number, number][] = []; for (let y = 2; y < 32 && r.length < n; y += 3) for (let x = 3; x < 60 && r.length < n; x += 9) if (![-1, 0, 1].some((d) => (g as any).solid(x + d, y) || (g as any).solid(x, y + d) || (g as any).boardAt.has(y * 64 + x))) r.push([x + 0.5, y + 0.5]); return r; };
{
  const { g, run, w, a } = mk(MAPS[0]); const s = free(g, 6); a.x = 40.5; a.y = 14.5;
  const lay = (k: number) => { w.x = s[k][0]; w.y = s[k][1]; w.want = null; w.sprintReadyAt = 0; w.stunUntil = 0; g.sprint("O"); run(1.2); };
  lay(0); lay(1); lay(2); ok(g.traps.length === 3, "덫 3개"); lay(3); ok(g.traps.length === 3 && !g.traps.some((t) => t.x === s[0][0] && t.y === s[0][1]) && g.traps.some((t) => t.x === s[3][0] && t.y === s[3][1]), "넷째를 깔면 첫 덫이 사라짐");
  for (const t of g.traps) t.by = a.idx; lay(4); ok(g.traps.length === 3 && !g.traps.some((t) => t.x === s[4][0] && t.y === s[4][1]), "사람이 걸린 덫은 안 사라짐");
}
for (const hits of [1, 2]) {
  const { g, w, a, b } = mk(MAPS[0], hits); const [p] = free(g, 1);
  w.x = p[0]; w.y = p[1]; b.x = p[0] + 0.8; b.y = p[1]; b.trail = []; a.x = 50; g.act("O", true); ok(b.hurt && !b.ghost, `${hits}대: 그냥 맞으면 부상`);
  w.catchReadyAt = w.stunUntil = 0; b.x = 50.5; b.y = 3; b.trail = []; a.x = p[0] + 0.8; a.y = p[1]; a.trail = []; g.traps.push({ x: a.x, y: a.y, at: 0, by: a.idx }); a.trapUntil = g.t + 9;
  g.act("O", true); ok(a.ghost && !a.hurt && a.trapUntil === 0 && g.traps.length === 0, `${hits}대: 덫에 걸린 채 맞으면 바로 잡힘`);
}
if (bad) process.exit(1);
