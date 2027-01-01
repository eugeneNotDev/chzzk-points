// 늑대와 양떼 — 그림 불러오기. 그림 파일(구매한 도트)은 사이트가 아니라 게임 서버에서 받음.
// 캐릭터 묶음: 부위마다 1536×320 한 장, 줄마다 동작 하나(ANIM), 칸 하나 32×64, 방향 순서 오른쪽·위·왼쪽·아래.
import { useSyncExternalStore } from "react";
import { WOLF_HTTP, type Look, type MapInfo } from "../../lib/wolf";

export const TILE = 32;
export const FRAME_W = 32;
export const FRAME_H = 64;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    // 게임 서버(다른 주소) 그림 — 허용 머리말(assets/_headers)과 함께 받아야 캐릭터 그림을 이미지로 바꿀 수 있음(대기실 캐릭터)
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`그림을 못 불러왔어요: ${src}`));
    img.src = src;
  });
}

// 캐릭터 부위 — 그리는 순서(작가 설명서: 몸 → 눈 → 옷 → 머리 → 액세서리)
export const PARTS = ["body", "eyes", "outfit", "hair", "acc"] as const;
export type Part = (typeof PARTS)[number];
// skin: 스페셜 외형(통째로 입는 완성 캐릭터) — 다른 부위와 겹치지 않음
export type AnyPart = Part | "skin";
// 부위별 목록: s 모양 번호, v 색 번호, c 대표색(옷장 색 칸), n 이름(액세서리·스페셜)
export type CharIndex = { cols: number; parts: Record<Part, { s: number; v: number; c: string; n?: string }[]> & { skin?: { s: number; v: number; c: string; n?: string }[] } };

// 머리까지 덮는 옷(늑대 가죽 망토·여우·판다·양털 후드·붉은 양) — 입으면 머리 모양은 안 그림
export const hasHood = (look: Look) => (look.skin ?? -1) < 0 && look.outfit >= 132 && look.outfit <= 136;
// 겹쳐 그릴 부위 — 그리는 순서대로
export const wornParts = (look: Look) => PARTS.filter((p) => !(p === "acc" && look.acc < 0) && !(p === "hair" && hasHood(look)));

// 물들이기 — 옷·머리·액세서리의 명암은 그대로 두고 색만 새로 입힘(외곽선은 그대로). 0번은 원래 색.
// 순서는 게임 서버(src/looks.ts DYE_COUNT)와 같은 개수여야 함
export const DYES: { name: string; rgb: [number, number, number] | null }[] = [
  { name: "원래 색", rgb: null },
  { name: "검정", rgb: [46, 44, 54] },
  { name: "흰색", rgb: [236, 236, 240] },
  { name: "빨강", rgb: [214, 58, 64] },
  { name: "주황", rgb: [236, 140, 52] },
  { name: "노랑", rgb: [236, 206, 72] },
  { name: "초록", rgb: [78, 168, 92] },
  { name: "하늘", rgb: [96, 176, 232] },
  { name: "파랑", rgb: [64, 96, 204] },
  { name: "보라", rgb: [150, 92, 200] },
  { name: "분홍", rgb: [236, 128, 176] },
  { name: "갈색", rgb: [136, 90, 60] },
];

// 그림(부위 한 장이나 옷장 작은 그림 묶음)을 물들인 사본 — 같은 그림·색은 한 번만 만듦
const dyed = new WeakMap<CanvasImageSource, Map<number, HTMLCanvasElement>>();
export function dyeImage(src: HTMLImageElement | HTMLCanvasElement, dye: number): HTMLImageElement | HTMLCanvasElement {
  const d = DYES[dye]?.rgb;
  if (!d) return src;
  let m = dyed.get(src);
  if (!m) dyed.set(src, (m = new Map()));
  const got = m.get(dye);
  if (got) return got;
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height);
  const a = px.data;
  const col = d.map((v) => v / 255);
  let dark = col.map((v) => v * 0.45);
  let light = col.map((v) => Math.min(1, v * 1.15 + 0.08));
  if (Math.max(...d) < 70) {
    dark = col.map((v) => v * 0.55); // 검정: 그림자는 아주 어둡고 밝은 곳은 짙은 회색
    light = [0.34, 0.33, 0.4];
  } else if (Math.min(...d) > 220) {
    dark = [0.62, 0.63, 0.7]; // 흰색: 그림자는 옅은 회청색
    light = col;
  }
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] === 0) continue;
    const r = a[i] / 255, gg = a[i + 1] / 255, b = a[i + 2] / 255;
    if (Math.max(r, gg, b) < 0.22) continue; // 외곽선
    const L = r * 0.299 + gg * 0.587 + b * 0.114;
    const t = Math.min(1, Math.max(0, (L - 0.2) / 0.62));
    a[i] = (dark[0] + (light[0] - dark[0]) * t) * 255;
    a[i + 1] = (dark[1] + (light[1] - dark[1]) * t) * 255;
    a[i + 2] = (dark[2] + (light[2] - dark[2]) * t) * 255;
  }
  g.putImageData(px, 0, 0);
  m.set(dye, c);
  return c;
}

