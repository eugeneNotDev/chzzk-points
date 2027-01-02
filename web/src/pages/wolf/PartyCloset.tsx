// 시참 게임(폭탄 돌리기·무궁화) 무대의 "옷장" 단추 — 늑대와 양떼와 같은 옷장을 그 화면에서 바로 엶. 갈아입으면 onLook으로 알림
import { useEffect, useState } from "react";
import { Shirt } from "lucide-react";
import type { Look } from "../../lib/wolf";
import { useCloset } from "../../lib/wolfCloset";
import { Closet, useLook } from "./Closet";
import { loadChars, type CharAssets } from "./sprites";

export function PartyCloset({ admin, className, ticketClass, onLook }: { admin: boolean; className: string; ticketClass: string; onLook: (l: Look) => void }) {
  const tickets = useCloset().data?.tickets;
  const [assets, setAssets] = useState<CharAssets | null>(null);
  const [open, setOpen] = useState(false);
  const [look, pick] = useLook(assets, admin, onLook);
  useEffect(() => {
    let on = true;
    loadChars().then((chars) => on && setAssets({ chars })).catch(() => undefined);
    return () => {
      on = false;
    };
  }, []);
  return (
    <>
      <button type="button" className={className} disabled={!assets} onClick={() => setOpen(true)}>
        <Shirt size={17} aria-hidden="true" />
        옷장
        {!!tickets && <small className={ticketClass}>무료 뽑기 {tickets}</small>}
      </button>
      {assets && <Closet assets={assets} admin={admin} open={open} look={look} onClose={() => setOpen(false)} onPick={pick} />}
    </>
  );
}
