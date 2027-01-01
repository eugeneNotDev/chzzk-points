// 폭탄 돌리기 — 기기마다 저장하는 설정(소리 크기, 화면 품질)
import { useSyncExternalStore } from "react";

export type Settings = { bgm: number; sfx: number; quality: "auto" | "high" | "low" };
const KEY = "chzzk_points_bomb_settings";
const DEFAULT: Settings = { bgm: 0.6, sfx: 0.8, quality: "auto" };
function load(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    const num = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 1 ? x : d);
    if (v && typeof v === "object") return { bgm: num(v.bgm, DEFAULT.bgm), sfx: num(v.sfx, DEFAULT.sfx), quality: v.quality === "high" || v.quality === "low" ? v.quality : "auto" };
  } catch {
    /* 기본값 */
  }
  return DEFAULT;
}
let current = load();
const listeners = new Set<() => void>();
export const getSettings = () => current;
export function setSettings(p: Partial<Settings>) {
  current = { ...current, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* 무시 */
  }
  listeners.forEach((l) => l());
}
export const onSettings = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const useSettings = () => useSyncExternalStore(onSettings, () => current);
export const TOUCH = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
// 자동이면 폰은 가볍게
export const highQuality = () => (current.quality === "auto" ? !TOUCH : current.quality === "high");
