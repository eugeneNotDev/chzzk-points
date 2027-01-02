// 무궁화 꽃이 피었습니다 — 봇끼리 여러 판 돌려서 규칙이 지켜지는지 확인
import { angleTo, MugungGame, type Ev } from "../src/mugung/game";
import { MUGUNG as R } from "../src/mugung/rules";
let fail = 0;
const ok = (c: unknown, m: string) => { if (!c) { fail++; console.log("FAIL -", m); } };
const seeded = (s: number) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const DT = 1 / R.tickHz;
const count: Record<string, number> = {}, secs: number[] = [], pass: number[] = [], rounds: number[] = [];
for (let s = 1; s <= 80; s++) {
  const g = new MugungGame(seeded(s * 977)); g.noReward = "owner"; g.join("owner", "유진").bot = true; (g as unknown as { clearBots(): void }).clearBots = () => {};
  ok(g.start({ practice: "runner" }) === null, "시작됨");
  const evs: Ev[] = []; let sec = 0;
  for (; g.running && sec < 400; sec += DT) { g.tick(DT); evs.push(...g.snapshot().ev as Ev[]); }
  const r = g.result!; ok(r, "판이 끝남"); if (!r) continue;
  count[r.why] = (count[r.why] ?? 0) + 1; secs.push(r.sec); pass.push(r.players.filter((p) => p.pass).length); rounds.push(evs.filter((e) => e.e === "open").length);
  ok(r.players.every((p, i) => p.place === i + 1), "등수는 1등부터 차례로");
  ok(r.players.every((p, i) => !i || !p.pass || r.players[i - 1].pass), "통과한 사람이 앞 등수");
  ok(r.players.every((p) => p.reward === 0), "연습 판은 보상 없음");
  ok((r.why === "strike") === (evs.filter((e) => e.e === "shot" && e.ok === 0).length === R.strikes), "오발 3번이면 끝");
  // 눈을 뜰 때마다 글자가 10개, 너무 빠르지 않음
  let n = 0, at = 0; for (const e of evs) { if (e.e === "shut") n = 0; if (e.e === "syl") { ok(e.n === ++n, "글자 순서"); if (n > 1) ok(e.at - at > R.sylMin - 0.01, "글자 간격"); at = e.at; } if (e.e === "open") ok(n === 10, "열 글자 뒤에 눈을 뜸"); }
}
const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
console.log("끝난 이유", count, `· 한 판 중간 ${mid(secs)}초(최대 ${Math.max(...secs)}) · 통과 중간 ${mid(pass)}/12명 · 눈 뜬 횟수 ${mid(rounds)}`);

