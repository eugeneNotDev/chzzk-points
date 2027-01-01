// 늑대 스킬(갈고리·양의 탈·뽑기)과 구급상자
import { Game, SKILLS, type ItemKind, type MapData, type SkillKind } from "../src/game";
import { RULES } from "../src/rules";
import { MAPS } from "../src/maps";
let bad = 0;
const ok = (c: unknown, m: string) => { if (!c) bad++; console.log(c ? "ok -" : "FAIL -", m); };
const school = MAPS.find((m) => m.id === "school") as MapData;
const mk = (skill: SkillKind | null, hits = 2, m: MapData | MapData[] = school) => {
  const g = new Game(m, "O"); for (const i of ["O", "a", "b", "c"]) { g.join(i, i); g.setJoined(i, true); }
  g.setHits(hits); g.nextSkill = skill; g.boxCount = 0; g.start(); g.boards = g.boards.map(() => 0);
  const run = (s: number) => { for (let i = 0; i < Math.round(s * 15); i++) g.tick(1 / 15); }; run(10.2);
  const P = (i: string) => g.players.get(i)!; const put = (i: string, x: number, y: number) => { const p = P(i); p.x = x; p.y = y; p.want = null; p.trail = []; };
  put("a", 40, 12); put("b", 42, 12); put("c", 44, 12); put("O", 8.5, 12.9); g.events.length = 0;
  const ev = (e: string) => (g.events as any[]).filter((q) => q.e === e);
  return { g, run, P, put, ev, w: P("O"), a: P("a"), b: P("b"), c: P("c") };
};
const FLY = RULES.hookWindSec + RULES.hookRange / RULES.hookSpeed + 0.2;
{ // 뽑기
  const g = new Game(school, "O"); for (const i of ["O", "a"]) { g.join(i, i); g.setJoined(i, true); }
  const seen = new Set<string>(); let same = 0, last = ""; for (let i = 0; i < 60; i++) { g.start(); if (g.wolfSkill === last) same++; last = g.wolfSkill; seen.add(last); g.abort(); }
  ok(seen.size === SKILLS.length && same === 0, "스킬이 다 나오고 연달아 같은 건 안 나옴"); ok((g.roster() as any).skill === last, "명단에 이번 스킬이 들어감");
}
{ // 갈고리 맞음
  const { g, run, put, ev, w, a } = mk("hook"); put("a", 12.5, 13.1); w.dir = 3; g.sprint("O", 0, w.x, w.y);
  ok(g.hook?.st === "wind" && g.hook.dir === 0 && ev("hook").length === 1, "화면이 보낸 방향으로 준비"); run(RULES.hookWindSec - 0.1); ok(a.x === 12.5, "준비 중엔 아무 일 없음");
  g.input("O", 0, 1); run(0.1); ok(w.y === 12.9, "준비 중 늑대는 제자리"); g.input("O", 0, 0); run(0.45); ok(ev("hookhit").length === 1 && g.hook?.st === "pull", "걸림");
  g.input("a", 1, 0); run(0.55); ok(!g.hook && Math.abs(a.x - 9.5) < 0.05 && Math.abs(a.y - 12.9) < 0.05, `늑대 앞으로 끌려옴 (${a.x.toFixed(2)}, ${a.y.toFixed(2)})`); ok(!a.hurt && !a.ghost, "갈고리만으론 안 다침");
  g.input("a", 0, 0); g.act("O", true); ok(a.hurt && w.stunUntil > g.t, "끌어온 뒤 바로 때릴 수 있음"); ok(w.sprintReadyAt - g.t > 15, "다시 쓰기 시간");
}
{ // 빗나감·막힘
  const { g, run, put, ev, w, a } = mk("hook"); put("a", 12.5, 13.7); g.sprint("O", 0); run(FLY); ok(ev("hookmiss").length === 1 && a.x === 12.5 && w.stunUntil > g.t, "옆으로 비키면 빗나가고 늑대가 멈춤"); run(1.1); ok(g.t > w.stunUntil, "1초 뒤 풀림");
  g.sprint("O", 0); ok(!g.hook, "쿨타임 중엔 못 던짐"); w.sprintReadyAt = 0; put("a", 12.5, 12.9); a.locker = 0; g.sprint("O", 0); run(FLY); ok(!ev("hookhit").length, "숨은 사람은 안 걸림"); a.locker = -1;
  run(1.2); w.sprintReadyAt = 0; g.events.length = 0; put("O", 8.5, 12.9); g.sprint("O", 1); run(FLY); const m = ev("hookmiss")[0]; ok(m && m.d < 300, "벽에 막힘 " + m?.d);
  // 닫힌 문
  const k = school.boards!.findIndex((b) => b.tiles[0][0] === 56 && b.tiles[1][0] === 56); const [tx, ty] = school.boards![k].tiles[0]; run(1.2); g.boards[k] = 1; w.sprintReadyAt = 0; g.events.length = 0; put("O", tx - 1.5, ty + 0.5); put("a", tx + 2.5, ty + 0.5); g.sprint("O", 0); run(FLY); ok(ev("hookmiss").length === 1 && !ev("hookhit").length, "닫힌 문에 막힘");
  g.boards[k] = 0; run(1.2); w.sprintReadyAt = 0; g.events.length = 0; put("O", tx - 1.5, ty + 0.5); put("a", tx + 2.5, ty + 0.5); g.sprint("O", 0); run(FLY); ok(ev("hookhit").length === 1, "열린 문은 지나감");
}
{ // 소화기로 끊기, 끌려가는 동안 못 움직임, 가까운 사람부터
  const { g, run, put, ev, w, a, b } = mk("hook"); put("a", 10, 12.9); a.item = "ext"; g.sprint("O", 0); g.useItem("a", 2); ok(!g.hook && ev("hookoff").length === 1 && w.stunUntil > g.t && a.stats.slip === 1, "소화기를 맞으면 갈고리가 끊김"); run(4.5); w.sprintReadyAt = 0;
  put("O", 8.5, 12.9); put("a", 12.8, 12.9); put("b", 11, 12.9); g.sprint("O", 0); run(RULES.hookWindSec + 0.25); ok(g.hook?.v === b, "앞사람이 걸림"); g.pos("b", b.x + 0.2, b.y); g.sprint("b"); run(0.1); ok(b.sprintUntil < g.t, "끌려가는 중엔 질주 안 됨"); run(0.4); const x = b.x; g.input("b", 1, 0); run(0.3); ok(b.x === x, "잠깐 못 움직임"); run(0.6); ok(b.x > x, "그 뒤엔 움직임");
}
for (const m of MAPS) { // 맵 넷에서 마구 던져도 벽에 안 낌
  let stuck = 0, hit = 0; const { g, run, ev, w, a, put } = mk("hook", 2, m); const free: [number, number][] = []; for (let y = 1; y < m.h - 1; y++) for (let x = 1; x < m.w - 1; x++) if (!(g as any).hitFor(a, x + 0.5, y + 0.5, 0.3)) free.push([x + 0.5, y + 0.5]);
  for (let i = 0; i < 150; i++) { const f = free[(i * 37) % free.length], d = i % 4; put("O", f[0], f[1]); const [vx, vy] = [f[0] + [1, 0, -1, 0][d] * 3 + (Math.random() - 0.5), f[1] + [0, -1, 0, 1][d] * 3 + (Math.random() - 0.5)]; if ((g as any).hitFor(a, vx, vy, 0.3)) continue; put("a", vx, vy); w.sprintReadyAt = w.stunUntil = 0; a.heldUntil = 0; g.timeLeft = 200; g.events.length = 0; g.sprint("O", d); run(1.9); if (ev("hookhit").length) { hit++; if ((g as any).hitFor(a, a.x, a.y, 0.23)) stuck++; } }
  ok(hit > 15 && !stuck, `${m.id}: ${hit}번 끌어와도 벽에 안 낌`);
}
{ // 양의 탈
  const { g, run, put, ev, w, a } = mk("mask"); g.sprint("O"); ok(g.mask && ev("mask").length === 1 && [a.idx, a.idx + 1, a.idx + 2].includes(g.mask.as), "변장"); g.input("O", 1, 0); run(0.3); ok(w.x === 8.5, "쓰는 동안 제자리"); run(0.6); ok(w.x > 8.6, "쓰고 걸어 다님"); g.input("O", 0, 0);
  run(40); ok(g.mask && !g.mask.off && (g.snapshot() as any).mk[1] === 0, "시간이 지나도 안 풀림");
  put("a", w.x + 0.8, w.y); g.act("O", true); ok(!a.hurt && g.mask?.off, "공격 키를 누르면 벗기부터"); g.act("O", true); ok(!a.hurt, "벗는 중엔 못 때림"); const x = w.x; g.input("O", -1, 0); run(0.3); g.input("O", 0, 0); ok(w.x < x, "벗으면서 움직임"); run(RULES.maskOffSec); ok(!g.mask, "다 벗음"); put("a", w.x + 0.8, w.y); g.act("O", true); ok(a.hurt, "벗은 뒤엔 때림"); run(2); g.sprint("O"); ok(!g.mask && w.sprintReadyAt - g.t > 12, "벗은 뒤 15초");
  w.sprintReadyAt = 0; g.sprint("O"); ok(g.mask, "다시 씀"); run(1); const l = school.lockers[0]; put("O", l.x + 0.5, l.y + 1.3); g.events.length = 0; g.locker("O"); ok(g.mask?.off && !ev("search").length, "사물함도 벗어야 열어봄"); run(RULES.maskOffSec + 0.2); w.sprintReadyAt = 0; g.sprint("O"); run(1); g.sprint("O"); ok(g.mask?.off, "스킬 키로도 벗음"); run(RULES.maskOffSec + 0.2);
  w.sprintReadyAt = 0; g.sprint("O"); run(1); put("O", 8.5, 12.9); put("b", 10, 12.9); g.players.get("b")!.item = "ext"; g.useItem("b", 2); ok(g.mask?.off, "소화기를 맞으면 벗겨짐"); run(5);
  w.sprintReadyAt = 0; g.sprint("O"); run(1); g.timeLeft = 60.05; run(0.2); ok(g.mask?.off, "마지막 1분엔 저절로 벗겨짐"); run(1); w.sprintReadyAt = 0; g.sprint("O"); ok(!g.mask, "마지막 1분엔 못 씀");
}
{ // 변장한 사람이 잡혀도 유지, 문 부수기 대신 벗기
  const { g, run, P } = mk("mask"); g.sprint("O"); run(1); const as = [...g.players.values()].find((p) => p.idx === g.mask!.as)!; as.ghost = true; run(1); ok(g.mask && !g.mask.off, "흉내 낸 사람이 잡혀도 유지"); void P;
}
{ // 구급상자
  const { g, run, put, ev, a, b } = mk("trap"); a.item = "med"; g.useItem("a"); ok(a.med < 0, "안 다쳤으면 안 써짐"); a.hurt = true; g.useItem("a"); ok(a.med === a.idx, "나를 치료"); run(2); const md = (g.snapshot() as any).md; ok(md[0] === a.idx && md[1] === a.idx && Math.abs(md[2] - 50) < 4, "진행을 보냄"); g.input("a", 1, 0); run(0.1); g.input("a", 0, 0); ok(a.med < 0 && a.item === "med" && a.hurt, "움직이면 멈추고 구급상자는 남음");
  g.useItem("a"); run(3.8); ok(a.hurt, "아직"); run(0.4); ok(!a.hurt && a.item === null && ev("heal").length === 1, "다 치료하면 없어짐");
  a.item = "med"; put("b", a.x + 1, a.y); b.hurt = true; g.useItem("a"); ok(a.med === b.idx && a.dir === 0, "옆 동료를 치료"); run(4.2); ok(!b.hurt && a.item === null, "동료가 나음"); a.item = "med"; put("b", a.x + 3, a.y); b.hurt = true; g.useItem("a"); ok(a.med < 0, "멀면 안 됨"); b.hurt = false;
  a.hurt = true; g.useItem("a"); run(1); g.timeLeft = 59; run(0.1); ok(a.med < 0, "마지막 1분엔 안 됨");
  const kinds = (h: number) => { const q = mk("trap", h); const s = new Set<ItemKind>(); for (let i = 0; i < 400; i++) { q.g.giveItem(q.a); s.add(q.a.item!); } return s; }; ok(!kinds(1).has("med") && kinds(2).has("med"), "구급상자는 2대 규칙에서만 나옴");
}
{ // 연습 판에서 스킬 바꾸기
  const g = new Game(MAPS as MapData[], "O"); g.join("O", "O"); g.start(false, true); for (let i = 0; i < 160; i++) g.tick(1 / 15); ok(g.wolfSkill === "trap", "연습은 덫으로 시작"); g.giveTest("O", "hook"); g.sprint("O", 0); ok(g.hook, "갈고리로 바꿔서 바로 씀"); g.giveTest("O", "mask"); ok(!g.hook, "바꾸면 치워짐"); for (let i = 0; i < 20; i++) g.tick(1 / 15); g.sprint("O"); ok(g.mask, "탈로 바꿔서 씀");
}
process.exit(bad ? 1 : 0);
