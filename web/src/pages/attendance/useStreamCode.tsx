// 방송 코드 입력 — 출석체크 화면과 홈 티켓이 같이 씀. 카드 뽑기 코드면 카드 고르는 팝업(picker)이 뜸.
import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError, useAuth } from "../../lib/auth";
import { API } from "../../lib/config";
import { fmt } from "../../lib/format";
import { CardPickModal, type PendingCard } from "./CardPickModal";

const CODE_ERRORS: Record<string, string> = {
  invalid_code: "없는 코드예요. 다시 확인해 주세요.",
  expired: "이미 끝난 코드예요.",
  sold_out: "아쉽지만 선착순 인원이 다 찼어요.",
  already_redeemed: "이미 받은 코드예요.",
  too_many_attempts: "틀린 코드를 너무 많이 입력했어요. 잠시 후 다시 시도해 주세요.",
};
export type CodeResult = { ok: boolean; text: string; points?: number; neutral?: boolean; waiting?: boolean };

// resume: 들어왔을 때 입력만 하고 안 고른 카드가 있으면 다시 띄움(출석체크 화면만)
export function useStreamCode(resume: boolean) {
  const { isLoggedIn } = useAuth();
  const qc = useQueryClient();
  const [code, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CodeResult | null>(null);
  const [cardPick, setCardPick] = useState<PendingCard | null>(null);
  // 방송에 뜨는 모양 그대로 보이게 소문자로 쳐도 대문자로
  const setCode = (v: string) => setRaw(v.toUpperCase());

  useEffect(() => {
    if (!isLoggedIn) {
      setResult(null);
      setCardPick(null);
      return;
    }
    if (!resume) return;
    let alive = true;
    apiFetch<{ pending: PendingCard | null }>(API.streamCode, { body: { action: "pending" } })
      .then((r) => {
        if (alive && r.pending) setCardPick(r.pending);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isLoggedIn, resume]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const c = code.trim();
    if (!isLoggedIn) return setResult({ ok: false, text: "로그인하면 코드를 입력할 수 있어요." });
    if (!c) return setResult({ ok: false, text: "코드를 입력해 주세요." });
    setBusy(true);
    setResult(null);
    try {
      const data = await apiFetch<{ points?: number; rank: number; maxUses: number | null; balance: number; card?: boolean; codeId?: number; code?: string; cardCount?: number }>(API.streamCode, { body: { code: c } });
      setRaw("");
      if (data.card && data.codeId && data.cardCount) {
        setResult({ ok: true, neutral: true, waiting: true, text: "카드 뽑기 코드예요! 카드를 한 장 골라주세요." });
        setCardPick({ codeId: data.codeId, code: data.code ?? c, cardCount: data.cardCount });
        return;
      }
      // 포인트가 없는 응답(예전 이스터에그 코드 등)은 새 사이트에선 없는 코드로 취급
      if (data.points == null) {
        setResult({ ok: false, text: CODE_ERRORS.invalid_code });
        return;
      }
      const rankText = data.maxUses ? `선착순 ${fmt(data.maxUses)}명 중 ${fmt(data.rank)}번째` : `${fmt(data.rank)}번째로 받았어요`;
      setResult({ ok: true, points: data.points, text: `받았어요! ${rankText}` });
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return;
      const k = err instanceof ApiError ? String(err.body.error ?? "") : "";
      setResult({ ok: false, text: CODE_ERRORS[k] || "코드 입력에 실패했어요. 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  }

  const picker = (
    <CardPickModal
      pending={cardPick}
      onClose={() => {
        setCardPick(null);
        // 안 고르고 닫았으면 나중에 다시 고를 수 있다고 알려줌
        setResult((r) => (r?.waiting ? { ok: true, neutral: true, text: resume ? "카드는 이 페이지에 다시 들어오면 고를 수 있어요." : "카드는 출석체크 페이지에서 다시 고를 수 있어요." } : r));
      }}
      onPicked={(points) => {
        setResult(points > 0 ? { ok: true, points, text: "카드 뽑기 당첨!" } : { ok: true, neutral: true, text: "꽝이에요. 다음 코드를 노려보세요." });
        if (points > 0) qc.invalidateQueries({ queryKey: ["me"] });
      }}
    />
  );
  return { code, setCode, busy, result, submit, picker };
}
