// 늑대와 양떼 — 판마다 받는 개인 퀘스트 카드와 업적 창.
import { useState } from "react";
import {
  Cable, Check, Compass, DoorClosed, EyeOff, Flame, Footprints, Ghost, HandHelping, HeartPulse, Hourglass, Lock, MapPinned, PackageOpen, Scroll, Shield, Stethoscope, Target, Trophy, UserRound, UserSearch, UsersRound, Wind, Wrench, X, Zap,
  type LucideIcon,
} from "lucide-react";
import { Modal } from "../../components/ui";
import { fmt } from "../../lib/format";
import type { QuestState, WolfStats } from "../../lib/wolf";
import styles from "./Goals.module.css";

// ── 퀘스트 ─────────────────────────────────────────────
// goal: 채워야 하는 수. unit이 "초"면 막대, 아니면 칸으로 보임
// 이름과 goal은 game-server/src/quests.ts와 맞출 것
const QUESTS: Record<string, { text: string; goal: number; icon: LucideIcon; unit?: string }> = {
  task2: { text: "임무 2개 끝내기", goal: 2, icon: Wrench },
  hide2: { text: "사물함에 2번 숨기", goal: 2, icon: EyeOff },
  door3: { text: "문 3번 닫기", goal: 3, icon: DoorClosed },
  item1: { text: "아이템 1번 쓰기", goal: 1, icon: PackageOpen },
  combo6: { text: "스킬 체크 6번 연속 성공", goal: 6, icon: Target },
  near15: { text: "심장 소리 들으며 15초 버티기", goal: 15, icon: HeartPulse, unit: "초" },
  clean3: { text: "스킬 체크 실패 없이 임무 3개", goal: 3, icon: Wrench },
  last1: { text: "마지막 1분에 임무 끝내기", goal: 1, icon: Hourglass },
  stun1: { text: "문으로 늑대 멈춰 세우기", goal: 1, icon: DoorClosed },
  nohide: { text: "사물함에 안 숨고 살아남기", goal: 1, icon: Shield },
};

// intro: 판 시작 때 크게 보여 줌. reward가 없으면(연습 판) 금액을 안 보임
export function QuestCard({ q, intro = false, reward }: { q: QuestState; intro?: boolean; reward?: number }) {
  const d = QUESTS[q.id];
  if (!d) return null;
  const I = q.st === "done" ? Check : q.st === "fail" ? X : d.icon;
  const n = Math.min(q.n, d.goal);
  return (
    <div className={`${styles.quest} ${styles[q.st]} ${intro ? styles.intro : ""}`}>
      <span className={styles.qIcon} aria-hidden="true">
        <I />
      </span>
      <div className={styles.qMain}>
        <small>{q.st === "done" ? "퀘스트 완료" : q.st === "fail" ? "퀘스트 실패" : intro ? "이번 판 내 퀘스트" : "퀘스트"}</small>
        <strong>{d.text}</strong>
        {q.st === "on" && d.goal > 1 && !intro && (
          <span className={styles.qProg}>
            {d.unit ? (
              <span className={styles.qBar}>
                <i style={{ width: `${(n / d.goal) * 100}%` }} />
              </span>
            ) : (
              <span className={styles.qPips}>
                {Array.from({ length: d.goal }, (_, i) => (
                  <i key={i} className={i < n ? styles.on2 : ""} />
                ))}
              </span>
            )}
            <span className="num">
              {n}/{d.goal}
              {d.unit}
            </span>
          </span>
        )}
      </div>
      {!!reward && <b className={`num ${styles.qReward}`}>+{reward}P</b>}
    </div>
  );
}

