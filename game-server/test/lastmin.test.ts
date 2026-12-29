// 2026-12-29: 마지막 1분엔 숨어 있는 동안 계속 보임 · 유령 문 쿨타임(한 명당 20초)
import { Game, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import school from "../src/maps/school.json";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const mk = () => {
  const g = new Game(school as unknown as MapData, "O"); g.doorMax = 99; for (const i of ["O", "a", "b", "c"]) { g.join(i, i); g.setJoined(i, true); }
  g.guardSec = -99; g.start(); const run = (s: number) => { for (let i = 0; i < Math.round(s * 15); i++) g.tick(1 / 15); }; run(10.2);
  return { g, run, a: g.players.get("a")!, b: g.players.get("b")!, c: g.players.get("c")!, ping: (p: { idx: number }) => !!(g.snapshot().p.find((r) => r[0] === p.idx)![4] & 16) };
};
{
  const { g, run, a, b, ping } = mk(); const l = school.lockers[0];
  for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (!(g as any).solid(l.x + x, l.y + y)) { a.x = l.x + x + 0.5; a.y = l.y + y + 0.5; break; }
  g.timeLeft = 62; g.locker("a"); run(1); ok(a.locker >= 0 && !ping(a), "1분 전엔 숨으면 안 보임");
  let all = true, out = false; for (let i = 0; i < 15 * 8; i++) { g.tick(1 / 15); if (g.timeLeft < 59.9) { all &&= ping(a); out ||= !ping(b); } }
  ok(a.locker >= 0 && all && out, "마지막 1분엔 숨은 동안 계속 보이고, 밖에 있는 사람은 잠깐만");
  g.locker("a"); run(0.6); ok(a.locker < 0 && !ping(a), "나오면 금방 표시가 사라짐");
}
{
  const { g, run, a, b, c } = mk(); const t = school.boards[0].tiles; const cx = (t[0][0] + t[1][0]) / 2 + 0.5, cy = (t[0][1] + t[1][1]) / 2 + 0.5;
  for (const p of [a, b]) { p.ghost = true; p.x = cx; p.y = cy; } c.x = 3; const door = () => g.boards[0];
  g.act("a", true, "board"); ok(door() === 1, "유령이 문을 닫음"); run(2); g.act("a", true, "board"); ok(door() === 1, "같은 유령은 바로 못 엶");
  ok((g.privateState("b") as any).gd === 0 && (g.privateState("a") as any).gd > 17, "남은 시간이 각자 화면으로 감");
  g.act("b", true, "board"); ok(door() === 0, "다른 유령은 바로 엶"); run(15); g.act("a", true, "board"); ok(door() === 0, "처음 쓴 유령은 20초 안엔 못 씀");
  run(4); g.act("a", true, "board"); ok(door() === 1, "20초 뒤엔 다시 씀");
}
{
  const { g, run, a } = mk(); a.ghost = true; a.x = 5; a.y = 5; g.input("a", 1, 0); run(1); ok(a.x > 10.5 && a.x < 11.5, "유령은 1초에 6칸");
  let walls = 0; a.x = 1; a.y = 14.5; let x = 1; g.input("a", 0.7071, -0.7071); let y = 14.5; run(0.1);
  a.x = x; a.y = y; for (let i = 0; i < 20; i++) { x += 0.42; y -= 0.42; g.pos("a", x, y); g.tick(1 / 15); g.tick(1 / 15); if (school.solid[Math.floor(a.y)]?.[Math.floor(a.x)] !== ".") walls++; }
  ok(walls > 0 && Math.hypot(a.x - x, a.y - y) < 0.01, "벽을 지나가도 위치가 그대로 받아들여짐");
}
if (bad) process.exit(1);
