// 옷장 — 왼쪽에 지금 모습과 고른 것, 오른쪽에 부위별 탭. 머리·옷·액세서리·스페셜은 상자에서 뽑거나 털실로 바꿔서 가짐.
// 가진 건 누르면 바로 입고, 안 가진 건 미리 입어 봄. 색상·피부·눈은 처음부터 무료.
import { useMemo, useState, type CSSProperties } from "react";
import { Footprints, RotateCw, Undo2, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, useAuth } from "../../lib/auth";
import { confirmDialog } from "../../lib/dialog";
import { fmt } from "../../lib/format";
import { Modal } from "../../components/ui";
import { DEFAULT_LOOK, useWolf, type Look } from "../../lib/wolf";
import { BOX_PRICE, CLOSET_ERROR, CLOSET_ITEMS, closetKey, PART_NAME, swapItem, TIERS, tierOf, useCloset, type ClosetItem, type ClosetState, type ItemPart, type Tier } from "../../lib/wolfCloset";
import { BOX_URL, ROOM_URL } from "./boxStage";
import { ClosetBox, Collected, firstIndex, wearItem } from "./ClosetBox";
import { Sprite, Thumb } from "./LookSprite";
import { playSfx, unlockSfx } from "./sfx";
import { DYES, type Assets } from "./sprites";
import { Yarn } from "./Yarn";
import styles from "./Wolf.module.css";
import s from "./Closet.module.css";

type Tab = ItemPart | "color" | "body" | "eyes";
const TABS: { key: Tab; label: string }[] = [
  { key: "hair", label: "머리" },
  { key: "outfit", label: "옷" },
  { key: "acc", label: "액세서리" },
  { key: "skin", label: "스페셜" },
  { key: "color", label: "색상" },
  { key: "body", label: "피부" },
  { key: "eyes", label: "눈" },
];
const isItemTab = (t: Tab): t is ItemPart => t === "hair" || t === "outfit" || t === "acc" || t === "skin";
const NONE: ReadonlySet<string> = new Set();

