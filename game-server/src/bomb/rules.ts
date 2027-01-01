// 폭탄 돌리기 규칙 숫자 — 거리 단위는 도트(바닥 한 칸 24). 화면(web/src/pages/bomb)은 접속할 때 이 값을 그대로 받음
export const BOMB = {
  tickHz: 20,
  w: 336, // 무대 14칸 × 8칸
  h: 192,
  tile: 24,
  maxPlayers: 20,
  minPlayers: 2,
  speed: 74, // 초당 이동
  holdSpeed: 86, // 폭탄을 든 사람은 조금 더 빠름
  duelMul: 1.22, // 둘만 남으면 든 사람이 더 빨라짐(안 그러면 잘 안 넘어감)
  dashMul: 1.75,
  dashSec: 0.32,
  dashCooldown: 3.4,
  touch: 18, // 이만큼 가까우면 폭탄이 넘어감
  blast: 23, // 터질 때 같이 휘말리는 거리
  stunSec: 0.42, // 받은 직후 거의 못 움직임
  holdLockSec: 1, // 받은 뒤 이만큼은 아무에게도 못 넘김(맞대고 있다가 바로 되돌리는 것 막음)
  immuneSec: 3, // 넘긴 사람은 이만큼 다시 안 받음(도망갈 시간)
  fuseMin: 15,
  fuseMax: 30,
  twoBombsFrom: 8, // 이만큼 이상 남았으면 폭탄 2개
  ring1At: 5, // 이만큼 이하로 남으면 무대가 한 번 줄고
  ring3At: 3, // 이만큼 이하면 한 번 더
  peelCooldown: 30, // 유령 바나나
  peelFlySec: 0.7,
  peelLifeSec: 25,
  peelDist: 12,
  slipSec: 1,
  breakSec: 2.7, // 다 터진 뒤 다시 뽑기까지
  endSec: 9,
  awayOutSec: 8, // 판 도중 이만큼 끊겨 있으면 빠짐
  // 보상(P) — 1·2·3등, 그 밖은 참가 보상. 사람이 적은 판은 2·3등도 참가 보상만
  rewards: [300, 200, 100],
  joinReward: 50,
  podiumFrom: 5,
  awayKeepSec: 90, // 대기실에서 자리 비움을 봐주는 시간
} as const;

// 무대가 n번 줄었을 때 설 수 있는 네모 [왼쪽, 위, 오른쪽, 아래]
export const ringRect = (r: number): [number, number, number, number] => {
  const y = Math.min(r, 2) * BOMB.tile;
  return [r * BOMB.tile, y, BOMB.w - r * BOMB.tile, BOMB.h - y];
};

// 누가 받을지 뽑는 연출의 시간표(초, 시작 기준). bd "폭탄 N개!" → q "누가 받을까" → s 조명이 돌기 시작 → sp 전광판 얼굴 → l 한 명씩 정해짐 → go 폭탄이 떨어짐
export type DrawPlan = { bd: number; q: number; s: number; sp: number; l: number[]; go: number };
export function drawPlan(first: boolean, bombs: number): DrawPlan {
  const base = first ? { bd: 1.6, q: 3.8, s: 3.9, sp: 4.6 } : { bd: 0, q: 2.1, s: 2.2, sp: 2.7 };
  const l = first ? [7.2, 8.4].slice(0, bombs) : [4.3, 5.3].slice(0, bombs);
  return { ...base, l, go: l[l.length - 1] + 2.3 };
}

// 째깍 시각(초) — 터질 때가 가까울수록 촘촘해짐
export function tickTimes(fuse: number): number[] {
  const out: number[] = [];
  for (let t = 0; t < fuse; t += 0.56 - 0.485 * Math.pow(t / fuse, 1.25)) out.push(t);
  return out;
}
