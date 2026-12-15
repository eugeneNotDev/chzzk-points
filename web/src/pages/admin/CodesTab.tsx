// 방송 코드 — 만들기(고정/랜덤/카드 뽑기, 선착순, 지속 시간) · 진행 중인 코드들(최대 5개 동시, 남은 시간·받은 인원, 지금 종료) · 지난 코드.
// 남은 시간은 서버 시각 기준. 진행 중이면 10초마다 받은 인원을 새로 불러옴.
import { useEffect, useState, type FormEvent } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, Timer, X } from "lucide-react";
import { Card, EmptyState } from "../../components/Card";
import { Pagination } from "../../components/Pagination";
import { ApiError, apiFetch } from "../../lib/auth";
import { API } from "../../lib/config";
import { fmtDateTime, num } from "../../lib/admin";
import styles from "./Admin.module.css";
import { alertDialog, confirmDialog, copyDialog } from "../../lib/dialog";

type Code = { id: number; code: string; points: number; pointsMax: number | null; cards: number[] | null; maxUses: number | null; usedCount: number; expiresAt: string | null; endedAt: string | null; createdAt: string };
type CodesData = { actives: Code[]; past: Code[]; page: number; totalPages: number; overlayUrl: string | null; serverNow: string };

const MAX_ACTIVE = 5; // 동시에 진행할 수 있는 코드 수(0129_stream_code_multi_active.sql)
const ERR: Record<string, string> = {
  invalid_code: "코드는 한글/영문/숫자 2~20자로 써주세요.",
  invalid_points: "포인트를 1 이상으로 넣어주세요.",
  invalid_max_uses: "선착순 인원은 1명 이상이거나 비워두세요.",
  invalid_minutes: "지속 시간은 1분 이상이거나 비워두세요(비우면 무제한).",
  invalid_points_max: "랜덤 최대 포인트는 최소보다 커야 해요.",
  invalid_cards: "카드는 2~10장, 포인트는 0 이상이고 한 장은 1P 이상이어야 해요.",
  duplicate_code: "같은 코드가 이미 진행 중이에요. 다른 코드를 써주세요.",
  too_many_active: `코드는 동시에 ${MAX_ACTIVE}개까지 띄울 수 있어요. 하나를 종료하고 만들어주세요.`,
};
type PayMode = "fixed" | "random" | "cards";
const PAY_MODES: [PayMode, string][] = [
  ["fixed", "고정"],
  ["random", "랜덤"],
  ["cards", "카드 뽑기"],
];
const MAX_CARDS = 10;
const pointsLabel = (c: Code) =>
  c.cards ? `카드 ${c.cards.length}장 (${c.cards.map(num).join(" / ")}P)` : c.pointsMax ? `${num(c.points)}~${num(c.pointsMax)}P 랜덤` : `+${num(c.points)}P`;
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const isPosInt = (s: string) => Number.isInteger(Number(s)) && Number(s) > 0;

