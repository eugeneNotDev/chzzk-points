// 늑대와 양떼 — 게임 숫자 모음. 밸런스를 바꿀 땐 여기만 고치면 됨.
export const RULES = {
  tickHz: 15, // 서버 판정·화면 갱신 횟수(초당)
  maxPlayers: 24, // 한 판 최대 인원(늑대 포함)
  winReward: 300, // 네루(플레이어) 승리 시 끝까지 살아남은 사람 기본 보상(P)
  ghostReward: 150, // 네루 승리 시 잡혀서 유령이 된 사람 기본 보상(P) — 절반
  taskReward: 10, // 네루 승리 시 살아 있을 때 끝낸 임무 하나당 더 받는 보상(P). 지면 없음
  ghostTaskReward: 5, // 유령일 때 끝낸 임무 하나당(일부러 잡혀서 버는 게 이득이 안 되게 낮게)
  ghostTaskRewardMax: 4, // 유령 임무 보상은 한 판에 이 개수까지
  taskRewardMax: 8, // 임무 보상은 한 판에 이 개수까지
  questReward: 100, // 판마다 받는 퀘스트를 깨고 이기면 받는 보너스(P)
  dangerRange: 14, // 늑대가 이 거리(칸) 안이면 심장 소리가 들림 — 화면 GameCanvas.tsx DANGER_RANGE와 같게
  dangerRangeRage: 18, // 마지막 1분
  releaseSec: 10, // 시작 후 네루가 먼저 흩어지는 시간(늑대는 못 움직임)
  gameSec: 240, // 기본 제한 시간(4분) — 플레이어 basePlayers명 기준
  basePlayers: 8, // 플레이어가 이보다 많으면 한 명마다 perPlayerSec씩 길게, 적으면 짧게(최대 timeSwingSec까지)
  perPlayerSec: 15,
  timeSwingSec: 60,
  endShowSec: 12, // 결과 화면 시간 → 끝나면 대기실로
  sheepSpeed: 3.1, // 칸/초
  wolfSpeed: 3.65,
  wolfRageSpeed: 4.2, // 마지막 1분 늑대 속도(평소보다 조금 빠름)
  wolfView: 5.2, // 늑대 시야(칸) — 화면에서 씀. 플레이어는 5
  rageSec: 60, // 남은 시간이 이 아래면 늑대가 빨라짐(네루 심장 소리는 더 멀리서부터)
  practiceDummies: 3, // 늑대 연습 판에 세워 두는 연습용 양 수
  sprintMul: 2.1, // 질주(네루만) 속도 배수
  sprintSec: 2, // 질주 시간
  sprintCooldown: 12, // 질주를 다시 쓰기까지(초, 쓴 순간부터) — 늑대와 기본 속도 차이가 커서 20→12로 줄임
  boardDist: 1.15, // 문 가운데에서 이 거리 안이면 닫기·열기·부수기 가능(칸) — 문 바로 앞에서만
  doorMax: 17, // 한 판에 쓰는 문 개수 — 맵엔 23~26개 있는데 판마다 무작위로 이만큼만 달고 나머지는 뚫린 통로
  boardBreakSec: 2, // 늑대가 닫힌 문을 부수는 시간(그동안 못 움직임). 부서진 문은 계속 열려 있음
  boardStunSec: 2, // 문을 닫을 때 늑대가 문 자리에 있으면 부딪혀서 못 움직이는 시간
  ghostDoorCooldown: 20, // 유령이 문을 여닫은 뒤 그 유령이 다시 쓰기까지(초). 유령이 닫은 문에는 늑대가 부딪혀도 안 멈춤(밀려나기만)
  boardStunImmuneSec: 10, // 늑대가 문에 한 번 부딪힌 뒤 이 시간 동안은 다시 부딪혀도 안 멈춤(여닫기 반복으로 묶어 두기 방지)
  doorCooldown: 0.8, // 한 문을 다시 여닫기까지(초) — 연타 방지
  // 아이템 상자 — 판마다 벽 쪽 무작위 자리에 놓임. 살아있는 네루가 옆에서 열면 아이템 하나(한 번에 하나만 — 들고 있던 게 있으면 새것으로 바뀜)
  boxPer: 2, // 플레이어 이만큼마다 상자 하나
  boxMin: 3,
  boxMax: 10,
  boxSec: 4, // 여는 시간(움직이면 멈춤 — 진행한 만큼은 상자에 남음)
  boxDist: 1.35, // 상자 가운데에서 이 거리 안이면 열 수 있음(칸)
  itemWeights: { ext: 25, drink: 30, xray: 22, med: 20, charm: 3 }, // 뽑힐 비율. 부적은 한 판에 한 번만, 구급상자는 2대 규칙에서만 나옴
  medSec: 4, // 구급상자로 치료하는 시간(움직이면 멈추고 처음부터)
  medDist: 1.5, // 옆 동료를 치료할 수 있는 거리(칸)
  extRange: 4, // 소화기가 닿는 거리(칸)
  extAngle: 50, // 소화기 퍼지는 각도(바라보는 방향 기준 양쪽 도)
  extSec: 4, // 소화기 맞은 늑대: 이 시간 동안 시야가 거의 가려지고 느려짐
  extStunSec: 1, // 맞은 순간 이 시간 동안은 아예 못 움직이고 못 잡음
  extSlowMul: 0.45,
  xraySec: 5, // 투시 안경: 늑대 위치가 보이는 시간
  charmStunSec: 1.5, // 부적: 잡힐 때 대신 깨지고 늑대가 이 시간 동안 튕겨서 못 움직임
  // 유령의 방해 — 가짜 신호(질주 키): 유령이 있는 곳에 스킬 체크 실패와 똑같은 표시를 늑대에게 띄움
  fakeSec: 3,
  fakeCooldown: 25, // 한 사람이 다시 쓰기까지
  fakeShared: 8, // 유령이 많아도 누가 쓰면 이 시간 동안은 아무도 못 씀
  // 불 끄기(아이템 키): 유령이 임무를 lightsTasks개 끝낼 때마다 1회(한 번에 하나만 모아 둠). 늑대 시야가 잠깐 좁아짐
  lightsTasks: 2,
  lightsSec: 6,
  lightsView: 2.2, // 그동안 늑대 시야(칸, 평소 6)
  lightsShared: 15, // 한 번 꺼지면 다시 끌 수 있기까지(유령 전체)
  ghostSpeed: 6, // 유령은 벽·가구·문도 그냥 지나감(질주하는 사람과 비슷한 속도)
  radius: 0.3, // 캐릭터 충돌 반지름(칸)
  catchDist: 1.2, // 늑대가 공격을 눌렀을 때 이 거리 안의 플레이어를 잡음(가로, 칸) — 앞으로 튀어 나가는 모션만큼 넉넉히. 1.05는 딱 붙어야만 맞아서 조금 늘림
  catchDistY: 1.3, // 위아래 방향 잡기 거리 — 캐릭터 그림이 세로로 길어서 붙어 보이는데 안 잡히던 것 보정
  catchLagTicks: 3, // 잡기 판정 때 상대의 최근 위치를 이만큼(틱) 같이 봄 — 화면에 늦게 보이는 만큼 보정(15틱/초 기준 0.2초)
  dodgeDist: 2.5, // 업적: 이 거리 안에서 늑대가 헛손질하면 "피함"으로 셈
  blindNear: 1.8, // 업적: 숨은 곳에서 늑대가 이만큼 가까이 왔다가
  blindFar: 3.5, // 이만큼 멀어지면 "그냥 지나감"
  whiffStunSec: 1.5, // 헛손질하면 못 움직이고 못 휘두르는 시간 — 때렸을 때(hurtStunSec)와 같게
  // 한 대 맞고 버티기(부상) — 1대 규칙: 풀려난 뒤 guardSec 동안만 · 2대 규칙: 마지막 1분 전까지
  guardSec: 30,
  hurtRunSec: 2, // 부상당한 순간 이 시간 동안 빨라져서 도망
  hurtMul: 2.1, // 그때 속도 배수(질주와 같게)
  bleedSec: 12, // 부상당한 뒤 이 시간 동안만 바닥에 핏자국을 흘림(화면에서 씀)
  hurtStunSec: 1.5, // 때린 늑대는 이 시간 동안 못 움직임
  hurtPingSec: 3, // 부상자 위치가 늑대에게 보이는 시간
  catchCooldownSec: 1.2,
  awayKeepSec: 300, // 대기실에서 참가해 둔 채 연결이 끊긴 사람(폰에서 채팅하러 앱 전환 등)을 명단에 남겨두는 시간
  awayJoinSec: 120, // 판 시작 때 끊긴 지 이 시간 안이면 그대로 판에 넣음(돌아오면 이어서 함)
  taskDist: 1.0, // 임무 지점(앞 칸)에서 이 거리 안이어야 임무 가능
  taskBoxDist: 0.8, // 또는 임무 물건이 막는 칸(box)에서 이 거리 안 — 물건 옆·뒤 어느 쪽에 서도 됨
  taskSec: 14, // 임무 하나에 걸리는 시간(한 번 시작하면 저절로 진행, 그동안 스킬 체크가 계속 뜸)
  taskCutSec: 4, // 살아있는 네루가 임무 하나 끝내면 줄어드는 시간(최대) — 사람이 많으면 아래 식으로 줄어듦
  taskCutBudget: 26, // 1인당 차감 = 이 값 ÷ 판 시작 때 네루 수(4초~1초). 몇 명이든 판 전체 차감이 비슷하게(약 2분)
  taskCutMin: 1,
  // 늑대 스킬 — 판마다 덫·갈고리·양의 탈 중 하나(직전 판 것은 빼고 무작위). 질주 키
  // 갈고리: 제자리에서 준비(방향은 누른 순간 고정, 바닥에 조준선) → 곧게 날아가 처음 닿은 플레이어를 늑대 앞으로 끌어옴. 벽·닫힌 문·상자에 막힘
  hookWindSec: 0.4, // 0.7·0.5는 보고 옆으로 피하면 거의 피해져서 줄임. 0.3은 가까이서 못 피함
  hookSpeed: 22, // 날아가는 속도(칸/초)
  hookRange: 5.5,
  hookWidth: 0.65, // 갈고리가 지나가는 줄에서 옆으로 이 거리 안이면 걸림(칸)
  hookStopSec: 0.13, // 걸린 순간 멈칫
  hookPullSec: 0.36, // 끌려오는 시간
  hookHoldSec: 0.5, // 끌려온 뒤 못 움직이는 시간
  hookMissSec: 1, // 빗나가면 늑대가 못 움직이는 시간
  hookCooldown: 18,
  // 양의 탈: 살아있는 플레이어 한 명의 모습·이름으로 변장(시간 제한 없음). 공격·문 부수기·사물함 열기는 벗어야 함. 마지막 1분엔 못 씀
  maskOnSec: 0.6,
  maskOffSec: 1, // 벗는 시간(0.5는 눈치챌 틈이 없어서 늘림) — 움직일 수는 있고 공격은 못 함
  maskCooldown: 15, // 벗은 뒤 다시 쓰기까지
  trapMax: 3, // 늑대 스킬 "덫 놓기"(질주 키) — 한 번에 깔려 있을 수 있는 덫 수. 더 깔면 가장 오래된 게 사라짐
  trapCooldown: 15, // 다음 덫까지
  trapPlaceSec: 1, // 까는 동안 늑대는 제자리
  trapRadius: 0.75, // 덫 가운데에서 이 거리 안을 지나가면 걸림(칸). 한 틱에 지나온 길 전체로 봄(빨리 달려도 안 뚫림)
  trapEscapeSec: 10, // 걸린 사람이 혼자 빠져나오기까지
  trapRescueSec: 1.5, // 다른 플레이어가 옆에서 E로 풀어 주는 시간
  trapRescueDist: 1.3,
  trapDisarmSec: 3, // 플레이어가 안 걸린 덫을 옆에서 해체하는 시간(움직이면 처음부터)
  trapDisarmDist: 1.6, // 이 거리 안에서 해체(trapRadius보다 넉넉히 커야 안전하게 할 수 있음)
  emoteCount: 8, // 이모티콘 종류 수(화면 EMOTES와 같아야 함)
  emoteCooldownSec: 3,
  taskCutMaxSec: 130, // 한 판에 살아있는 네루 임무로 줄일 수 있는 시간 합계
  ghostTaskCutSec: 1, // 유령이 끝내면 줄어드는 시간
  ghostTaskSlow: 2, // 유령은 임무가 이 배수만큼 오래 걸림
  ghostCutMaxSec: 40, // 한 판에 유령 임무로 줄일 수 있는 시간 합계(한 명만 숨고 유령들이 다 끝내버리는 걸 막음)
  rageRevealEvery: 10, // 마지막 1분엔 이 초마다 살아있는 플레이어 위치가 늑대에게 잠깐 보임
  rageRevealSec: 4, // 숨는 곳에 들어가 있으면 이 시간과 상관없이 나올 때까지 계속 보임
  skillFailPingSec: 3, // 스킬 체크 실패 시 늑대에게 위치가 보이는 시간
  skillFailLoss: 0.15, // 실패하면(놓쳐도) 임무 진행도가 이만큼 깎임(전체 대비 비율)
  skillOkBonus: 0.03, // 성공하면 이만큼 더 진행
  lockerDist: 1.0,
  lockerUses: 3, // 한 판에 사물함 숨기 횟수
  lockerMaxSec: 12, // 한 번에 숨어 있을 수 있는 시간
  lockerCooldownSec: 4,
} as const;

// 2대 규칙일 때 바뀌는 숫자(나머지는 RULES 그대로). 보상 합계는 600P(지급 함수 한도)를 넘지 않게
export const RULES2 = { gameSec: 300, taskSec: 20, wolfSpeed: 3.85, taskReward: 10 } as const;
