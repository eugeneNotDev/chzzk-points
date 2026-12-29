// 외형 개수 — tools/build-assets.py가 구매한 캐릭터 생성기에서 뽑아 적어 둔 값(src/looks.json).
// 액세서리(acc)·스페셜 외형(skin)은 -1이면 없음.
import counts from "./looks.json";
import shapes from "./shapes.json";

export const LOOK_LIMITS = counts as { body: number; eyes: number; outfit: number; hair: number; acc: number; skin: number };
// 물들이기 색 수(0 원래 색 포함) — 화면(web/src/pages/wolf/sprites.ts의 DYES)과 같아야 함
export const DYE_COUNT = 12;
export type LookPart = keyof typeof LOOK_LIMITS;

// 옷장 품목 — 모양 하나가 품목 하나("hair:3"). shapes.json: 외형 번호 → 모양 번호(chars/index.json의 s와 같아야 함)
const SHAPES = shapes as Record<"hair" | "outfit" | "acc" | "skin", number[]>;
// 처음부터 모두 가진 기본 품목 — 화면(web/src/lib/wolfCloset.ts의 등급 -1)과 같아야 함
const BASIC = new Set(["outfit:1", "hair:1", "hair:4"]);
type Wear = { hair: number; outfit: number; acc: number; skin: number };
// 안 가진 옷은 기본 옷으로 바꿔서 돌려줌
export function wearable<T extends Wear>(look: T, owned: ReadonlySet<string>): T {
  const has = (p: keyof Wear) => look[p] < 0 || BASIC.has(`${p}:${SHAPES[p][look[p]]}`) || owned.has(`${p}:${SHAPES[p][look[p]]}`);
  return { ...look, hair: has("hair") ? look.hair : 0, outfit: has("outfit") ? look.outfit : 0, acc: has("acc") ? look.acc : -1, skin: has("skin") ? look.skin : -1 };
}
