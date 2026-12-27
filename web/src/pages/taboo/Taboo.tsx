// 금지어 저챗(베타) — 네루가 유진 몰래 금지어를 정하고, 저챗 중 그 말을 하면 다 같이 신고.
// 유진 계정이면 진행·정답 입력 화면, 시청자면 제보·투표·신고 화면, ?live=1이면 OBS용 방송 화면.
import { useCallback, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LoginNeeded } from "../../components/ui";
import { LoadError } from "../../components/LoadError";
import { useAuth } from "../../lib/auth";
import { syncClock, useDeadlineTick, useNow, usePub, useTabooState, type AdminState, type ViewerState } from "../../lib/taboo";
import { Console } from "./Console";
import { LiveBoard } from "./LiveBoard";
import { Viewer } from "./Viewer";
import styles from "./Taboo.module.css";

export default function Taboo() {
  if (new URLSearchParams(location.search).get("live") === "1") return <LiveBoard />;
  return <Page />;
}

function Page() {
  const { isLoggedIn, isAdmin } = useAuth();
  const qc = useQueryClient();
  const pub = usePub();
  const state = useTabooState<ViewerState | AdminState>(pub.data);
  useEffect(() => syncClock(state.data?.now, state.dataUpdatedAt), [state.data, state.dataUpdatedAt]);
  const now = useNow();
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["taboo"] }), [qc]);
  useDeadlineTick(pub.data, now, refresh);

  if (!isLoggedIn) return <LoginNeeded>로그인하면 금지어를 제보하고 신고할 수 있어요.</LoginNeeded>;
  if (pub.isError || (state.isError && !state.data)) return (
      <LoadError
        what="금지어 저챗"
        onRetry={async () => {
          const p = await pub.refetch();
          return p.isError ? p : state.refetch();
        }}
      />
    );
  if (!pub.data || !state.data) return <div className={`skeleton ${styles.loading}`} />;
  if (isAdmin) return "admin" in state.data ? <Console pub={pub.data} state={state.data} now={now} refresh={refresh} /> : null;
  return "admin" in state.data ? null : <Viewer pub={pub.data} state={state.data} now={now} refresh={refresh} />;
}
