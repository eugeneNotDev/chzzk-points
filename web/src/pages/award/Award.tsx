// 유진 어워드(베타) — 유진 계정이면 조작판, 시청자면 투표 화면, ?live=1이면 OBS용 방송 화면.
import { LoginNeeded } from "../../components/ui";
import { LoadError } from "../../components/LoadError";
import { useAuth } from "../../lib/auth";
import { usePub } from "../../lib/award";
import { Console } from "./Console";
import { Live } from "./Live";
import { Viewer } from "./Viewer";

export default function Award() {
  if (new URLSearchParams(location.search).get("live") === "1") return <Live />;
  return <Page />;
}

function Page() {
  const { isLoggedIn, isAdmin } = useAuth();
  const pub = usePub();
  if (!isLoggedIn) return <LoginNeeded>로그인하면 어워드에 투표할 수 있어요.</LoginNeeded>;
  if (pub.isError && !pub.data) return <LoadError what="어워드" onRetry={() => pub.refetch()} />;
  if (!pub.data) return <div className="skeleton" style={{ height: 480 }} />;
  return isAdmin ? <Console pub={pub.data} /> : <Viewer pub={pub.data} />;
}
