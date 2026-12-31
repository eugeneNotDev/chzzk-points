import type { ReactNode } from "react";
import { Link } from "react-router-dom";

// 티켓 한 장 — 왼쪽은 이름·설명, 오른쪽 뜯는 쪽은 금액이나 버튼. to가 있으면 티켓 전체가 링크.
export function Ticket({ tone, title, desc, stub, sub, to, children }: { tone: "paper" | "red" | "dark" | "done"; title?: ReactNode; desc?: ReactNode; stub: ReactNode; sub?: ReactNode; to?: string; children?: ReactNode }) {
  const inner = (
    <>
      <span className="cf-tk-main">
        {children ?? (
          <>
            <b>{title}</b>
            <span>{desc}</span>
          </>
        )}
      </span>
      <span className="cf-tk-stub">
        <b className={typeof stub === "string" && /^[+\d]/.test(stub) ? "num cf-tk-pt" : "num"}>{stub}</b>
        {sub && <span>{sub}</span>}
      </span>
      {tone === "done" && <i className="cf-stamp" aria-hidden="true" />}
    </>
  );
  const cls = `cf-tk cf-tk-${tone}`;
  return to ? (
    <Link to={to} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
