// 방송 화면(OBS)에서 편지를 여는 연출 — 관리자가 팬보드 "편지 열기"에서 누르는 대로 따라감.
// 순서: 트리가 오른쪽으로 비켜남 → 그 편지의 별이 날아옴 → 봉인된 편지(보낸 사람만) → 펼치기 → 글이 위에서부터 드러남 → 사진 크게 보기.
// 움직임은 element.animate로 함 — OBS도 윈도우 "애니메이션 효과"가 꺼져 있으면 CSS 애니메이션이 멈추는데, 이건 영향을 안 받음.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { STAR_COLORS, dayText, letterPages, LIVE_FONT, type LivePage, type LiveShow } from "../../lib/xmas";
import styles from "./LiveLetter.module.css";

const OUT = "cubic-bezier(.16,1,.3,1)";
const SIZES = [0, 2, 4, 6, 8, 10, 12, 14].map((x) => LIVE_FONT - x); // 늘 첫 크기이고, 이모지 등으로 줄 수가 어긋나 넘칠 때만 줄임
const MAX_H = 870; // 편지지 최대 높이
const PAD = 36, SIDE = 56; // 편지지 안쪽 여백(위아래·양옆)
const PAPER_W = 1020;
const EDGE = 26; // 금박 테두리 안쪽까지의 폭

// ready: 유진의 편지는 꼭대기 별이 켜진 뒤에 별이 날아옴
export function LiveLetter({ show, ready = true }: { show: LiveShow; ready?: boolean }) {
  const c = STAR_COLORS[show.color] ?? STAR_COLORS[0];
  const [landed, setLanded] = useState(-1); // 별이 도착한 편지 번호
  const flyRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLSpanElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  const arrived = landed === show.id;
  const pages = letterPages({ body: show.body, photos: show.imageUrls.length, owner: show.owner });
  const page = Math.min(show.page ?? 0, pages.length - 1);

  // 별이 트리에서 이름 옆으로 날아옴
  useEffect(() => {
    if (!ready) return;
    let stop = false;
    let anim: Animation | undefined;
    const wait = show.owner ? 3000 : first.current ? 1220 : 120; // 처음엔 트리가 비켜나는 걸 기다림
    first.current = false;
    const t = setTimeout(() => {
      const star = document.querySelector(`[data-star="${show.id}"]`)?.getBoundingClientRect();
      const to = iconRef.current?.getBoundingClientRect();
      const fly = flyRef.current;
      if (!star || !to || !fly) return setLanded(show.id);
      const z = window.innerHeight / 1080; // 이 안은 화면 높이에 맞춰 통째로 확대돼 있어서 좌표를 되돌림
      const x0 = (star.left + star.width / 2) / z, y0 = (star.top + star.height / 2) / z;
      const x1 = (to.left + to.width / 2) / z, y1 = (to.top + to.height / 2) / z;
      const steps = 24;
      const frames: Keyframe[] = [];
      for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
        const lift = Math.sin(Math.PI * e) * -150; // 위로 둥글게
        frames.push({ transform: `translate(${x0 + (x1 - x0) * e}px, ${y0 + (y1 - y0) * e + lift}px) scale(${1 + Math.sin(Math.PI * k) * 0.9})`, opacity: k < 0.04 ? 0 : 1 });
      }
      anim = fly.animate(frames, { duration: show.owner ? 1500 : 950, fill: "forwards" });
      anim.onfinish = () => {
        if (stop) return;
        setLanded(show.id);
        fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" });
      };
    }, wait);
    return () => {
      stop = true;
      clearTimeout(t);
      anim?.cancel();
    };
  }, [show.id, ready, show.owner]);

  useEffect(() => {
    if (!arrived) return;
    headRef.current?.animate([{ opacity: 0, transform: "translateX(-14px)" }, { opacity: 1, transform: "none" }], { duration: show.owner ? 1300 : 700, easing: OUT });
  }, [arrived, show.owner]);

  return (
    <div className={`${styles.wrap} ${show.owner ? styles.owner : ""}`} style={{ "--tint": c[1], "--halo": c[2], "--glow": c[4] } as CSSProperties}>
      <section key={show.id} className={styles.letter}>
        <header ref={headRef} className={styles.head} style={{ opacity: arrived ? 1 : 0 }}>
          <span ref={iconRef} className={styles.star} aria-hidden="true">
            <i />
            <i />
            <b />
          </span>
          <div>
            <h2>
              {show.owner ? "유진이 네루들에게" : show.nick}
              {!show.owner && <small> 님의 편지</small>}
            </h2>
            <p>
              {show.owner ? <span>네루들의 편지 {show.total}통에 보내는 답장</span> : <span className="num">{show.total}통 중 {show.n}번째</span>}
              {!show.owner && <span>{dayText(show.at)}에 걸었어요</span>}
            </p>
          </div>
        </header>
        <Paper show={show} content={pages[page]} arrived={arrived} page={page} pages={pages.length} />
      </section>
      <div ref={flyRef} className={styles.fly} aria-hidden="true">
        <span />
      </div>
    </div>
  );
}

