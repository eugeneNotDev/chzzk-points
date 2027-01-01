// 옷장 — 왼쪽에 지금 모습과 고른 것, 오른쪽에 부위별 탭. 머리·옷·액세서리·스페셜은 상자에서 뽑거나 털실로 바꿔서 가짐.
// 가진 건 누르면 바로 입고, 안 가진 건 미리 입어 봄. 색은 하나씩 포인트로 열고, 잠긴 색도 먼저 입어 볼 수 있음.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Footprints, Lock, RotateCw, Undo2, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, useAuth } from "../../lib/auth";
import { confirmDialog } from "../../lib/dialog";
import { fmt } from "../../lib/format";
import { Modal } from "../../components/ui";
import { DEFAULT_LOOK, savedLook, saveLook, type Look } from "../../lib/wolf";
import { BOX_PRICE, buyColor, CLOSET_ERROR, CLOSET_ITEMS, closetKey, COLOR_PRICE, colorId, countItems, dyeId, isBoxTier, PART_NAME, swapItem, TIERS, tierOf, useCloset, wearable, type ClosetItem, type ClosetState, type ItemPart, type ItemTier } from "../../lib/wolfCloset";
import { BOX_URL, ROOM_URL } from "./boxStage";
import { ClosetBox, Collected, firstIndex, wearItem } from "./ClosetBox";
import { Sprite, Thumb } from "./LookSprite";
import { playSfx, unlockSfx } from "./sfx";
import { DYES, hasHood, type CharAssets } from "./sprites";
import { Yarn } from "./Yarn";
import styles from "./Wolf.module.css";
import s from "./Closet.module.css";

type Tab = ItemPart | "color";
// 잠긴 색을 골라 미리 입어 보는 중
type TryColor = { id: string; look: Look; css: string; name: string; label: string };
const TABS: { key: Tab; label: string }[] = [
  { key: "hair", label: "머리" },
  { key: "outfit", label: "옷" },
  { key: "acc", label: "액세서리" },
  { key: "skin", label: "스페셜" },
  { key: "body", label: "피부" },
  { key: "eyes", label: "눈" },
  { key: "color", label: "색상" },
];
const isItemTab = (t: Tab): t is ItemPart => t !== "color";
const NONE: ReadonlySet<string> = new Set();

// 지금 입은 모습 — 옷장에 없는 옷·색을 입고 있으면(예전에 골라 둔 옷 등) 기본으로 바꿈. 관리자는 전부 입을 수 있음
export function useLook(assets: CharAssets | null, admin: boolean, onSaved?: (l: Look) => void) {
  const [look, setLook] = useState<Look>(savedLook);
  const owned = useCloset().data?.owned;
  const pick = (l: Look) => {
    setLook(l);
    saveLook(l);
    onSaved?.(l);
  };
  const now = useRef({ look, pick });
  now.current = { look, pick };
  useEffect(() => {
    if (!owned || !assets || admin) return;
    const l = now.current.look, ok = wearable(l, new Set(owned), (p) => assets.chars.parts[p] ?? []);
    if (!(Object.keys(ok) as (keyof Look)[]).every((k) => (ok[k] ?? 0) === (l[k] ?? 0))) now.current.pick(ok);
  }, [owned, admin, assets]);
  return [look, pick] as const;
}

