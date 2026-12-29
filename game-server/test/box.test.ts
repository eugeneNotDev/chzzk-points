// 아이템 상자: 자리(벽 쪽·길 안 막음·판마다 다름) · 여는 시간 · 움직이면 멈춤 · 유령·늑대는 못 엶 · 임무로는 아이템 안 나옴
import { Game, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import { MAPS } from "../src/maps";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const mk = (map: MapData, n: number) => {
  const g = new Game(map, "O"); for (const i of ["O", ...Array.from({ length: n }, (_, k) => "p" + k)]) { g.join(i, i); g.setJoined(i, true); }
  g.start(); const run = (s: number) => { for (let i = 0; i < Math.round(s * 15); i++) g.tick(1 / 15); }; run(10.2);
  return { g, run, w: g.players.get("O")!, a: g.players.get("p0")!, b: g.players.get("p1")! };
};
// 상자까지 걸어갈 수 있고, 상자가 놓인 뒤에도 모든 칸이 이어져 있는지
const flood = (g: Game, m: MapData) => {
  const block = new Set(g.boxes.map((b) => b.y * m.w + b.x)), seen = new Set<number>([m.wolfSpawn[1] * m.w + m.wolfSpawn[0]]);
  for (const k of seen) { const x = k % m.w, y = Math.floor(k / m.w); for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (m.solid[b]?.[a] === "." && !block.has(b * m.w + a)) seen.add(b * m.w + a); }
  return seen;
};
for (const m of MAPS) {
  let good = true; const sets = new Set<string>(); let whole = 0; { const g = new Game(m, "O"); whole = flood(g, m).size; }
  for (let i = 0; i < 30; i++) {
    const { g } = mk(m, 16); const f = flood(g, m);
    if (g.boxes.length !== 8 || f.size !== whole - 8 || g.boxes.some((b) => !f.has((b.y + 1) * m.w + b.x))) good = false;
    sets.add(g.boxes.map((b) => b.x + "," + b.y).sort().join());
  }
  ok(good, `${m.id} 16명 → 상자 8개, 길 안 막음`); ok(sets.size > 25, `${m.id} 판마다 다른 자리`);
}
for (const [n, c] of [[3, 3], [8, 4], [11, 6], [30, 10]]) ok(mk(MAPS[0], n).g.boxes.length === c, `${n}명 → ${c}개`);
{
  const { g, run, a, b, w } = mk(MAPS[0], 8); w.x = 50; const q = g.boxes[0]; const by = (p: typeof a, dx = 0) => { p.x = q.x + 0.5 + dx; p.y = q.y + 1.5; p.want = null; p.trail = []; };
  a.item = null; by(a); by(b, 0.6); g.act("p0", true); ok(a.box === 0 && a.dir === 1, "옆에서 누르면 열기 시작, 상자를 봄");
  g.act("p1", true); ok(b.box === -1, "남이 여는 상자는 같이 못 엶");
  run(2); const s: any = g.snapshot(); ok(s.bx.length === g.boxes.length * 4 && s.bx[2] === 1 && Math.abs(s.bx[3] - 50) < 4, "여는 중 상태와 진행을 보냄"); ok(s.p.find((r: number[]) => r[0] === a.idx)[4] & 512, "여는 사람 표시");
  g.input("p0", 1, 0); run(0.1); g.input("p0", 0, 0); ok(a.box === -1 && !q.open && q.prog > 0.45, "움직이면 멈추고 진행은 상자에 남음");
  by(a); g.act("p0", true); g.events.length = 0; run(RULES.boxSec / 2 - 0.3); ok(!q.open, "아직"); run(0.5);
  ok(q.open && a.item && a.box === -1, "열리고 아이템 받음"); const ev = g.events as any[]; const e = ev.find((x) => x.e === "box"); ok(e && e.it === a.item && ev.indexOf(e) < ev.findIndex((x) => x.e === "got"), "열림 소식이 아이템보다 먼저");
  const it = a.item; g.act("p0", true); ok(a.box === -1 && a.item === it, "열린 상자는 다시 못 엶");
}
{
  const { g, run, a, w } = mk(MAPS[0], 8); const q = g.boxes[0]; const put = (p: typeof a) => { p.x = q.x + 0.5; p.y = q.y + 1.5; p.want = null; };
  put(a); a.ghost = true; g.act("p0", true); run(1); ok(a.box === -1 && q.prog === 0, "유령은 못 엶"); a.x = 50; put(w); g.act("O", true); run(1); ok(q.prog === 0, "늑대는 못 엶");
}
{
  const { g, run, a, w } = mk(MAPS[0], 4); w.x = 50; const t = MAPS[0].tasks[0]; let got = 0;
  for (let i = 0; i < 12; i++) { a.doneTasks.clear(); a.item = null; a.x = t.x + 0.5; a.y = t.y + 0.5; g.act("p0", true, "task"); run(RULES.taskSec + 0.3); if (a.item) got++; }
  ok(a.taskCount >= 10 && got === 0, `임무 ${a.taskCount}번 — 아이템 안 나옴`);
}
{ // 상자는 못 지나감
  const { g, a } = mk(MAPS[0], 4); const q = g.boxes[0]; ok((g as any).hitFor(a, q.x + 0.5, q.y + 0.5, 0.3), "상자 칸은 막힘"); a.ghost = true; ok(!g.solidFor(a, q.x, q.y), "유령은 지나감");
}
process.exit(bad ? 1 : 0);
