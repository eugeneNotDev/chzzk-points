// 폰 하단 바 — 자주 쓰는 화면 넷과 "메뉴"(전체 메뉴 창). 760px부터는 위쪽 PC 메뉴를 쓰고 이 바는 숨김.
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { CalendarCheck, Gift, Home, LogIn, LogOut, Menu, Store, X } from "lucide-react";
import { ALL_NAV_ITEMS } from "../nav";
import { logout, startLogin, useAuth } from "../lib/auth";
import { useMe } from "../lib/queries";
import { nameColorVars } from "../lib/titleStyle";
import { Avatar } from "../components/Avatar";
import { CAFE_MENU } from "./menu";
import type { NavState } from "./CafeShell";

const TABS = [
  { path: "", label: "홈", Icon: Home },
  { path: "attendance.html", label: "출석", Icon: CalendarCheck },
  { path: "freebox.html", label: "무료 뽑기", Icon: Gift },
  { path: "shop.html", label: "상점", Icon: Store },
];
const ICON = { size: 23, strokeWidth: 2.1, "aria-hidden": true } as const;

function Me() {
  const auth = useAuth();
  const me = useMe();
  if (!auth.isLoggedIn)
    return (
      <button type="button" className="cf-ms-login" onClick={startLogin}>
        <LogIn size={19} aria-hidden="true" />
        치지직으로 로그인
      </button>
    );
  return (
    <div className="cf-ms-me">
      <Link to="/mypage.html">
        <Avatar name={auth.channelName} image={auth.profileImage} size={40} />
        <b style={nameColorVars(me.data?.tierTitleColor)}>{auth.channelName || "(이름 없음)"}</b>
        {me.data && <span className="num">{me.data.balance.toLocaleString()}P</span>}
      </Link>
      <button type="button" aria-label="로그아웃" onClick={logout}>
        <LogOut size={19} aria-hidden="true" />
      </button>
    </div>
  );
}

export function MobileMenu({ path, nav }: { path: string; nav: NavState }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.key]);
  // 열려 있는 동안 뒤 화면은 안 움직이게, Esc나 창을 넓히면 닫음
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const wide = window.matchMedia("(min-width: 760px)");
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      btn.current?.focus();
    };
    root.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", close);
    return () => {
      root.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", close);
    };
  }, [open]);

  const menu = CAFE_MENU.map((g) => ({ ...g, items: g.items.filter((i) => ALL_NAV_ITEMS.some((n) => n.path === i.path) && !nav.hidden(i.path)) }));
  const news = menu.some((g) => g.items.some((i) => nav.live(i.path) || nav.dot(i.path)));
  return (
    <div className={`cf-mb ${open ? "open" : ""}`}>
      {open && (
        <>
          <div className="cf-ms-back" onClick={() => setOpen(false)} />
          <div className="cf-ms" role="dialog" aria-label="전체 메뉴">
            <Me />
            <nav aria-label="전체 메뉴">
              {menu.map((g) => (
                <section key={g.title}>
                  <h2 className="cf-bk">{g.title}</h2>
                  {g.items.map((i) => (
                    <NavLink key={i.path} to={`/${i.path}`} end>
                      {i.label}
                      {nav.live(i.path) && <em>진행 중</em>}
                      {nav.dot(i.path) && <i aria-label="새 글" />}
                    </NavLink>
                  ))}
                </section>
              ))}
            </nav>
          </div>
        </>
      )}
      <nav className="cf-tabs" aria-label="하단 메뉴">
        {TABS.map(({ path: p, label, Icon }) => (
          <NavLink key={p} to={`/${p}`} end className={path === p && !open ? "on" : ""}>
            <Icon {...ICON} />
            <span>{label}</span>
          </NavLink>
        ))}
        <button ref={btn} type="button" className={open ? "on" : ""} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X {...ICON} /> : <Menu {...ICON} />}
          <span>
            {open ? "닫기" : "메뉴"}
            {!open && news && <i aria-label="새 소식" />}
          </span>
        </button>
      </nav>
    </div>
  );
}
