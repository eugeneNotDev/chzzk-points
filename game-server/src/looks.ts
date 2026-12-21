// 외형 개수 — tools/build-assets.py가 구매한 캐릭터 생성기에서 뽑아 적어 둔 값(src/looks.json).
// 액세서리(acc)·스페셜 외형(skin)은 -1이면 없음.
import counts from "./looks.json";

export const LOOK_LIMITS = counts as { body: number; eyes: number; outfit: number; hair: number; acc: number; skin: number };
// 물들이기 색 수(0 원래 색 포함) — 화면(web/src/pages/wolf/sprites.ts의 DYES)과 같아야 함
export const DYE_COUNT = 12;
export type LookPart = keyof typeof LOOK_LIMITS;
