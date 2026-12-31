// 외형 개수 — tools/build-assets.py가 구매한 캐릭터 생성기에서 뽑아 적어 둔 값(src/looks.json).
// 액세서리(acc)·스페셜 외형(skin)은 -1이면 없음.
import counts from "./looks.json";
import shapes from "./shapes.json";

export const LOOK_LIMITS = counts as { body: number; eyes: number; outfit: number; hair: number; acc: number; skin: number };
// 물들이기 색 수(0 원래 색 포함) — 화면(web/src/pages/wolf/sprites.ts의 DYES)과 같아야 함
export const DYE_COUNT = 12;
export type LookPart = keyof typeof LOOK_LIMITS;

// 옷장 품목 — 모양 하나가 품목 하나("hair:3"). shapes.json: 외형 번호 → [모양 번호, 색 번호](chars/index.json의 s·v와 같아야 함)
type Part = "hair" | "outfit" | "acc" | "skin" | "body" | "eyes";
const SHAPES = shapes as unknown as Record<Part, [number, number][]>;
// 처음부터 모두 가진 기본 품목 — 화면(web/src/lib/wolfCloset.ts의 등급 -1)과 같아야 함
const BASIC = new Set(["outfit:1", "hair:1", "hair:4", "body:1", "body:2", "eyes:1"]);
type Wear = Record<Part | "oc" | "hc" | "ac", number>;
// 안 가진 옷은 기본 옷으로, 안 산 색은 그 옷의 첫 번째 색으로 바꿔서 돌려줌(화면의 wearable과 같은 규칙)
export function wearable<T extends Wear>(look: T, owned: ReadonlySet<string>): T {
  const pick = (p: Part, none: number) => {
    const i = look[p];
    if (i < 0) return i;
    const list = SHAPES[p], [s, v] = list[i], id = `${p}:${s}`;
    if (!BASIC.has(id) && !owned.has(id)) return none;
    const first = list.findIndex((x) => x[0] === s);
    return i === first || owned.has(`${id}#${v}`) ? i : first;
  };
  const dye = (p: Part, k: number) => (k && !owned.has(`dye:${p}#${k}`) ? 0 : k);
  return {
    ...look,
    hair: pick("hair", 0), outfit: pick("outfit", 0), acc: pick("acc", -1), skin: pick("skin", -1), body: pick("body", 0), eyes: pick("eyes", 0),
    hc: dye("hair", look.hc), oc: dye("outfit", look.oc), ac: dye("acc", look.ac),
  };
}
