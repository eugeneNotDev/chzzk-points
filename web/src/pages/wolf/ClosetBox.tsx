// 옷장 상자 — 500P(또는 무료 뽑기권)로 옷장 품목을 무작위로 받는 창. 결과는 서버가 정하고 화면은 연출만 함.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, useAuth } from "../../lib/auth";
import { fmt } from "../../lib/format";
import { Modal } from "../../components/ui";
import type { Look } from "../../lib/wolf";
import { BOX_COUNT, BOX_PRICE, CLOSET_ERROR, CLOSET_ITEMS, closetItem, closetKey, countItems, openBox, PART_NAME, PITY, TIERS, type BoxResult, type ClosetItem, type ClosetState, type ItemPart, type Pull, type Tier } from "../../lib/wolfCloset";
import { drawStage, knocksOf, loadStage, OPEN_AT, REVEAL, STAGE_H, STAGE_W, WAIT_AT, type Prize } from "./boxStage";
import { Thumb } from "./LookSprite";
import { playSfx, unlockSfx } from "./sfx";
import type { Assets } from "./sprites";
import { Yarn } from "./Yarn";
import s from "./Closet.module.css";

type Phase = "idle" | "wait" | "open" | "one" | "ten";
type Run = { t0: number; prize: Prize | null; res: BoxResult | null; knocked: number; opened: boolean; many: boolean };
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function ClosetBox({ assets, open, look, state, onClose, onWear }: { assets: Assets; open: boolean; look: Look; state: ClosetState; onClose: () => void; onWear: (it: ClosetItem) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const close = useRef(onClose);
  close.current = () => !busy.current && onClose(); // 서버 답을 기다리는 동안엔 안 닫힘
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    const d = ref.current!;
    const cancel = (e: Event) => {
      if (e.target !== d) return;
      e.preventDefault();
      close.current();
    };
    d.addEventListener("cancel", cancel);
    return () => d.removeEventListener("cancel", cancel);
  }, []);
  return (
    <dialog ref={ref} className={`modal ${s.boxDlg}`} aria-label="옷장 상자">
      {open && <Stage assets={assets} look={look} state={state} busy={busy} onClose={() => close.current()} onWear={onWear} />}
    </dialog>
  );
}

