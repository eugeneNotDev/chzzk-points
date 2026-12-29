import { DUMMY_ID, DUMMY_IDS, Game, makeHit, slide, taskReach, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import map from "./test-map.json";
import school from "../src/maps/school.json";
import { MAPS } from "../src/maps";
// 한 대 버티기는 hits.test.ts에서 따로 확인 — 여기선 맞으면 바로 잡히게
const oneHit = (g: Game) => { g.guardSec = -99; return g; };
const assert = (c: unknown, msg: string) => { if (!c) { console.error("FAIL:", msg); process.exit(1); } else console.log("ok -", msg); };
const run = (g: Game, sec: number) => { const n = Math.round(sec * RULES.tickHz); for (let i = 0; i < n; i++) g.tick(1 / RULES.tickHz); };

const g = oneHit(new Game(map as MapData, "OWNER")); g.doorMax = 99;
g.join("OWNER", "유진"); g.join("a", "양1"); g.join("b", "양2");
assert(g.start() === "no_wolf", "늑대(주인)가 참가 안 하면 시작 안 됨");
g.setJoined("OWNER", true); assert(g.start() === "not_enough", "혼자면 시작 안 됨");
g.setJoined("a", true); g.setJoined("b", true);
assert(g.start() === null, "3명이면 시작");
const w = g.players.get("OWNER")!, a = g.players.get("a")!, b = g.players.get("b")!;
assert(w.role === "wolf" && a.role === "sheep", "역할 배정");
const wx = w.x; g.input("OWNER", -1, 0); run(g, 2);
assert(w.x === wx && g.phase === "release", "풀려나기 전 늑대는 못 움직임");
run(g, 8.1); assert(g.phase === "play", "10초 뒤 사냥 시작"); g.input("OWNER", 0, 0);
// 벽 충돌: 왼쪽 끝 벽으로 계속 가도 벽 안으로 안 들어감
g.input("a", -1, 0); run(g, 5); assert(a.x >= 1 + RULES.radius - 0.01, `벽에 막힘 (x=${a.x.toFixed(2)})`);
g.input("a", 0, 0);
// 임무: 멀리서 누르면 시작 안 됨
a.x = 6.5; a.y = 6.5; g.act("a", true); run(g, 0.5); assert(a.taskIdx === -1 && !a.acting, "임무 지점 밖에선 시작 안 됨");
// 임무 A(2,2) 옆에서 한 번 누르면 저절로 진행 — 중간에 움직이면 멈추고, 다시 하면 이어서
a.x = 2.5; a.y = 3.2; g.act("a", true); run(g, RULES.taskSec / 2);
const half = a.taskProg; g.input("a", 0, 1); run(g, 0.1); g.input("a", 0, 0);
assert(a.taskIdx === -1 && !a.acting, "움직이면 임무가 멈춤");
a.x = 2.5; a.y = 3.2; g.act("a", true); assert(Math.abs(a.taskProg - half) < 0.05, "다시 하면 하던 데서 이어짐");
const tl = g.timeLeft; run(g, RULES.taskSec / 2 + 0.3);
assert(a.taskCount === 1 && a.doneTasks.has(0), "임무 완료");
assert(tl - g.timeLeft > RULES.taskCutSec - 0.01, "임무 끝내면 시간 줄어듦");
assert(!a.acting, "임무 끝나면 자동으로 멈춤");
g.act("a", true); run(g, 1); assert(a.taskIdx === -1, "같은 임무는 두 번 못 함");
g.act("a", false);
// 스킬 실패 → 진행도 깎이고 위치 드러남
b.x = 15.5; b.y = 14.7; g.act("b", true); run(g, 2); const before = b.taskProg; g.skill("b", false);
assert(b.acting, "스킬 실패해도 임무는 계속");
assert(b.taskProg < before && g.t < b.pingUntil, "스킬 실패 패널티");
g.act("b", false); run(g, 0.2);
// 사물함 숨기 → 늑대가 근처 와도 안 잡힘, 늑대가 열면 잡힘
a.item = null; b.item = null; // 임무 보상 아이템(부적 등)이 판정에 끼지 않게
a.x = 8.5; a.y = 2.4; g.locker("a"); assert(a.locker === 0, "사물함 숨기");
w.x = 8.5; w.y = 2.3; run(g, 2); assert(!a.ghost, "숨어 있으면 안 잡힘");
w.catchReadyAt = 0; g.locker("OWNER"); assert(a.ghost, "늑대가 사물함 열면 잡힘");
// 잡기 → 유령, 전부 잡히면 늑대 승
b.x = w.x + 0.5; b.y = w.y; w.catchReadyAt = 0; run(g, 0.5);
assert(!b.ghost, "가까이 있어도 늑대가 E를 안 누르면 안 잡힘");
g.act("OWNER", true);
assert(b.ghost, "E를 누르면 잡힘");
run(g, 0.1);
assert(g.phase === "end" && g.result?.winner === "wolf", "전부 잡히면 늑대 승리");
run(g, RULES.endShowSec + 0.5); assert(g.phase === "lobby", "결과 뒤 대기실로");
// 시간 다 되면 네루 승
assert(g.start() === null, "다시 시작");
run(g, RULES.releaseSec + 0.1); b.ghost = true; g.timeLeft = 0.05; run(g, 0.2);
assert(g.result?.winner === "sheep", "시간 끝나면 네루 승리");
{
  const rw = new Map(g.result!.players.map((p) => [p.id, p.reward]));
  assert(rw.get("a") === RULES.winReward && rw.get("b") === RULES.ghostReward && rw.get("OWNER") === 0, "네루 승리 보상: 생존 300 · 유령 150 · 늑대 0");
}
const s = g.snapshot(); assert(Array.isArray(s.p) && s.p.length === 3, "상태 전송 형식");
// 혼자 연습: 늑대 없이 주인도 네루로, 혼자서도 시작됨
run(g, RULES.endShowSec + 0.5);
const g2 = oneHit(new Game(map as MapData, "OWNER")); g2.doorMax = 99;
g2.join("OWNER", "유진"); g2.setJoined("OWNER", true);
assert(g2.start() === "not_enough" && g2.start(true) === null, "혼자 연습은 혼자서도 시작");
assert(g2.players.get("OWNER")!.role === "sheep", "연습판에선 주인도 네루");
run(g2, RULES.releaseSec + 5); assert(g2.phase === "play", "늑대 없어도 판이 끝나지 않음");
// 화면이 보낸 위치: 정상 속도면 받아들이고, 순간이동·벽 통과는 무시
{
  const g3 = oneHit(new Game(map as MapData, "OWNER")); g3.doorMax = 99;
  g3.join("OWNER", "유진"); g3.setJoined("OWNER", true); g3.start(true); run(g3, RULES.releaseSec + 0.2);
  const o = g3.players.get("OWNER")!;
  const sx = o.x, sy = o.y;
  g3.input("OWNER", 1, 0); g3.pos("OWNER", sx + 0.2, sy); run(g3, 1 / RULES.tickHz);
  assert(Math.abs(o.x - (sx + 0.2)) < 1e-6, "정상 이동 위치는 그대로 받아들임");
  g3.pos("OWNER", sx + 5, sy); run(g3, 1 / RULES.tickHz);
  assert(Math.abs(o.x - (sx + 0.2)) < 1e-6, "너무 먼 위치(순간이동)는 무시");
  g3.input("OWNER", 0, 0); o.x = 1.5; o.y = 3.5; run(g3, 0.5);
  g3.pos("OWNER", 0.9, 3.5); run(g3, 1 / RULES.tickHz);
  assert(o.x === 1.5, "벽 안쪽 위치는 무시");
  g3.input("OWNER", 0, 0);
}
// 사물함: 한 번 들어가면 횟수 1만 줄고, 오래 숨으면 튕겨 나오며 "out" 알림(forced)
{
  const g4 = oneHit(new Game(map as MapData, "OWNER")); g4.doorMax = 99;
  g4.join("OWNER", "유진"); g4.setJoined("OWNER", true); g4.start(true); run(g4, RULES.releaseSec + 0.2);
  const o = g4.players.get("OWNER")!;
  o.x = 8.5; o.y = 2.4; g4.locker("OWNER");
  assert(o.locker === 0 && o.lockerUses === 1, "사물함 한 번 = 1회");
  g4.events.splice(0); run(g4, RULES.lockerMaxSec + 0.2);
  const out = g4.events.find((e) => (e as { e: string }).e === "out") as { forced?: boolean } | undefined;
  assert(o.locker === -1 && o.lockerUses === 1 && out?.forced === true, "오래 숨으면 튕겨 나오고 횟수는 그대로");
}
// 유령 임무: 줄이는 시간 합계에 한도
{
  const g5 = oneHit(new Game(map as MapData, "OWNER")); g5.doorMax = 99;
  g5.join("OWNER", "유진"); g5.setJoined("OWNER", true); g5.join("z", "양"); g5.setJoined("z", true); g5.start(true); run(g5, RULES.releaseSec + 0.2);
  const o = g5.players.get("OWNER")!;
  o.ghost = true; g5.ghostCut = RULES.ghostCutMaxSec - 0.5;
  o.x = 2.5; o.y = 3.2; const tl = g5.timeLeft; g5.act("OWNER", true); run(g5, RULES.taskSec * RULES.ghostTaskSlow + 0.5);
  assert(o.taskCount === 1 && tl - g5.timeLeft < 0.5 + RULES.taskSec * RULES.ghostTaskSlow + 0.6, "유령 임무는 한도까지만 시간을 줄임");
}
// 연습 판은 네루가 이겨도 보상 없음
{
  const g6 = oneHit(new Game(map as MapData, "OWNER")); g6.doorMax = 99;
  g6.join("OWNER", "유진"); g6.setJoined("OWNER", true); g6.start(true); run(g6, RULES.releaseSec + 0.2);
  g6.timeLeft = 0.05; run(g6, 0.2);
  assert(g6.result?.winner === "sheep" && g6.result.practice && g6.result.players.every((p) => p.reward === 0), "연습 판은 보상 없음");
}
// 늑대 연습: 주인이 늑대, 가만히 선 연습용 양을 잡으면 늑대 승리, 보상 없음, 끝나면 연습용 양은 사라짐
{
  const g7 = oneHit(new Game(map as MapData, "OWNER")); g7.doorMax = 99;
  g7.join("OWNER", "유진");
  assert(g7.start(false, true) === null, "늑대 연습은 혼자서 시작");
  const o = g7.players.get("OWNER")!, d = g7.players.get(DUMMY_ID)!;
  const dummies = DUMMY_IDS.map((id) => g7.players.get(id)!);
  assert(o.role === "wolf" && dummies.every((x) => x?.role === "sheep") && dummies.length === RULES.practiceDummies, "늑대 연습: 주인은 늑대, 연습용 양 여럿");
  run(g7, RULES.releaseSec + 0.2);
  const dx = d.x, dy = d.y; run(g7, 3);
  assert(d.x === dx && d.y === dy, "연습용 양은 가만히 서 있음");
  // 헛손질하면 잠깐 못 휘두름
  o.x = 25; o.y = 16; o.catchReadyAt = 0; g7.act("OWNER", true); // 연습용 양이 없는 빈 곳
  assert(o.catchReadyAt > g7.t + 1.4 && o.stunUntil > g7.t + 1.4 && !d.ghost, "헛손질하면 때렸을 때처럼 멈춤");
  // 연습용 양끼리 붙어 서 있을 수 있어서(스폰 자리 랜덤) 하나씩 떨어뜨려 놓고 잡음
  dummies.forEach((x, k) => { x.x = 4.5 + k * 6; x.y = 12.5; });
  for (const x of dummies) {
    o.x = x.x + 0.4; o.y = x.y; o.catchReadyAt = o.stunUntil = 0; g7.act("OWNER", true); run(g7, 0.1);
    assert(x.ghost, "연습용 양 잡힘");
  }
  assert(g7.result?.winner === "wolf" && g7.result.practice && g7.result.players.every((p) => p.reward === 0), "연습용 양 잡으면 늑대 승리, 보상 없음");
  run(g7, RULES.endShowSec + 0.5);
  assert(g7.phase === "lobby" && DUMMY_IDS.every((id) => !g7.players.has(id)), "끝나면 연습용 양은 사라짐");
}
// 한 칸짜리 틈: 가운데 줄(y=5)만 뚫린 세로 벽(x=5)을 0.3칸 어긋난 채로 오른쪽으로 밀면 틈으로 들어감
{
  const hit = makeHit({ w: 12, h: 12, solid: Array.from({ length: 12 }, (_, y) => Array.from({ length: 12 }, (_, x) => (x === 5 && y !== 5 ? "#" : ".")).join("")) });
  const wall = (x: number, y: number) => hit(x, y, RULES.radius);
  const p = { x: 4.5, y: 5.75 };
  for (let i = 0; i < 60; i++) slide(p, 0.05, 0, wall);
  assert(p.x > 5.9, "어긋나 있어도 한 칸 틈으로 들어감");
  const q = { x: 4.5, y: 7.3 };
  for (let i = 0; i < 60; i++) slide(q, 0.05, 0, wall);
  assert(q.x < 5, "틈에서 먼 곳은 그대로 막힘");
}
// 질주: 네루만, 쓰면 빨라지고 쿨타임 동안 다시 못 씀
{
  const g8 = oneHit(new Game(map as MapData, "OWNER")); g8.doorMax = 99;
  g8.join("OWNER", "유진"); g8.join("s", "양"); g8.setJoined("OWNER", true); g8.setJoined("s", true); g8.start();
  const s8 = g8.players.get("s")!;
  g8.sprint("OWNER");
  assert(g8.players.get("OWNER")!.sprintUntil === 0, "늑대는 질주 못 함");
  g8.sprint("s");
  const until = s8.sprintUntil;
  assert(until > 0 && s8.sprintReadyAt === g8.t + RULES.sprintCooldown, "네루 질주 시작");
  g8.sprint("s");
  assert(s8.sprintUntil === until, "쿨타임 중엔 다시 못 씀");
  assert((g8.privateState("s") as { sprintIn: number }).sprintIn > 0, "남은 쿨타임을 알려줌");
}
// 문: 네루가 닫으면 모두 막힘(유령 빼고), 네루는 다시 열 수 있음, 늑대는 부숴야 지나감, 문 너머로는 못 잡음, 닫힐 때 늑대가 끼면 잠깐 못 움직임
{
  const g9 = oneHit(new Game(school as unknown as MapData, "OWNER")); g9.doorMax = 99;
  g9.join("OWNER", "유진"); g9.join("s", "양"); g9.setJoined("OWNER", true); g9.setJoined("s", true); g9.start();
  run(g9, RULES.releaseSec + 0.1);
  const w = g9.players.get("OWNER")!, sh = g9.players.get("s")!;
  const k = 0; // 첫 문(교실 A 출입구, 13줄 x 6~7)
  const c = g9.boardCenter(k);
  const [tx, ty] = school.boards[k].tiles[0];
  sh.x = c.x; sh.y = c.y + 0.9; w.x = 30; w.y = 12.5;
  g9.act("s", true);
  assert(g9.boards[k] === 1, "네루가 문을 닫음");
  assert(g9.solidFor(w, tx, ty) && g9.solidFor(sh, tx, ty), "닫힌 문은 늑대도 네루도 막음");
  g9.act("s", true);
  assert(g9.boards[k] === 1, "바로 다시 누르면 무시(연타 방지)");
  run(g9, RULES.doorCooldown + 0.05);
  g9.act("s", true);
  assert(g9.boards[k] === 0 && !g9.solidFor(sh, tx, ty), "네루가 문을 다시 엶");
  run(g9, RULES.doorCooldown + 0.05);
  g9.act("s", true);
  assert(g9.boards[k] === 1, "다시 닫음");
  // 문 너머로는 못 잡음 — 늑대를 문 바로 위쪽, 네루를 바로 아래쪽에 둠(잡는 거리 안)
  w.x = c.x; w.y = ty - RULES.radius - 0.02; sh.x = c.x; sh.y = ty + 1 + RULES.radius + 0.02;
  assert(Math.hypot(w.x - sh.x, w.y - sh.y) > 0 && !sh.ghost, "준비");
  const close = Math.hypot(w.x - sh.x, w.y - sh.y) <= RULES.catchDist;
  run(g9, 0.2);
  assert(!sh.ghost || !close, "닫힌 문 너머로는 못 잡음");
  // 늑대가 부숨
  sh.x = 4; sh.y = 12.5; // 늑대 근처에서 떨어뜨려 둠
  w.x = c.x; w.y = c.y - 0.9;
  g9.act("OWNER", true);
  assert(w.breakBoard === k, "늑대가 문 부수기 시작");
  const wy = w.y;
  w.dy = 1; run(g9, 0.5);
  assert(w.y === wy, "부수는 동안 못 움직임");
  run(g9, RULES.boardBreakSec);
  assert(g9.boards[k] === 2 && !g9.solidFor(w, tx, ty) && w.breakBoard === -1, "부서진 문은 다 지나감");
  sh.x = c.x; sh.y = c.y + 0.9;
  g9.act("s", true);
  assert(g9.boards[k] === 2, "부서진 문은 못 닫음");
  // 부수기 시작한 문은 네루가 못 엶
  const k3 = 2;
  const c3 = g9.boardCenter(k3);
  sh.x = c3.x; sh.y = c3.y + 0.9; w.dy = 0; w.x = c3.x; w.y = c3.y - 0.9;
  g9.act("s", true);
  g9.act("OWNER", true);
  assert(w.breakBoard === k3, "부수기 시작");
  run(g9, RULES.doorCooldown + 0.05);
  g9.act("s", true);
  assert(g9.boards[k3] === 1 && w.breakBoard === k3, "부수는 중인 문은 못 엶");
  run(g9, RULES.boardBreakSec);
  assert(g9.boards[k3] === 2 && w.breakBoard === -1, "결국 부서짐");
  // 끼임
  const k2 = 1;
  const c2 = g9.boardCenter(k2);
  w.x = c2.x; w.y = c2.y; sh.x = c2.x; sh.y = c2.y + 0.9;
  g9.act("s", true);
  assert(g9.boards[k2] === 1 && w.stunUntil > g9.t && !g9.solidFor(w, Math.floor(w.x), Math.floor(w.y)), "닫히는 문에 끼면 못 움직이고 문 밖으로 밀려남");
  // 한 번 부딪힌 뒤엔 한동안 다시 안 멈춤
  run(g9, RULES.boardStunSec + 0.1);
  run(g9, RULES.doorCooldown);
  g9.act("s", true); // 엶
  run(g9, RULES.doorCooldown + 0.05);
  w.x = c2.x; w.y = c2.y; sh.x = c2.x; sh.y = c2.y + 0.9;
  g9.act("s", true); // 다시 닫음 — 늑대는 밀려나기만 하고 안 멈춤
  assert(g9.boards[k2] === 1 && w.stunUntil <= g9.t, "부딪힌 뒤 10초 동안은 다시 안 멈춤");
}
// 아이템
{
  const g = oneHit(new Game(school as unknown as MapData, "OWNER")); g.doorMax = 99;
  g.join("OWNER", "유진"); g.join("s", "양"); g.join("s2", "양2");
  g.setJoined("OWNER", true); g.setJoined("s", true); g.setJoined("s2", true); g.start();
  run(g, RULES.releaseSec + 0.1);
  const w = g.players.get("OWNER")!, sh = g.players.get("s")!, s2 = g.players.get("s2")!;
  const park = () => { w.x = 4.5; w.y = 30.5; w.dx = w.dy = 0; };
  sh.x = 30; sh.y = 12.5; s2.x = 10; s2.y = 12.5; park();
  // 아이템 뽑기 — 부적은 한 판에 한 번만
  for (let i = 0; i < 200; i++) { s2.item = null; g.giveItem(s2); }
  const charms = g.events.filter((e) => (e as { e: string; k?: string }).e === "got" && (e as { k: string }).k === "charm").length;
  assert(charms <= 1, "부적은 한 판에 한 번만 나옴");
  g.events.length = 0;
  s2.item = null;
  // 소화기: 바라보는 방향(오른쪽)의 늑대가 맞으면 느려짐, 뒤쪽은 안 맞음
  g.giveItem(sh, "ext");
  w.x = sh.x + 2; w.y = sh.y;
  g.useItem("s", 0);
  assert(sh.item === null && w.slowUntil > g.t, "소화기 맞으면 늑대가 느려짐");
  assert(w.stunUntil > g.t, "소화기 맞은 순간 늑대가 잠깐 멈춤");
  w.slowUntil = 0;
  w.stunUntil = 0;
  g.giveItem(sh, "ext");
  g.useItem("s", 2);
  assert(w.slowUntil === 0, "등 뒤로는 안 맞음");
  // 느려진 늑대는 덜 움직임
  w.slowUntil = g.t + 5; w.x = 30; w.y = 13.5; sh.x = 20;
  const x0 = w.x; w.dx = 1; w.wantAt = -99; run(g, 1); w.dx = 0;
  assert(w.x - x0 < RULES.wolfSpeed * RULES.extSlowMul * 1.05 && w.x - x0 > 0.5, "느려진 만큼만 움직임");
  w.slowUntil = 0; park();
  // 에너지 음료: 질주 쿨타임 초기화
  g.sprint("s");
  assert(sh.sprintReadyAt > g.t, "질주 씀");
  g.giveItem(sh, "drink"); g.useItem("s");
  assert(sh.sprintReadyAt <= g.t, "에너지 음료로 질주 바로 다시");
  // 사물함 열쇠: 남은 횟수 +1
  g.giveItem(sh, "key"); g.useItem("s");
  assert((g.privateState("s") as { lockers: number }).lockers === RULES.lockerUses + 1, "열쇠로 사물함 횟수 +1");
  // 투시 안경
  g.giveItem(sh, "xray"); g.useItem("s");
  assert((g.privateState("s") as { xrayIn: number }).xrayIn > 4, "투시 안경 시간");
  // 바나나: 늑대가 밟으면 미끄러짐, 껍질 없어짐
  sh.x = 30; sh.y = 12.5;
  g.giveItem(sh, "banana"); g.useItem("s");
  assert(g.bananas.length === 1, "바나나 놓음");
  sh.x = 10;
  w.x = 30; w.y = 12.5; run(g, 0.1);
  assert(w.stunUntil > g.t && g.bananas.length === 0, "늑대가 바나나 밟으면 미끄러짐");
  run(g, RULES.bananaSlipSec); park();
  // 알람시계: 정해진 시간 뒤 울리고, 다 울리면 없어짐
  g.giveItem(sh, "alarm"); g.useItem("s");
  g.events.length = 0;
  run(g, RULES.alarmDelay + 0.1);
  assert(g.events.some((e) => (e as { e: string }).e === "alarm") || g.snapshot().al.length === 3, "알람이 울림");
  run(g, RULES.alarmRingSec);
  assert(g.alarms.length === 0, "다 울리면 없어짐");
  // 부적: 한 번 잡혀도 버티고 늑대가 튕김
  g.giveItem(sh, "charm");
  g.useItem("s");
  assert(sh.item === "charm", "부적은 눌러도 안 없어짐");
  sh.x = 20; sh.y = 12.5; w.x = 20.3; w.y = 12.5; w.catchReadyAt = 0; w.stunUntil = 0;
  g.act("OWNER", true); run(g, 0.1);
  assert(!sh.ghost && sh.item === null && w.stunUntil > g.t, "부적이 대신 깨지고 늑대가 튕김");
  run(g, RULES.charmStunSec + RULES.catchCooldownSec + 0.2);
  sh.x = w.x + 0.4; sh.y = w.y;
  g.act("OWNER", true);
  assert(sh.ghost, "부적이 없으면 잡힘");
  // 유령은 아이템을 못 씀
  g.giveItem(sh, "drink");
  const before = sh.item;
  g.useItem("s");
  assert(sh.item === before, "유령은 아이템을 못 씀");
}
// 맵 넷: 판마다 무작위로 고르고, 맵마다 시작·임무 칸은 비어 있고 숨는 곳·문 칸은 맞게 들어 있음
{
  const ids = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const gm = oneHit(new Game(MAPS, "OWNER")); gm.doorMax = 99;
    gm.join("OWNER", "유진"); gm.join("s", "양");
    gm.setJoined("OWNER", true); gm.setJoined("s", true);
    gm.start();
    ids.add(gm.map.id);
    assert(gm.roster().map === gm.map.id, "명단에 이번 판 맵");
  }
  assert(ids.size === MAPS.length, "맵 넷이 다 골라짐");
  for (const m of MAPS) {
    const free = (x: number, y: number) => m.solid[y][x] !== "#";
    assert(m.sheepSpawns.every(([x, y]) => free(x, y)) && free(m.wolfSpawn[0], m.wolfSpawn[1]), `${m.id} 시작 칸 비어 있음`);
    assert(m.tasks.every((t) => free(t.x, t.y)), `${m.id} 임무 칸 비어 있음`);
    assert(m.lockers.every((l) => !free(l.x, l.y)), `${m.id} 숨는 곳 칸은 막혀 있음`);
    assert((m.boards ?? []).every((b) => b.tiles.every(([x, y]) => free(x, y))), `${m.id} 문 칸은 지나갈 수 있음`);
  }
}
console.log("모든 판정 테스트 통과");

