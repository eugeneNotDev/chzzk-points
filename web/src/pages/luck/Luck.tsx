// 운세(베타) — 네루가 신청하고 카드 3장을 고르면, 유진이 방송에서 칸을 하나씩 열며 풀이.
// 유진 계정이면 풀이 화면, 시청자면 신청·고르기·쪽지, ?live=1이면 OBS용 방송 화면.
import { useEffect } from "react";
import { LoginNeeded } from "../../components/ui";
import { LoadError } from "../../components/LoadError";
import { useAuth } from "../../lib/auth";
import { useLuckPub, useLuckState, type MyState, type OwnerState } from "../../lib/luck";
import { Console } from "./Console";
import { Live } from "./Live";
import { Viewer } from "./Viewer";
import styles from "./Luck.module.css";

// 이름표·쪽지 글씨(굵은 명조). 이 화면에서만 써서 여기서 불러옴 — 한글은 쓰인 글자 조각만 받아옴
const FONT = "https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@600;900&display=swap";

export default function Luck() {
  useEffect(() => {
    if (document.querySelector(`link[href="${FONT}"]`)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = FONT;
    document.head.append(l);
  }, []);
  return new URLSearchParams(location.search).get("live") === "1" ? <Live /> : <Page />;
}

function Page() {
  const { isLoggedIn, isAdmin } = useAuth();
  const pub = useLuckPub();
  const st = useLuckState<OwnerState | MyState>(pub.data);
  if (!isLoggedIn) return <LoginNeeded>로그인하면 운세를 신청할 수 있어요.</LoginNeeded>;
  if (pub.isError || (st.isError && !st.data)) return (
    <LoadError
      what="운세"
      onRetry={async () => {
        const p = await pub.refetch();
        return p.isError ? p : st.refetch();
      }}
    />
  );
  if (!pub.data || !st.data) return <div className={`skeleton ${styles.loading}`} />;
  return <div className={styles.page}>{isAdmin ? <Console pub={pub.data} st={st.data as OwnerState} /> : <Viewer pub={pub.data} st={st.data as MyState} />}</div>;
}
