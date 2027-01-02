// 폭탄 돌리기 — 봇끼리 여러 판 돌려서 규칙이 지켜지는지 확인
import { BombGame, type Ev } from "../src/bomb/game";
import { BOMB, ringRect, tickTimes } from "../src/bomb/rules";
let fail = 0;
const ok = (c: unknown, m: string) => { if (!c) { fail++; console.log("FAIL -", m); } };
const seeded = (s: number) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const DT = 1 / BOMB.tickHz;

function run(n: number, seed: number) {
  const g = new BombGame(seeded(seed));
  for (let i = 0; i < n; i++) { const p = g.join(`p${i}`, `p${i}`, false); p.bot = true; p.joined = true; }
  // 봇은 시작할 때 지워지므로 연습 말고 직접 봇 표시만 켬
  (g as unknown as { clearBots: () => void }).clearBots = () => {};
  ok(g.start() === null, "시작됨");
  const evs: Ev[] = []; let maxB = 0, sec = 0, firstOut = 0;
  for (; g.running && sec < 1200; sec += DT) {
    const before = new Map(g.alive.map((p) => [p.idx, [p.x, p.y]]));
    const was = g.phase;
    g.tick(DT);
    const s = g.snapshot(); evs.push(...s.ev); maxB = Math.max(maxB, g.bombs.length);
    ok(g.bombs.every((b) => g.byIdx(b.h)?.alive), "폭탄은 산 사람만 듦");
    ok(new Set(g.bombs.map((b) => b.h)).size === g.bombs.length, "한 사람이 폭탄 두 개를 들지 않음");
    if (was === "draw" && g.phase === "draw") for (const p of g.alive) { const q = before.get(p.idx); if (q) ok(Math.hypot(p.x - q[0], p.y - q[1]) < 0.01, "뽑는 동안 안 움직임"); }
    const [a, b, c, d] = ringRect(g.ring); if (g.phase === "draw") for (const p of g.alive) ok(p.x >= a && p.x <= c && p.y >= b && p.y <= d, "줄어든 무대 안에 있음");
    if (!firstOut && evs.some((e) => e.e === "boom")) firstOut = sec;
  }
  return { g, evs, maxB, sec, firstOut };
}
const secs: number[] = [];
for (let s = 1; s <= 60; s++) {
  const n = [2, 3, 5, 7, 8, 10, 10, 15, 20][s % 9], r = run(n, s * 977), booms = r.evs.filter((e) => e.e === "boom");
  ok(r.g.phase === "end" && r.g.result, `${n}명 판이 끝남`);
  const pl = r.g.result!.players;
  ok(pl.length === n && pl.filter((p) => p.place === 1).length === 1, `${n}명: 우승자 한 명 (${pl.map((p) => p.place)})`);
  ok(pl.every((p, i) => p.place === i + 1), "등수는 겹치지 않고 1등부터 차례로");
  ok(r.maxB <= 2 && (n >= 8 ? r.maxB === 2 : r.maxB === 1), `${n}명 폭탄 수 ${r.maxB}`);
  const gets = new Map(r.evs.filter((e) => e.e === "get").map((e) => [(e as { b: number }).b, e.at]));
  for (const b of booms) { const f = b.at - gets.get((b as { b: number }).b)!; ok(f >= 14.99 && f <= 30.1, `15~30초 안에 터짐 ${f.toFixed(1)}`); }
  // 받은 직후 바로 되돌려주지 못함
  const ps = r.evs.filter((e) => e.e === "pass") as Extract<Ev, { e: "pass" }>[];
  for (let i = 1; i < ps.length; i++) for (let k = i - 1; k >= 0 && ps[i].at - ps[k].at < BOMB.immuneSec - 0.05; k--) if (ps[k].b === ps[i].b) ok(!(ps[i].j === ps[k].i) || booms.some((b) => Math.abs(b.at - ps[i].at) < 0.01), "방금 넘긴 사람에게 안 돌아감");
  for (let i = 1; i < ps.length; i++) { const l = ps.slice(0, i).filter((q) => q.b === ps[i].b).at(-1); if (l) ok(ps[i].at - l.at >= BOMB.holdLockSec - 0.01 || booms.some((b) => Math.abs(b.at - ps[i].at) < 0.01) || r.evs.some((e) => e.e === "gone"), "받자마자 못 넘김"); }
  // 업적 기록: 넘긴 수 = 사건 기록의 넘긴 수, 맨 처음 터진 사람은 한 명
  const st = pl.map((p) => r.g.statsOf(p.id)), sum = (k: string) => st.reduce((q, v) => q + v[k], 0);
  ok(st.every((v) => Object.values(v).every((x) => Number.isInteger(x) && x >= 0)) && sum("first") === 1 && sum("pass") <= ps.length && sum("pass") > 0, `업적 기록 ${JSON.stringify(st[0])}`);
  if (n === 10) secs.push(r.sec);
}
secs.sort((a, b) => a - b); console.log(`10명 한 판 ${(secs[0] / 60).toFixed(1)}~${(secs[secs.length - 1] / 60).toFixed(1)}분, 중간 ${(secs[secs.length >> 1] / 60).toFixed(1)}분`);
ok(tickTimes(15)[1] > 0.5 && tickTimes(20).at(-1)! - tickTimes(20).at(-2)! < 0.11, "째깍이 점점 빨라짐");

