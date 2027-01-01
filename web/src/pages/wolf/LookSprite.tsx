// 늑대와 양떼 — 대기실·결과창·옷장에서 쓰는 캐릭터 그림(CSS 배경으로 그림).
import type { CSSProperties } from "react";
import type { Look } from "../../lib/wolf";
import { characterSheetUrl, hasHood, partUrl, SHEET_H, SHEET_W, thumbSheetUrl, useCharLoads, wornParts, type AnyPart, type CharAssets } from "./sprites";
import styles from "./Wolf.module.css";

// 옷장 칸 그림 — 부위마다 "앞을 보고 선 첫 칸"만 모은 작은 그림을 겹쳐서 보여줌(파일 다섯 장으로 모든 칸을 그림).
// 옷·머리는 고른 물들이기 색을 입힌 묶음을 씀. 스페셜 외형 칸은 그 그림 하나만
export function Thumb({ assets, look, scale, focus }: { assets: CharAssets; look: Look; scale: number; focus: AnyPart }) {
  useCharLoads();
  const cols = assets.chars.cols;
  // 보여 줄 높이(도트) — 액세서리·스페셜은 토끼 귀나 두건처럼 위로 솟은 게 있어서 더 위부터
  const whole = focus === "skin" || (focus === "outfit" && hasHood(look)); // 머리 끝까지 다 보여 줄 것
  const top = focus === "acc" ? 0 : whole ? 8 : 14, tall = whole ? 54 : 50;
  const skinOn = focus === "skin" ? look.skin >= 0 : false;
  const layers: AnyPart[] = skinOn ? ["skin"] : wornParts(look).reverse(); // 위에 올 것부터(CSS 배경 순서)
  const count = (p: AnyPart) => (p === "skin" ? (assets.chars.parts.skin?.length ?? 1) : assets.chars.parts[p].length);
  const pos = (p: AnyPart) => {
    const i = look[p];
    return `${-(i % cols) * 32 * scale}px ${-(Math.floor(i / cols) * 64 + top) * scale}px`;
  };
  const size = (p: AnyPart) => `${cols * 32 * scale}px ${Math.ceil(count(p) / cols) * 64 * scale}px`;
  const url = (p: AnyPart) => thumbSheetUrl(p, p === "outfit" ? look.oc : p === "hair" ? look.hc : p === "acc" ? look.ac : 0);
  return (
    <span
      className={styles.thumb}
      data-focus={focus}
      aria-hidden="true"
      style={{
        width: 32 * scale,
        height: tall * scale,
        backgroundImage: layers.map((p) => `url(${url(p)})`).join(","),
        backgroundPosition: layers.map(pos).join(","),
        backgroundSize: layers.map(size).join(","),
      }}
    />
  );
}

// 캐릭터 그림 — 부위 그림 다섯 장을 CSS 배경으로 겹치고, 6칸을 돌려서 숨 쉬듯(걷기면 걷듯) 움직임.
// dir: 0 오른쪽 · 1 뒤 · 2 왼쪽 · 3 앞, still: 움직이지 않음
export function Sprite({ look, scale, dir = 3, walk = false, still = false }: { look: Look; scale: number; dir?: number; walk?: boolean; still?: boolean }) {
  useCharLoads();
  // 물들이기·스페셜 외형까지 합친 한 장(다 받기 전엔 부위 그림을 그냥 겹쳐서)
  const merged = characterSheetUrl(look);
  const layers = wornParts(look).reverse();
  return (
    <span
      className={`${styles.sprite} ${still ? styles.spriteStill : ""}`}
      aria-hidden="true"
      style={
        {
          width: 32 * scale,
          // 위 14도트는 보통 비어 있어서 자리를 안 차지하게 — 토끼 귀·천사 고리 같은 건 그 위로 솟아 보임
          height: 64 * scale,
          marginTop: -14 * scale,
          backgroundImage: merged ? `url(${merged})` : layers.map((p) => `url(${partUrl(p, look[p])})`).join(","),
          backgroundSize: `${SHEET_W * scale}px ${SHEET_H * scale}px`,
          "--from": `${-dir * 6 * 32 * scale}px`,
          "--to": `${-(dir * 6 + 6) * 32 * scale}px`,
          backgroundPositionX: `${-dir * 6 * 32 * scale}px`,
          backgroundPositionY: `${walk ? -64 * scale : 0}px`,
          animationDuration: walk ? "0.6s" : undefined,
        } as CSSProperties
      }
    />
  );
}