// ── 업적 ───────────────────────────────────────────────
type Ach = { id: string; cat: string; name: string; desc: string; goal: number; reward: number; icon: LucideIcon; hidden?: boolean };
// 이름·goal·reward는 DB wolf_ach_defs()(0147_wolf_closet.sql)와 맞출 것 — 실제 지급은 DB가 함
const ACHIEVEMENTS: Ach[] = [
  { id: "first", cat: "꾸준히", name: "첫 발걸음", desc: "첫 판 끝내기", goal: 1, reward: 100, icon: Footprints },
  { id: "g10", cat: "꾸준히", name: "단골 양", desc: "10판 하기", goal: 10, reward: 200, icon: UserRound },
  { id: "g50", cat: "꾸준히", name: "터줏대감", desc: "50판 하기", goal: 50, reward: 500, icon: Trophy },
  { id: "t50", cat: "꾸준히", name: "성실한 양", desc: "임무 50개 끝내기", goal: 50, reward: 300, icon: Wrench },
  { id: "q10", cat: "꾸준히", name: "퀘스트 수집가", desc: "퀘스트 10번 완료하기", goal: 10, reward: 300, icon: Scroll },
  { id: "ghost10", cat: "꾸준히", name: "유령의 의리", desc: "잡힌 뒤에도 임무 10개 돕기", goal: 10, reward: 200, icon: Ghost },
  { id: "box30", cat: "꾸준히", name: "상자 사냥꾼", desc: "아이템 상자 30개 열기", goal: 30, reward: 300, icon: PackageOpen },
  { id: "medic5", cat: "꾸준히", name: "야전 병원", desc: "다친 동료 5번 치료하기", goal: 5, reward: 300, icon: Stethoscope },
  { id: "s10", cat: "살아남기", name: "질긴 생명", desc: "끝까지 10번 살아남기", goal: 10, reward: 300, icon: Shield },
  { id: "maps", cat: "살아남기", name: "어디든 내 집", desc: "네 맵에서 모두 살아남기", goal: 4, reward: 400, icon: MapPinned },
  { id: "last", cat: "살아남기", name: "마지막 한 마리", desc: "혼자 남은 채로 승리하기", goal: 1, reward: 300, icon: Flame },
  { id: "nohide", cat: "살아남기", name: "정면 승부", desc: "한 번도 안 숨고 살아남기", goal: 1, reward: 200, icon: Compass },
  { id: "hookout", cat: "살아남기", name: "다시 만나지 말자", desc: "갈고리에 끌려가고도 그 판 살아남기", goal: 1, reward: 300, icon: Cable },
  { id: "stun5", cat: "늑대 골탕 먹이기", name: "문 앞에서 쿵", desc: "문으로 늑대 5번 멈춰 세우기", goal: 5, reward: 200, icon: DoorClosed },
  { id: "slip3", cat: "늑대 골탕 먹이기", name: "소화기 명사수", desc: "소화기로 늑대 3번 맞히기", goal: 3, reward: 200, icon: Zap },
  { id: "free5", cat: "늑대 골탕 먹이기", name: "덫 해체반", desc: "덫에 걸린 동료 5번 풀어 주기", goal: 5, reward: 300, icon: HandHelping },
  { id: "charm", cat: "늑대 골탕 먹이기", name: "천만다행", desc: "부적으로 잡히지 않고 넘기기", goal: 1, reward: 200, icon: HeartPulse },
  { id: "rope5", cat: "늑대 골탕 먹이기", name: "줄타기 명수", desc: "조준선 안에서 갈고리 5번 피하기", goal: 5, reward: 200, icon: Wind },
  { id: "unmask", cat: "늑대 골탕 먹이기", name: "탈 검사관", desc: "소화기로 양의 탈 벗기기", goal: 1, reward: 300, icon: UserSearch },
  { id: "blind", cat: "숨은 업적", name: "시야 이슈", desc: "숨은 사물함 바로 앞을 늑대가 그냥 지나가기", goal: 1, reward: 200, icon: EyeOff, hidden: true },
  { id: "idle", cat: "숨은 업적", name: "바지 양", desc: "임무를 하나도 안 하고 살아남아 승리하기", goal: 1, reward: 100, icon: UserRound, hidden: true },
  { id: "trap2", cat: "숨은 업적", name: "또 걸렸네", desc: "한 판에 덫 2번 걸리기", goal: 1, reward: 100, icon: Target, hidden: true },
  { id: "dodge", cat: "숨은 업적", name: "종이 한 장 차이", desc: "한 판에 늑대 헛손질을 3번 피하기", goal: 1, reward: 200, icon: Wind, hidden: true },
  { id: "notme", cat: "숨은 업적", name: "저 아니에요", desc: "늑대가 나로 3번 변장하기", goal: 3, reward: 100, icon: UsersRound, hidden: true },
];
const TOTAL = ACHIEVEMENTS.reduce((s, a) => s + a.reward, 0);