// 사람 움직임: 순간이동은 안 되고, 정상 속도는 따라옴
{
  const g = new BombGame(seeded(5)); const a = g.join("a", "a"), b = g.join("b", "b"); a.joined = b.joined = true; g.start();
  while (g.phase === "draw") g.tick(DT);
  const x = a.x; g.pos("a", a.x > 168 ? 0 : 336, a.y); g.tick(DT); ok(Math.abs(a.x - x) < 12, "순간이동 막음");
  const free = g.bombOf(a) ? b : a; free.x = 168; free.y = 100; free.stun = 0; const other = free === a ? b : a; other.x = 90; other.y = 60; free.budget = 0;
  let px = 168; for (let i = 0; i < 10; i++) { px += BOMB.speed * DT; g.pos(free.id, px, 100); g.tick(DT); }
  ok(Math.abs(free.x - px) < 3, `정상 속도로 걷기 ${free.x.toFixed(1)} / ${px.toFixed(1)}`);
  // 대시 쿨타임
  free.stun = 0; g.useDash(free.id); const n1 = g.events.filter((e) => e.e === "dash").length; g.useDash(free.id); ok(g.events.filter((e) => e.e === "dash").length === n1, "대시 연속 사용 막음");
  // 끊기면 빠지고 남은 사람이 이김
  g.disconnect(free.id); for (let i = 0; i < 20 * 20 && g.phase !== "end"; i++) g.tick(DT); ok(g.phase === "end" && g.result?.winner === other.id, "끊긴 사람은 빠지고 남은 사람이 우승");
}
// 유령 바나나
{
  const g = new BombGame(seeded(9)); for (const k of ["a", "b", "c", "d"]) g.join(k, k).joined = true; g.start(); while (g.phase === "draw") g.tick(DT);
  g.throwPeel("a", 168, 96); ok(!g.peels.length, "산 사람은 못 던짐");
  const p = g.players.get("a")!; const held = g.bombOf(p); if (held) held.h = g.players.get("b")!.idx; p.alive = false; p.peelAt = -99;
  g.throwPeel("a", 168, 96); g.throwPeel("a", 100, 96); ok(g.peels.length === 1, "30초에 하나");
  const c = g.players.get("c")!; c.x = 168; c.y = 96; c.want = null; for (let i = 0; i < 18; i++) g.tick(DT); ok(g.events.some((e) => e.e === "slip" && e.i === c.idx) && !g.peels.length, "밟으면 미끄러짐");
}
// 보상: 등수대로, 안 움직인 사람·주인은 0, 연습 판은 0
{
  const g = new BombGame(seeded(11)); g.noReward = "p0"; for (let i = 0; i < 6; i++) g.join(`p${i}`, `p${i}`).joined = true; g.start();
  for (let i = 0; i < 60000 && g.phase !== "end"; i++) { for (const p of g.alive) if (p.id !== "p5") g.pos(p.id, p.x + 1, p.y); g.tick(DT); }
  const r = g.result!.players; ok(r.every((p) => p.reward === (p.id === "p0" || p.id === "p5" ? 0 : ([300, 200, 100][p.place - 1] ?? 50))), `보상 ${r.map((p) => `${p.id}:${p.place}:${p.reward}`)}`);
}
console.log(fail ? `실패 ${fail}` : "ok - 폭탄 돌리기 통과");
if (fail) process.exit(1);