// 편지지 — 봉인 중엔 빛나는 선 한 줄. 펼치면 그 선에서 위아래로 커지며 열림(글은 처음부터 적혀 있음).
// 글과 사진은 봉인 중에 미리 받아 크기까지 맞춰 두므로, 펼칠 때 기다리거나 늘어나지 않음
function Paper({ show, content, arrived, page, pages }: { show: LiveShow; content: LivePage; arrived: boolean; page: number; pages: number }) {
  const old = useRef<HTMLElement | null>(null); // 앞 장(다음 장으로 바뀔 때 스르륵 사라지게 복사해 둔 것)
  const box = useRef<HTMLDivElement>(null);
  const seam = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLParagraphElement>(null);
  const zoomEl = useRef<HTMLDivElement>(null);
  const open = arrived && show.open;
  const foot = show.owner || pages > 1;
  const room = MAX_H - PAD * 2 - (foot ? 92 : 0);
  // 사진 장은 네 변의 여백이 같고, 장 번호는 아래 여백 안에 들어감(사진이 위로 쏠리지 않게)
  const edge = foot ? 66 : 52;
  const ratios = useRatios(show.imageUrls);
  const zoom = open && show.photo !== null ? (show.imageUrls[show.photo] ?? null) : null;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useLayoutEffect(() => {
    const el = text.current;
    if (!el) return;
    const fit = () => {
      for (const x of SIZES) {
        el.style.fontSize = `${x}px`;
        if (el.scrollHeight <= room) break;
      }
    };
    fit();
    const ro = new ResizeObserver(fit); // 글꼴이 늦게 오면 다시 확인
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [content.text, room]);

  // 선이 그어짐
  useEffect(() => {
    if (arrived) seam.current?.animate([{ clipPath: "inset(-60px 100% -60px 0)" }, { clipPath: "inset(-60px -60px -60px 0)" }], { duration: 750, easing: OUT });
  }, [arrived]);

  // 편지지 높이를 바꿈. 처음 펼칠 때는 이름이 위로 미끄러지게(장을 넘길 때는 높이가 변하면서 저절로 따라감)
  const resize = (h: number, first: boolean) => {
    const b = box.current!;
    const head = b.previousElementSibling as HTMLElement | null;
    const y0 = head?.offsetTop ?? 0;
    b.style.height = `${h}px`;
    b.style.backgroundSize = `100% ${h}px`;
    if (first) head?.animate([{ transform: `translateY(${y0 - head.offsetTop}px)` }, { transform: "none" }], SPREAD);
  };

  useLayoutEffect(() => {
    const b = box.current, i = inner.current;
    if (!open || !b || !i) return;
    const top0 = b.offsetTop, h0 = b.offsetHeight;
    const h = Math.min(MAX_H, i.offsetHeight);
    resize(h, !old.current);
    const undo = old.current ? swap(b, i, old.current, h0, h) : spread(b, i, top0 - b.offsetTop, h);
    // 사진이 늦게 오면 그만큼만 따라 늘어남
    const ro = new ResizeObserver(() => {
      if (!zoomRef.current) b.style.height = `${Math.min(MAX_H, i.offsetHeight)}px`;
    });
    ro.observe(i);
    return () => {
      ro.disconnect();
      undo();
    };
  }, [open, page, content.text]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (open) old.current = inner.current!.cloneNode(true) as HTMLElement;
  });

  // 사진 크게 — 편지지가 사진 비율에 맞춰 늘어나고, 금박 테두리 안을 사진이 꽉 채움
  const zoomed = useRef(false);
  useLayoutEffect(() => {
    const b = box.current, i = inner.current;
    if (!b || !i || (!zoom && !zoomed.current)) return;
    const h0 = b.offsetHeight;
    const h = zoom ? Math.min(MAX_H, Math.round((PAPER_W - EDGE * 2) / (ratios[show.photo ?? 0] ?? 1.4)) + EDGE * 2) : Math.min(MAX_H, i.offsetHeight);
    resize(h, false);
    const all = [b.animate([{ height: `${h0}px` }, { height: `${h}px` }], SWAP)];
    if (zoom) {
      zoomEl.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 550, easing: "ease" });
      if (!zoomed.current) i.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: "forwards" });
    } else i.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: 150, fill: "both" });
    zoomed.current = !!zoom;
    const z = zoomEl.current?.cloneNode(true) as HTMLElement | undefined;
    return () => {
      all.forEach((a) => a.cancel());
      // 닫히거나 다른 사진으로 바뀔 때 앞 사진이 스르륵 사라짐
      if (!z || !b.isConnected) return;
      b.append(z);
      z.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: "forwards" }).onfinish = () => z.remove();
    };
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={box} className={`${styles.paper} ${open ? styles.open : ""}`} style={{ opacity: arrived ? 1 : 0 }}>
      <span ref={seam} className={styles.seam} aria-hidden="true" />
      <div ref={inner} className={styles.inner} style={{ padding: content.photos ? edge : `${PAD}px ${SIDE}px`, minHeight: 190 }}>
        {content.text && (
          <p ref={text} className={styles.text} style={{ maxHeight: room }}>
            <span>{content.text}</span>
          </p>
        )}
        {content.photos && <Photos urls={show.imageUrls} ratios={ratios} width={PAPER_W - edge * 2} room={MAX_H - edge * 2} />}
        {foot && (
          <div className={`${styles.foot} ${content.photos ? styles.low : ""}`}>
            {pages > 1 ? (
              <span className="num">
                {page + 1} / {pages}
              </span>
            ) : (
              <span>2026년 12월 25일</span>
            )}
            {show.owner && page === pages - 1 && <b>유진 알파가</b>}
          </div>
        )}
      </div>
      {zoom && (
        <div ref={zoomEl} key={zoom} className={styles.zoom} style={{ inset: EDGE }}>
          <img src={zoom} alt="" aria-hidden="true" />
          <img src={zoom} alt="" />
        </div>
      )}
    </div>
  );
}

