// 마이페이지 — 레벨 숫자(종이를 오려 붙인 그림)와 경험치 막대, 경험치 얻는 법.
// 경험치 계산·기준은 DB(0158_xp_donation_mystery_ox.sql의 user_xp)에 있고 여기선 보여 주기만 함. 아래 표는 그 규칙과 맞춰둘 것.
import { useState } from "react";
import { SkelInline } from "../../components/Skeleton";
import { Modal } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { fmt } from "../../lib/format";
import type { Level } from "../../lib/queries";
import styles from "./MyPage.module.css";

const IMG = import.meta.glob<string>("./level/*.webp", { eager: true, query: "?url", import: "default" });

const RULES: [string, number, string][] = [
  ["출석체크", 50, "방송마다"],
  ["출석 10번째마다", 100, "추가로"],
  ["후원한 날", 50, "1만 치즈 이상, 하루 1번"],
  ["시참 게임 한 판", 20, "하루 3판까지"],
  ["방송 코드", 10, "하루 3번까지"],
  ["무료 뽑기", 10, "하루 1번"],
  ["투표 참여", 10, "현야기담은 이야기마다"],
  ["OX 퀴즈 참가", 50, "회차마다"],
  ["유진고사 응시", 100, "회차마다"],
];

// 관리자는 숫자 대신 α(유진 알파)로 보여 줌. 축하 포인트도 서버에서 안 줌(0160_level_sync_skip_owner.sql)
// level: undefined = 불러오는 중, null = 서버가 계산 못 함(칸을 숨김)
export function MyLevel({ level: l }: { level: Level | null | undefined }) {
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  if (l === null) return null;
  const pct = isAdmin ? 100 : !l ? 0 : l.to === null ? 100 : Math.min(100, ((l.xp - l.from) / (l.to - l.from)) * 100);
  return (
    <div className={styles.level}>
      {isAdmin || l ? <img className={styles.levelNum} src={IMG[`./level/${isAdmin ? "alpha" : l!.level}.webp`]} alt="" draggable={false} /> : <span className={styles.levelNum} />}
      <div className={styles.levelBody}>
        <div className={styles.levelTop}>
          <b>레벨 {isAdmin ? "알파" : (l?.level ?? "")}</b>
          <span className="num">{isAdmin ? "MAX" : l ? <>{fmt(l.xp)}{l.to !== null && <small> / {fmt(l.to)}</small>}</> : <SkelInline w={90} h={22} />}</span>
        </div>
        <div className={styles.levelBar} role="progressbar" aria-label="경험치" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className={styles.levelFoot}>
          <span>{isAdmin ? "팬보드 주인이에요" : !l ? "\u00a0" : l.to === null ? "마지막 레벨이에요" : <>{l.level + 1}레벨까지 <b>{fmt(l.to - l.xp)}</b></>}</span>
          <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog">경험치 얻는 법</button>
        </div>
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="경험치 얻는 법"
        actions={<button type="button" className="btn" onClick={() => setOpen(false)}>닫기</button>}
      >
        <ul className={styles.xpRules}>
          {RULES.map(([name, xp, note]) => (
            <li key={name}>
              <span>{name}<small>{note}</small></span>
              <b className="num">+{xp}</b>
            </li>
          ))}
        </ul>
        <p className={styles.xpNote}>
          시참 게임은 늑대와 양떼처럼 방송에서 같이 하는 게임이에요.<br />
          룰렛 같은 오늘의 미니게임은 경험치가 없어요.<br />
          포인트를 써도 경험치는 줄지 않아요.<br />
          레벨이 오르면 레벨 × 200P를 받아요.
        </p>
      </Modal>
    </div>
  );
}