// 임무 물건 옆(앞 칸이 아닌 쪽)에서도 임무 가능 — 물건이 막는 칸 네모 옆 칸은 모두 닿아야 함
{
  let checked = 0;
  for (const m of MAPS) {
    for (const tk of m.tasks) {
      if (!tk.box) continue;
      const [x0, y0, x1, y1] = tk.box;
      // 네모 바로 왼쪽·오른쪽 칸 가운데(바닥이면)에서 닿는지
      for (const [tx, ty] of [[x0 - 1, y1 - 1], [x1, y1 - 1]]) {
        if (m.solid[ty]?.[tx] !== ".") continue;
        const d = taskReach(tk, tx + 0.5, ty + 0.5, RULES.taskDist, RULES.taskBoxDist);
        if (!(d < Infinity)) throw new Error(`${m.id} ${tk.name}: 옆 칸 (${tx},${ty})에서 임무가 안 닿음`);
        checked++;
      }
      // 두 칸 떨어진 곳에선 안 닿아야 함
      if (taskReach(tk, x1 + 1.6, (y0 + y1) / 2, RULES.taskDist, RULES.taskBoxDist) < Infinity && Math.hypot(tk.x + 0.5 - (x1 + 1.6), tk.y + 0.5 - (y0 + y1) / 2) > RULES.taskDist)
        throw new Error(`${m.id} ${tk.name}: 너무 먼 곳에서 닿음`);
    }
  }
  console.log(`ok 임무 물건 옆 칸 ${checked}곳에서 임무 닿음`);
}

