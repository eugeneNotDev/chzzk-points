// 늑대와 양떼 — 기기마다 저장하는 설정(소리 크기, 단축키).
import { useSyncExternalStore } from "react";

export type Action = "up" | "down" | "left" | "right" | "act" | "sprint" | "item";
export type Settings = {
  sfx: number; // 효과음 크기 0~1
  heartbeat: number; // 심장 박동 크기 0~1(효과음 크기에 한 번 더 곱함)
  bgm: number; // 배경음악 크기 0~1
  vibrate: boolean; // 폰 진동(안드로이드만 — 아이폰은 웹에서 진동을 못 냄)
  keys: Record<Action, string>; // KeyboardEvent.code
};

export const ACTIONS: { id: Action; label: string }[] = [
  { id: "up", label: "위로" },
  { id: "down", label: "아래로" },
  { id: "left", label: "왼쪽으로" },
  { id: "right", label: "오른쪽으로" },
  { id: "act", label: "행동 (임무 · 스킬 체크 · 문 · 숨기 · 잡기)" },
  { id: "sprint", label: "질주 (늑대는 덫 놓기)" },
  { id: "item", label: "아이템 쓰기 (유령은 불 끄기)" },
];

export const DEFAULT_SETTINGS: Settings = {
  sfx: 0.8,
  heartbeat: 1,
  bgm: 0.8,
  vibrate: true,
  keys: { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", act: "Space", sprint: "ShiftLeft", item: "KeyF" },
};
// 행동 키를 하나로 합치기 전에 쓰던 E — 다른 동작에 안 쓰면 계속 행동 키로 같이 됨
const OLD_ACT = "KeyE";
// 방향키는 바꾼 이동키와 상관없이 항상 같이 됨
export const ARROWS: Partial<Record<Action, string>> = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };

const KEY = "chzzk_points_wolf_settings";
// 저장된 단축키 — 예전(임무 E · 숨기 Q · 스킬 체크 Space 따로)에 저장한 것도 읽음.
// 임무 키를 직접 바꿔 둔 사람은 그 키를 행동 키로, 그대로였으면 Space로
function loadKeys(v: unknown): Settings["keys"] {
  const d = DEFAULT_SETTINGS.keys;
  if (!v || typeof v !== "object") return d;
  const old = v as Record<string, unknown>;
  const keys = { ...d };
  for (const a of Object.keys(d) as Action[]) if (typeof old[a] === "string") keys[a] = old[a] as string;
  if ("skill" in old && keys.act === OLD_ACT) keys.act = typeof old.skill === "string" ? old.skill : d.act;
  return keys;
}
function load(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && typeof v === "object") {
      const num = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 1 ? x : d);
      return {
        sfx: num(v.sfx, DEFAULT_SETTINGS.sfx),
        heartbeat: num(v.heartbeat, DEFAULT_SETTINGS.heartbeat),
        bgm: num(v.bgm, DEFAULT_SETTINGS.bgm),
        vibrate: v.vibrate !== false,
        keys: loadKeys(v.keys),
      };
    }
  } catch {
    /* 기본값 */
  }
  return DEFAULT_SETTINGS;
}

// 심장 진동 "두근" — 두 번째가 심장 소리의 두 번째(0.16초 뒤)와 맞게. 가까울수록(k 0~1) 길고 세게 느껴짐.
// 0.03~0.045초로 짧게 울렸을 땐 안드로이드에서도 못 느꼈음
export const canVibrate = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches && typeof navigator.vibrate === "function";
export function heartVibrate(k: number) {
  if (!canVibrate || !current.vibrate) return;
  const first = Math.round(70 + 50 * k);
  navigator.vibrate([first, 160 - first, Math.round(60 + 60 * k)]);
}

let current = load();
const listeners = new Set<() => void>();
export function getSettings() {
  return current;
}
export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* 무시 */
  }
  listeners.forEach((l) => l());
}
export function onSettings(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export function useSettings() {
  return useSyncExternalStore(onSettings, () => current);
}

// 키 이름을 화면에 보일 글자로("KeyE" → "E", "Space" → "Space", "ArrowUp" → "↑")
export function keyLabel(code: string) {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num " + code.slice(6);
  const map: Record<string, string> = {
    Space: "Space",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    ShiftLeft: "Shift",
    ShiftRight: "R Shift",
    ControlLeft: "Ctrl",
    ControlRight: "R Ctrl",
    AltLeft: "Alt",
    AltRight: "R Alt",
    Enter: "Enter",
    Tab: "Tab",
    CapsLock: "Caps",
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backslash: "\\",
  };
  return map[code] ?? code;
}

// 이 키가 어떤 동작인지(없으면 null)
export function actionOf(code: string): Action | null {
  const k = current.keys;
  for (const a of Object.keys(k) as Action[]) if (k[a] === code) return a;
  for (const a of Object.keys(ARROWS) as Action[]) if (ARROWS[a] === code) return a;
  if (code === OLD_ACT) return "act";
  return null;
}
