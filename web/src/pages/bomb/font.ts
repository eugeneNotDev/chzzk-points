// 폭탄 돌리기 제목 글꼴(Black Han Sans)에 없는 글자(예: 쮼) 처리 — 그 글자만 얇은 다른 글꼴로 나와 깨져 보여서,
// 하나라도 없으면 이름 전체를 굵은 Pretendard로 씀.
let has: Set<number> | null = null;
const memo = new Map<string, boolean>();
function glyphs() {
  if (has) return has;
  const set = new Set<number>();
  for (const f of document.fonts) {
    if (f.family.replace(/["']/g, "") !== "Black Han Sans") continue;
    for (const r of f.unicodeRange.split(",")) {
      const [a, b] = r.trim().slice(2).split("-").map((v) => parseInt(v, 16));
      for (let c = a; c <= (b ?? a); c++) set.add(c);
    }
  }
  // 글꼴 목록이 아직 안 읽혔으면 다음에 다시
  return set.size ? (has = set) : set;
}
export function plain(s: string) {
  const old = memo.get(s);
  if (old !== undefined) return old;
  const g = glyphs();
  if (!g.size) return false;
  const v = [...s].some((c) => !g.has(c.codePointAt(0)!));
  if (memo.size > 500) memo.clear();
  memo.set(s, v);
  return v;
}
export const PLAIN = `"Pretendard Variable", Pretendard, sans-serif`;
// 캔버스는 글자를 처음 그릴 때서야 글꼴 조각을 받아서 잠깐 다른 글꼴로 보임 — 이름은 명단에 뜨자마자 받아 둠
export function preloadName(s: string) {
  void document.fonts.load(`400 40px "Black Han Sans"`, s).catch(() => {});
}