// 대기실에서 참가해 둔 채 잠깐 끊긴 사람(폰에서 채팅하러 앱 전환)은 명단에 남고, 판 시작 때 같이 들어감
{
  const g = oneHit(new Game(MAPS, "owner")); g.doorMax = 99;
  g.join("owner", "유진");
  g.join("a", "네루A");
  g.join("b", "네루B");
  g.join("c", "구경");
  g.setJoined("owner", true);
  g.setJoined("a", true);
  g.setJoined("b", true);
  const t0 = Date.now();
  g.disconnect("a", t0 - 30_000); // 30초 전 끊김
  g.disconnect("b", t0 - 200_000); // 200초 전 끊김
  g.disconnect("c", t0); // 참가 안 한 사람은 바로 빠짐
  if (!g.players.has("a") || !g.players.has("b") || g.players.has("c")) throw new Error("대기실 자리 비움 처리 틀림");
  if (g.pruneAway(t0)) throw new Error("5분 안인데 정리됨");
  g.join("x", "네루X");
  g.setJoined("x", true);
  const err = g.start(false, false);
  if (err) throw new Error("시작 실패: " + err);
  if (!g.players.get("a")?.role) throw new Error("잠깐 비운 사람이 판에 안 들어감");
  if (g.players.has("b")) throw new Error("오래 비운 사람이 판에 들어감");
  g.join("a", "네루A");
  if (!g.players.get("a")?.connected) throw new Error("다시 들어와도 이어지지 않음");
  console.log("ok 대기실 자리 비움 — 잠깐은 남고 오래면 빠짐");
}
{
  const g = oneHit(new Game(MAPS, "owner")); g.doorMax = 99;
  g.join("owner", "유진");
  g.join("a", "네루A");
  g.setJoined("a", true);
  g.disconnect("a", Date.now() - 400_000);
  if (!g.pruneAway() || g.players.has("a")) throw new Error("5분 넘게 비운 사람이 안 빠짐");
  console.log("ok 대기실 자리 비움 5분 넘으면 정리");
}

