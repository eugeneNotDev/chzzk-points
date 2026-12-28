// 스케줄 회의(베타) — 네루가 안건을 올리고 찬성하면, 유진이 주간 스케줄을 쓰면서 승인/거절.
// 유진 계정이면 책상 화면, 시청자면 안건 올리기, ?live=1이면 OBS용 방송 화면.
import { useEffect } from "react";
import { LoginNeeded } from "../../components/ui";
import { LoadError } from "../../components/LoadError";
import { useAuth } from "../../lib/auth";
import { useMeetDays, useMeetItems, useMeetPub } from "../../lib/meet";
import { Console } from "./Console";
import { Live } from "./Live";
import { Viewer } from "./Viewer";
import styles from "./Meet.module.css";

// 종이 글씨(굵은 명조). 이 화면에서만 써서 여기서 불러옴 — 한글은 쓰인 글자 조각만 받아옴
const FONT = "https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@700;900&display=swap";

export default function Meet() {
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
  const pub = useMeetPub();
  const { days, isError, refetch } = useMeetDays(isAdmin ? pub.data : undefined);
  const list = useMeetItems(pub.data);
  if (!isLoggedIn) return <LoginNeeded>로그인하면 하고 싶은 방송을 안건으로 올릴 수 있어요.</LoginNeeded>;
  if (pub.isError || (list.isError && !list.data) || isError) return (
    <LoadError
      what="스케줄 회의"
      onRetry={async () => {
        const p = await pub.refetch();
        if (p.isError) return p;
        if (isError) await refetch();
        return list.refetch();
      }}
    />
  );
  if (!pub.data || !list.data || (isAdmin && !days)) return <div className={`skeleton ${styles.loading}`} />;
  return isAdmin ? <Console pub={pub.data} days={days!} items={list.data.items} /> : <Viewer pub={pub.data} items={list.data.items} />;
}
