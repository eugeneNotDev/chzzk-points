// 늑대와 양떼 — 그림 불러오기. 그림 파일(구매한 도트)은 사이트가 아니라 게임 서버에서 받음.
// 캐릭터 묶음: 부위마다 128px 높이 한 줄 = [서 있기 24칸][걷기 24칸], 칸 하나 32×64, 방향마다 6칸(오른쪽·위·왼쪽·아래).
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
// 부위별 목록: s 모양 번호, v 색 번호, c 대표색(옷장 색 칸), n 이름(액세서리만)
export type CharIndex = { cols: number; parts: Record<Part, { s: number; v: number; c: string; n?: string }[]> };

export type Assets = {
  map: HTMLImageElement;
  objects: HTMLImageElement; // 임무 물건·사물함만 따로 모은 그림(빛 테두리용)
  front: HTMLImageElement; // 캐릭터 앞에 그려질 벽 앞면·가구만 모은 투명 그림
  doorH: HTMLImageElement | null; // 가로 출입구 유리 미닫이문(64×64, 8프레임 닫힘→열림). 없는 맵이면 null
  doorV: HTMLImageElement | null; // 세로 출입구 문 옆면(4×64 띠)
  info: MapInfo;
  chars: CharIndex;
};

let cache: Promise<Assets> | null = null;
export function loadAssets(mapId = "school"): Promise<Assets> {
  if (!cache) {
    cache = Promise.all([
      loadImage(`${WOLF_HTTP}/maps/${mapId}.png`),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-objects.png`),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-front.png`),
      fetchJson<MapInfo>(`${WOLF_HTTP}/maps/${mapId}.json`),
      fetchJson<CharIndex>(`${WOLF_HTTP}/chars/index.json`),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-door-h.png`).catch(() => null),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-door-v.png`).catch(() => null),
    ]).then(([map, objects, front, info, chars, doorH, doorV]) => ({ map, objects, front, info, chars, doorH, doorV }));
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}
async function fetchJson<T>(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("게임 정보를 못 불러왔어요");
  return (await r.json()) as T;
}

// 부위 그림 하나(1536×320, 줄마다 동작 하나 — SHEET_ROW) / 옷장용 모아 놓은 작은 그림
export const partUrl = (part: Part, i: number) => `${WOLF_HTTP}/chars/${part}/${i}.png`;
export const thumbUrl = (part: Part) => `${WOLF_HTTP}/chars/${part}-thumbs.png`;

// 판에 나온 사람 것만 그때그때 받음
const parts = new Map<string, HTMLImageElement | "loading" | "error">();
function partImage(part: Part, i: number) {
  const key = `${part}/${i}`;
  const got = parts.get(key);
  if (got && got !== "loading" && got !== "error") return got;
  if (!got) {
    parts.set(key, "loading");
    loadImage(partUrl(part, i)).then(
      (img) => parts.set(key, img),
      () => parts.set(key, "error"),
    );
  }
  return got === "error" ? "error" : null;
}

// 외형마다 다섯 부위를 한 번 합쳐 둔 그림(1536×320) — 매 프레임 여러 겹을 따로 그리지 않게.
// 아직 받는 중인 부위가 있으면 null(다음 프레임에 다시 물어봄)
const composed = new Map<string, HTMLCanvasElement>();
export function characterSheet(look: Look): HTMLCanvasElement | null {
  const key = `${look.body}-${look.eyes}-${look.outfit}-${look.hair}-${look.acc}`;
  const c0 = composed.get(key);
  if (c0) return c0;
  const imgs: HTMLImageElement[] = [];
  let waiting = false;
  for (const p of PARTS) {
    if (p === "acc" && look.acc < 0) continue;
    const img = partImage(p, look[p]);
    if (img === "error") continue; // 없는 부위는 빼고 그림
    if (!img) waiting = true;
    else imgs.push(img);
  }
  if (waiting) return null;
  const c = document.createElement("canvas");
  c.width = SHEET_W;
  c.height = SHEET_H;
  const g = c.getContext("2d")!;
  for (const img of imgs) g.drawImage(img, 0, 0);
  composed.set(key, c);
  return c;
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