// 문을 닫을 때 문 칸을 빠져나가던 사람은 가던 쪽으로 밀림(뒤로 되돌아가지 않음)
{
  const g = oneHit(new Game(MAPS, "OWNER")); g.doorMax = 99;
  g.join("OWNER", "유진"); g.join("s", "네루"); g.join("m", "지나가는 네루");
  g.setJoined("OWNER", true); g.setJoined("s", true); g.setJoined("m", true);
  assert(!g.start(false, false), "시작");
  const k = g.boards.findIndex(() => true);
  const tiles = g.map.boards![k].tiles;
  const horiz = tiles[0][1] === tiles[1][1];
  const c = g.boardCenter(k);
  const sh = g.players.get("s")!, m = g.players.get("m")!;
  g.phase = "play";
  // 닫는 사람은 문 앞, 지나가는 사람은 문 칸 가운데보다 살짝 뒤(가까운 쪽은 뒤)인데 앞으로 가는 중
  if (horiz) {
    sh.x = c.x + 0.3; sh.y = c.y - 0.95; m.x = c.x - 0.5; m.y = c.y - 0.1; m.dx = 0; m.dy = 1;
  } else {
    sh.x = c.x - 0.95; sh.y = c.y + 0.3; m.x = c.x - 0.1; m.y = c.y - 0.5; m.dx = 1; m.dy = 0;
  }
  g.act("s", true);
  assert(g.boards[k] === 1, "문 닫힘");
  assert(horiz ? m.y > c.y : m.x > c.x, "지나가던 사람은 가던 쪽으로 밀림");
  console.log("ok 문 닫을 때 가던 쪽으로 밀림");
}

// 늑대 잡기 — 위아래로는 그림 키만큼 더 멀리 닿고, 옆으로는 그보다 짧게
{
  const mk = () => {
    const g = oneHit(new Game(MAPS, "OWNER")); g.doorMax = 99;
    g.join("OWNER", "유진"); g.join("s", "네루");
    g.setJoined("OWNER", true); g.setJoined("s", true);
    assert(!g.start(false, false), "시작");
    g.phase = "play";
    const w = g.players.get("OWNER")!, s = g.players.get("s")!;
    w.x = 30.5; w.y = 12.6; w.catchReadyAt = 0; w.stunUntil = 0;
    s.trail = [];
    return { g, w, s };
  };
  const a = mk();
  a.s.x = a.w.x; a.s.y = a.w.y - 1.2; a.s.trail = [];
  a.g.act("OWNER", true);
  assert(a.s.ghost, "바로 위 1.2칸은 잡힘");
  const b = mk();
  b.s.x = b.w.x + 1.35; b.s.y = b.w.y; b.s.trail = [];
  b.g.act("OWNER", true);
  assert(!b.s.ghost, "옆 1.35칸은 안 잡힘");
  console.log("ok 늑대 잡기 거리 위아래·옆");
}
