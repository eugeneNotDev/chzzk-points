// 칭호 배지 값 해석 — 기존 사이트 chzzk-auth.js의 parseTitleStyle 등을 TS로 옮긴 것.
// DB엔 titles.color 한 칸에 "색 + 디자인 + 아이콘 + 별" 조합이 문자열로 저장돼 있음:
//   "#00e5a0" / "rainbow" / "shine-crown-ffd43b" / "glow-rainbow" / "book-star-00e5a0"
//   "basic-ff6bb5-5dc8ff"(그라데이션) / "glass-1b1e24-t-f2c230"(배경+글자)
//   배경: "night"(밤하늘) / "sky"(무지개 하늘) 토큰 — 디자인·테두리·별과 따로 고름. 예: "shine-sheep-star-sky-rainbow"
//   예전 꿈나라 디자인 값("dream-...")은 기본 디자인 + 밤하늘 배경으로 읽음
//   "vital"(생체 모니터, X-17) / "counsel"(상담실, 상담사) — 레벨리오 칭호용. 글꼴·장식까지 배경에 딸려 옴
//   "cubnight"(늑대반 밤하늘, 장우진) — 밤하늘 + 한 발씩 찍히는 발자국 + 구석 표기
//   "badge"(배지) — 특수 칭호 전용 디자인. 남색 알약 바탕 + 고른 색 테두리·글자 + 광택(예: "badge-cap-f2c94c" 유진고사 수석)
import type { CSSProperties } from "react";
import { TITLE_ICON_MAP } from "./titleIcons";

export type TitleStyle = {
  color: string; // "#rrggbb" | "rainbow"
  color2: string | null;
  mix: "grad" | "ink";
  design: "basic" | "shine" | "glow" | "glass" | "badge";
  icon: string | null;
  star: boolean;
  bg: TitleBg | null;
};
export type TitleBg = "night" | "sky" | "vital" | "counsel" | "radio" | "ward" | "lock" | "cubnight";

const DEFAULT_TITLE_COLOR = "#00e5a0";
const DESIGNS = new Set(["basic", "shine", "glow", "glass", "badge"]);
const BGS = new Set(["night", "sky", "vital", "counsel", "radio", "ward", "lock", "cubnight"]);

export function parseTitleStyle(value: unknown): TitleStyle {
  const fallback: TitleStyle = { color: DEFAULT_TITLE_COLOR, color2: null, mix: "grad", design: "basic", icon: null, star: false, bg: null };
  if (typeof value !== "string" || !value) return fallback;
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return { ...fallback, color: v };
  if (v === "rainbow") return { ...fallback, color: "rainbow" };
  const isHex6 = (t: string) => /^[0-9a-f]{6}$/.test(t);
  const parts = v.split("-");
  const last = parts.pop()!;
  let color: string;
  let color2: string | null = null;
  let mix: TitleStyle["mix"] = "grad";
  if (last === "rainbow") {
    color = "rainbow";
  } else if (isHex6(last)) {
    const n = parts.length;
    if (n >= 2 && parts[n - 1] === "t" && isHex6(parts[n - 2])) {
      color = `#${parts[n - 2]}`;
      color2 = `#${last}`;
      mix = "ink";
      parts.length = n - 2;
    } else if (n >= 1 && isHex6(parts[n - 1])) {
      color = `#${parts[n - 1]}`;
      color2 = `#${last}`;
      parts.length = n - 1;
    } else {
      color = `#${last}`;
    }
  } else {
    return fallback;
  }
  let design: TitleStyle["design"] = "basic";
  let icon: string | null = null;
  let star = false;
  let bg: TitleBg | null = null;
  for (const p of parts) {
    if (p === "star") star = true;
    else if (p === "dream") bg = "night"; // 예전 꿈나라 디자인
    else if (BGS.has(p)) bg = p as TitleBg;
    else if (TITLE_ICON_MAP.has(p)) icon = p;
    else if (DESIGNS.has(p)) design = p as TitleStyle["design"];
  }
  return { color, color2, mix, design, icon, star, bg };
}