export function AchieveDialog({ open, onClose, ach }: { open: boolean; onClose: () => void; ach: WolfStats["ach"] }) {
  const [only, setOnly] = useState(false);
  const done = (a: Ach) => !!ach?.got.includes(a.id);
  const got = ACHIEVEMENTS.filter(done);
  const cats = [...new Set(ACHIEVEMENTS.map((a) => a.cat))];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="업적"
      subtitle="달성하면 포인트를 한 번 받아요."
      wide
      actions={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          닫기
        </button>
      }
    >
      <div className={styles.achTop}>
        <div className={styles.achCount}>
          <b className="num">{got.length}</b>
          <span className="num">/ {ACHIEVEMENTS.length}</span>
        </div>
        <div className={styles.achMeter}>
          <span>
            받은 보상 <b className="num">{fmt(got.reduce((s, a) => s + a.reward, 0))}P</b>
            <small className="num"> / {fmt(TOTAL)}P</small>
          </span>
          <div className={styles.achTicks} aria-hidden="true">
            {ACHIEVEMENTS.map((a, i) => (
              <i key={a.id} className={i < got.length ? styles.tickOn : ""} />
            ))}
          </div>
        </div>
        <button type="button" className={`${styles.achFilter} ${only ? styles.achFilterOn : ""}`} aria-pressed={only} onClick={() => setOnly(!only)}>
          남은 것만
        </button>
      </div>
      {cats.map((c) => {
        const list = ACHIEVEMENTS.filter((a) => a.cat === c && !(only && done(a)));
        if (!list.length) return null;
        return (
          <section key={c} className={styles.achSec}>
            <h4>
              {c}
              <span className="num">
                {ACHIEVEMENTS.filter((a) => a.cat === c && done(a)).length}/{ACHIEVEMENTS.filter((a) => a.cat === c).length}
              </span>
            </h4>
            <ul className={styles.achGrid}>
              {list.map((a) => {
                const ok = done(a);
                const secret = a.hidden && !ok;
                const I = secret ? Lock : a.icon;
                const n = Math.min(ach?.n[a.id] ?? 0, a.goal);
                return (
                  <li key={a.id} className={ok ? styles.achOk : ""}>
                    <span className={styles.achIcon} aria-hidden="true">
                      <I />
                    </span>
                    <div>
                      <strong>{secret ? "???" : a.name}</strong>
                      <span>{secret ? "달성하면 조건이 보여요" : a.desc}</span>
                      {!ok && !secret && a.goal > 1 && (
                        <span className={styles.achBar}>
                          <i>
                            <em style={{ width: `${(n / a.goal) * 100}%` }} />
                          </i>
                          <small className="num">
                            {n}/{a.goal}
                          </small>
                        </span>
                      )}
                    </div>
                    <b className="num">
                      {ok && <Check size={16} aria-label="달성" />}
                      {a.reward}P
                    </b>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </Modal>
  );
}

// 결과창 — 이번 판에 새로 달성한 업적
export function NewAchievements({ ids }: { ids: string[] }) {
  const list = ACHIEVEMENTS.filter((a) => ids.includes(a.id));
  if (!list.length) return null;
  return (
    <ul className={styles.newAch} aria-label="새로 달성한 업적">
      {list.map((a) => (
        <li key={a.id}>
          <span className={styles.newIcon} aria-hidden="true">
            <a.icon />
          </span>
          <div>
            <small>업적 달성</small>
            <strong>{a.name}</strong>
          </div>
          <b className="num">+{a.reward}P</b>
        </li>
      ))}
    </ul>
  );
}