export function Closet({ assets, open, look, onClose, onPick }: { assets: Assets; open: boolean; look: Look; onClose: () => void; onPick: (l: Look) => void }) {
  const [tab, setTab] = useState<Tab>("hair");
  const [dir, setDir] = useState(3);
  const [walk, setWalk] = useState(false);
  const [box, setBox] = useState(false);
  const [trying, setTrying] = useState<{ it: ClosetItem; index: number } | null>(null); // 안 가진 것을 미리 입어 보는 중
  const [swapping, setSwapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const admin = useWolf().admin;
  const { channelId } = useAuth();
  const qc = useQueryClient();
  const q = useCloset();
  const st = q.data;
  const owned = useMemo(() => (st ? new Set(st.owned) : NONE), [st]);
  const has = (it: ClosetItem) => it.tier < 0 || owned.has(it.id);

  const parts = assets.chars.parts;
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
    onPick(it.part === "skin" ? { ...look, skin: index } : { ...look, skin: -1, [it.part]: index, ...(it.part === "hair" ? { hc: 0 } : it.part === "outfit" ? { oc: 0 } : { ac: 0 }) });
  };
  const choose = (it: ClosetItem) => {
    setError(null);
    if (has(it)) wear(it);
    else setTrying({ it, index: firstIndex(assets, it) });
  };
  const goTab = (t: Tab) => {
    setTab(t);
    setTrying(null);
    setError(null);
  };
  const swap = async (it: ClosetItem) => {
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

  const shown = trying ? wearItem(assets, look, trying.it, trying.index) : look;
  const sel = trying?.it ?? (look.skin >= 0 ? wornIn("skin") : isItemTab(tab) && tab !== "skin" ? wornIn(tab) : null);
  return (
    <Modal open={open} onClose={onClose} wide labelledBy="wolf-closet">
      <div className={s.closet}>
        <header className={s.head}>
          <div>
            <h3 id="wolf-closet">옷장</h3>
            <Collected n={st?.owned.length ?? 0} />
          </div>
          <div className={s.headRight}>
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
            {trying && <span className={s.try}>미리 입어보는 중</span>}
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
                  onPick(DEFAULT_LOOK);
                }}
                aria-label="처음 모습으로"
                title="처음 모습으로"
              >
                <Undo2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
          <Info
            it={sel}
            colors={sel && sel.part !== "skin" ? variants(sel).map((i) => ({ i, c: parts[sel.part]![i].c })) : []}
            cur={sel ? (trying ? trying.index : look[sel.part]) : -1}
            dyed={!!sel && !trying && (sel.part === "hair" ? look.hc : sel.part === "outfit" ? look.oc : sel.part === "acc" ? look.ac : 0) > 0}
            locked={!!trying && !has(trying.it)}
            yarn={st?.yarn ?? 0}
            admin={admin}
            busy={swapping}
            error={error}
            hint={tab === "acc" ? "지금은 액세서리를 안 했어요." : tab === "skin" ? "스페셜은 머리부터 발끝까지 통째로 입는 옷이에요." : "색상·피부·눈은 마음껏 바꿔도 돼요."}
            onColor={(i) => sel && (trying ? setTrying({ it: sel, index: i }) : wear(sel, i))}
            onSwap={() => sel && void swap(sel)}
            onForce={() => sel && wear(sel, trying?.index)}
            onOff={() => onPick({ ...look, ...(look.skin >= 0 ? { skin: -1 } : { acc: -1 }) })}
          />
        </div>

        <div className={s.right}>
          <div className={s.tabs} role="tablist">
            {TABS.map((t) => {
              const list = isItemTab(t.key) ? CLOSET_ITEMS.filter((i) => i.part === t.key) : null;
              return (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? s.tabOn : ""} onClick={() => goTab(t.key)}>
                  {t.label}
                  <small>{list ? `${list.filter(has).length}/${list.length}` : "무료"}</small>
                </button>
              );
            })}
          </div>
          {tab === "color" ? (
            <ClosetColors assets={assets} look={look} onPick={onPick} />
          ) : !isItemTab(tab) ? (
            <div className={s.scroll}>
              <ul className={s.grid}>
                {parts[tab].map((_, i) => (
                  <li key={i}>
                    <button type="button" className={`${s.item} ${look[tab] === i && look.skin < 0 ? s.sel : ""}`} aria-pressed={look[tab] === i} aria-label={`${tab === "body" ? "피부" : "눈"} ${i + 1}`} onClick={() => onPick({ ...look, [tab]: i, skin: -1 })}>
                      <span className={tab === "eyes" ? s.picHead : s.pic}>
                        <Thumb assets={assets} look={{ ...look, skin: -1, [tab]: i }} focus={tab} scale={2} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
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
              {([2, 1, 0, -1] as (-1 | Tier)[]).map((t) => {
                const list = CLOSET_ITEMS.filter((i) => i.part === tab && i.tier === t).sort((a, b) => Number(has(b)) - Number(has(a)));
                if (!list.length) return null;
                return (
                  <section key={t} style={{ "--t": tierOf(t).color } as CSSProperties}>
                    <h4 className={s.sec}>
                      {tierOf(t).name}
                      <small className="num">
                        {list.filter(has).length} / {list.length}
                      </small>
                    </h4>
                    <ul className={s.grid}>
                      {list.map((it) => {
                        const mine = has(it), on = wears(it), colors = it.part === "skin" ? [] : variants(it).map((i) => parts[it.part]![i].c);
                        return (
                          <li key={it.id}>
                            <button
                              type="button"
                              className={`${s.item} ${mine ? "" : s.lock} ${sel === it ? s.sel : ""} ${trying?.it === it ? s.peek : ""}`}
                              aria-pressed={on}
                              aria-label={`${PART_NAME[it.part]} ${it.name}${mine ? (on ? " (입는 중)" : "") : ` (없음, 털실 ${TIERS[t].cost}개)`}`}
                              onClick={() => choose(it)}
                            >
                              <span className={it.part === "hair" ? s.picHead : it.part === "skin" ? s.picTall : s.pic}>
                                <Thumb assets={assets} look={wearItem(assets, look, it)} focus={it.part} scale={2} />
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
                              ) : (
                                <span className={s.cost}>
                                  <Yarn px={1} />
                                  {TIERS[t].cost}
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
  it: ClosetItem | null; colors: { i: number; c: string }[]; cur: number; dyed: boolean; locked: boolean; yarn: number; admin: boolean; busy: boolean; error: string | null; hint: string;
  onColor: (i: number) => void; onSwap: () => void; onForce: () => void; onOff: () => void;
}) {
  if (!it) return <div className={`${s.info} ${s.infoEmpty}`}>{hint}</div>;
  const t = tierOf(it.tier), cost = it.tier >= 0 ? TIERS[it.tier].cost : 0, lack = cost - yarn;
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
            <button key={c.i} type="button" className={c.i === cur && !dyed ? s.colOn : ""} style={{ background: c.c }} aria-pressed={c.i === cur && !dyed} aria-label={`색 ${k + 1}`} onClick={() => onColor(c.i)} />
          ))}
        </div>
      )}
      {locked ? (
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

// 옷장 "색상" 탭 — 머리·옷·액세서리마다 팩에 원래 있는 색(지금 모양의 색들)과 물들이기 색을 따로 고름
const COLOR_PARTS: { p: "hair" | "outfit" | "acc"; label: string; key: "hc" | "oc" | "ac" }[] = [
  { p: "hair", label: "머리", key: "hc" },
  { p: "outfit", label: "옷", key: "oc" },
  { p: "acc", label: "액세서리", key: "ac" },
];
function ClosetColors({ assets, look, onPick }: { assets: Assets; look: Look; onPick: (l: Look) => void }) {
  return (
    <div className={`${s.scroll} ${styles.colorPanel}`}>
      {look.skin >= 0 && <p className={styles.skinNote}>스페셜 외형을 입고 있어요.<br />색을 고르면 스페셜 외형은 벗어요.</p>}
      {COLOR_PARTS.map(({ p, label, key }) => {
        const items = assets.chars.parts[p];
        const cur = look[p];
        if (cur < 0)
          return (
            <section key={p} className={styles.colorBlock}>
              <h4>{label}</h4>
              <p className={styles.colorEmpty}>고른 액세서리가 없어요</p>
            </section>
          );
        const style = items[cur]?.s;
        const variants = items.map((it, i) => (it.s === style ? i : -1)).filter((i) => i >= 0);
        const dye = look[key] ?? 0;
        return (
          <section key={p} className={styles.colorBlock}>
            <h4>
              <span className={styles.colorPic}>
                <Thumb assets={assets} look={look} focus={p} scale={1} />
              </span>
              {label}
            </h4>
            {variants.length > 1 && (
              <div className={styles.colorLine}>
                <span>기본 색</span>
                <ul>
                  {variants.map((i) => {
                    const on = cur === i && dye === 0;
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          className={`${styles.colorChip} ${on ? styles.colorChipOn : ""}`}
                          style={{ background: items[i].c }}
                          aria-pressed={on}
                          aria-label={`${label} 기본 색 ${items[i].v}`}
                          onClick={() => onPick({ ...look, [p]: i, [key]: 0, skin: -1 })}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <div className={styles.colorLine}>
              <span>물들이기</span>
              <ul>
                {DYES.map((d, k) =>
                  d.rgb ? (
                    <li key={k}>
                      <button
                        type="button"
                        className={`${styles.colorChip} ${dye === k ? styles.colorChipOn : ""}`}
                        style={{ background: `rgb(${d.rgb.join(",")})` }}
                        aria-pressed={dye === k}
                        aria-label={`${label} 물들이기 ${d.name}`}
                        title={d.name}
                        onClick={() => onPick({ ...look, [key]: dye === k ? 0 : k, skin: -1 })}
                      />
                    </li>
                  ) : null,
                )}
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}