// 그림을 다 받았을 때 화면(옷장·대기실 캐릭터)이 다시 그려지게 알려 줌
let loadVersion = 0;
const loadListeners = new Set<() => void>();
function bumpLoaded() {
  loadVersion++;
  loadListeners.forEach((l) => l());
}
export function useCharLoads() {
  return useSyncExternalStore(
    (cb) => {
      loadListeners.add(cb);
      return () => loadListeners.delete(cb);
    },
    () => loadVersion,
  );
}

export type Assets = {
  map: CanvasImageSource;
  objects: CanvasImageSource; // 임무 물건·사물함만 따로 모은 그림(빛 테두리용)
  front: CanvasImageSource; // 캐릭터 앞에 그려질 벽 앞면·가구만 모은 투명 그림
  doorH: HTMLImageElement | null; // 가로 출입구 유리 미닫이문(64×64, 8프레임 닫힘→열림). 없는 맵이면 null
  box: HTMLImageElement | null; // 아이템 상자(32×64, 12프레임 — 0 닫힘 · 1~5 열리는 중 · 6 열림)
  doorV: HTMLImageElement | null; // 세로 출입구 문 옆면(4×64 띠)
  info: MapInfo;
  chars: CharIndex;
};

// 판마다 서버가 이 중 하나를 고름(game-server/src/maps/index.ts와 같은 목록)
export const MAP_IDS = ["school", "hospital", "jail", "mansion"];

// 맵마다 따로 받아 둠(판마다 맵이 바뀜). 캐릭터 목록은 하나를 같이 씀
const cache = new Map<string, Promise<Assets>>();
let charsP: Promise<CharIndex> | null = null;
// 캐릭터 목록만(맵 그림 없이 옷장만 쓸 때)
export type CharAssets = Pick<Assets, "chars">;
export function loadChars(): Promise<CharIndex> {
  if (!charsP) {
    charsP = fetchJson<CharIndex>(`${WOLF_HTTP}/chars/index.json`);
    charsP.catch(() => (charsP = null));
  }
  return charsP;
}
export function loadAssets(mapId = "school"): Promise<Assets> {
  let p = cache.get(mapId);
  if (!p) {
    p = Promise.all([
      loadImage(`${WOLF_HTTP}/maps/${mapId}.png`),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-objects.png`),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-front.png`),
      fetchJson<MapInfo>(`${WOLF_HTTP}/maps/${mapId}.json`),
      loadChars(),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-door-h.png`).catch(() => null),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-door-v.png`).catch(() => null),
      loadImage(`${WOLF_HTTP}/maps/box.png`).catch(() => null),
    ]).then(([map, objects, front, info, chars, doorH, doorV, box]) => ({ map, objects, front, info, chars, doorH, doorV, box }));
    cache.set(mapId, p);
    p.catch(() => cache.delete(mapId));
  }
  return p;
}
// 판에 들어가기 전에 큰 맵 그림 세 장을 미리 풀어 둠 — 안 그러면 게임 첫 화면에서 한꺼번에 풀리느라 시작하자마자 멈칫함.
// 푼 그림은 메모리를 많이 써서(한 장 9MB쯤) 지금 맵 것만 갖고, 맵이 바뀌면 앞 맵 것은 버림
let ready: { id: string; imgs: ImageBitmap[] } | null = null;
export async function readyAssets(a: Assets): Promise<Assets> {
  if (typeof createImageBitmap !== "function") return a;
  try {
    const imgs = await Promise.all([a.map, a.front, a.objects].map((i) => createImageBitmap(i as HTMLImageElement)));
    const old = ready;
    ready = { id: a.info.id, imgs };
    if (old) setTimeout(() => old.imgs.forEach((i) => i.close()), 3000);
    return { ...a, map: imgs[0], front: imgs[1], objects: imgs[2] };
  } catch {
    return a;
  }
}
async function fetchJson<T>(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("게임 정보를 못 불러왔어요");
  return (await r.json()) as T;
}

// 부위 그림 하나(1536×320, 줄마다 동작 하나 — SHEET_ROW) / 옷장용 모아 놓은 작은 그림
export const partUrl = (part: AnyPart, i: number) => `${WOLF_HTTP}/chars/${part}/${i}.png`;
export const thumbUrl = (part: AnyPart) => `${WOLF_HTTP}/chars/${part}-thumbs.png`;

// 판에 나온 사람 것만 그때그때 받음
const parts = new Map<string, HTMLImageElement | "loading" | "error">();
export function partImage(part: AnyPart, i: number) {
  const key = `${part}/${i}`;
  const got = parts.get(key);
  if (got && got !== "loading" && got !== "error") return got;
  if (!got) {
    parts.set(key, "loading");
    loadImage(partUrl(part, i)).then(
      (img) => {
        parts.set(key, img);
        bumpLoaded();
      },
      () => parts.set(key, "error"),
    );
  }
  return got === "error" ? "error" : null;
}

