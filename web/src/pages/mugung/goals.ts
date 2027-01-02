// 무궁화 꽃이 피었습니다 업적 목록 — 이름·goal·reward는 DB party_ach_defs()(0165_party_goals.sql)와 맞출 것. 실제 지급은 DB가 함
import { Activity, Crosshair, Crown, Eye, Flag, Flower2, Footprints, Ghost, Hourglass, PersonStanding, Route, Scale, Snowflake, Trees, Trophy, UserRound, Wind, Zap } from "lucide-react";
import type { Ach } from "../wolf/Achieve";

export const MUGUNG_ACH: Ach[] = [
  { id: "first", cat: "꾸준히", name: "첫걸음", desc: "첫 판 끝내기", goal: 1, reward: 100, icon: Footprints },
  { id: "g10", cat: "꾸준히", name: "무궁화 단골", desc: "10판 하기", goal: 10, reward: 200, icon: UserRound },
  { id: "g50", cat: "꾸준히", name: "만개", desc: "50판 하기", goal: 50, reward: 500, icon: Flower2 },
  { id: "km", cat: "꾸준히", name: "1km 달리기", desc: "모두 합쳐 1,000m 가기", goal: 1000, reward: 300, icon: Route },
  { id: "stop30", cat: "꾸준히", name: "얼음 조각상", desc: "‘멈춰!’를 안 움직이고 30번 버티기", goal: 30, reward: 300, icon: Snowflake },
  { id: "pass1", cat: "통과하기", name: "결승선 너머", desc: "첫 통과하기", goal: 1, reward: 200, icon: Flag },
  { id: "pass10", cat: "통과하기", name: "통과 전문", desc: "10번 통과하기", goal: 10, reward: 300, icon: Trophy },
  { id: "win1", cat: "통과하기", name: "선두", desc: "1등으로 통과하기", goal: 1, reward: 300, icon: Crown },
  { id: "walk", cat: "통과하기", name: "느긋한 산책", desc: "전력질주를 한 번도 안 하고 결승선 넘기", goal: 1, reward: 300, icon: Trees },
  { id: "fast", cat: "통과하기", name: "바람처럼", desc: "60초 안에 결승선 넘기", goal: 1, reward: 300, icon: Wind },
  { id: "bait", cat: "술래 골탕 먹이기", name: "억울합니다", desc: "안 움직였는데 총에 맞기", goal: 1, reward: 200, icon: PersonStanding },
  { id: "bait5", cat: "술래 골탕 먹이기", name: "오발 유도", desc: "안 움직였는데 총에 5번 맞기", goal: 5, reward: 300, icon: Crosshair },
  { id: "aimed10", cat: "술래 골탕 먹이기", name: "눈싸움", desc: "조준경에 잡힌 채 1초 버티기 10번", goal: 10, reward: 300, icon: Eye },
  { id: "lucky5", cat: "술래 골탕 먹이기", name: "완전 범죄", desc: "움직이고도 안 맞고 넘기기 5번", goal: 5, reward: 200, icon: Ghost },
  { id: "save10", cat: "술래 골탕 먹이기", name: "아슬아슬", desc: "중심을 거의 잃었다가 되찾기 10번", goal: 10, reward: 200, icon: Scale },
  { id: "near", cat: "숨은 업적", name: "코앞에서", desc: "결승선 5m 앞에서 탈락하기", goal: 1, reward: 100, icon: Activity, hidden: true },
  { id: "start", cat: "숨은 업적", name: "출발선 지킴이", desc: "출발하고 10m도 못 가서 탈락하기", goal: 1, reward: 100, icon: Hourglass, hidden: true },
  { id: "opener", cat: "숨은 업적", name: "첫 손님", desc: "그 판에서 맨 처음 탈락하기", goal: 1, reward: 100, icon: Zap, hidden: true },
];