// 사람이 하는 판 — 술래(주인)와 네루 넷
{
  const g = new MugungGame(seeded(3)); g.noReward = "owner"; const o = g.join("owner", "유진"); const [a, b, c, d] = ["a", "b", "c", "d"].map((n) => g.join(n, n));
  ok(g.start() === "not_enough", "혼자선 시작 안 됨"); for (const p of [a, b, c, d]) p.joined = true;
  ok(g.start() === null && o.joined && !o.in, "주인은 술래");
  const upTo = (ph: string, max = 30) => { for (let i = 0; i < max / DT && g.phase !== ph; i++) { if (g.phase === "shut") g.tap("owner"); g.tick(DT); } ok(g.phase === ph, `${ph} 단계`); };
  const wait = (s: number) => { for (let i = 0; i < s / DT - 0.01; i++) g.tick(DT); };
  g.pos("a", 90, 0, 0, 0, true); ok(a.d === 100, "시작 전엔 못 움직임");
  upTo("shut"); const d0 = a.d; g.pos("a", 0, 0, 0, 0, true); g.tick(DT); ok(d0 - a.d < 1, "순간이동 막음");
  let w = a.d; for (let i = 0; i < 20; i++) { w -= R.run * DT; g.pos("a", w, a.x, 0, 0, true); g.tick(DT); } ok(Math.abs(a.d - w) < 0.05, `전력질주를 따라감 ${a.d} ${w}`);
  upTo("open"); ok(g.t - g.since < 0.01, "열 글자째에 눈을 뜸");
  wait(0.2); g.pos("a", a.d - 0.2, a.x, 0, 0.2, true); ok(!a.guilt, "0.4초까지는 봐줌");
  wait(0.3); g.pos("a", a.d - 0.1, a.x, 0, 0.3, true); ok(!a.guilt, "인터넷이 느린 사람은 그 사람 화면 시간으로");
  const [y1, p1] = angleTo(a.x, a.d); g.shoot("owner", y1, p1, a.idx); ok(!g.strikes, "눈 뜨자마자는 못 쏨");
  wait(0.3); g.pos("b", b.d - 0.1, b.x, 0, 0.8, false); ok(b.guilt, "늦게 움직이면 걸림");
  const aim = (p: typeof a) => angleTo(p.x, p.d);
  g.shoot("a", ...aim(b), b.idx); ok(!b.out, "술래만 쏠 수 있음");
  g.shoot("owner", ...aim(b), b.idx); ok(b.out, "움직인 사람은 탈락"); g.shoot("owner", ...aim(c), c.idx); ok(!g.strikes, "연달아 못 쏨");
  wait(1.3); g.shoot("owner", 1.2, 0, c.idx); ok(!g.strikes, "엉뚱한 방향이면 빗나감"); wait(1.3); g.shoot("owner", ...aim(c), c.idx); ok(g.strikes === 1 && !c.out && c.st.bait === 1, "안 움직인 사람을 쏘면 오발");
  g.fall("d"); ok(d.guilt, "넘어지면 걸림"); g.close("owner"); ok(g.phase === "shut" && !d.guilt && d.st.lucky === 1, "다시 눈을 감으면 용서");
  for (let k = 0; k < 2; k++) { if (k) { wait(1.5); g.close("owner"); } upTo("open"); wait(1); g.shoot("owner", ...aim(c), c.idx); } ok(g.phase === "over", "오발 3번이면 끝"); upTo("end");
  const r = g.result!; ok(r.winner === "runner" && r.why === "strike" && r.players.filter((p) => p.pass).length === 3, "남은 네루 모두 통과");
  ok(r.players[0].id === "a" && r.players[0].reward === 300, `앞선 사람이 1등 ${JSON.stringify(r.players.map((p) => [p.id, p.reward]))}`);
  ok(r.players.find((p) => p.id === "c")!.reward === 0, "한 번도 안 움직이면 보상 없음"); ok(r.players.find((p) => p.id === "b")!.reward === 50, "탈락은 참가 보상");
  for (const q of [a, b, c, d]) ok(Object.values(g.statsOf(q.id)).every((v) => Number.isInteger(v) && v >= 0 && v <= 10000) && Object.keys(g.statsOf(q.id)).length <= 20, "업적 기록은 정수(party-reward 검사와 같게)");
  upTo("lobby", 20);
}
// 꾹 누르면 쭉, 떼면 멈춤
{
  const g = new MugungGame(seeded(5)); g.noReward = "owner"; g.join("owner", "유진"); for (const n of ["a", "b"]) g.join(n, n).joined = true; g.start();
  while (g.phase !== "shut") g.tick(DT); const go = (s: number) => { for (let i = 0; i < s / DT - 0.01; i++) g.tick(DT); };
  g.hold("a", true); go(1); ok(g.syl <= 1, "네루는 못 외침"); g.hold("owner", true); const n = g.syl; go(1); ok(g.syl - n >= 4, `꾹 누르면 쭉 ${g.syl - n}글자`);
  g.hold("owner", false); const m = g.syl; go(1); ok(g.syl <= m + 1, "떼면 멈춤"); g.hold("owner", true); go(2); ok(g.phase === "open", "끝까지 누르면 눈을 뜸"); go(3); ok(g.phase === "open", "누르고 있어도 눈은 저절로 안 감김");
  g.disconnect("owner"); g.join("owner", "유진"); while (g.phase === "open") g.tick(DT); go(1); ok(g.syl <= 1, "끊겼다 오면 안 눌린 상태");
}
// 결승선 통과와 시간 끝
{
  const g = new MugungGame(seeded(9)); g.noReward = "owner"; g.join("owner", "유진"); const [a, b] = ["a", "b"].map((n) => { const p = g.join(n, n); p.joined = true; return p; }); g.start();
  for (let i = 0; i < 300 / DT && g.running; i++) { if (g.phase === "shut") { g.tap("owner"); if (g.syl < 9) { g.pos("a", a.d - R.run * DT, 0, 0, 0, true); } } g.tick(DT); }
  ok(g.result?.why === "all" && a.done && a.st.pass === 1 && b.out, `가만히 있는 사람은 빠지고 끝 ${g.result?.why} a가 ${a.st.sec}초에 통과`); console.log(`쉬지 않고 달리면 ${a.st.sec}초`); ok(g.result?.players[0].reward === 300, "1등 보상");
}
console.log(fail ? `실패 ${fail}` : "무궁화 전부 통과"); process.exit(fail ? 1 : 0);
