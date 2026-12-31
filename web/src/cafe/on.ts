// 팬카페 스타일(2차 개편) — 2026-12-31부터 실제 사이트에도 켜짐. 켜고 끄는 곳은 vite.config.ts의 cafe 한 줄.
export const CAFE: boolean = import.meta.env.VITE_CAFE;
// 휴대폰에선 고르는 버튼이 무대보다 아래라, 판이 시작될 때 무대가 가려져 있으면 올려 보여줌
export const showStage = (el: Element | null | undefined) => {
  if (!CAFE || !el || el.getBoundingClientRect().top >= 60) return;
  // behavior: "smooth"는 판이 시작되며 화면이 다시 그려질 때 끊겨서 직접 조금씩 움직임
  const from = scrollY;
  const dist = el.getBoundingClientRect().top - 76;
  const t0 = performance.now();
  const step = (t: number) => {
    const p = Math.min(1, Math.max(0, (t - t0) / 280));
    scrollTo(0, from + dist * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
