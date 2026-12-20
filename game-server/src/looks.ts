// 외형 개수 — tools/build-assets.py가 구매한 캐릭터 생성기에서 뽑아 적어 둔 값(src/looks.json).
// 액세서리(acc)는 -1이면 없음.
import counts from "./looks.json";

export const LOOK_LIMITS = counts as { body: number; eyes: number; outfit: number; hair: number; acc: number };
export type LookPart = keyof typeof LOOK_LIMITS;
