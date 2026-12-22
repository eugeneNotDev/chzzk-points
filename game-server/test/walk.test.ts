// 걸어 보기 — 진짜 이동 코드(slide·makeHit)로 네 맵을 돌아다니며 벽·기둥·모서리에 걸리는지 확인
import { makeHit, slide } from "../src/game";
import { RULES } from "../src/rules";
import { MAPS } from "../src/maps";
let fail = 0;
const ok = (c: boolean, m: string) => { if (!c) { fail++; console.log("FAIL -", m); } };
const step = 3.1 / 60;
for (const m of MAPS) {
  const h = makeHit(m);
  const hit = (x: number, y: number) => h(x, y, RULES.radius);
  const go = (x: number, y: number, dx: number, dy: number, sec: number) => {
    const p = { x, y }; const l = Math.hypot(dx, dy);
    for (let i = 0; i < sec * 60; i++) slide(p, (dx / l) * step, (dy / l) * step, hit);
    return p;
  };
  // 1) 큰 복도 아래쪽 벽에 딱 붙어 끝에서 끝까지(기둥이 늘어선 줄)
  ok(go(1.5, 14.69, 1, 0, 25).x > 62.5, `${m.id} 복도 아래 벽 따라 오른쪽`);
  ok(go(62.5, 14.69, -1, 0, 25).x < 1.5, `${m.id} 복도 아래 벽 따라 왼쪽`);
  // 2) 세로 복도 양쪽 벽에 붙어 위아래로
  for (const x of [21.31, 22.69, 43.31, 44.69]) {
    ok(go(x, 13, 0, 1, 12).y > 31.5, `${m.id} 세로 복도 x=${x} 아래로`);
    ok(go(x, 31.5, 0, -1, 12).y < 14.5, `${m.id} 세로 복도 x=${x} 위로`);
  }
  // 3) 모든 문: 0.4칸 어긋나게, 조이스틱처럼 비스듬히 들어가도 통과
  for (const b of m.boards ?? []) {
    const [[ax, ay], [bx, by]] = b.tiles; const cx = (ax + bx + 1) / 2, cy = (ay + by + 1) / 2; const horiz = ay === by;
    for (const s of [1, -1]) for (const off of [-1.05, -0.6, 0, 0.6, 1.05]) for (const lean of [-0.25, 0, 0.25]) {
      const st = horiz ? { x: cx + off, y: cy - s * (s > 0 ? 1.9 : 1) } : { x: cx - s * 1, y: cy + off };
      if (hit(st.x, st.y)) continue;
      const p = horiz ? go(st.x, st.y, lean, s, 1.6) : go(st.x, st.y, s, lean, 1.6);
      const moved = horiz ? (p.y - cy) * s : (p.x - cx) * s;
      ok(moved > 0.3, `${m.id} 문 (${ax},${ay}) ${horiz ? "세로" : "가로"}로 ${s} 어긋남 ${off} 기울기 ${lean} → ${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    }
  }
}
// 4) 병원 입원실 두 곳: 침대 위쪽에서 아래쪽으로 방 안에서 바로 내려갈 수 있음
{
  const m = MAPS.find((q) => q.id === "hospital")!; const h = makeHit(m); const hit = (x: number, y: number) => h(x, y, RULES.radius);
  for (const x of [29, 30, 38.8]) { const p = { x, y: 17.6 }; for (let i = 0; i < 150; i++) slide(p, 0, step, hit); ok(p.y > 21, `입원실 침대 사이 x=${x} → y=${p.y.toFixed(2)}`); }
}
console.log(fail ? `실패 ${fail}` : "ok - 네 맵 걸어 보기 통과");
if (fail) process.exit(1);