export function Closet({ assets, admin, open, look, onClose, onPick }: { assets: CharAssets; admin: boolean; open: boolean; look: Look; onClose: () => void; onPick: (l: Look) => void }) {
  const [tab, setTab] = useState<Tab>("hair");
  const [dir, setDir] = useState(3);
  const [walk, setWalk] = useState(false);
  const [box, setBox] = useState(false);
  const [trying, setTrying] = useState<{ it: ClosetItem; index: number } | null>(null); // 안 가진 것을 미리 입어 보는 중
  const [tryColor, setTryColor] = useState<TryColor | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { channelId } = useAuth();
  const qc = useQueryClient();
  const q = useCloset();
  const st = q.data;
  const owned = useMemo(() => (st ? new Set(st.owned) : NONE), [st]);
  const has = (it: ClosetItem) => it.tier < 0 || owned.has(it.id);

  const parts = assets.chars.parts;
  // 모양의 첫 번째 색은 옷과 같이 오고, 나머지는 산 것만
  const hasColor = (it: ClosetItem, i: number) => i === firstIndex(assets, it) || owned.has(colorId(it.part, it.s, parts[it.part]![i].v));
  // 게임 서버에 그림이 아직 안 올라간 품목은 안 보여 줌
  const drawn = (it: ClosetItem) => (parts[it.part] ?? []).some((x) => x.s === it.s);
  const variants = (it: ClosetItem) => (parts[it.part] ?? []).flatMap((x, i) => (x.s === it.s ? [i] : []));
  // 지금 입고 있는 품목(스페셜을 입으면 나머지는 가려짐)
  const wornIn = (p: ItemPart) => {
    const i = look[p];
    const shape = i >= 0 ? parts[p]?.[i]?.s : undefined;
    return shape === undefined ? null : (CLOSET_ITEMS.find((x) => x.part === p && x.s === shape) ?? null);
  };
  const wears = (it: ClosetItem) => (look.skin >= 0) === (it.part === "skin") && wornIn(it.part) === it;
  const wear = (it: ClosetItem, index = firstIndex(assets, it)) => {
    setTrying(null);
    setTryColor(null);
    onPick(it.part === "skin" ? { ...look, skin: index } : it.part === "body" || it.part === "eyes" ? { ...look, skin: -1, [it.part]: index } : { ...look, skin: -1, [it.part]: index, ...(it.part === "hair" ? { hc: 0 } : it.part === "outfit" ? { oc: 0 } : { ac: 0 }) });
  };
  const choose = (it: ClosetItem) => {
    setError(null);
    setTryColor(null);
    if (has(it)) wear(it);
    else setTrying({ it, index: firstIndex(assets, it) });
  };
  const goTab = (t: Tab) => {
    setTab(t);
    setTrying(null);
    setTryColor(null);
    setError(null);
  };
  // 색 고르기 — 연 색이면 바로 입고, 잠긴 색이면 미리 입어 봄
  const pickColor = (c: TryColor, open: boolean) => {
    setError(null);
    setTrying(null);
    setTryColor(open ? null : c);
    if (open) onPick(c.look);
  };
  const itemColor = (it: ClosetItem, i: number): TryColor => {
    const list = variants(it);
    return { id: colorId(it.part, it.s, parts[it.part]![i].v), look: { ...look, skin: -1, [it.part]: i, ...(it.part === "hair" ? { hc: 0 } : it.part === "outfit" ? { oc: 0 } : { ac: 0 }) }, css: parts[it.part]![i].c, name: it.name, label: `${list.indexOf(i) + 1}번째 색` };
  };
  const buy = async (c: TryColor) => {
    setSwapping(true);
    setError(null);
    try {
      const next = await buyColor(c.id);
      qc.setQueryData<ClosetState>(closetKey(channelId), next);
      qc.setQueryData(["me", channelId], (prev: { balance: number } | undefined) => (prev ? { ...prev, balance: next.balance } : prev));
      unlockSfx();
      playSfx("item-get");
      setTryColor(null);
      onPick(c.look);
    } catch (e) {
      setError((e instanceof ApiError && CLOSET_ERROR[String(e.body.error)]) || "색을 열지 못했어요. 다시 시도해 주세요.");
      void q.refetch();
    } finally {
      setSwapping(false);
    }
  };
  const swap = async (it: ClosetItem) => {
    if (!isBoxTier(it.tier)) return;
    const t = TIERS[it.tier];
    if (!(await confirmDialog(`털실 ${t.cost}개로 '${it.name}'을(를) 받을까요? 되돌릴 수 없어요.`, { okText: "바꾸기" }))) return;
    setSwapping(true);
    setError(null);
    try {
      qc.setQueryData<ClosetState>(closetKey(channelId), await swapItem(it.id));
      unlockSfx();
      playSfx("item-get");
      wear(it, trying?.it === it ? trying.index : undefined);
    } catch (e) {
      setError((e instanceof ApiError && CLOSET_ERROR[String(e.body.error)]) || "바꾸지 못했어요. 다시 시도해 주세요.");
      void q.refetch();
    } finally {
      setSwapping(false);
    }
  };

  const shown = tryColor ? tryColor.look : trying ? wearItem(assets, look, trying.it, trying.index) : look;
  const sel = trying?.it ?? (look.skin >= 0 ? wornIn("skin") : isItemTab(tab) && tab !== "skin" ? wornIn(tab) : null);
  return (
    <Modal open={open} onClose={onClose} wide labelledBy="wolf-closet">
      <div className={s.closet}>
        <header className={s.head}>
          <div>
            <h3 id="wolf-closet">옷장</h3>
            <Collected n={countItems(st?.owned ?? [])} />
          </div>
          <div className={s.headRight}>
            <span className={`${s.yarnBox} ${s.pointBox}`}>
              <b className="num">{fmt(st?.balance ?? 0)}</b>
              <small>P</small>
            </span>
            <span className={s.yarnBox}>
              <Yarn px={2} />
              <b className="num">{fmt(st?.yarn ?? 0)}</b>
              <small>털실</small>
            </span>
            <button type="button" className={s.openBtn} disabled={!st} onClick={() => setBox(true)}>
              <i style={{ backgroundImage: `url(${BOX_URL})` }} aria-hidden="true" />
              상자 열기
              <span className="num">{st?.tickets ? `무료 ${st.tickets}장` : `${BOX_PRICE}P`}</span>
            </button>
            <button type="button" className={s.close} onClick={onClose} aria-label="닫기">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className={s.left}>
          <div className={s.look}>
            <i className={s.room} style={{ backgroundImage: `url(${ROOM_URL})` }} aria-hidden="true" />
            {(trying || tryColor) && <span className={s.try}>미리 입어보는 중</span>}
            <Sprite look={shown} scale={4} dir={dir} walk={walk} />
            <div className={s.turn}>
              <button type="button" onClick={() => setDir((d) => (d + 1) % 4)} aria-label="돌려 보기" title="돌려 보기">
                <RotateCw size={16} aria-hidden="true" />
              </button>
              <button type="button" className={walk ? s.turnOn : ""} aria-pressed={walk} onClick={() => setWalk(!walk)} aria-label="걸어 보기" title="걸어 보기">
                <Footprints size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrying(null);
                  setTryColor(null);
                  onPick(DEFAULT_LOOK);
                }}
                aria-label="처음 모습으로"
                title="처음 모습으로"
              >
                <Undo2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
          {tryColor ? (
            <ColorInfo c={tryColor} balance={st?.balance ?? 0} busy={swapping} error={error} onBuy={() => void buy(tryColor)} onForce={admin ? () => pickColor(tryColor, true) : undefined} />
          ) : (
          <Info
            it={sel}
            colors={sel && sel.part !== "skin" ? variants(sel).map((i) => ({ i, c: parts[sel.part]![i].c, locked: !trying && !hasColor(sel, i) })) : []}
            cur={sel ? (trying ? trying.index : look[sel.part]) : -1}
            dyed={!!sel && !trying && (sel.part === "hair" ? look.hc : sel.part === "outfit" ? look.oc : sel.part === "acc" ? look.ac : 0) > 0}
            locked={!!trying && !has(trying.it)}
            yarn={st?.yarn ?? 0}
            admin={admin}
            busy={swapping}
            error={error}
            hint={tab === "acc" ? "지금은 액세서리를 안 했어요." : tab === "skin" ? "스페셜은 머리부터 발끝까지 통째로 입는 옷이에요." : "잠긴 색도 눌러서 먼저 입어 볼 수 있어요."}
            onColor={(i) => sel && (trying ? setTrying({ it: sel, index: i }) : pickColor(itemColor(sel, i), hasColor(sel, i)))}
            onSwap={() => sel && void swap(sel)}
            onForce={() => sel && wear(sel, trying?.index)}
            onOff={() => onPick({ ...look, ...(look.skin >= 0 ? { skin: -1 } : { acc: -1 }) })}
          />
          )}
        </div>

        <div className={s.right}>
          <div className={s.tabs} role="tablist">
            {TABS.map((t) => {
              const list = isItemTab(t.key) ? CLOSET_ITEMS.filter((i) => i.part === t.key && (i.tier !== 3 || has(i))) : null;
              return (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? s.tabOn : ""} onClick={() => goTab(t.key)}>
                  {t.label}
                  <small>{list ? `${list.filter(has).length}/${list.length}` : `${COLOR_PRICE}P`}</small>
                </button>
              );
            })}
          </div>
          {tab === "color" ? (
            <ClosetColors assets={assets} look={look} owned={owned} sel={tryColor?.id ?? null} hasColor={hasColor} itemColor={itemColor} onPick={pickColor} />
          ) : q.isError ? (
            <div className={s.fail}>
              <p>옷장을 못 불러왔어요.</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void q.refetch()}>
                다시 불러오기
              </button>
            </div>
          ) : !st ? (
            <div className={s.scroll} aria-busy="true">
              <div className={s.grid}>
                {Array.from({ length: 21 }, (_, i) => (
                  <span key={i} className={`skeleton ${s.skel}`} />
                ))}
              </div>
            </div>
          ) : (
            <div className={s.scroll} key={tab}>
              {tab === "hair" && hasHood(look) && <p className={styles.skinNote}>후드를 입고 있어서 머리 모양은 가려져요.<br />다른 옷으로 갈아입으면 보여요.</p>}
              {(tab === "body" || tab === "eyes" ? ["all" as const] : ([3, 2, 1, 0, -1] as ItemTier[])).map((t) => {
                // 피부·눈은 몇 가지 안 돼서 등급을 안 나누고 한 번에
                const list = CLOSET_ITEMS.filter((i) => i.part === tab && drawn(i) && (t === "all" || i.tier === t)).sort((a, b) => Number(has(b)) - Number(has(a)) || a.tier - b.tier);
                if (!list.length) return null;
                return (
                  <section key={t} style={t === "all" ? undefined : ({ "--t": tierOf(t).color } as CSSProperties)}>
                    {t !== "all" && (
                      <h4 className={s.sec}>
                        {tierOf(t).name}
                        <small className="num">
                          {list.filter(has).length} / {list.length}
                        </small>
                      </h4>
                    )}
                    <ul className={s.grid}>
                      {list.map((it) => {
                        const mine = has(it), on = wears(it), colors = it.part === "skin" ? [] : variants(it).filter((i) => hasColor(it, i)).map((i) => parts[it.part]![i].c);
                        return (
                          <li key={it.id} style={t === "all" ? ({ "--t": tierOf(it.tier).color } as CSSProperties) : undefined}>
                            <button
                              type="button"
                              className={`${s.item} ${mine ? "" : s.lock} ${it.part === "body" || it.part === "eyes" ? s.vivid : ""} ${sel === it ? s.sel : ""} ${trying?.it === it ? s.peek : ""}`}
                              aria-pressed={on}
                              aria-label={`${PART_NAME[it.part]} ${it.name}${mine ? (on ? " (입는 중)" : "") : isBoxTier(it.tier) ? ` (없음, 털실 ${TIERS[it.tier].cost}개)` : " (잠김, 이벤트 옷)"}`}
                              onClick={() => choose(it)}
                            >
                              <span className={it.part === "eyes" ? s.picEyes : it.part === "hair" ? s.picHead : it.part === "skin" || (it.part === "outfit" && hasHood(wearItem(assets, look, it))) ? s.picTall : s.pic}>
                                <Thumb assets={assets} look={it.part === "eyes" || it.part === "body" ? { ...wearItem(assets, look, it), acc: -1 } : wearItem(assets, look, it)} focus={it.part} scale={it.part === "eyes" ? 4 : 2} />
                              </span>
                              <span className={s.name}>{it.name}</span>
                              {on ? (
                                <span className={s.wear}>입는 중</span>
                              ) : mine ? (
                                <span className={s.dots}>
                                  {colors.slice(0, 7).map((c, k) => (
                                    <i key={k} style={{ background: c }} />
                                  ))}
                                </span>
                              ) : !isBoxTier(it.tier) ? (
                                <span className={s.eventLock}>
                                  <Lock size={11} strokeWidth={3} aria-hidden="true" />
                                  이벤트
                                </span>
                              ) : (
                                <span className={s.cost}>
                                  <Yarn px={1} />
                                  {TIERS[it.tier].cost}
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {st && <ClosetBox assets={assets} open={box} look={look} state={st} onClose={() => setBox(false)} onWear={(it) => wear(it)} />}
    </Modal>
  );
}

// 왼쪽 아래 — 고른 품목. 안 가진 것이면 털실로 바꾸기, 가진 것이면 색 고르기
function Info({ it, colors, cur, dyed, locked, yarn, admin, busy, error, hint, onColor, onSwap, onForce, onOff }: {
  it: ClosetItem | null; colors: { i: number; c: string; locked: boolean }[]; cur: number; dyed: boolean; locked: boolean; yarn: number; admin: boolean; busy: boolean; error: string | null; hint: string;
  onColor: (i: number) => void; onSwap: () => void; onForce: () => void; onOff: () => void;
}) {
  if (!it) return <div className={`${s.info} ${s.infoEmpty}`}>{hint}</div>;
  const t = tierOf(it.tier), cost = isBoxTier(it.tier) ? TIERS[it.tier].cost : 0, lack = cost - yarn;
  return (
    <div className={s.info} style={{ "--t": t.color } as CSSProperties}>
      <header>
        <span className={s.lab}>{t.name}</span>
        <strong>{it.name}</strong>
        <small>{PART_NAME[it.part]}</small>
      </header>
      {colors.length > 1 && (
        <div className={s.cols}>
          {colors.map((c, k) => (
            <button key={c.i} type="button" className={c.i === cur && !dyed ? s.colOn : ""} style={{ background: c.c }} aria-pressed={c.i === cur && !dyed} aria-label={`색 ${k + 1}${c.locked ? ` (잠김, ${COLOR_PRICE}P)` : ""}`} onClick={() => onColor(c.i)}>
              {c.locked && <Lock className={s.lockIcon} size={11} strokeWidth={3} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
      {locked && it.tier === 3 ? (
        <>
          <span className={s.eventNote}>
            <Lock size={14} strokeWidth={2.6} aria-hidden="true" />
            이벤트로만 받을 수 있어요
          </span>
          <span className={s.sub}>상자에서는 안 나와요</span>
        </>
      ) : locked ? (
        <>
          <button type="button" className={s.swap} disabled={busy || lack > 0} onClick={onSwap}>
            <Yarn px={1.5} />
            털실 {cost}개로 바꾸기
          </button>
          <span className={s.sub}>{error ?? (lack > 0 ? <>털실이 {lack}개 모자라요.<br />상자에서도 나와요</> : `바꾸면 털실이 ${yarn - cost}개 남아요`)}</span>
          {admin && (
            <button type="button" className={s.off} onClick={onForce}>
              관리자라 그냥 입기
            </button>
          )}
        </>
      ) : it.part === "acc" || it.part === "skin" ? (
        <button type="button" className={s.off} onClick={onOff}>
          벗기
        </button>
      ) : null}
    </div>
  );
}

// 왼쪽 아래 — 잠긴 색을 고르면 이름·값과 여는 버튼
function ColorInfo({ c, balance, busy, error, onBuy, onForce }: { c: TryColor; balance: number; busy: boolean; error: string | null; onBuy: () => void; onForce?: () => void }) {
  const lack = COLOR_PRICE - balance;
  return (
    <div className={`${s.info} ${s.colorInfo}`} style={{ "--t": c.css } as CSSProperties}>
      <header>
        <i className={s.swatch} aria-hidden="true" />
        <div>
          <strong>{c.name}</strong>
          <small>{c.label}</small>
        </div>
      </header>
      <button type="button" className={s.buy} disabled={busy || lack > 0} onClick={onBuy}>
        <b className="num">{COLOR_PRICE}P</b>
        이 색 열기
      </button>
      <span className={s.sub}>{error ?? (lack > 0 ? `포인트가 ${fmt(lack)}P 모자라요` : "한 번 열면 계속 쓸 수 있어요")}</span>
      {onForce && (
        <button type="button" className={s.off} onClick={onForce}>
          관리자라 그냥 입기
        </button>
      )}
    </div>
  );
}

// 옷장 "색상" 탭 — 머리·옷·액세서리마다 팩에 원래 있는 색(지금 모양의 색들)과 물들이기 색을 따로 고름
const COLOR_PARTS: { p: "hair" | "outfit" | "acc"; label: string; key: "hc" | "oc" | "ac" }[] = [
  { p: "hair", label: "머리", key: "hc" },
  { p: "outfit", label: "옷", key: "oc" },
  { p: "acc", label: "액세서리", key: "ac" },
];
function ClosetColors({ assets, look, owned, sel, hasColor, itemColor, onPick }: {
  assets: CharAssets; look: Look; owned: ReadonlySet<string>; sel: string | null;
  hasColor: (it: ClosetItem, i: number) => boolean; itemColor: (it: ClosetItem, i: number) => TryColor; onPick: (c: TryColor, open: boolean) => void;
}) {
  return (
    <div className={`${s.scroll} ${s.colorTab}`}>
      {look.skin >= 0 && <p className={styles.skinNote}>스페셜 외형을 입고 있어요.<br />색을 고르면 스페셜 외형은 벗어요.</p>}
      {COLOR_PARTS.map(({ p, label, key }) => {
        const items = assets.chars.parts[p], cur = look[p], shape = cur >= 0 ? items[cur]?.s : undefined;
        const it = CLOSET_ITEMS.find((x) => x.part === p && x.s === shape);
        if (!it)
          return (
            <section key={p} className={s.colorBlock}>
              <header>
                <strong>{label}</strong>
                <small>고른 액세서리가 없어요</small>
              </header>
            </section>
          );
        const dye = look[key] ?? 0;
        const own = items.flatMap((x, i) => (x.s === shape ? [{ c: itemColor(it, i), open: hasColor(it, i), on: cur === i && dye === 0 }] : []));
        const dyes = DYES.flatMap((d, k) => {
          if (!d.rgb) return [];
          const id = dyeId(p, k);
          return [{ c: { id, look: { ...look, [key]: dye === k ? 0 : k, skin: -1 }, css: `rgb(${d.rgb.join(",")})`, name: `${label} 물들이기`, label: d.name }, open: owned.has(id), on: dye === k }];
        });
        return (
          <section key={p} className={s.colorBlock}>
            <header>
              <span className={s.colorPic}>
                <Thumb assets={assets} look={look} focus={p} scale={1} />
              </span>
              <strong>{it.name}</strong>
              <small>{label}</small>
            </header>
            {own.length > 1 && <Chips title="원래 색" note={p === "hair" ? "이 머리에만" : p === "acc" ? "이것에만" : "이 옷에만"} list={own} sel={sel} onPick={onPick} />}
            <Chips title="물들이기" note={`모든 ${label}에`} list={dyes} sel={sel} onPick={onPick} />
          </section>
        );
      })}
    </div>
  );
}
function Chips({ title, note, list, sel, onPick }: { title: string; note: string; list: { c: TryColor; open: boolean; on: boolean }[]; sel: string | null; onPick: (c: TryColor, open: boolean) => void }) {
  return (
    <div className={s.chips}>
      <span>
        {title}
        <small>{note}</small>
      </span>
      <ul>
        {list.map(({ c, open, on }) => (
          <li key={c.id}>
            <button
              type="button"
              className={`${s.colorBtn} ${on && !sel ? s.chipOn : ""} ${sel === c.id ? s.chipTry : ""}`}
              style={{ background: c.css }}
              aria-pressed={on}
              aria-label={`${c.name} ${c.label}${open ? "" : ` (잠김, ${COLOR_PRICE}P)`}`}
              title={c.label}
              onClick={() => onPick(c, open)}
            >
              {!open && <Lock className={s.lockIcon} size={13} strokeWidth={3} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
