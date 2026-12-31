// 화면 넘어갈 때 부드럽게(베타) — 지금 화면은 살짝 떠오르며 사라지고, 새 화면이 아래에서 올라옴(브라우저 View Transitions).
// 위쪽 메뉴와 폰 하단 바는 제자리에 있음. 모양은 cafe.css의 "화면 전환".
// 지원 안 하는 브라우저·"동작 줄이기" 설정이면 예전처럼 바로 바뀜.
import { useLayoutEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Routes, useLocation } from "react-router-dom";
import { loadPage } from "../routes";

type VT = { finished: Promise<void>; ready: Promise<void> };
type VTDoc = Document & { startViewTransition?: (cb: () => Promise<void>) => VT };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let turn = 0;

export function SmoothRoutes({ children }: { children: ReactNode }) {
  const now = useLocation();
  const [shown, setShown] = useState(now);
  useLayoutEffect(() => {
    if (now === shown) return;
    const doc = document as VTDoc;
    const id = ++turn;
    // 같은 화면 안에서 주소의 ?뒤만 바뀌는 건(글 열기 등) 그대로
    if (now.pathname === shown.pathname || !doc.startViewTransition || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(now);
      return;
    }
    const root = document.documentElement.classList;
    const path = now.pathname.replace(/^\/(index\.html)?/, "");
    // 아직 안 받은 화면이면 받을 때까지(길어도 1.5초) 지금 화면을 두고, 다 받은 뒤에 넘어감
    void Promise.race([path ? loadPage(path) : import("./Home"), wait(1500)])
      .catch(() => undefined)
      .then(() => {
        if (id !== turn) return;
        root.remove("cf-in");
        root.add("cf-go", "cf-out");
        const t = doc.startViewTransition!(async () => {
          root.remove("cf-out");
          root.add("cf-in");
          flushSync(() => setShown(now));
          await wait(40); // 화면 코드가 붙을 틈 — 불러오는 중 표시가 찍히지 않게
        });
        t.ready.catch(() => undefined);
        // 끝나자마자 떼면 브라우저가 이전 화면을 한 번 번쩍 보여줘서, 다 걷힌 뒤에 뗌
        void t.finished
          .catch(() => undefined)
          .then(() => wait(120))
          .then(() => id === turn && root.remove("cf-go", "cf-out", "cf-in"));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  return <Routes location={shown}>{children}</Routes>;
}
