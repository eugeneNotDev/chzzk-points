// 관리자 전용: 랭킹에서 비공개 유저 가리기/보이기(방송 화면용). 관리자가 아니면 아무것도 안 그림.
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "../lib/auth";
import { usePrivateMask } from "../lib/homeData";

export function RankMaskToggle({ compact = false }: { compact?: boolean }) {
  const { isAdmin } = useAuth();
  const [on, set] = usePrivateMask();
  if (!isAdmin) return null;
  return (
    <button
      type="button"
      className="btn btn-sm"
      aria-pressed={on}
      title={on ? "비공개 유저가 시청자 화면처럼 가려져 있어요 — 눌러서 이름 보이기" : "비공개 유저 이름이 보이는 중 — 눌러서 시청자 화면처럼 가리기(방송용)"}
      onClick={() => set(!on)}
    >
      {on ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
      {compact ? (on ? "가림" : "보임") : on ? "비공개 가리는 중" : "비공개 보이는 중"}
    </button>
  );
}
