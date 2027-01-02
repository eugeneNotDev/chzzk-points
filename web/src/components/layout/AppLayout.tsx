import { SkelInline } from "../Skeleton";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { LogIn, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { ALL_NAV_ITEMS, MOBILE_TABS, NAV_GROUPS, navEnded, type NavItem } from "../../nav";
import { preloadPages } from "../../routes";
import { useHasNewNotice } from "../../lib/notices";
import { usePredictionLive, useQuizPeek } from "../../lib/quiz";
import { useBombLive } from "../../lib/bomb";
import { useMugungLive } from "../../lib/mugung";
import { useWolfLive } from "../../lib/wolf";
import { notifyRouteChange } from "../../lib/autoUpdate";
import { logout, startLogin, useAuth } from "../../lib/auth";
import { useMe } from "../../lib/queries";
import { useTheme } from "../../lib/theme";
import { BRAND_MARK_URL } from "../../lib/config";
import { AnimatedNumber } from "../AnimatedNumber";
import { Avatar } from "../Avatar";
import { NotificationBell } from "./NotificationBell";
import { useScrollHeader } from "./useScrollHeader";
import { ScrollTopButton } from "./ScrollTopButton";
import { ErrorBoundary } from "../ErrorBoundary";
import { CAFE } from "../../cafe/on";
import { CafeShell, type NavState } from "../../cafe/CafeShell";
import { MobileMenu } from "../../cafe/MobileMenu";
import styles from "./AppLayout.module.css";

// 화면(기록 항목)별 마지막 스크롤 위치 — 뒤로/앞으로 가기 때 그 자리로 돌려놓으려고 저장.
const scrollPositions = new Map<string, number>();

function currentItem(pathname: string): NavItem | undefined {
  const file = pathname.replace(/^\//, "");
  if (file === "" || file === "index.html") return ALL_NAV_ITEMS[0];
  return ALL_NAV_ITEMS.find((i) => i.path === file);
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { isAdmin } = useAuth();
  const newNotice = useHasNewNotice();
  const quizPeek = useQuizPeek().data;
  const quizLive = !!quizPeek?.active; // "진행 중" 배지는 진행 중일 때만
  const quizShown = quizLive || !!quizPeek?.recent; // 발표 직후 30분은 결과 보러 들어올 수 있게 메뉴만 남김
  const predictLive = !!usePredictionLive().data;
  const wolfLive = !!useWolfLive().data;
  const bombLive = !!useBombLive().data;
  const mugungLive = !!useMugungLive().data;
  return (
    <nav aria-label="사이트 메뉴" className={styles.nav}>
      {NAV_GROUPS.map((g, gi) => {
        const items = g.items.filter((i) => !navEnded(i) && (!i.adminOnly || isAdmin) && (!i.quiz || quizShown || isAdmin));
        if (items.length === 0) return null;
        return (
          <div key={gi} className={styles.navGroup}>
            {g.title && <div className={styles.navTitle}>{g.title}</div>}
            {items.map((item) => (
              <NavLink
                key={item.path}
                to={`/${item.path}`}
                end
                onClick={onNavigate}
                className={({ isActive }) => `${styles.navItem} ${isActive ? styles.active : ""}`}
              >
                <item.icon size={18} strokeWidth={2} aria-hidden="true" />
                <span>{item.label}</span>
                {item.path === "notice.html" && newNotice && <span className={styles.newDot} aria-label="새 공지" />}
                {((item.quiz && quizLive) || (item.path === "predict.html" && predictLive) || (item.path === "wolf.html" && wolfLive) || (item.path === "bomb.html" && bombLive) || (item.path === "mugung.html" && mugungLive)) && <span className={styles.liveTag}>진행 중</span>}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );
}

function UserBox() {
  const auth = useAuth();
  const me = useMe();
  if (!auth.isLoggedIn) {
    return (
      <button type="button" className={styles.loginBtn} onClick={startLogin}>
        <LogIn size={18} aria-hidden="true" />
        치지직으로 로그인
      </button>
    );
  }
  return (
    <div className={styles.userBox}>
      <Link to="/mypage.html" className={styles.userLink}>
        <Avatar name={auth.channelName} image={auth.profileImage} size={36} />
        <span className={styles.userText}>
          <span className={styles.userName}>
            {auth.channelName || "(이름 없음)"}
          </span>
          <span className={`${styles.userPoints} num`}>{me.data ? <><AnimatedNumber value={me.data.balance} /> P</> : <SkelInline w={70} h={12} />}</span>
        </span>
      </Link>
      <button type="button" className={styles.iconBtn} aria-label="로그아웃" title="로그아웃" onClick={logout}>
        <LogOut size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

// PC 상단바 오른쪽 — 로그인 전엔 로그인 버튼, 로그인 후엔 프로필(마이페이지로) + 로그아웃.
function TopUser() {
  const auth = useAuth();
  if (!auth.isLoggedIn) {
    return (
      <button type="button" className={`${styles.topLogin} ${styles.desktopOnly}`} onClick={startLogin}>
        <LogIn size={16} aria-hidden="true" />
        로그인
      </button>
    );
  }
  return (
    <div className={`${styles.topUser} ${styles.desktopOnly}`}>
      <Link to="/mypage.html" className={styles.topUserLink} title="마이페이지">
        <Avatar name={auth.channelName} image={auth.profileImage} size={32} />
        <span className={styles.topUserName}>
          {auth.channelName || "(이름 없음)"}
        </span>
      </Link>
      <button type="button" className={styles.iconBtn} aria-label="로그아웃" title="로그아웃" onClick={logout}>
        <LogOut size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function ThemeButton() {
  const { theme, toggle } = useTheme();
  return (
    <button type="button" className={styles.iconBtn} onClick={(e) => toggle(e)} aria-label={theme === "dark" ? "라이트 모드로 바꾸기" : "다크 모드로 바꾸기"}>
      {theme === "dark" ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  );
}

function PointsChip() {
  const { isLoggedIn } = useAuth();
  const me = useMe();
  if (!isLoggedIn) return null;
  return (
    <span className={`${styles.pointsChip} num`}>
      <span className={styles.dot} aria-hidden="true" />
      {me.data ? <AnimatedNumber value={me.data.balance} /> : <SkelInline w={44} h={12} />} P
    </span>
  );
}

// 모바일 "더보기" — 기존 사이트처럼 아이콘 바둑판(한 화면에 전부 보이게). 하단 탭에 있는 메뉴는 뺌.
function MoreSheet({ onClose }: { onClose: () => void }) {
  const { isAdmin } = useAuth();
  const newNotice = useHasNewNotice();
  const quizPeek = useQuizPeek().data;
  const quizLive = !!quizPeek?.active; // "진행 중" 배지는 진행 중일 때만
  const quizShown = quizLive || !!quizPeek?.recent; // 발표 직후 30분은 결과 보러 들어올 수 있게 메뉴만 남김
  const predictLive = !!usePredictionLive().data;
  const wolfLive = !!useWolfLive().data;
  const bombLive = !!useBombLive().data;
  const mugungLive = !!useMugungLive().data;
  const items = ALL_NAV_ITEMS.filter((i) => !MOBILE_TABS.includes(i.path) && !navEnded(i) && (!i.adminOnly || isAdmin) && (!i.quiz || quizShown || isAdmin));
  return (
    <div className={styles.sheetBackdrop} onClick={onClose}>
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label="더보기" onClick={(e) => e.stopPropagation()}>
        <div className={styles.grabber} aria-hidden="true" />
        <UserBox />
        <nav className={styles.sheetGrid} aria-label="전체 메뉴">
          {items.map((it) => (
            <NavLink key={it.path} to={`/${it.path}`} end onClick={onClose} className={({ isActive }) => `${styles.sheetItem} ${isActive ? styles.sheetItemOn : ""}`}>
              <span className={styles.sheetIcon}>
                <it.icon size={22} aria-hidden="true" />
                {it.path === "notice.html" && newNotice && <span className={styles.newDot} aria-label="새 공지" />}
                {((it.quiz && quizLive) || (it.path === "predict.html" && predictLive) || (it.path === "wolf.html" && wolfLive) || (it.path === "bomb.html" && bombLive) || (it.path === "mugung.html" && mugungLive)) && <span className={styles.newDot} aria-label="진행 중" />}
              </span>
              <span>{it.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className={styles.sheetFoot}>
          <button type="button" className={styles.sheetFootBtn} onClick={onClose}>
            <X size={17} aria-hidden="true" />
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

// 팬카페 스타일(베타) — 메뉴에 붙는 "진행 중"·새 공지 표시를 모아서 바깥 틀(CafeShell)에 넘김
function CafePage({ item, children }: { item?: NavItem; children: ReactNode }) {
  const { isAdmin } = useAuth();
  const newNotice = useHasNewNotice();
  const quiz = useQuizPeek().data;
  const predictLive = !!usePredictionLive().data;
  const wolfLive = !!useWolfLive().data;
  const bombLive = !!useBombLive().data;
  const mugungLive = !!useMugungLive().data;
  const find = (path: string) => ALL_NAV_ITEMS.find((i) => i.path === path);
  const nav: NavState = {
    hidden: (path) => {
      const i = find(path);
      return !i || navEnded(i) || (!!i.adminOnly && !isAdmin) || (!!i.quiz && !quiz?.active && !quiz?.recent && !isAdmin);
    },
    live: (path) => (path === "quiz.html" && !!quiz?.active) || (path === "predict.html" && predictLive) || (path === "wolf.html" && wolfLive) || (path === "bomb.html" && bombLive) || (path === "mugung.html" && mugungLive),
    dot: (path) => path === "notice.html" && newNotice,
  };
  return (
    <>
      <CafeShell
        path={item?.path ?? "404"}
        title={item?.label ?? ""}
        nav={nav}
        actions={
          <>
            <PointsChip />
            <NotificationBell />
            <TopUser />
          </>
        }
      >
        {children}
      </CafeShell>
      <MobileMenu path={item?.path ?? "404"} nav={nav} />
    </>
  );
}

export function AppLayout() {
  const location = useLocation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const item = currentItem(location.pathname);
  const headerRef = useScrollHeader();

  const navType = useNavigationType();

  const { isAdmin } = useAuth();
  useEffect(() => preloadPages(isAdmin), [isAdmin]);
  // 스크롤 위치는 브라우저 자동 복원 대신 직접 관리(아래) — 둘이 겹치면 엉뚱한 곳으로 튐
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  }, []);
  // 지금 화면의 스크롤 위치를 계속 기억해둠(떠나기 직전 값이 남게).
  // 키는 ref로 — 화면이 바뀌며 생기는 스크롤 이벤트(맨 위로 올림·내용이 짧아져 잘림)가 이전 화면 값을 덮어쓰지 않게,
  // 아래 화면 전환 처리(useLayoutEffect)에서 스크롤을 옮기기 전에 새 키로 바꿔둠.
  const scrollKey = useRef(location.key);
  useEffect(() => {
    const save = () => scrollPositions.set(scrollKey.current, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, []);
  // 화면이 바뀌면 맨 위로(그려지기 전에 올려서 깜빡임 없게).
  // 게시판 글 열기·페이지 넘기기처럼 주소의 ?뒤만 바뀌는 것도 포함. 더보기 창은 닫음.
  // 뒤로/앞으로 가기(POP)면 그 화면에서 보던 위치로 돌려놓음 — 내용이 늦게 그려져 아직 짧으면
  // 길어질 때까지 잠깐(최대 1초) 다시 시도하고, 그 사이 직접 스크롤하면 그만둠.
  useLayoutEffect(() => {
    scrollKey.current = location.key;
    setSheetOpen(false);
    const target = navType === "POP" ? (scrollPositions.get(location.key) ?? 0) : 0;
    window.scrollTo({ top: target });
    if (target <= 0 || Math.abs(window.scrollY - target) < 2) return;
    let raf = 0;
    const until = performance.now() + 1000;
    const stop = () => cancelAnimationFrame(raf);
    const tick = () => {
      window.scrollTo({ top: target });
      if (Math.abs(window.scrollY - target) < 2 || performance.now() > until) return cleanup();
      raf = requestAnimationFrame(tick);
    };
    const cleanup = () => {
      stop();
      window.removeEventListener("wheel", cleanup);
      window.removeEventListener("touchstart", cleanup);
      window.removeEventListener("keydown", cleanup);
    };
    window.addEventListener("wheel", cleanup, { passive: true });
    window.addEventListener("touchstart", cleanup, { passive: true });
    window.addEventListener("keydown", cleanup);
    raf = requestAnimationFrame(tick);
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);
  // 새 버전이 나와 있으면 메뉴를 옮기는 순간 새로고침
  useEffect(() => notifyRouteChange(), [location.pathname]);
  useEffect(() => {
    document.title = item && item.path !== "" ? `${item.label} · 유진 팬보드` : "유진 팬보드";
  }, [item]);

  // 폰에서 글 입력칸에 들어가면(키보드 올라옴) 하단 바를 숨기고, 나오면 다시 보이게.
  // 아이폰 사파리는 키보드가 내려간 뒤 화면 아래 고정 바가 키보드 높이(화면 중간쯤)에 남는 버그가 있어서,
  // 입력칸에서 나올 때 스크롤 위치를 한 번 다시 맞춰서(제자리 scrollTo) 화면을 다시 그리게 함.
  useEffect(() => {
    const editable = (el: Element | null) =>
      !!el &&
      (el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "range", "color", "file"].includes(el.type)) ||
        (el instanceof HTMLElement && el.isContentEditable));
    let t = 0;
    const onIn = (e: FocusEvent) => {
      if (editable(e.target as Element)) document.documentElement.classList.add("kb-open");
    };
    const onOut = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        if (editable(document.activeElement)) return;
        document.documentElement.classList.remove("kb-open");
        window.scrollTo(window.scrollX, window.scrollY);
      }, 120);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheetOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const tabbar = (
    <nav className={styles.tabbar} aria-label="하단 메뉴">
      {MOBILE_TABS.map((p) => {
        const it = ALL_NAV_ITEMS.find((i) => i.path === p)!;
        return (
          <NavLink key={p} to={`/${p}`} end className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""}`}>
            <it.icon size={22} aria-hidden="true" />
            <span>{it.label === "포인트 상점" ? "상점" : it.label === "출석체크" ? "출석" : it.label}</span>
          </NavLink>
        );
      })}
      <button type="button" className={styles.tab} onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
        <Menu size={22} aria-hidden="true" />
        <span>더보기</span>
      </button>
    </nav>
  );

  if (CAFE)
    return (
      <>
        <CafePage item={item}>
          <ErrorBoundary resetKey={location.pathname + location.search}>
            <Outlet />
          </ErrorBoundary>
        </CafePage>
        <ScrollTopButton />
      </>
    );
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <Link to="/" className={styles.brand}>
          <img src={BRAND_MARK_URL} alt="" width={34} height={34} />
          <span>유진 팬보드</span>
        </Link>
        <NavList />
      </aside>

      <div className={styles.main}>
        <header ref={headerRef} className={styles.topbar}>
          <Link to="/" className={`${styles.brand} ${styles.mobileOnly}`}>
            <img src={BRAND_MARK_URL} alt="" width={30} height={30} />
            <span>유진 팬보드</span>
          </Link>
          <h1 className={`${styles.pageTitle} ${styles.desktopOnly}`}>{item?.label ?? ""}</h1>
          <div className={styles.topActions}>
            <PointsChip />
            <NotificationBell />
            <ThemeButton />
            <TopUser />
          </div>
          <span className={styles.topProgress} data-progress aria-hidden="true" />
        </header>
        <main className={styles.content}>
          <ErrorBoundary resetKey={location.pathname + location.search}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      {tabbar}

      <ScrollTopButton />
      {sheetOpen && <MoreSheet onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