// 외형마다 다섯 부위를 한 번 합쳐 둔 그림(1536×320) — 매 프레임 여러 겹을 따로 그리지 않게.
// 아직 받는 중인 부위가 있으면 null(다음 프레임에 다시 물어봄)
const composed = new Map<string, HTMLCanvasElement>();
// gentle: 게임 화면에서 부를 때 — 한 번에 한 명씩만 합쳐서(색 입히기가 무거움) 한 프레임에 몰리지 않게
let composedAt = -1e9;
export function characterSheet(look: Look, gentle = false): HTMLCanvasElement | null {
  const skin = look.skin ?? -1;
  const key = skin >= 0 ? `skin${skin}` : `${look.body}-${look.eyes}-${look.outfit}-${look.hair}-${look.acc}-${look.oc ?? 0}-${look.hc ?? 0}-${look.ac ?? 0}`;
  const c0 = composed.get(key);
  if (c0) return c0;
  if (gentle && performance.now() - composedAt < 40) return null;
  const imgs: (HTMLImageElement | HTMLCanvasElement)[] = [];
  let waiting = false;
  const layers: [AnyPart, number][] = skin >= 0 ? [["skin", skin]] : wornParts(look).map((p) => [p, look[p]]);
  for (const [p, n] of layers) {
    const img = partImage(p, n);
    if (img === "error") continue; // 없는 부위는 빼고 그림
    if (!img) waiting = true;
    else imgs.push(p === "outfit" ? dyeImage(img, look.oc ?? 0) : p === "hair" ? dyeImage(img, look.hc ?? 0) : p === "acc" ? dyeImage(img, look.ac ?? 0) : img);
  }
  if (waiting) return null;
  const c = document.createElement("canvas");
  c.width = SHEET_W;
  c.height = SHEET_H;
  const g = c.getContext("2d")!;
  for (const img of imgs) g.drawImage(img, 0, 0);
  composed.set(key, c);
  composedAt = performance.now();
  return c;
}

// 대기실·옷장 캐릭터용 — 합친 그림을 주소(data URL)로. 아직 받는 중이면 null
const sheetUrls = new Map<HTMLCanvasElement, string>();
export function characterSheetUrl(look: Look) {
  const c = characterSheet(look);
  if (!c) return null;
  let u = sheetUrls.get(c);
  if (!u) sheetUrls.set(c, (u = c.toDataURL()));
  return u;
}

// 옷장 작은 그림 묶음(부위별 한 장) — 물들이기를 하려면 이미지로 받아 둬야 함
const thumbImgs = new Map<AnyPart, HTMLImageElement | "loading">();
const thumbDyed = new Map<string, string>();
export function thumbSheetUrl(part: AnyPart, dye = 0) {
  if (!DYES[dye]?.rgb) return thumbUrl(part);
  const key = `${part}/${dye}`;
  const got = thumbDyed.get(key);
  if (got) return got;
  const img = thumbImgs.get(part);
  if (!img) {
    thumbImgs.set(part, "loading");
    loadImage(thumbUrl(part)).then((im) => {
      thumbImgs.set(part, im);
      bumpLoaded();
    });
  } else if (img !== "loading") {
    const u = (dyeImage(img, dye) as HTMLCanvasElement).toDataURL();
    thumbDyed.set(key, u);
    return u;
  }
  return thumbUrl(part);
}

// 캐릭터 그림 한 장의 줄(동작) — 줄마다 방향(0 오른쪽,1 위,2 왼쪽,3 아래) 순서로 같은 칸 수씩
// (game-server/tools/build-assets.py의 ANIM_ROWS와 같아야 함)
export const SHEET_W = 1536;
export const SHEET_H = 320;
export const ANIM = {
  idle: { row: 0, n: 6 },
  walk: { row: 1, n: 6 },
  hit: { row: 2, n: 6 }, // 휘두르기(늑대 공격)
  hurt: { row: 3, n: 3 }, // 맞기(잡힘)
  pickup: { row: 4, n: 12 }, // 줍기(임무 중)
} as const;
export type AnimName = keyof typeof ANIM;

// 동작의 f번째 칸(넘으면 처음부터 다시)
export function animRect(anim: AnimName, dir: number, f: number) {
  const a = ANIM[anim];
  return { sx: (dir * a.n + (((f % a.n) + a.n) % a.n)) * FRAME_W, sy: a.row * FRAME_H };
}

// 서 있기·걷기 — 시간에 따라 칸을 넘김
export function frameRect(dir: number, moving: boolean, t: number) {
  return animRect(moving ? "walk" : "idle", dir, Math.floor(t * (moving ? 10 : 6)));
}
