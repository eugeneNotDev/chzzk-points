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

export type Assets = {
  map: HTMLImageElement;
  objects: HTMLImageElement; // 임무 물건만 따로 모은 그림(빛 테두리용)
  front: HTMLImageElement; // 캐릭터 앞에 그려질 벽 앞면·가구만 모은 투명 그림
  info: MapInfo;
  body: HTMLImageElement;
  hair: HTMLImageElement;
  outfit: HTMLImageElement;
};

let cache: Promise<Assets> | null = null;
export function loadAssets(mapId = "school"): Promise<Assets> {
  if (!cache) {
    cache = Promise.all([
      loadImage(`${WOLF_HTTP}/maps/${mapId}.png`),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-objects.png`),
      loadImage(`${WOLF_HTTP}/maps/${mapId}-front.png`),
      fetch(`${WOLF_HTTP}/maps/${mapId}.json`).then((r) => {
        if (!r.ok) throw new Error("맵 정보를 못 불러왔어요");
        return r.json() as Promise<MapInfo>;
      }),
      loadImage(`${WOLF_HTTP}/chars/body.png`),
      loadImage(`${WOLF_HTTP}/chars/hair.png`),
      loadImage(`${WOLF_HTTP}/chars/outfit.png`),
    ]).then(([map, objects, front, info, body, hair, outfit]) => ({ map, objects, front, info, body, hair, outfit }));
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}

// 외형마다 몸·옷·머리를 한 번 합쳐 둔 그림(768×128) — 매 프레임 세 겹을 따로 그리지 않게
const composed = new Map<string, HTMLCanvasElement>();
export function characterSheet(a: Assets, look: Look) {
  const key = `${look.body}-${look.hair}-${look.outfit}`;
  let c = composed.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = 768;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.drawImage(a.body, 0, look.body * 128, 768, 128, 0, 0, 768, 128);
  g.drawImage(a.outfit, 0, look.outfit * 128, 768, 128, 0, 0, 768, 128);
  g.drawImage(a.hair, 0, look.hair * 128, 768, 128, 0, 0, 768, 128);
  composed.set(key, c);
  return c;
}

// 몇 번째 칸을 그릴지 — 방향(0 오른쪽,1 위,2 왼쪽,3 아래) × 6칸, 걷는 중이면 아래 줄
export function frameRect(dir: number, moving: boolean, t: number) {
  const f = Math.floor(t * (moving ? 10 : 6)) % 6;
  return { sx: (dir * 6 + f) * FRAME_W, sy: moving ? 64 : 0 };
}
