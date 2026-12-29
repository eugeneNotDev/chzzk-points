import { Game, type MapData } from "../src/game";
import { QUEST_GOALS, type QuestId } from "../src/quests";
import { RULES } from "../src/rules";
import map from "./test-map.json";
import hospital from "../src/maps/hospital.json"; // 문이 있는 맵
// 한 대 버티기는 hits.test.ts에서 따로 확인 — 여기선 맞으면 바로 잡히게
const oneHit = (g: Game) => { g.guardSec = -99; return g; };
const ok = (c: unknown, m: string) => console.log(c ? "ok - " + m : "FAIL - " + m);
const run = (g: Game, sec: number) => { const n = Math.round(sec * RULES.tickHz); for (let i = 0; i < n; i++) g.tick(1 / RULES.tickHz); };
const mk = (q: QuestId, n = 3, m: unknown = map) => {
  const g = oneHit(new Game(m as MapData, "OWNER")); g.doorMax = 99;
  g.join("OWNER", "유진"); g.setJoined("OWNER", true);
  for (let i = 0; i < n; i++) { g.join("a" + i, "양" + i); g.setJoined("a" + i, true); }
  g.start(); run(g, RULES.releaseSec + 0.2);
  const a = g.players.get("a0")!, w = g.players.get("OWNER")!;
  a.quest = { id: q, n: 0, st: "on" };
  return { g, a, w, end: () => { g.timeLeft = 0; run(g, 0.2); return g.result!.players.find((p) => p.id === "a0")!; } };
};
const doTask = (g: Game, a: ReturnType<typeof mk>["a"], i: number) => {
  const t = (map as MapData).tasks[i]; a.x = t.x + 0.5; a.y = t.y + 0.5; a.want = null; a.taskIdx = i; a.acting = true; a.taskProg = 0.999; a.dx = a.dy = 0; run(g, 0.1);
};
{ // 서로 다른 퀘스트, 늑대는 없음
  const g = oneHit(new Game(map as MapData, "OWNER")); g.doorMax = 99; g.join("OWNER", "u"); g.setJoined("OWNER", true);
  for (let i = 0; i < 10; i++) { g.join("a" + i, "x"); g.setJoined("a" + i, true); }
  g.start(); const qs = [...g.players.values()].map((p) => p.quest?.id);
  ok(qs[0] === undefined, "늑대는 퀘스트 없음"); ok(new Set(qs.slice(1)).size === 10, "10명 모두 다른 퀘스트");
  ok((g.privateState("a0") as any).quest.n === 0, "내 상태에 퀘스트");
}
{ const { g, a, end } = mk("task2"); doTask(g, a, 0); ok(a.quest!.n === 1, "임무 1"); doTask(g, a, 1); ok(a.quest!.st === "done", "임무 2개 완료");
  const r = end(); ok(r.bonus === 100 && r.reward === 320 && r.quest === "task2", "보너스 100 + 승리 300 + 임무 2개 20"); }
{ const { g, a, w } = mk("task2"); doTask(g, a, 0); doTask(g, a, 1);
  for (const id of ["a0", "a1", "a2"]) (g as any).catchSheep(w, g.players.get(id)); a.item = null; run(g, 0.2);
  for (const id of ["a0"]) if (!g.players.get(id)!.ghost) (g as any).catchSheep(w, g.players.get(id)); run(g, 0.2);
  const r = g.result!.players.find((p) => p.id === "a0")!; ok(g.result!.winner === "wolf" && r.bonus === 0 && r.reward === 0 && r.quest === "task2", "지면 보너스 없음(깬 기록은 남음)"); }
{ const { g, a, w } = mk("task2"); doTask(g, a, 0); a.item = null; (g as any).catchSheep(w, a); ok(a.quest!.st === "fail", "잡히면 실패"); doTask(g, a, 1); ok(a.quest!.n === 1 && a.stats.ghostTasks === 1, "유령 임무는 퀘스트에 안 셈"); }
{ const { g, a } = mk("combo6"); a.taskIdx = 0; for (let i = 0; i < 5; i++) g.skill("a0", true); g.skill("a0", false); ok(a.quest!.n === 0, "실패하면 연속 초기화"); for (let i = 0; i < 6; i++) g.skill("a0", true); ok(a.quest!.st === "done", "연속 6번"); }
{ const { a, end } = mk("nohide"); const r = end(); ok(r.quest === "nohide" && a.stats.hide === 0, "안 숨고 생존"); }
{ const { g, a, w, end } = mk("nohide"); const l = (map as MapData).lockers[0]; a.x = l.x + 0.5; a.y = l.y + 0.5; g.locker("a0"); ok(a.locker >= 0 && a.quest!.st === "fail", "숨으면 실패");
  w.x = a.x + 1; w.y = a.y; w.want = null; run(g, 0.2); ok(!a.stats.blind, "아직 앞에 있음"); w.x = a.x + 6; run(g, 0.2); ok(a.stats.blind, "그냥 지나감"); ok(end().bonus === 0, "실패면 보너스 없음"); }
{ const { g, a, w } = mk("near15"); w.x = 20.5; w.y = 3.5; w.want = null; a.x = 15.5; a.y = 3.5; run(g, 14); ok(a.quest!.st === "on" && a.quest!.n > 13, "14초"); run(g, 1.5); ok(a.quest!.st === "done", "15초 버팀"); }
{ const { g, a } = mk("last1"); doTask(g, a, 0); ok(a.quest!.n === 0, "마지막 1분 전엔 안 셈"); g.timeLeft = 50; doTask(g, a, 1); ok(a.quest!.st === "done", "마지막 1분 임무"); }
{ const { g, a } = mk("item1"); a.item = "drink"; g.useItem("a0"); ok(a.quest!.st === "done", "아이템 쓰기"); }
{ const { g, a, w } = mk("door3", 3, hospital); { const c = g.boardCenter(0);
    for (const s of [0, 1, 2]) { a.x = c.x; a.y = c.y; w.x = c.x; w.y = c.y; a.want = w.want = null; const n = a.quest!.n; for (let k = 0; k < 2 && a.quest!.n === n; k++) { a.x = c.x; a.y = c.y; (g as any).boardAct(a); run(g, 1); } if (s === 0) ok(a.stats.stun === 1, "문으로 늑대 멈춤 기록"); }
    ok(a.quest!.st === "done", "문 3번 닫기"); } }
{ const { g, a, w } = mk("task2"); a.x = 12.5; a.y = 3.5; w.x = 14.6; w.y = 3.5; for (let i = 0; i < 3; i++) { w.catchReadyAt = w.stunUntil = 0; (g as any).wolfSwing(w, false); } ok(a.stats.dodge === 3, "헛손질 피하기 " + a.stats.dodge); }
{ const { g, w, end } = mk("task2"); for (const id of ["a1", "a2"]) { g.players.get(id)!.item = null; (g as any).catchSheep(w, g.players.get(id)); } ok(end().stats.last, "혼자 남아 승리"); }
{ const g = oneHit(new Game(map as MapData, "OWNER")); g.doorMax = 99; g.join("OWNER", "u"); g.join("a0", "x"); g.setJoined("a0", true); g.start(true); run(g, 11); const a = g.players.get("a0")!; a.quest = { id: "nohide", n: 0, st: "on" }; g.timeLeft = 0; run(g, 0.2); ok(g.result!.players.find((p) => p.id === "a0")!.bonus === 0, "연습 판은 보너스 없음"); }
void QUEST_GOALS;
