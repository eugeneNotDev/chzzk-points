// OBS 방송 화면(award.html?live=1) — 1920×1080. 오른쪽 세로줄(1408px부터)은 채팅과 버추얼 자리라 비워 둠.
// 공개 상태만 읽으므로 로그인이 필요 없음. &mute=1이면 소리를 끔(조작판 미리보기).
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { clock, fileUrl, usePub, useSecondsLeft, youtube, type Data, type Pub } from "../../lib/award";
import s from "./Live.module.css";

const MUTE = new URLSearchParams(location.search).get("mute") === "1";
// 긴 글자는 칸에 맞춰 줄임(이 글꼴의 한글 한 자가 글자 크기의 0.93배쯤)
const fit = (text: string, max: number, width: number): CSSProperties => ({ fontSize: Math.min(max, Math.floor(width / (text.length * 0.93))) });

export function Live() {
  const pub = usePub(true).data;
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const size = () => setScale(Math.min(innerWidth / 1920, innerHeight / 1080));
    size();
    root.classList.add(s.root);
    addEventListener("resize", size);
    return () => {
      root.classList.remove(s.root);
      removeEventListener("resize", size);
    };
  }, []);
  return createPortal(
    <div className={s.board} style={{ transform: `scale(${scale})` }}>
      {pub && <SceneView key={`${pub.scene}-${pub.cat_id}-${pub.n}`} pub={pub} />}
    </div>,
    document.body,
  );
}

// 방송 PC에서 애니메이션을 꺼 둬도 시청자에겐 보여야 해서 CSS가 아니라 animate()로 움직임
const IN: Record<Pub["scene"], Keyframe[]> = {
  open: [{ opacity: 0 }, { opacity: 1 }],
  intro: [{ transform: "translateX(-1500px)" }, { transform: "none" }],
  clip: [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }],
  vote: [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }],
  win: [{ opacity: 0, transform: "scale(1.12) rotate(2deg)" }, { opacity: 1, transform: "none" }],
  fin: [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }],
};

