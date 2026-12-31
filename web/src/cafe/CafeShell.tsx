// 팬카페 스타일 바깥 틀(베타) — 위쪽 메뉴, 화면 제목, 맨 아래 그림.
// 스크롤·알림·폰 하단 바 같은 동작은 AppLayout이 그대로 맡고, 여기는 모양만.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { ALL_NAV_ITEMS } from "../nav";
import { CAFE_MENU, SOCIAL } from "./menu";

export type NavState = { hidden: (path: string) => boolean; live: (path: string) => boolean; dot: (path: string) => boolean };

export function CafeShell({ path, title, nav, actions, children }: { path: string; title: string; nav: NavState; actions: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => !bar.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const menu = CAFE_MENU.map((g) => ({ ...g, items: g.items.filter((i) => ALL_NAV_ITEMS.some((n) => n.path === i.path) && !nav.hidden(i.path)) }));
  // 홈과 랭킹은 팬카페 첫 화면 그림을 크게 쓰고 제목도 화면 안에서 따로 그림
  const art = path === "" || path === "ranking.html";
  const socials = SOCIAL.filter((s) => s.url);

  return (
    <div className={`cf ${art ? "cf-art" : ""}`} data-page={path.replace(".html", "") || "home"}>
      <header ref={bar} className={`cf-bar ${open ? "cf-bar-open" : ""}`} onMouseLeave={() => setOpen(false)}>
        <Link to="/" className="cf-logo" aria-label="유진 팬보드 홈" />
        <nav className="cf-nav" aria-label="사이트 메뉴">
          {menu.map((g) => (
            <button
              key={g.title}
              type="button"
              className={g.items.some((i) => i.path === path) ? "on" : ""}
              aria-expanded={open}
              aria-controls="cf-mega"
              onMouseEnter={() => setOpen(true)}
              onClick={() => setOpen(true)}
            >
              {g.title}
              {g.items.some((i) => nav.live(i.path) || nav.dot(i.path)) && <i aria-hidden="true" />}
            </button>
          ))}
        </nav>
        <div className="cf-actions">{actions}</div>
        <div id="cf-mega" className="cf-mega" inert={!open}>
          {menu.map((g) => (
            <div key={g.title}>
              <b>{g.title}</b>
              {g.items.map((i) => (
                <NavLink key={i.path} to={`/${i.path}`} end onClick={() => setOpen(false)}>
                  <span>
                    {i.label}
                    {nav.live(i.path) && <em>진행 중</em>}
                    {nav.dot(i.path) && <i aria-label="새 글" />}
                  </span>
                  <small>{i.desc}</small>
                </NavLink>
              ))}
            </div>
          ))}
        </div>
      </header>
      {!art && title && (
        <div className="cf-title">
          <h1>
            <span className="cf-bk">{title}</span>
          </h1>
        </div>
      )}
      <main className="cf-main">
        {/* 다음 화면 내용을 받는 동안 보이는 뼈대(SmoothRoutes) */}
        <div className="cf-wait" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <i key={i} />
          ))}
        </div>
        <div className="cf-page">{children}</div>
      </main>
      <footer className="cf-foot">
        <div>
          {socials.map((s) => (
            <a key={s.label} href={s.url} target="_blank" rel="noopener" aria-label={s.label} style={{ backgroundPosition: `${(s.at * 100) / 3}% 0` }} />
          ))}
        </div>
      </footer>
    </div>
  );
}
