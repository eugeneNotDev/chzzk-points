// 늑대와 양떼 — 판마다 플레이어가 하나씩 받는 퀘스트(글자·아이콘은 web/src/pages/wolf/Goals.tsx와 이름을 맞출 것)
// 숫자는 채워야 하는 수. 깨고 플레이어가 이기면 RULES.questReward를 받음(깬 뒤 잡혀도 됨). 깨기 전에 잡히면 실패
export const QUEST_GOALS = {
  task2: 2, // 임무 끝내기
  hide2: 2, // 숨기
  door3: 3, // 문 닫기
  item1: 1, // 아이템 쓰기
  combo6: 6, // 스킬 체크 연속 성공
  near15: 15, // 심장 소리가 들리는 거리에서 버틴 시간(초)
  clean3: 3, // 스킬 체크 실패 없이 임무 연속으로
  last1: 1, // 마지막 1분에 임무 끝내기
  stun1: 1, // 문을 닫아 늑대 멈춰 세우기
  nohide: 1, // 한 번도 안 숨고 살아남기(판이 끝날 때 정함)
} as const;
export type QuestId = keyof typeof QUEST_GOALS;
export type Quest = { id: QuestId; n: number; st: "on" | "done" | "fail" };

// 업적용 이번 판 기록(DB wolf_results.stats로 감)
export type Stats = {
  hide: number; stun: number; slip: number; free: number; charm: number; trapped: number; dodge: number; ghostTasks: number;
  // slip: 소화기로 늑대를 맞힌 횟수(예전엔 바나나로 넘어뜨린 횟수 — DB 이름은 그대로 둠)
  hookDodge: number; // 조준선 안에 있다가 갈고리를 피함
  hooked: number; // 갈고리에 끌려감
  unmask: number; // 소화기로 양의 탈을 벗김
  heal: number; // 동료 치료
  box: number; // 상자 열기
  copied: number; // 늑대가 나로 변장함
  blind: boolean; // 숨은 곳 바로 앞을 늑대가 그냥 지나감
  last: boolean; // 혼자 남아서 이김
};
export const emptyStats = (): Stats => ({ hide: 0, stun: 0, slip: 0, free: 0, charm: 0, trapped: 0, dodge: 0, ghostTasks: 0, hookDodge: 0, hooked: 0, unmask: 0, heal: 0, box: 0, copied: 0, blind: false, last: false });
