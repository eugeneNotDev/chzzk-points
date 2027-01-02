// 폭탄 돌리기 업적 목록 — 이름·goal·reward는 DB party_ach_defs()(0165_party_goals.sql)와 맞출 것. 실제 지급은 DB가 함
import { Banana, Bomb, Crown, Flame, Footprints, Hand, Magnet, Medal, Package, PartyPopper, Sparkles, Target, Timer, Trophy, UserRound, UsersRound } from "lucide-react";
import type { Ach } from "../wolf/Achieve";

export const BOMB_ACH: Ach[] = [
  { id: "first", cat: "꾸준히", name: "첫 불꽃", desc: "첫 판 끝내기", goal: 1, reward: 100, icon: Footprints },
  { id: "g10", cat: "꾸준히", name: "폭탄 단골", desc: "10판 하기", goal: 10, reward: 200, icon: UserRound },
  { id: "g50", cat: "꾸준히", name: "화약 냄새", desc: "50판 하기", goal: 50, reward: 500, icon: Trophy },
  { id: "pass50", cat: "꾸준히", name: "폭탄 택배", desc: "폭탄 50번 넘기기", goal: 50, reward: 300, icon: Package },
  { id: "win1", cat: "살아남기", name: "마지막 한 명", desc: "첫 우승하기", goal: 1, reward: 300, icon: Crown },
  { id: "win5", cat: "살아남기", name: "불사조", desc: "5번 우승하기", goal: 5, reward: 500, icon: Flame },
  { id: "top10", cat: "살아남기", name: "시상대 단골", desc: "5명 이상인 판에서 3등 안에 10번 들기", goal: 10, reward: 300, icon: Medal },
  { id: "clean", cat: "살아남기", name: "빈손", desc: "5명 이상인 판에서 폭탄을 한 번도 안 받고 3등 안에 들기", goal: 1, reward: 300, icon: Hand },
  { id: "hot5", cat: "떠넘기기", name: "종이 한 장 차이", desc: "넘긴 폭탄이 3초 안에 터지기 5번", goal: 5, reward: 300, icon: Timer },
  { id: "quick10", cat: "떠넘기기", name: "뜨거운 감자", desc: "받은 폭탄을 2초 안에 넘기기 10번", goal: 10, reward: 200, icon: Bomb },
  { id: "peel5", cat: "떠넘기기", name: "바나나 장수", desc: "유령이 돼서 바나나로 5번 미끄러뜨리기", goal: 5, reward: 200, icon: Banana },
  { id: "trap", cat: "떠넘기기", name: "완벽한 함정", desc: "내 바나나에 미끄러진 사람이 5초 안에 터지기", goal: 1, reward: 300, icon: Target },
  { id: "opening", cat: "숨은 업적", name: "개막 불꽃놀이", desc: "그 판에서 맨 처음 터지기", goal: 1, reward: 100, icon: PartyPopper, hidden: true },
  { id: "caught", cat: "숨은 업적", name: "옆자리의 비극", desc: "남의 폭탄에 휘말려 탈락하기", goal: 1, reward: 100, icon: UsersRound, hidden: true },
  { id: "pop", cat: "숨은 업적", name: "인기 폭발", desc: "한 판에 폭탄 6번 받기", goal: 1, reward: 200, icon: Magnet, hidden: true },
  { id: "slipwin", cat: "숨은 업적", name: "넘어져도 일등", desc: "바나나에 미끄러지고도 그 판 우승하기", goal: 1, reward: 200, icon: Sparkles, hidden: true },
];
