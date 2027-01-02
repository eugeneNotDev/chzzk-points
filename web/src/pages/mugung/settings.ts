// 무궁화 꽃이 피었습니다 — 술래 조작 설정(기기마다 저장). 소리 크기와 화면 품질은 폭탄 돌리기와 같이 씀(bomb/settings.ts)
import { useSyncExternalStore } from "react";

export type AimSettings = { sens: number; hold: boolean }; // 마우스 감도(0.2~3), 조준경: 누르는 동안만 켤지
const KEY = "chzzk_points_mugung_aim";
const DEFAULT: AimSettings = { sens: 1, hold: true };
function load(): AimSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && typeof v === "object") return { sens: typeof v.sens === "number" && v.sens >= 0.2 && v.sens <= 3 ? v.sens : 1, hold: v.hold !== false };
  } catch {
    /* 기본값 */
  }
  return DEFAULT;
}
let current = load();
const listeners = new Set<() => void>();
export const getAim = () => current;
export function setAim(p: Partial<AimSettings>) {
  current = { ...current, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* 무시 */
  }
  listeners.forEach((l) => l());
}
const on = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const useAim = () => useSyncExternalStore(on, () => current);