// 사진 비율(가로/세로) — 봉인 중에 미리 받아서 재 둠
function useRatios(urls: string[]) {
  const key = urls.join("\n");
  const [r, setR] = useState<Record<string, number>>({});
  useEffect(() => {
    urls.forEach((u) => {
      const im = new Image();
      im.onload = () => setR((x) => ({ ...x, [u]: im.naturalWidth / Math.max(1, im.naturalHeight) }));
      im.src = u;
    });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return urls.map((u) => r[u] ?? 1.4);
}

// 사진 장 — 자르지 않고, 사진 끝이 서로 맞게 배치함. 여러 장이면 가장 크게 보이는 배치를 고름
type Rect = { x: number; y: number; w: number; h: number };
const GAP = 16;
function rowsOf(r: number[], plan: number[], W: number, H: number): Rect[] {
  // 폭 w일 때 전체 높이 = Σ (w - 줄 안 틈) / 비율 합 + 줄 사이 틈 → 높이를 넘으면 w를 줄임
  let k = 0;
  const rows = plan.map((n) => r.slice(k, (k += n)));
  const inv = rows.map((x) => 1 / x.reduce((p, q) => p + q, 0));
  const fixed = GAP * (rows.length - 1) - rows.reduce((t, x, i) => t + GAP * (x.length - 1) * inv[i], 0);
  const w = Math.min(W, (H - fixed) / inv.reduce((p, q) => p + q, 0));
  const out: Rect[] = [];
  let y = 0;
  rows.forEach((x, i) => {
    const h = (w - GAP * (x.length - 1)) * inv[i];
    let left = 0;
    x.forEach((q) => {
      out.push({ x: left, y, w: h * q, h });
      left += h * q + GAP;
    });
    y += h + GAP;
  });
  return out;
}
// 왼쪽에 한 장 크게, 오른쪽에 두 장을 위아래로
function sideOf([a, b, c]: number[], W: number, H: number): Rect[] {
  const v = 1 / (1 / b + 1 / c);
  const h = Math.min(H, (W - GAP + GAP * v) / (a + v));
  const w = (h - GAP) * v, x = a * h + GAP;
  return [{ x: 0, y: 0, w: a * h, h }, { x, y: 0, w, h: w / b }, { x, y: w / b + GAP, w, h: w / c }];
}
function Photos({ urls, ratios, width, room }: { urls: string[]; ratios: number[]; width: number; room: number }) {
  const plans = urls.length === 1 ? [[1]] : urls.length === 2 ? [[2], [1, 1]] : [[3], [1, 2], [2, 1], [1, 1, 1]];
  const all = plans.map((p) => rowsOf(ratios, p, width, room));
  if (urls.length === 3) all.push(sideOf(ratios, width, room));
  // 전체 넓이가 비슷하면 가장 작은 사진이 덜 작은 쪽
  const score = (x: Rect[]) => x.reduce((t, q) => t + q.w * q.h, 0) + Math.min(...x.map((q) => q.w * q.h));
  const best = all.reduce((p, q) => (score(q) > score(p) ? q : p));
  return (
    <div className={styles.photos} style={{ width: Math.max(...best.map((q) => q.x + q.w)), height: Math.max(...best.map((q) => q.y + q.h)) }}>
      {best.map((q, i) => (
        <figure key={urls[i]} style={{ left: q.x, top: q.y, width: q.w, height: q.h }}>
          <img src={urls[i]} alt="" />
        </figure>
      ))}
    </div>
  );
}

// 가운데 선에서 위아래로 스윽 커지며 열림 — 편지지가 테두리째 커지고, 글은 제자리에서 드러남.
// at: 봉인 중에 선이 있던 자리(편지지 맨 위에서부터 px). 줄어든 만큼 여백을 넣어 전체 자리는 그대로라 이름과 겹치지 않음
const SPREAD = { duration: 1200, easing: "cubic-bezier(.45,0,.15,1)" };
const SWAP = { duration: 900, easing: "cubic-bezier(.4,0,.2,1)" };
function spread(box: HTMLElement, inner: HTMLElement, at: number, h: number) {
  const top = Math.max(0, Math.min(h - 4, at));
  const all = [
    box.animate([{ height: "4px", marginTop: `${top}px`, marginBottom: `${h - 4 - top}px`, backgroundPosition: `0 ${-top}px` }, { height: `${h}px`, marginTop: "0px", marginBottom: "0px", backgroundPosition: "0 0px" }], SPREAD),
    // 커지는 동안 글이 금박 테두리(가장자리에서 24px) 밖으로 나오지 않게
    inner.animate([{ top: `${-top}px`, clipPath: `inset(${top + 24}px 0 ${h - 4 - top + 24}px 0)` }, { top: "0px", clipPath: "inset(24px 0 24px 0)" }], SPREAD),
  ];
  return () => all.forEach((a) => a.cancel());
}

// 다음 장 — 편지지는 그대로, 글만 스르륵 바뀜. 글 양이 다르면 편지지 높이도 부드럽게 맞춰짐
function swap(box: HTMLElement, inner: HTMLElement, prev: HTMLElement, from: number, to: number) {
  prev.style.zIndex = "1";
  box.append(prev);
  const fade = { duration: 450, easing: "ease", fill: "both" as const };
  const all = [
    prev.animate([{ opacity: 1 }, { opacity: 0 }], fade),
    inner.animate([{ opacity: 0 }, { opacity: 1 }], { ...fade, duration: 700, delay: 380 }),
    box.animate([{ height: `${from}px` }, { height: `${to}px` }], SWAP),
  ];
  all[0].onfinish = () => prev.remove();
  return () => {
    all.forEach((a) => a.cancel());
    prev.remove();
  };
}
