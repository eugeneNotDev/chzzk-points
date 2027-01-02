// 업적 창과 "업적 달성" 알림 — 늑대와 양떼·폭탄 돌리기·무궁화가 같이 씀. 목록은 게임마다 따로(Goals.tsx, bomb/goals.ts, mugung/goals.ts)
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Lock, Trophy, type LucideIcon } from "lucide-react";
import { Modal } from "../../components/ui";
import { fmt } from "../../lib/format";
import { usePartyStats } from "../../lib/partyStats";
import styles from "./Goals.module.css";

export type Ach = { id: string; cat: string; name: string; desc: string; goal: number; reward: number; icon: LucideIcon; hidden?: boolean };
// got: 달성한 업적, n: 업적마다 지금까지 채운 수
export type AchState = { got: string[]; n: Record<string, number> };

export function AchieveDialog({ open, onClose, list: all, ach }: { open: boolean; onClose: () => void; list: Ach[]; ach?: AchState }) {
  const [only, setOnly] = useState(false);
  const done = (a: Ach) => !!ach?.got.includes(a.id);
  const got = all.filter(done);
  const total = all.reduce((s, a) => s + a.reward, 0);
  const cats = [...new Set(all.map((a) => a.cat))];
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
          <span className="num">/ {all.length}</span>
        </div>
        <div className={styles.achMeter}>
          <span>
            받은 보상 <b className="num">{fmt(got.reduce((s, a) => s + a.reward, 0))}P</b>
            <small className="num"> / {fmt(total)}P</small>
          </span>
          <div className={styles.achTicks} aria-hidden="true">
            {all.map((a, i) => (
              <i key={a.id} className={i < got.length ? styles.tickOn : ""} />
            ))}
          </div>
        </div>
        <button type="button" className={`${styles.achFilter} ${only ? styles.achFilterOn : ""}`} aria-pressed={only} onClick={() => setOnly(!only)}>
          남은 것만
        </button>
      </div>
      {cats.map((c) => {
        const list = all.filter((a) => a.cat === c && !(only && done(a)));
        if (!list.length) return null;
        return (
          <section key={c} className={styles.achSec}>
            <h4>
              {c}
              <span className="num">
                {all.filter((a) => a.cat === c && done(a)).length}/{all.filter((a) => a.cat === c).length}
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
export function NewAchievements({ ids, list: all }: { ids: string[]; list: Ach[] }) {
  const list = all.filter((a) => ids.includes(a.id));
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

// 시참 게임 무대의 "업적" 단추 — 몇 개 달성했는지 같이 보임. fresh: 방금 달성한 업적(바뀌면 다시 불러옴)
export function PartyAchieve({ game, list, className, fresh }: { game: "bomb" | "mugung"; list: Ach[]; className: string; fresh: string[] }) {
  const [open, setOpen] = useState(false);
  const ach = usePartyStats(game, true).data?.ach, qc = useQueryClient();
  useEffect(() => {
    if (fresh.length) void qc.invalidateQueries({ queryKey: ["party", game, "stats"] });
  }, [fresh, game, qc]);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Trophy size={17} aria-hidden="true" />
        업적
        {ach && (
          <small className="num">
            {ach.got.length}/{list.length}
          </small>
        )}
      </button>
      <AchieveDialog open={open} onClose={() => setOpen(false)} list={list} ach={ach} />
    </>
  );
}