export function CodesTab() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["admin", "codes", page],
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.actives.length ? 10_000 : false),
    queryFn: async () => {
      const d = await apiFetch<CodesData>(`${API.adminStreamCodes}?page=${page}`);
      const off = new Date(d.serverNow).getTime() - Date.now();
      return { ...d, offset: Number.isFinite(off) ? off : 0 };
    },
  });
  const d = q.data;
  const reload = () => qc.invalidateQueries({ queryKey: ["admin", "codes"] });

  // 1초마다 남은 시간 갱신, 하나라도 시간이 다 되면 다시 불러옴
  const actives = d?.actives ?? [];
  const timed = actives.some((c) => c.expiresAt);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!timed) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [timed]);
  const leftOf = (c: Code) => (c.expiresAt ? new Date(c.expiresAt).getTime() - (now + (d?.offset ?? 0)) : Infinity);
  const anyExpired = actives.some((c) => leftOf(c) <= 0);
  useEffect(() => {
    if (anyExpired) reload();
  }, [anyExpired]); // eslint-disable-line react-hooks/exhaustive-deps

  const [code, setCode] = useState("");
  const [points, setPoints] = useState("100");
  const [mode, setMode] = useState<PayMode>("fixed");
  const random = mode === "random";
  const [pointsMax, setPointsMax] = useState("500");
  const [cards, setCards] = useState<string[]>(["500", "0"]);
  const cardNums = cards.map((c) => Number(c));
  const cardsValid = cardNums.every((n) => Number.isInteger(n) && n >= 0 && n <= 1_000_000) && cardNums.some((n) => n > 0) && cards.every((c) => c.trim() !== "");
  const zeroCount = cardNums.filter((n) => n === 0).length;
  const avg = cardsValid ? Math.round(cardNums.reduce((a, b) => a + b, 0) / cardNums.length) : 0;
  const setCard = (i: number, v: string) => setCards((cs) => cs.map((c, j) => (j === i ? v : c)));
  const [maxUses, setMaxUses] = useState("");
  const [minutes, setMinutes] = useState("10");
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (mode === "cards" ? !cardsValid : !isPosInt(points)) return setMsg({ text: mode === "cards" ? ERR.invalid_cards : ERR.invalid_points });
    if (maxUses.trim() && !isPosInt(maxUses)) return setMsg({ text: ERR.invalid_max_uses });
    if (minutes.trim() && !isPosInt(minutes)) return setMsg({ text: ERR.invalid_minutes });
    if (random && (!isPosInt(pointsMax) || Number(pointsMax) <= Number(points))) return setMsg({ text: ERR.invalid_points_max });
    if (actives.length >= MAX_ACTIVE) return setMsg({ text: ERR.too_many_active });
    setBusy(true);
    try {
      const r = await apiFetch<{ code: string }>(API.adminStreamCodes, {
        body: {
          action: "create",
          code: code.trim(),
          points: mode === "cards" ? 1 : Number(points),
          pointsMax: random ? Number(pointsMax) : null,
          cards: mode === "cards" ? cardNums : null,
          maxUses: maxUses.trim() ? Number(maxUses) : null,
          minutes: minutes.trim() ? Number(minutes) : null,
        },
      });
      setMsg({
        text: minutes.trim() ? `코드 ${r.code}를 만들었어요. ${num(Number(minutes))}분 동안 입력할 수 있어요.` : `코드 ${r.code}를 만들었어요. 직접 종료할 때까지 입력할 수 있어요.`,
        ok: true,
      });
      setCode("");
      setPage(1);
      reload();
    } catch (er) {
      setMsg({ text: (er instanceof ApiError && ERR[String(er.body.error)]) || "코드를 만들지 못했어요." });
    } finally {
      setBusy(false);
    }
  };

  const end = async (a: Code) => {
    if (!(await confirmDialog(`코드 ${a.code}를 지금 종료할까요? 종료하면 더 이상 입력할 수 없어요.`, { danger: true }))) return;
    try {
      await apiFetch(API.adminStreamCodes, { body: { action: "end", id: a.id } });
    } catch (er) {
      if (!(er instanceof ApiError && er.body.error === "not_active")) alertDialog("종료하지 못했어요.");
    }
    reload();
  };

  const copy = async () => {
    if (!d?.overlayUrl) return;
    try {
      await navigator.clipboard.writeText(d.overlayUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      copyDialog("아래 주소를 복사해서 OBS 브라우저 소스 URL에 넣어주세요.", d.overlayUrl);
    }
  };

  return (
    <>
      <Card title="방송 코드 만들기">
        <form className={styles.codeForm} onSubmit={create}>
          <label className="field">
            <span className="field-label">코드</span>
            <input className="input" maxLength={20} placeholder="비우면 자동 (예: K7Q2MX)" value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          <div className="field">
            <span className="field-label">지급 방식</span>
            <div className={styles.paySeg} role="radiogroup" aria-label="지급 방식">
              {PAY_MODES.map(([m, label]) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? styles.on : ""} onClick={() => setMode(m)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span className="field-label">선착순 인원</span>
            <input type="number" className="input" min={1} placeholder="비우면 무제한" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">지속 시간(분)</span>
            <input type="number" className="input" min={1} placeholder="비우면 무제한" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>

          {mode === "cards" ? (
            <>
              <div className={styles.cardsBox}>
                <div className={styles.cardsHead}>
                  <span className="field-label">
                    카드 {cards.length}/{MAX_CARDS}장
                  </span>
                  <span className={styles.hint}>0은 꽝 · 카드 순서는 시청자마다 섞여요</span>
                </div>
                <div className={styles.cardGrid}>
                  {cards.map((c, i) => (
                    <div key={i} className={`${styles.cardSlot} ${c.trim() !== "" && Number(c) === 0 ? styles.zero : ""}`}>
                      <span className={styles.cardIdx}>{i + 1}</span>
                      <input type="number" min={0} inputMode="numeric" value={c} onChange={(e) => setCard(i, e.target.value)} aria-label={`${i + 1}번 카드 포인트`} />
                      <span className={styles.cardUnit}>P</span>
                      <button
                        type="button"
                        className={styles.cardDel}
                        disabled={cards.length <= 2}
                        onClick={() => setCards((cs) => cs.filter((_, j) => j !== i))}
                        aria-label={`${i + 1}번 카드 삭제`}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {cards.length < MAX_CARDS && (
                    <button type="button" className={styles.addCard} onClick={() => setCards((cs) => [...cs, "0"])}>
                      <Plus size={15} aria-hidden="true" /> 카드 추가
                    </button>
                  )}
                </div>
              </div>
              <div className={styles.formFoot}>
                <span className={styles.odds}>
                  {cardsValid ? (
                    <>
                      꽝 확률 <b>{Math.round((zeroCount / cards.length) * 100)}%</b> · 평균 <b>{num(avg)}P</b>
                    </>
                  ) : (
                    "포인트를 모두 채워주세요(한 장은 1P 이상)."
                  )}
                </span>
                <button type="submit" className={`btn btn-primary ${styles.submit}`} disabled={busy}>
                  코드 만들기
                </button>
              </div>
            </>
          ) : (
            <div className={styles.payRow}>
              <div className="field">
                <span className="field-label">{random ? "포인트 (최소 ~ 최대)" : "포인트"}</span>
                <div className={styles.inline}>
                  <input type="number" className="input" min={1} value={points} onChange={(e) => setPoints(e.target.value)} aria-label={random ? "최소 포인트" : "포인트"} />
                  {random && (
                    <>
                      <span>~</span>
                      <input type="number" className="input" min={1} value={pointsMax} onChange={(e) => setPointsMax(e.target.value)} aria-label="최대 포인트" />
                    </>
                  )}
                </div>
              </div>
              <button type="submit" className={`btn btn-primary ${styles.submit}`} disabled={busy}>
                코드 만들기
              </button>
            </div>
          )}
        </form>
        {msg && <p className={`status ${msg.ok ? "ok" : "error"}`}>{msg.text}</p>}
        {q.isError && <p className="status error">방송 코드를 불러오지 못했어요.</p>}
        {d?.overlayUrl && (
          <div className={styles.overlayRow}>
            <span>OBS 오버레이 주소(코드 표시용, 키 포함 — 남에게 공유 X)</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
              <Copy size={14} aria-hidden="true" />
              {copied ? "복사됨!" : "주소 복사"}
            </button>
          </div>
        )}
      </Card>

      <Card title={`진행 중인 코드 ${actives.length}/${MAX_ACTIVE}`}>
        {actives.length === 0 ? (
          <EmptyState>진행 중인 코드가 없어요.</EmptyState>
        ) : (
          <div className={styles.activeList}>
            {actives.map((a) => {
              const left = leftOf(a);
              return (
                <div key={a.id} className={styles.activeCode}>
                  <div className={`${styles.codeBig} num`}>{a.code}</div>
                  <div className={styles.codeMeta}>
                    <span className={styles.codeTime}>
                      <Timer size={16} aria-hidden="true" /> {left === Infinity ? "제한 없음" : mmss(left)}
                    </span>
                    <span>
                      {pointsLabel(a)} ·{" "}
                      {a.maxUses ? (
                        <>
                          선착순 {num(a.maxUses)}명 중 <b>{num(a.usedCount)}명</b> 받음
                        </>
                      ) : (
                        <>
                          <b>{num(a.usedCount)}명</b> 받음 · 무제한
                        </>
                      )}
                    </span>
                  </div>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => end(a)}>
                    지금 종료
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="지난 코드" flush>
        {d && d.past.length === 0 && <EmptyState>아직 만든 코드가 없어요.</EmptyState>}
        {d?.past.map((c) => {
          const full = c.maxUses && c.usedCount >= c.maxUses;
          return (
            <div key={c.id} className={styles.codeRow}>
              <span className={`${styles.codeName} num`}>{c.code}</span>
              <span className={styles.muted}>
                {pointsLabel(c)} · {c.maxUses ? `${num(c.usedCount)}/${num(c.maxUses)}명` : `${num(c.usedCount)}명 받음`}
                {full ? " (마감)" : c.endedAt ? " · 직접 종료" : " · 시간 종료"}
              </span>
              <span className={styles.time}>{fmtDateTime(c.createdAt)}</span>
            </div>
          );
        })}
        {d && <Pagination page={d.page} totalPages={d.totalPages} onChange={setPage} />}
      </Card>
    </>
  );
}
