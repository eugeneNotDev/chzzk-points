// 시청자 화면 — 방송 진행을 따라가며 투표. 득표율은 발표 뒤에만 보임.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../../lib/dialog";
import { awardCall, awardErr, clock, useMine, useSecondsLeft, type Pub } from "../../lib/award";
import s from "./Award.module.css";

export function Viewer({ pub }: { pub: Pub }) {
  const d = pub.data;
  if (!pub.is_open || pub.scene === "open")
    return (
      <section className={s.card}>
        <h2>2026 유진 어워드</h2>
        <p className={s.lead}>방송에서 후보를 보고, 여기서 투표해요.<br />투표가 열리면 이 화면이 저절로 바뀌어요.</p>
        {pub.is_open && <ul className={s.lines}>{d.cats?.map((c) => <li key={c.name}><b>{c.name}</b><span>{c.descr}</span></li>)}</ul>}
      </section>
    );
  if (pub.scene === "vote") return <VoteCard pub={pub} />;
  if (pub.scene === "fin")
    return (
      <section className={s.card}>
        <h2>2026 수상작</h2>
        <ul className={s.lines}>{d.wins?.map((w) => <li key={w.name}><b>{w.name}</b><span>{w.title}{w.nick && <small>제보 {w.nick}</small>}</span></li>)}</ul>
      </section>
    );
  if (pub.scene === "win")
    return (
      <section className={s.card}>
        <h2>{d.name}</h2>
        <p className={s.state}>발표</p>
        <div className={s.winner}><b>{d.title}</b><span>{[d.pct != null && `${d.pct}%로 1위`, d.nick && `제보 ${d.nick}`].filter(Boolean).join(" · ")}</span></div>
        {!d.pick && <ul className={s.rest}>{d.others?.map((o) => <li key={o.id}><i>{o.n}</i><b>{o.title}</b>{o.pct !== null && <em>{o.pct}%</em>}</li>)}</ul>}
      </section>
    );
  return (
    <section className={s.card}>
      <h2>{d.name}</h2>
      <p className={s.state}>{pub.scene === "clip" ? `후보 ${pub.n} / ${d.total}` : d.descr}</p>
      {pub.scene === "clip" && <div className={s.winner}><b>{d.title}</b>{d.nick && <span>제보 {d.nick}</span>}</div>}
      <p className={s.lead}>{d.pick ? "유진이 마음에 드는 상을 직접 골라요." : "후보를 다 보고 나면 투표가 열려요."}</p>
    </section>
  );
}

function VoteCard({ pub }: { pub: Pub }) {
  const qc = useQueryClient();
  const mine = useMine(pub, true);
  const left = useSecondsLeft(pub.vote_ends_at);
  const [busy, setBusy] = useState(false);
  const my = mine.data?.myVote ?? null;
  const vote = async (clipId: number) => {
    if (busy || clipId === my) return;
    setBusy(true);
    try {
      await awardCall({ action: "vote", clipId });
    } catch (e) {
      toast(awardErr(e), "error");
    } finally {
      await qc.invalidateQueries({ queryKey: ["award", "mine"] });
      setBusy(false);
    }
  };
  return (
    <section className={s.card}>
      <h2>{pub.data.name}</h2>
      <p className={s.state}>{left > 0 ? <><span className="num">{clock(left)}</span> 남음</> : "투표 마감"}</p>
      <div className={s.options}>
        {pub.data.clips?.map((c, i) => (
          <button key={c.id} type="button" aria-pressed={my === c.id} disabled={left <= 0 || busy} onClick={() => vote(c.id)}>
            <i>{i + 1}</i><b>{c.title}</b><span aria-hidden="true" />
          </button>
        ))}
      </div>
      <p className={s.lead}>{left <= 0 ? "곧 방송에서 1위를 발표해요." : my ? "투표했어요. 마감 전까지 바꿀 수 있어요." : "하나를 골라주세요. 마감 전까지 바꿀 수 있어요."}</p>
    </section>
  );
}