export function hexLuminance(hex: string) {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function mixHex(hex: string, targetHex: string, t: number) {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(targetHex.slice(i, i + 2), 16));
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

function textColorOn(base: string) {
  const contrastWhite = 1.05 / (hexLuminance(base) + 0.05);
  return contrastWhite >= 3 ? "#ffffff" : "#111418";
}

// 특수 칭호(닉네임 윗줄 작은 글씨)용 — 어두운 배경에서 너무 어두운 색은 밝게, 밝은 테마에선 너무 밝은 색은 어둡게.
export const spForDark = (hex: string) => (hexLuminance(hex) < 0.18 ? mixHex(hex, "#ffffff", 0.45) : hex);
export function spForLight(hex: string) {
  let c = hex;
  for (let i = 0; i < 4 && hexLuminance(c) > 0.25; i++) c = mixHex(c, "#000000", 0.25);
  return c;
}

// 밝은 배경 위 글자색 — 밝은 색은 읽힐 때까지 조금씩 어둡게(어두운 색은 그대로).
export function inkForLight(hex: string, maxLum = 0.16) {
  let c = hex;
  for (let i = 0; i < 8 && hexLuminance(c) > maxLum; i++) c = mixHex(c, "#000000", 0.2);
  return c;
}

// 닉네임 색(등급 칭호 색) — 다크는 원래 색, 라이트는 읽히게 어둡게 한 색을 CSS 변수로 넘김.
export function nameColorVars(value: string | null | undefined): CSSProperties | undefined {
  if (!value) return undefined;
  const { color, color2 } = parseTitleStyle(value);
  if (color === "rainbow") return undefined;
  const base = color2 ? mixHex(color, color2, 0.5) : color;
  return { "--nm": base, "--nm-l": inkForLight(base, 0.22) } as CSSProperties;
}

export function composeTitleStyle({ color, color2, mix, design, icon, star, bg }: TitleStyle) {
  const isHex = (c: string | null) => /^#[0-9a-fA-F]{6}$/.test(c || "");
  const c = color === "rainbow" ? "rainbow" : isHex(color) ? color.toLowerCase() : DEFAULT_TITLE_COLOR;
  const c2 = c !== "rainbow" && isHex(color2) ? color2!.toLowerCase() : null; // 무지개는 두 번째 색이랑 같이 안 씀
  const d = DESIGNS.has(design) ? design : "basic";
  const ic = icon && TITLE_ICON_MAP.has(icon) ? icon : null;
  const b = bg && BGS.has(bg) ? bg : null;
  if (d === "basic" && !ic && !star && !c2 && !b) return c;
  let colorPart = c === "rainbow" ? "rainbow" : c.slice(1);
  if (c2) colorPart += `${mix === "ink" ? "-t-" : "-"}${c2.slice(1)}`;
  const tokens = [d !== "basic" ? d : null, ic, star ? "star" : null, b].filter(Boolean) as string[];
  if (!tokens.length) tokens.push("basic");
  return [...tokens, colorPart].join("-");
}

// "#abc", "abc123" 같이 대충 친 값을 "#rrggbb"로. 형식이 틀리면 null.
export function parseHexColorInput(text: string) {
  const t = String(text || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(t)) return `#${t.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(t)) return `#${t.split("").map((ch) => ch + ch).join("").toLowerCase()}`;
  return null;
}

export function titleBadgeTextColor(value: string) {
  const { color, color2 } = parseTitleStyle(value);
  if (color === "rainbow") return "#ffffff";
  return textColorOn(color2 ? mixHex(color, color2, 0.5) : color);
}

export { DEFAULT_TITLE_COLOR };

export const TITLE_COLOR_PRESETS = [
  { name: "민트", value: "#00e5a0" },
  { name: "하늘", value: "#5dc8ff" },
  { name: "파랑", value: "#4c6ef5" },
  { name: "보라", value: "#9b6bff" },
  { name: "핑크", value: "#ff6bb5" },
  { name: "빨강", value: "#ff4d5a" },
  { name: "주황", value: "#ff922b" },
  { name: "노랑", value: "#ffd43b" },
  { name: "연두", value: "#94d82d" },
  { name: "흰색", value: "#f1f3f5" },
  { name: "회색", value: "#868e96" },
  { name: "검정", value: "#1b1d21" },
  { name: "금", value: "#f2c230" },
  { name: "은", value: "#c9d1d9" },
  { name: "동", value: "#cd7f32" },
  { name: "무지개", value: "rainbow" },
];
export const TITLE_DESIGNS = [
  { id: "basic", name: "기본" },
  { id: "shine", name: "메탈 반짝" },
  { id: "glow", name: "빛나는 테두리" },
  { id: "glass", name: "유리" },
] as const;
// 배경 — 디자인(테두리·광택)과 따로 고름. 라이트 테마에서도 항상 이 배경 그대로.
export const TITLE_BACKGROUNDS = [
  { id: null, name: "없음" },
  { id: "night", name: "밤하늘" },
  { id: "sky", name: "무지개 하늘" },
  { id: "vital", name: "생체 모니터" },
  { id: "counsel", name: "상담실" },
  { id: "radio", name: "심야 주파수" },
  { id: "ward", name: "당직실" },
  { id: "lock", name: "잠금 화면" },
  { id: "cubnight", name: "늑대반 밤하늘" },
] as const;
