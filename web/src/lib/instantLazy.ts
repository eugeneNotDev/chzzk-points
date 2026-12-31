// 이미 받아둔 화면은 기다림 없이 바로 그리는 lazy — 그냥 lazy는 받아뒀어도 처음 한 번은 "불러오는 중"을 0.3초쯤 보여줌.
import { lazy, type ComponentType } from "react";

type Mod<P> = { default: ComponentType<P> };

// eager: 만들자마자 미리 받기 시작
export function instantLazy<P = object>(load: () => Promise<Mod<P>>, eager = false) {
  let got: Mod<P> | undefined;
  const get = () => load().then((m) => (got = m));
  const now = { then: (ok: (m: Mod<P>) => void) => ok(got!) } as unknown as Promise<Mod<P>>;
  if (eager) get().catch(() => undefined);
  return { get, Page: lazy(() => (got ? now : get())) };
}
