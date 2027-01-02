// 새 버전 자동 새로고침 — 배포하면 열어둔 탭도 저절로 새 버전으로 바뀜.
// 빌드할 때 화면 파일들로 만든 버전 값을 index.html(meta app-version)과 version.json에 똑같이 넣어 두고(vite.config.ts appVersion),
// 열어둔 탭이 가끔 version.json을 읽어서 자기 값과 다르면:
//   1) 메뉴를 옮길 때 → 바로 새로고침(notifyRouteChange)
//   2) 가만히 보는 화면이면 → 안내를 띄우고 3초 뒤 새로고침, 탭을 가려 둔 상태면 바로
//   3) 글 쓰는 중·창이 떠 있을 때·게임이나 퀴즈처럼 끊기면 곤란한 화면 → 그 화면을 떠나거나 끝날 때까지 기다림
// 서버 함수나 게임 서버만 배포하면 화면 파일이 그대로라 버전도 그대로 → 쓸데없이 새로고침하지 않음.
import { toast } from "./dialog";
import { bombState } from "./bomb";
import { mugungState } from "./mugung";
import { wolfJustOpened, wolfState } from "./wolf";

const CHECK_MS = 2 * 60_000;
const RETRY_MS = 5 * 60_000; // 새로고침했는데도 아직 예전 화면이면(배포가 퍼지는 중) 이만큼 지나야 다시
const TOUCH_MS = 8000;
const RELOAD_KEY = "chzzk_points_update_reload";
const SCROLL_KEY = "chzzk_points_update_scroll";
// 이 화면들에선 보는 중에 새로고침하지 않음(떠날 때만). 늑대와 양떼는 대기실일 때만 함
const KEEP = /\/(quiz|life|draw|xmas|minigame|freebox|admin)\.html$/;

const mine = document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content ?? "";
let next: string | null = null; // 나와 있는 새 버전
let lastCheck = 0;
let pending = 0;
let lastTouch = 0; // 마지막으로 누르거나 친 시각

async function check() {
  if (Date.now() - lastCheck < 20_000) return;
  lastCheck = Date.now();
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${lastCheck}`, { cache: "no-store" });
    if (!res.ok) return;
    const v = ((await res.json()) as { v?: unknown }).v;
    next = typeof v === "string" && v && v !== mine ? v : null;
  } catch {
    /* 인터넷이 잠깐 끊긴 것 — 다음에 다시 봄 */
  }
}

// 새로고침하면 잃어버릴 게 있는지
function busy() {
  // 방금 뭔가 눌렀으면 처리 중일 수 있음(구매·출석 등) — 결과 안내까지 보게 잠깐 기다림
  if (Date.now() - lastTouch < TOUCH_MS) return true;
  if (KEEP.test(location.pathname)) return true;
  if (location.pathname.endsWith("/bomb.html") && bombState().phase !== "lobby") return true;
  if (location.pathname.endsWith("/mugung.html") && mugungState().phase !== "lobby") return true;
  if (location.pathname.endsWith("/wolf.html") && wolfState().phase !== "lobby") return true;
  // 닫힌 알림창은 안 보이게만 해 둔 채로 늘 남아 있어서(inert) 빼고 봄
  if (document.querySelector("dialog[open], [role=dialog]:not([inert])")) return true;
  const a = document.activeElement;
  if (a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement || (a instanceof HTMLElement && a.isContentEditable)) return true;
  return [...document.querySelectorAll<HTMLElement>("textarea, input[type=text], input:not([type]), input[type=file], [contenteditable=true]")].some((el) =>
    el instanceof HTMLInputElement && el.type === "file"
      ? !!el.files?.length
      : el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? el.value.trim() !== ""
        : !!el.textContent?.trim() || !!el.querySelector("img"),
  );
}

function reload(keepScroll: boolean) {
  if (!next) return false;
  try {
    // 같은 버전으로 방금 새로고침했으면 잠깐 쉼 — 무한 새로고침 방지. 저장이 막힌 브라우저에선 아예 안 함
    const [v, at] = (sessionStorage.getItem(RELOAD_KEY) ?? "").split("|");
    if (v === next && Date.now() - Number(at) < RETRY_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, `${next}|${Date.now()}`);
    if (keepScroll) sessionStorage.setItem(SCROLL_KEY, `${location.pathname}${location.search}|${Math.round(window.scrollY)}`);
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

function apply() {
  if (!next || pending || busy()) return;
  if (document.hidden) {
    reload(true);
    return;
  }
  try {
    const [v, at] = (sessionStorage.getItem(RELOAD_KEY) ?? "").split("|");
    if (v === next && Date.now() - Number(at) < RETRY_MS) return;
  } catch {
    return;
  }
  toast("새 버전이 나와서 곧 새로고침할게요", "info");
  pending = window.setTimeout(() => {
    pending = 0;
    if (!busy()) reload(true); // 그 사이 글을 쓰기 시작했으면 다음 기회에
  }, 3000);
}

// 메뉴를 옮겼을 때(AppLayout) — 어차피 화면이 바뀌는 순간이라 여기서 바꾸는 게 제일 자연스러움
export function notifyRouteChange() {
  if (next) reload(false);
  else if (wolfJustOpened()) window.location.reload();
}

// 새로고침 전에 보던 위치로 — 내용이 늦게 그려지니 길어질 때까지 잠깐(최대 3초) 기다림. 직접 움직이면 그만둠
function restoreScroll() {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(SCROLL_KEY);
    sessionStorage.removeItem(SCROLL_KEY);
  } catch {
    return;
  }
  const cut = saved?.lastIndexOf("|") ?? -1;
  if (!saved || saved.slice(0, cut) !== `${location.pathname}${location.search}`) return;
  const y = Number(saved.slice(cut + 1));
  if (!(y > 0)) return;
  const until = performance.now() + 3000;
  const stop = new AbortController();
  for (const ev of ["wheel", "touchstart", "keydown"]) window.addEventListener(ev, () => stop.abort(), { passive: true, signal: stop.signal });
  const tick = () => {
    if (stop.signal.aborted) return;
    window.scrollTo({ top: y });
    if (Math.abs(window.scrollY - y) < 2 || performance.now() > until) return stop.abort();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function setupAutoUpdate() {
  if (!mine) return; // 개발 서버
  restoreScroll();
  for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, () => (lastTouch = Date.now()), { capture: true, passive: true });
  const run = () => void check().then(apply);
  window.setInterval(run, CHECK_MS);
  // 새 버전이 나와 있는데 바빠서 못 바꾼 경우 — 끝났는지 자주 봄(인터넷은 안 씀)
  window.setInterval(apply, 5000);
  // 다른 탭·앱에 갔다가 돌아오면 바로 확인
  document.addEventListener("visibilitychange", () => (document.hidden ? apply() : run()));
}
