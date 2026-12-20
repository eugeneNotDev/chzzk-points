import { Game, type MapData } from "../src/game";
import { RULES } from "../src/rules";
import map from "./test-map.json";
const assert = (c: unknown, msg: string) => { if (!c) { console.error("FAIL:", msg); process.exit(1); } else console.log("ok -", msg); };
const run = (g: Game, sec: number) => { const n = Math.round(sec * RULES.tickHz); for (let i = 0; i < n; i++) g.tick(1 / RULES.tickHz); };

const g = new Game(map as MapData, "OWNER");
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
// 임무: 임무 A(2,2) 옆으로 순간이동시키고 누르고 있기
a.x = 2.5; a.y = 3.2; const tl = g.timeLeft; g.act("a", true); run(g, RULES.taskSec + 0.2);
assert(a.taskCount === 1 && a.doneTasks.has(0), "임무 완료");
assert(tl - g.timeLeft > RULES.taskCutSec - 0.01, "임무 끝내면 시간 줄어듦");
g.act("a", true); run(g, 1); assert(a.taskIdx === -1, "같은 임무는 두 번 못 함");
g.act("a", false);
// 스킬 실패 → 진행도 깎이고 위치 드러남
b.x = 15.5; b.y = 14.7; g.act("b", true); run(g, 2); const before = b.taskProg; g.skill("b", false);
assert(b.taskProg < before && g.t < b.pingUntil, "스킬 실패 패널티");
g.act("b", false); run(g, 0.2);
// 사물함 숨기 → 늑대가 근처 와도 안 잡힘, 늑대가 열면 잡힘
a.x = 8.5; a.y = 2.4; g.locker("a"); assert(a.locker === 0, "사물함 숨기");
w.x = 8.5; w.y = 2.3; run(g, 2); assert(!a.ghost, "숨어 있으면 안 잡힘");
w.catchReadyAt = 0; g.locker("OWNER"); assert(a.ghost, "늑대가 사물함 열면 잡힘");
// 잡기 → 유령, 전부 잡히면 늑대 승
b.x = w.x + 0.5; b.y = w.y; w.catchReadyAt = 0; run(g, 0.2);
assert(b.ghost, "가까우면 잡힘");
assert(g.phase === "end" && g.result?.winner === "wolf", "전부 잡히면 늑대 승리");
run(g, RULES.endShowSec + 0.5); assert(g.phase === "lobby", "결과 뒤 대기실로");
// 시간 다 되면 네루 승
assert(g.start() === null, "다시 시작");
run(g, RULES.releaseSec + 0.1); g.timeLeft = 0.05; run(g, 0.2);
assert(g.result?.winner === "sheep", "시간 끝나면 네루 승리");
const s = g.snapshot(); assert(Array.isArray(s.p) && s.p.length === 3, "상태 전송 형식");
// 혼자 연습: 늑대 없이 주인도 네루로, 혼자서도 시작됨
run(g, RULES.endShowSec + 0.5);
const g2 = new Game(map as MapData, "OWNER");
g2.join("OWNER", "유진"); g2.setJoined("OWNER", true);
assert(g2.start() === "not_enough" && g2.start(true) === null, "혼자 연습은 혼자서도 시작");
assert(g2.players.get("OWNER")!.role === "sheep", "연습판에선 주인도 네루");
run(g2, RULES.releaseSec + 5); assert(g2.phase === "play", "늑대 없어도 판이 끝나지 않음");
console.log("모든 판정 테스트 통과");