function Stage({ assets, look, state, busy, onClose, onWear }: { assets: Assets; look: Look; state: ClosetState; busy: { current: boolean }; onClose: () => void; onWear: (it: ClosetItem) => void }) {
  const qc = useQueryClient();
  const { channelId } = useAuth();
  const cv = useRef<HTMLCanvasElement>(null);
  const run = useRef<Run | null>(null);
  const lookRef = useRef(look);
  if (!run.current) lookRef.current = look; // 여는 동안 갈아입어도 장면 속 옷은 그대로
  const [phase, setPhase] = useState<Phase>("idle");
  const [pulls, setPulls] = useState<Pull[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [worn, setWorn] = useState<string | null>(null);
  const [odds, setOdds] = useState(false);
  const [balance, setBalance] = useState<number | null>(null); // 여는 동안: 포인트는 바로 빠지고 나머지 숫자는 나온 뒤에 바뀜

  // 결과를 화면 숫자에 반영
  const commit = (r: BoxResult) => {
    const { items: _, ...next } = r;
    qc.setQueryData<ClosetState>(closetKey(channelId), next);
    setBalance(null);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  const show = () => {
    const r = run.current;
    if (!r?.res) return;
    commitRef.current(r.res);
    setPulls(r.res.items);
    setPhase(r.many ? "ten" : "one");
    r.res = null;
    playSfx("item-get");
  };
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(() => {
    let id = 0, on = true;
    loadStage().then(
      (art) => {
        if (!on) return;
        const g = cv.current!.getContext("2d")!;
        const frame = (now: number) => {
          id = requestAnimationFrame(frame);
          const r = run.current;
          if (r && !r.prize) r.t0 = Math.max(r.t0, now - WAIT_AT * 1000); // 답이 올 때까지 첫 덜컹 뒤에서 기다림
          const t = r ? Math.max(0, (now - r.t0) / 1000) : -1;
          if (r) {
            const tier = r.prize?.tier ?? 0, at = OPEN_AT[tier];
            const n = knocksOf(tier).filter((k) => t >= k).length;
            if (n > r.knocked && t < at) playSfx("box-knock", 0.6 + 0.05 * n);
            r.knocked = n;
            if (r.prize && t >= at && !r.opened) {
              r.opened = true;
              playSfx("box-open");
            }
            if (r.res && t >= at + (r.many ? 0.4 : REVEAL)) showRef.current();
          }
          drawStage(g, art, lookRef.current, now, t, r?.prize ?? null, r?.many);
        };
        id = requestAnimationFrame(frame);
      },
      () => on && setError("상자 그림을 못 불러왔어요. 잠시 뒤 다시 열어 주세요."),
    );
    return () => {
      on = false;
      cancelAnimationFrame(id);
      if (run.current?.res) commitRef.current(run.current.res); // 보는 중에 닫아도 받은 건 옷장에
    };
  }, []);

  const pull = async (n: 1 | 10) => {
    if (busy.current || phase === "wait" || phase === "open") return;
    const ticket = n === 1 && state.tickets > 0;
    busy.current = true;
    unlockSfx();
    setError(null);
    setWorn(null);
    setPhase("wait");
    const r: Run = { t0: performance.now(), prize: null, res: null, knocked: 0, opened: false, many: n === 10 };
    run.current = r;
    try {
      const res = await openBox(n, ticket);
      const best = res.items.map((p) => closetItem(p.id)).reduce((a, b) => (b && (!a || b.tier > a.tier) ? b : a));
      if (!best) throw new Error("unknown_item"); // 품목이 새로 생겼는데 화면이 예전 것
      r.prize = { part: best.part, index: firstIndex(assets, best), tier: best.tier as Tier };
      r.res = res;
      if (reduced()) r.t0 = performance.now() - (OPEN_AT[r.prize.tier] + REVEAL) * 1000;
      setBalance(res.balance);
      qc.setQueryData(["me", channelId], (prev: { balance: number } | undefined) => (prev ? { ...prev, balance: res.balance } : prev));
      setPhase("open");
    } catch (e) {
      run.current = null;
      setPhase("idle");
      const code = e instanceof ApiError ? String(e.body.error ?? "") : "";
      setError(CLOSET_ERROR[code] ?? "상자를 열지 못했어요. 옷장을 다시 열어 확인해 주세요.");
      void qc.invalidateQueries({ queryKey: closetKey(channelId) }); // 답만 못 받고 열렸을 수도 있어서 다시 확인
    } finally {
      busy.current = false;
    }
  };

  // 누르면 건너뛰기
  const skip = () => {
    const r = run.current;
    if (phase === "open" && r?.prize) r.t0 = Math.min(r.t0, performance.now() - OPEN_AT[r.prize.tier] * 1000);
  };

  const bal = balance ?? state.balance;
  const one = phase === "one" ? pulls[0] : null, it = one ? closetItem(one.id) : null;
  const ten = phase === "ten" ? pulls : null;
  const newN = ten?.filter((p) => !p.dup).length ?? 0, yarnN = ten?.reduce((a, p) => a + p.yarn, 0) ?? 0;
  const ready = phase !== "wait" && phase !== "open";
  const free = state.tickets > 0;
  return (
    <div className={s.stage}>
      <canvas ref={cv} width={STAGE_W} height={STAGE_H} onClick={skip} />
      {ten && <div className={s.tenBg} />}
      <div className={s.top}>
        <div>
          <h3>{ten ? (newN ? `새 옷 ${newN}개` : "모두 가진 옷이에요") + (yarnN ? ` · 털실 +${yarnN}` : "") : "옷장 상자"}</h3>
          <Collected n={countItems(state.owned)} />
        </div>
        <div className={s.bal}>
          <span className={s.chip}>
            <small>포인트</small>
            {fmt(bal)}
          </span>
          <span className={s.chip} title="털실">
            <Yarn px={1.5} />
            {fmt(state.yarn)}
          </span>
          <button type="button" className={s.x} onClick={onClose} aria-label="닫기">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {ten && (
        <ul className={s.ten}>
          {ten.map((p, i) => {
            const t = closetItem(p.id);
            if (!t) return null;
            return (
              <li key={i} style={{ "--t": TIERS[t.tier]?.color, "--d": `${0.15 + i * 0.13 + (t.tier === 2 ? 0.5 : 0)}s` } as CSSProperties}>
                <div className={`${s.flip} ${t.tier === 2 ? s.flipSp : ""}`}>
                  <div className={s.back} />
                  <div className={s.face}>
                    <span className={s.lab}>{TIERS[t.tier]?.name}</span>
                    <Thumb assets={assets} look={wearItem(assets, look, t)} focus={t.part} scale={2} />
                    <strong>{t.name}</strong>
                    {p.dup ? (
                      <small className={s.dup}>
                        <Yarn px={1} />
                        털실 +{p.yarn}
                      </small>
                    ) : (
                      <small className={s.new}>새로 얻었어요</small>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!ten && <div className={`${s.shade} ${one ? s.deep : ""}`} />}
      {one && it && (
        <div className={s.res} style={{ "--t": TIERS[it.tier]?.color } as CSSProperties} role="status">
          <span className={s.tag}>{TIERS[it.tier]?.name}</span>
          <h4>{it.name}</h4>
          <div className={s.meta}>
            {PART_NAME[it.part]}
            {one.dup ? (
              <span className={s.dup}>
                <Yarn px={1.5} />
                이미 있어서 털실 +{one.yarn}
              </span>
            ) : (
              <span className={s.new}>새로 얻었어요</span>
            )}
            <button
              type="button"
              className={s.wearNow}
              disabled={worn === it.id}
              onClick={() => {
                onWear(it);
                setWorn(it.id);
              }}
            >
              {worn === it.id ? "입었어요" : "바로 입기"}
            </button>
          </div>
        </div>
      )}

      {ready && (
        <div className={s.bar}>
          <div className={s.pity}>
            희귀 이상까지 <b className="num">{PITY - state.pity}번</b>
            <div className={s.pips} aria-hidden="true">
              {Array.from({ length: PITY }, (_, i) => (
                <i key={i} className={i < state.pity ? s.pipOn : ""} />
              ))}
            </div>
          </div>
          <div className={s.btns}>
            <button type="button" className={`${s.pull} ${s.p1}`} disabled={!free && bal < BOX_PRICE} onClick={() => void pull(1)}>
              <strong>{free ? "무료로 열기" : one || ten ? "한 번 더" : "한 번 열기"}</strong>
              <span>{free ? `뽑기권 ${state.tickets}장` : `${fmt(BOX_PRICE)}P`}</span>
            </button>
            <button type="button" className={`${s.pull} ${s.p10}`} disabled={bal < BOX_PRICE * 10} onClick={() => void pull(10)}>
              <strong>열 번 열기</strong>
              <span>{fmt(BOX_PRICE * 10)}P</span>
            </button>
          </div>
          <div className={s.odds}>
            {[2, 1, 0].map((t) => (
              <span key={t} style={{ color: TIERS[t].color }}>
                {TIERS[t].name} <b className="num">{TIERS[t].pct}%</b>
              </span>
            ))}
            <button type="button" onClick={() => setOdds(true)}>
              품목별 확률 보기
            </button>
          </div>
          {(error || (!free && bal < BOX_PRICE)) && <p className={s.boxErr}>{error ?? "포인트가 부족해요."}</p>}
        </div>
      )}
      <Odds open={odds} onClose={() => setOdds(false)} />
    </div>
  );
}

export function Collected({ n }: { n: number }) {
  return (
    <div className={s.coll}>
      모은 옷 <i style={{ "--p": `${(n / BOX_COUNT) * 100}%` } as CSSProperties} />
      <span className="num">
        <b>{n}</b> / {BOX_COUNT}
      </span>
    </div>
  );
}

// 품목의 첫 색 번호
export const firstIndex = (assets: Assets, it: ClosetItem) => Math.max(0, (assets.chars.parts[it.part] ?? []).findIndex((x) => x.s === it.s));
// 그 품목만 갈아입은 모습 — 머리·옷을 볼 땐 액세서리에 가리지 않게 벗김
export const wearItem = (assets: Assets, look: Look, it: ClosetItem, index = firstIndex(assets, it)): Look =>
  it.part === "skin" ? { ...look, skin: index } : it.part === "body" || it.part === "eyes" ? { ...look, skin: -1, [it.part]: index } : { ...look, skin: -1, acc: it.part === "acc" ? index : -1, ...(it.part === "hair" ? { hair: index, hc: 0 } : it.part === "outfit" ? { outfit: index, oc: 0 } : { ac: 0 }) };

function Odds({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="상자 확률"
      subtitle="등급이 먼저 정해지고, 같은 등급 안에서는 모두 같은 확률로 나와요."
      actions={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          닫기
        </button>
      }
    >
      <ul className={s.rules}>
        <li>
          일반만 {PITY - 1}번 이어서 나오면 다음 번엔 희귀 이상이 꼭 나와요.<br />이때는 희귀 85% · 특별 15%예요.
        </li>
        <li>이미 가진 옷도 나올 수 있어요.<br />그땐 털실을 {TIERS.map((t) => `${t.name} ${t.yarn}개`).join(" · ")} 받아요.</li>
        <li>털실로 원하는 옷과 바꿀 수 있어요.<br />{TIERS.map((t) => `${t.name} ${t.cost}개`).join(" · ")}가 필요해요.</li>
        <li>한 번에 {fmt(BOX_PRICE)}P이고, 연 상자는 되돌릴 수 없어요.</li>
      </ul>
      {[2, 1, 0].map((t) => {
        const list = CLOSET_ITEMS.filter((i) => i.tier === t);
        return (
          <section key={t} className={s.oddsTier} style={{ "--t": TIERS[t].color } as CSSProperties}>
            <h4>
              <span className={s.lab}>{TIERS[t].name}</span>
              <b className="num">{TIERS[t].pct}%</b>
              <small className="num">
                {list.length}개 · 하나마다 {(TIERS[t].pct / list.length).toFixed(3)}%
              </small>
            </h4>
            <dl>
              {(Object.keys(PART_NAME) as ItemPart[]).map((p) => {
                const l = list.filter((i) => i.part === p);
                return l.length ? (
                  <div key={p}>
                    <dt>{PART_NAME[p]}</dt>
                    <dd>{l.map((i) => i.name).join(", ")}</dd>
                  </div>
                ) : null;
              })}
            </dl>
          </section>
        );
      })}
    </Modal>
  );
}
