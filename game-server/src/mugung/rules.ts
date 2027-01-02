// 무궁화 꽃이 피었습니다 규칙 숫자 — 거리는 m, 시간은 초. 화면(web/src/pages/mugung)은 접속할 때 이 값을 그대로 받음
export const MUGUNG = {
  tickHz: 20,
  dist: 100, // 출발선에서 결승선까지
  half: 7.4, // 좌우로 갈 수 있는 폭의 절반
  maxPlayers: 20,
  minPlayers: 2, // 네루 수(술래 빼고)
  walk: 2.7,
  run: 4.8,
  side: 2.6,
  stopWalk: 0.1, // 손을 뗀 뒤 멈출 때까지 — 전력질주는 미끄러짐
  stopRun: 0.42,
  grace: 0.4, // 멈춰! 뒤 이만큼은 움직여도 봐줌
  syllables: 10, // 무·궁·화·꽃·이·피·었·습·니·다
  sylMin: 0.22, // 한 글자에 걸리는 시간(가장 빠르게 / 안 누르면 저절로)
  sylMax: 1.5,
  openSec: 7, // 눈을 뜨고 있는 시간
  openMin: 2, // 이만큼은 지나야 다시 눈을 감을 수 있음
  aimLock: 0.75, // 눈을 뜨자마자는 못 쏨(봐주는 시간에 억울하게 맞지 않게)
  bolt: 1.25, // 한 발 쏘고 다시 쏠 때까지
  strikes: 3, // 안 움직인 사람을 이만큼 맞히면 술래 패배
  balanceFrom: 0.8, // 이때부터 중심 잡기
  timeSec: 180,
  introSec: 6.5,
  overSec: 2.6, // 판이 정해지고 결과가 나올 때까지
  endSec: 12,
  awayOutSec: 10,
  idleOutSec: 45, // 가만히만 있으면 빠짐(한 사람 때문에 판이 안 끝나는 것 막음)
  awayKeepSec: 90,
  // 보상(P) — 통과한 사람 1·2등, 그다음 통과, 탈락해도 참가
  rewards: [300, 200],
  passReward: 100,
  joinReward: 50,
  podiumFrom: 5, // 네루가 이만큼은 있어야 2등 보상
} as const;
