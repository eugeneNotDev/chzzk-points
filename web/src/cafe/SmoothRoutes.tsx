// 화면 넘어갈 때 부드럽게(베타). 모양은 cafe.css의 "화면 전환".
//   누름 → 지금 내용이 바로 스르륵 사라짐(cf-leave) → 새 화면을 안 보이게 준비(cf-hold)
//   → 내용을 받는 중이면 그동안 뼈대(cf-load) → 다 되면 내용이 올라오며 나타남(cf-enter)
// 움직임은 투명도·위치뿐이라 새 화면을 그리느라 바빠도 끊기지 않음. "동작 줄이기" 설정이면 바로 바뀜.
import { useLayoutEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Routes, useLocation } from "react-router-dom";
import { loadPage } from "../routes";

const STAGES = ["cf-leave", "cf-hold", "cf-load", "cf-enter"];
const LEAVE_MS = 150;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const fileOf = (pathname: string) => pathname.replace(/^\/(index\.html)?/, "");
const hasArt = (pathname: string) => ["", "ranking.html"].includes(fileOf(pathname));
const loading = () => !!document.querySelector(".cf-page .skeleton");

let turn = 0;

export function SmoothRoutes({ children }: { children: ReactNode }) {
  const now = useLocation();
  const [shown, setShown] = useState(now);
  useLayoutEffect(() => {
    if (now === shown) return;
    const id = ++turn;
    const root = document.documentElement.classList;
    const stage = (...on: string[]) => (root.remove(...STAGES), root.add(...on));
    // 같은 화면 안에서 주소의 ?뒤만 바뀌는 건(글 열기 등) 그대로
    if (now.pathname === shown.pathname || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      stage();
      setShown(now);
      return;
    }
    void (async () => {
      root.toggle("cf-bgswap", hasArt(now.pathname) || hasArt(shown.pathname)); // 배경 그림이 바뀌는 이동
      stage("cf-leave");
      await Promise.all([wait(LEAVE_MS), Promise.race([loadPage(fileOf(now.pathname)), wait(1500)]).catch(() => undefined)]);
      if (id !== turn) return;
      stage("cf-hold");
      flushSync(() => setShown(now));
      // 금방 되면 뼈대 없이 바로, 아니면 뼈대를 보여주다가(길어도 2.5초) 넘어감
      const start = performance.now();
      let skelAt = 0;
      await wait(30);
      while (id === turn && loading() && performance.now() - start < 2500) {
        if (!skelAt && performance.now() - start > 90) {
          skelAt = performance.now();
          stage("cf-hold", "cf-load");
        }
        await wait(30);
      }
      if (skelAt) await wait(Math.max(0, 300 - (performance.now() - skelAt))); // 뼈대가 깜빡이고 말지 않게
      if (id !== turn) return;
      stage("cf-enter");
      await wait(520);
      if (id === turn) root.remove(...STAGES, "cf-bgswap");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  return <Routes location={shown}>{children}</Routes>;
}