function SceneView({ pub }: { pub: Pub }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.animate(IN[pub.scene], { duration: pub.scene === "open" ? 700 : 480, easing: "cubic-bezier(.2,.9,.25,1)" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const d = pub.data;
  return (
    <div ref={ref} className={s.scene}>
      {pub.scene === "open" && <Open d={d} />}
      {pub.scene === "intro" && <Intro d={d} />}
      {pub.scene === "clip" && <ClipScene pub={pub} />}
      {pub.scene === "vote" && <Vote pub={pub} />}
      {pub.scene === "win" && <Win d={d} />}
      {pub.scene === "fin" && <Fin d={d} />}
    </div>
  );
}

function Open({ d }: { d: Data }) {
  return (
    <>
      <p className={s.year}>2026</p>
      <h1 className={`cf-bk ${s.logo}`}>유진 어워드</h1>
      <p className={s.sub}>네루가 뽑은 올해의 장면</p>
      <div className={s.minis}>{d.cats?.map((c) => <div key={c.name}><b>{c.name}</b><span>{c.descr}</span></div>)}</div>
    </>
  );
}

function Intro({ d }: { d: Data }) {
  return (
    <>
      <div className={s.band}>
        <p className={s.no}>{d.no}<small>/{d.of}</small></p>
        <div><p className={s.pre}>2026년 최고의</p><h1>{d.name}</h1></div>
      </div>
      <p className={s.strip}>{d.descr}</p>
      <p className={s.count}>후보 <b>{d.total}</b>개</p>
    </>
  );
}

function ClipScene({ pub }: { pub: Pub }) {
  const d = pub.data;
  return (
    <>
      <header className={s.head}>
        <h2 className="cf-bk">{d.name}</h2>
        <ol className={s.tabs}>{Array.from({ length: d.total ?? 0 }, (_, i) => <li key={i} data-on={i + 1 === pub.n || undefined} data-done={i + 1 < pub.n || undefined}>{i + 1}</li>)}</ol>
      </header>
      <div className={s.player}><Video src={d.src ?? ""} cmd={pub.cmd} rev={pub.cmd_rev} /></div>
      <div className={s.cap}>
        <i>{pub.n}</i>
        <div><b style={fit(d.title ?? "", 62, 1150)}>{d.title}</b>{d.nick && <span>제보 {d.nick}</span>}</div>
      </div>
    </>
  );
}

function Vote({ pub }: { pub: Pub }) {
  const left = useSecondsLeft(pub.vote_ends_at);
  const clips = pub.data.clips ?? [];
  // 2~3개면 한 줄에 하나씩, 4개는 2×2, 그 이상은 3칸씩
  const wide = clips.length < 4;
  return (
    <>
      <header className={s.head}>
        <h2 className="cf-bk">{pub.data.name} 투표</h2>
        {left > 0 && <p className={s.how}>팬보드 어워드 메뉴에서 투표</p>}
        <p className={s.votes}><b>{pub.votes}</b>명 참여</p>
        <p className={left > 0 ? s.time : s.shut}>{left > 0 ? clock(left) : "마감"}</p>
      </header>
      <div className={s.grid} data-wide={wide || undefined} style={{ gridTemplateColumns: `repeat(${wide ? 1 : clips.length === 4 ? 2 : 3}, 1fr)`, gridTemplateRows: `repeat(${wide ? clips.length : 2}, 1fr)` }}>
        {clips.map((c, i) => (
          <div key={c.id}>
            <div className={s.thumb}><Still src={c.src} /><i>{i + 1}</i></div>
            <b style={wide ? undefined : fit(c.title, 38, clips.length === 4 ? 590 : 380)}>{c.title}</b>
          </div>
        ))}
      </div>
    </>
  );
}

function Win({ d }: { d: Data }) {
  const others = d.others ?? [];
  return (
    <>
      <div className={s.paper} data-solo={!others.length || d.pick || undefined}>
        <div className={s.photo}><Still src={d.src ?? ""} play /></div>
        {d.pick ? (
          <div className={s.text}><p>네루가 이름 지은 상</p><h1 style={fit(d.title ?? "", 170, 1190)}>{d.title}</h1>{d.nick && <dl><dt>제보</dt><dd data-name>{d.nick}</dd></dl>}</div>
        ) : (
          <div className={s.text}>
            <p>2026년 최고의</p>
            <h1>{d.name}</h1>
            <div>
              <h2 style={fit(d.title ?? "", 66, (d.title ?? "").length > 13 ? 1150 : 600)}>{d.title}</h2>
              <dl>{d.pct != null && <><dt>득표</dt><dd>{d.pct}%</dd></>}{d.nick && <><dt>제보</dt><dd data-name>{d.nick}</dd></>}</dl>
            </div>
          </div>
        )}
      </div>
      {!d.pick && others.length > 0 && (
        <ol className={s.others} style={{ gridTemplateColumns: `repeat(${others.length}, 1fr)` }} data-many={others.length > 3 || undefined}>
          {others.map((o) => <li key={o.id}><i>{o.n}</i><b>{o.title}</b>{o.pct !== null && <em>{o.pct}%</em>}</li>)}
        </ol>
      )}
    </>
  );
}

function Fin({ d }: { d: Data }) {
  return (
    <>
      <header className={s.head}><h2 className="cf-bk">2026 수상작</h2></header>
      <div className={s.tickets}>
        {d.wins?.map((w) => <div key={w.name}><p><b>{w.name}</b><span>{w.title}</span></p><p><small>제보</small>{w.nick || "유진 알파"}</p></div>)}
      </div>
    </>
  );
}

const ytParams = (start: number, extra: string) => `?start=${start}&rel=0&playsinline=1&${extra}`;

// 후보 영상 — 조작판의 재생·정지·처음부터를 따라감
function Video({ src, cmd, rev }: { src: string; cmd: Pub["cmd"]; rev: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const first = useRef(rev);
  const yt = youtube(src);
  const start = yt?.start ?? 0;
  useEffect(() => {
    const v = video.current;
    if (v) {
      if (cmd === "restart") v.currentTime = 0;
      if (cmd === "pause") v.pause();
      else v.play().catch(() => undefined); // 일반 브라우저는 화면을 한 번 눌러야 소리가 나옴(OBS는 바로 됨)
      return;
    }
    if (first.current === rev) return; // 유튜브는 처음엔 autoplay로 시작
    const send = (func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "https://www.youtube.com");
    if (cmd === "restart") send("seekTo", [start, true]);
    send(cmd === "pause" ? "pauseVideo" : "playVideo");
  }, [cmd, rev, start]);
  if (yt) return <iframe ref={frame} title="후보 영상" allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" src={`https://www.youtube.com/embed/${yt.id}${ytParams(yt.start, `autoplay=1&enablejsapi=1&mute=${MUTE ? 1 : 0}`)}`} />;
  if (!src) return <p className={s.none}>영상 준비 중</p>;
  return <video ref={video} src={fileUrl(src)} muted={MUTE} playsInline preload="auto" />;
}

// 투표·발표 화면의 작은 그림. play면 소리 없이 되풀이해서 틂
function Still({ src, play = false }: { src: string; play?: boolean }) {
  const yt = youtube(src);
  if (yt) return <img src={`https://i.ytimg.com/vi/${yt.id}/hqdefault.jpg`} alt="" />;
  if (!src) return <p className={s.none}>영상 준비 중</p>;
  return <video src={`${fileUrl(src)}#t=0.5`} muted playsInline preload="auto" autoPlay={play} loop={play} />;
}
