// 방송 코드 카드 뽑기 팝업 (0118_stream_code_cards.sql).
//  - 카드 코드를 입력하면(또는 입력만 하고 안 고른 카드가 남아 있으면) 뜸. 카드 순서는 서버가 시청자마다 섞어 둠.
//  - 한 장 고르면 서버가 그 자리의 포인트를 바로 넣어주고, 섞인 순서 전체를 돌려줌 → 고른 카드부터 뒤집고 나머지도 뒤집어 보여줌.
//  - 고르기 전에 닫아도 괜찮음 — 다음에 출석체크 페이지에 오면 다시 뜸.
import { useEffect, useState } from "react";
import { HelpCircle, Ticket } from "lucide-react";
import { Modal } from "../../components/ui";
import { ApiError, apiFetch } from "../../lib/auth";
import { API } from "../../lib/config";
import { fmt } from "../../lib/format";
import styles from "./CardPick.module.css";

export type PendingCard = { codeId: number; code: string; cardCount: number };
type PickResult = { points: number; picked: number; cards: number[] };

const PICK_ERRORS: Record<string, string> = {
  not_found: "이 카드는 이미 끝났어요.",
  invalid_index: "카드를 다시 골라주세요.",
  user_not_found: "카드를 고를 수 없는 계정이에요.",
};

// 장수 → 한 줄 칸 수·카드 크기 (5장까지 한 줄, 6장부터 두 줄)
function layout(n: number): { cols: number; size: "" | "mid" | "small" } {
  if (n <= 3) return { cols: n, size: "" };
  if (n <= 5) return { cols: n, size: n === 4 ? "mid" : "small" };
  const cols = Math.ceil(n / 2);
  return { cols, size: cols <= 4 ? "mid" : "small" };
}

export function CardPickModal({ pending, onClose, onPicked }: { pending: PendingCard | null; onClose: () => void; onPicked: (points: number) => void }) {
  const [choosing, setChoosing] = useState<number | null>(null); // 누른 카드(서버 응답 기다리는 중)
  const [result, setResult] = useState<PickResult | null>(null);
  const [revealAll, setRevealAll] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setChoosing(null);
    setResult(null);
    setRevealAll(false);
    setErr("");
  }, [pending?.codeId]);

  // 고른 카드가 뒤집히고 조금 뒤에 나머지를 뒤집음
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setRevealAll(true), 650);
    return () => clearTimeout(t);
  }, [result]);

  const pick = async (index: number) => {
    if (!pending || choosing !== null || result) return;
    setChoosing(index);
    setErr("");
    try {
      const r = await apiFetch<PickResult>(API.streamCode, { body: { action: "pick", codeId: pending.codeId, index } });
      setResult(r);
      onPicked(r.points);
    } catch (e) {
      setChoosing(null);
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return;
      const k = e instanceof ApiError ? String(e.body.error ?? "") : "";
      setErr(PICK_ERRORS[k] || "카드를 고르지 못했어요. 다시 시도해 주세요.");
    }
  };

  const n = result?.cards.length ?? pending?.cardCount ?? 0;
  const { cols, size } = layout(n);
  const win = !!result && result.points > 0;
  const title = !result ? "카드를 한 장 골라주세요" : win ? "당첨!" : "아쉬워요";

  return (
    <Modal
      open={!!pending}
      onClose={onClose}
      title={title}
      subtitle={
        pending && (
          <span className={styles.codeChip}>
            <Ticket size={13} aria-hidden="true" /> 방송 코드 {pending.code}
          </span>
        )
      }
      actions={
        result ? (
          <button type="button" className="btn btn-primary" onClick={onClose}>
            확인
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            나중에 고르기
          </button>
        )
      }
    >
      <p className={styles.lead}>{!result ? "고른 카드에 적힌 포인트를 바로 받아요." : win ? "포인트를 바로 넣어드렸어요." : "다른 카드에는 이런 게 있었어요."}</p>

      <div className={`${styles.board} ${size ? styles[size] : ""}`} style={{ ["--cols" as string]: cols }} role="group" aria-label="카드">
        {Array.from({ length: n }, (_, i) => {
          const mine = result?.picked === i;
          const flipped = !!result && (mine || revealAll);
          const value = result?.cards[i] ?? 0;
          const cls = [styles.card, choosing === i && !result ? styles.lifted : "", flipped ? styles.flipped : "", result && mine ? styles.mine : "", revealAll && !mine ? styles.other : ""]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={i}
              type="button"
              className={cls}
              disabled={choosing !== null || !!result}
              onClick={() => pick(i)}
              aria-label={flipped ? `${i + 1}번 카드: ${value > 0 ? `${fmt(value)}포인트` : "꽝"}` : `${i + 1}번 카드 고르기`}
            >
              <span className={styles.inner}>
                <span className={styles.back}>
                  <HelpCircle aria-hidden="true" strokeWidth={2.2} />
                </span>
                <span className={`${styles.face} ${value > 0 ? styles.win : ""}`}>
                  <span className={styles.amount}>{value > 0 ? `+${fmt(value)}P` : "꽝"}</span>
                  {value === 0 && <span className={styles.amountSub}>0P</span>}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.result} role="status">
        {result &&
          (win ? (
            <div className={`${styles.resultBox} ${styles.resultWin}`}>
              <b>+{fmt(result.points)}P</b>
              <span>받았어요</span>
            </div>
          ) : (
            <div className={`${styles.resultBox} ${styles.resultLose}`}>0P · 다음 코드를 노려보세요</div>
          ))}
      </div>
      {err && <p className={styles.err}>{err}</p>}
    </Modal>
  );
}
