import { Game, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import map from "./test-map.json";
// 한 대 버티기는 hits.test.ts에서 따로 확인 — 여기선 맞으면 바로 잡히게
const oneHit = (g: Game) => { g.guardSec = -99; return g; };
const ok = (c: unknown, m: string) => console.log(c ? "ok - " + m : "FAIL - " + m);
const run = (g: Game, sec: number) => { const n = Math.round(sec * RULES.tickHz); for (let i = 0; i < n; i++) g.tick(1 / RULES.tickHz); };
const g = oneHit(new Game(map as MapData, "OWNER"));
for (const id of ["OWNER", "a", "b", "c"]) { g.join(id, id); g.setJoined(id, true); }
g.start(); run(g, RULES.releaseSec + 0.2);
const w = g.players.get("OWNER")!, a = g.players.get("a")!, b = g.players.get("b")!;
const flag = (p: { idx: number }) => (g.snapshot() as any).p.find((r: number[]) => r[0] === p.idx)[4];
g.sprint("a"); ok(a.pingUntil === 0, "살아 있으면 질주(가짜 신호 아님)");
a.item = b.item = null; (g as any).catchSheep(w, a); (g as any).catchSheep(w, b);
g.sprint("a"); ok(a.pingUntil === 0, "잡힌 직후 3초는 못 씀"); run(g, 3.1);
g.sprint("a"); ok(flag(a) & 16, "가짜 신호가 늑대에게 보임"); g.sprint("b"); ok(!(flag(b) & 16), "다른 유령은 8초 동안 못 씀");
ok((g.privateState("b") as any).sprintIn > 7, "남은 시간은 전체 쿨타임까지 알려 줌");
run(g, 3.2); ok(!(flag(a) & 16), "3초 뒤 사라짐"); run(g, 5); g.sprint("a"); ok(!(flag(a) & 16), "본인은 25초 쿨타임"); g.sprint("b"); ok(flag(b) & 16, "8초 지나면 다른 유령은 가능");
g.useItem("a"); ok(g.lightsUntil === 0, "임무 전엔 불 못 끔");
const task = (p: typeof a, i: number) => { const t = (map as MapData).tasks[i]; p.x = t.x + 0.5; p.y = t.y + 0.5; p.want = null; p.dx = p.dy = 0; p.taskIdx = i; p.acting = true; p.taskProg = 0.9999; run(g, 0.2); };
task(a, 0); ok(!a.lights && a.lightN === 1, "임무 1/2"); task(a, 1); ok(a.lights && a.lightN === 0, "임무 2개면 충전"); task(a, 2); ok(a.lightN === 0, "하나만 모아 둠");
task(b, 0); task(b, 1);
g.useItem("a"); const s = g.snapshot() as any; ok(s.lo === 1 && !a.lights && s.ev.some((e: any) => e.e === "lights"), "불 꺼짐");
g.useItem("b"); ok(b.lights, "15초 안엔 다른 유령도 못 끄고 충전은 남음"); run(g, RULES.lightsSec + 0.2); ok((g.snapshot() as any).lo === undefined, "시간이 지나면 켜짐");
run(g, RULES.lightsShared); g.useItem("b"); ok(!b.lights && (g.snapshot() as any).lo === 1, "15초 뒤엔 가능");
{ const q = oneHit(new Game(map as MapData, "OWNER")); q.join("OWNER", "u"); q.setJoined("OWNER", true); q.start(true); run(q, 11); q.giveTest("OWNER", "ghost"); run(q, 1); ok(q.phase === "play" && q.players.get("OWNER")!.ghost, "유령 체험 중 판이 안 끝남"); q.useItem("OWNER"); ok(q.lightsUntil > 0, "체험에서 바로 불 끄기"); }
{ const q = oneHit(new Game(map as MapData, "OWNER")); q.join("OWNER", "u"); q.setJoined("OWNER", true); q.start(false, true); run(q, 11); q.giveTest("OWNER", "lights"); q.giveTest("OWNER", "fake"); ok((q.snapshot() as any).lo === 1 && (q.snapshot() as any).p.some((r: number[]) => r[4] & 16), "늑대 연습에서 방해 체험"); q.giveTest("OWNER", "ext"); ok(!q.players.get("OWNER")!.item, "늑대는 아이템 못 받음"); }
{ // 늦게 온 사람 — 판 중에도 다음 판을 신청할 수 있고, 판에 있는 사람은 못 바꿈
  const q = oneHit(new Game(map as MapData, "OWNER")); for (const id of ["OWNER", "a"]) { q.join(id, id); q.setJoined(id, true); }
  q.start(); run(q, 11); q.join("late", "늦은이"); q.setJoined("late", true); q.setJoined("a", false);
  const L = q.players.get("late")!; ok(L.joined && !L.role && q.players.get("a")!.joined, "늦게 온 사람만 다음 판 신청");
  ok(!(q.snapshot() as any).p.some((r: number[]) => r[0] === L.idx), "이번 판엔 안 들어감");
  q.timeLeft = 0; run(q, 0.2); ok(q.result!.players.length === 2, "결과에도 없음"); run(q, RULES.endShowSec + 0.5); q.start(); ok(q.players.get("late")!.role === "sheep", "다음 판엔 자동으로 들어감");
}
{ // 메뉴 "진행 중" — 주인이 참가를 눌렀거나 판이 도는 중(연습 제외)
  const q = oneHit(new Game(map as MapData, "OWNER")); for (const id of ["OWNER", "a"]) q.join(id, id);
  q.setJoined("a", true); ok(!q.isLive("OWNER", true), "시청자만 참가하면 안 뜸");
  q.setJoined("OWNER", true); ok(q.isLive("OWNER", true), "주인이 참가하면 뜸");
  q.start(); ok(q.isLive("OWNER", true) && !q.isLive("OWNER", false), "판 중엔 뜨고, 모두 나가면 안 뜸");
  const r = oneHit(new Game(map as MapData, "OWNER")); r.join("OWNER", "u"); r.setJoined("OWNER", true); r.start(true); ok(!r.isLive("OWNER", true), "연습은 안 뜸");
  const s = oneHit(new Game(map as MapData, "OWNER")); s.join("OWNER", "u"); s.setJoined("OWNER", true); s.disconnect("OWNER"); s.pruneAway(Date.now() + RULES.awayKeepSec * 1000 + 1); ok(!s.isLive("OWNER", false), "나간 뒤 시간이 지나면 꺼짐");
}
for (const wolf of [false, true]) { // 연습은 참가를 안 눌러도 시작되고, 끝나면 참가 안 한 상태로
  const n = wolf ? "늑대 연습" : "플레이어 연습";
  const q = oneHit(new Game(map as MapData, "OWNER")); q.join("OWNER", "u"); const o = q.players.get("OWNER")!;
  ok(q.start(!wolf, wolf) === null && o.role === (wolf ? "wolf" : "sheep") && !q.isLive("OWNER", true), `${n}: 참가 안 눌러도 시작, 메뉴엔 안 뜸`);
  run(q, 11); q.abort(); ok(!o.joined && !q.isLive("OWNER", true), `${n}: 끝나면 참가 안 한 상태`);
  q.setJoined("OWNER", true); q.start(!wolf, wolf); run(q, 1); q.abort(); ok(o.joined, `${n}: 미리 참가했으면 그대로`);
}
