// 유진 화면 — 진행(다음 버튼 하나로 끝까지)과 후보 준비.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { Modal } from "../../components/ui";
import { LoadError } from "../../components/LoadError";
import { ApiError } from "../../lib/auth";
import { confirmDialog, copyDialog, toast } from "../../lib/dialog";
import { awardCall, awardErr, clock, MAX_CLIPS, MAX_MB, uploadClip, useCats, useSecondsLeft, youtube, type Cat, type Clip, type Pub, type Scene } from "../../lib/award";
import s from "./Award.module.css";

const LIVE_URL = `${location.origin}${import.meta.env.BASE_URL}award.html?live=1`;
const TIMES = [30, 60, 90, 120];

type Step = { scene: Scene; catId?: number; n?: number; label: string };
// 후보가 없는 상은 건너뜀
function stepsOf(cats: Cat[]): Step[] {
  return [
    { scene: "open", label: "오프닝" },
    ...cats.filter((c) => c.clips.length).flatMap((c): Step[] => [
      { scene: "intro", catId: c.id, label: `${c.name} 소개` },
      ...c.clips.map((x, i): Step => ({ scene: "clip", catId: c.id, n: i + 1, label: `${c.name} 후보 ${i + 1}: ${x.title}` })),
      ...(!c.pick && c.clips.length > 1 ? [{ scene: "vote", catId: c.id, label: `${c.name} 투표` } as Step] : []),
      { scene: "win", catId: c.id, label: `${c.name} 발표` },
    ]),
    { scene: "fin", label: "수상작 모아보기" },
  ];
}

export function Console({ pub }: { pub: Pub }) {
  const qc = useQueryClient();
  const q = useCats();
  const [busy, setBusy] = useState(false);
  const [sec, setSec] = useState(60);
  const [choose, setChoose] = useState<{ step: Step; ids: number[] } | null>(null);
  const left = useSecondsLeft(pub.vote_ends_at);

  const run = async (payload: Record<string, unknown>, onError?: (e: unknown) => boolean) => {
    if (busy) return false;
    setBusy(true);
    try {
      await awardCall(payload);
      return true;
    } catch (e) {
      if (!onError?.(e)) toast(awardErr(e), "error");
      return false;
    } finally {
      await qc.invalidateQueries({ queryKey: ["award"], predicate: (x) => x.queryKey[1] !== "clock" });
      setBusy(false);
    }
  };

  if (q.isError && !q.data) return <LoadError what="어워드" onRetry={() => q.refetch()} />;
  if (!q.data) return <div className="skeleton" style={{ height: 480 }} />;
  const cats = q.data.cats;
  const steps = stepsOf(cats);
  const at = steps.findIndex((x) => x.scene === pub.scene && (x.catId ?? null) === pub.cat_id && (x.n ?? 0) === pub.n);
  const next = steps[at + 1];
  const voting = pub.scene === "vote" && left > 0;

  const go = async (step: Step | undefined, clipId?: number) => {
    if (!step) return;
    setChoose(null);
    // 동점이거나 직접 고르는 상이면 서버가 고를 후보를 돌려줌
    await run({ action: "show", scene: step.scene, catId: step.catId, n: step.n, sec, clipId }, (e) => {
      if (!(e instanceof ApiError) || e.body.error !== "choose") return false;
      setChoose({ step, ids: e.body.ids as number[] });
      return true;
    });
  };
  const reset = async () => {
    if (await confirmDialog("투표와 수상 결과를 모두 지우고 오프닝으로 돌아갈까요? 후보와 영상은 그대로 있어요.", { okText: "처음으로", danger: true })) await run({ action: "reset" });
  };
  const empty = cats.flatMap((c) => c.clips.filter((x) => !x.src).map((x) => `${c.name} ‘${x.title}’`));
  const chooseCat = choose && cats.find((c) => c.id === choose.step.catId);

  return (
    <div className={s.console}>
      <section className={s.panel}>
        <Preview />
        <div className={s.now}>
          <small className="num">{at + 1} / {steps.length}</small>
          <b>{steps[at]?.label ?? "후보가 바뀌었어요. 아래에서 위치를 골라주세요."}</b>
        </div>
        <div className={s.move}>
          <button type="button" className="btn" disabled={busy || at < 1} onClick={() => go(steps[at - 1])}>이전</button>
          <button type="button" className="btn btn-primary" disabled={busy || !next || voting} onClick={() => go(next)}>{voting ? `투표 중 ${clock(left)}` : next ? `다음: ${next.label}` : "마지막 화면이에요"}</button>
        </div>

        {choose && chooseCat && (
          <div className={s.choose}>
            <b>{chooseCat.pick ? "수상할 상을 골라주세요" : "동점이에요. 1위를 골라주세요"}</b>
            {chooseCat.clips.filter((c) => choose.ids.includes(c.id)).map((c) => <button key={c.id} type="button" className="btn" disabled={busy} onClick={() => go(choose.step, c.id)}>{c.title}</button>)}
          </div>
        )}
        {pub.scene === "clip" && (
          <div className={s.row}>
            <button type="button" className="btn" disabled={busy} onClick={() => run({ action: "play", cmd: "play" })}>재생</button>
            <button type="button" className="btn" disabled={busy} onClick={() => run({ action: "play", cmd: "pause" })}>정지</button>
            <button type="button" className="btn" disabled={busy} onClick={() => run({ action: "play", cmd: "restart" })}>처음부터</button>
          </div>
        )}
        {pub.scene === "vote" && (
          <div className={s.row}>
            {voting ? (
              <>
                <button type="button" className="btn" disabled={busy} onClick={() => run({ action: "extend", sec: 30 })}>30초 늘리기</button>
                <button type="button" className="btn" disabled={busy} onClick={() => run({ action: "close" })}>지금 마감</button>
              </>
            ) : (
              <button type="button" className="btn" disabled={busy} onClick={async () => { if (await confirmDialog("지금까지 받은 표를 지우고 투표를 다시 열까요?", { okText: "다시 열기", danger: true })) await run({ action: "revote", sec }); }}>투표 다시 열기</button>
            )}
            <p className={s.voters}><b className="num">{pub.votes}</b>명 참여</p>
          </div>
        )}

        <div className={s.settings}>
          <label><span>투표 시간</span><select className="select" value={sec} onChange={(e) => setSec(Number(e.target.value))}>{TIMES.map((t) => <option key={t} value={t}>{t}초</option>)}</select></label>
          <label><span>바로 가기</span><select className="select" value={at} disabled={busy || voting} onChange={(e) => go(steps[Number(e.target.value)])}>{at < 0 && <option value={-1}>골라주세요</option>}{steps.map((x, i) => <option key={i} value={i}>{x.label}</option>)}</select></label>
        </div>
        <label className={s.open} data-on={pub.is_open || undefined}>
          <input type="checkbox" checked={pub.is_open} disabled={busy} onChange={(e) => run({ action: "open", on: e.target.checked })} />
          <span><b>시청자에게 열기</b><small>{pub.is_open ? "시청자가 진행 화면을 보고 투표할 수 있어요." : "꺼져 있어요. 시청자에게는 대기 화면만 보여서 리허설할 수 있어요."}</small></span>
        </label>
        <div className={s.row}>
          <button type="button" className="btn btn-ghost" onClick={() => copyDialog("OBS 브라우저 소스에 넣을 주소예요. 크기는 1920×1080으로 맞춰주세요.", LIVE_URL)}>방송 화면 주소</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={reset}>처음으로 되돌리기</button>
        </div>
      </section>

      <section className={s.ready}>
        {empty.length > 0 && <p className={s.warn}>영상이 없는 후보가 {empty.length}개 있어요. {empty.slice(0, 3).join(", ")}{empty.length > 3 && " 등"}</p>}
        {cats.map((c) => <CatBox key={c.id} cat={c} busy={busy} run={run} />)}
      </section>
    </div>
  );
}

// 지금 방송 화면(소리 없음)을 작게
function Preview() {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setK(e.contentRect.width / 1920));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);
  return <div ref={box} className={s.preview}><iframe title="방송 화면 미리보기" src={`${LIVE_URL}&mute=1`} style={{ transform: `scale(${k})` }} tabIndex={-1} /></div>;
}

type Run = (p: Record<string, unknown>) => Promise<boolean>;
function CatBox({ cat, busy, run }: { cat: Cat; busy: boolean; run: Run }) {
  const [edit, setEdit] = useState<Clip | "new" | null>(null);
  return (
    <div className={s.cat}>
      <h3>{cat.name}<small>{cat.pick ? "투표 없이 직접 골라요" : cat.descr}</small></h3>
      {cat.clips.map((c, i) => (
        <div key={c.id} className={s.clip}>
          <i>{i + 1}</i>
          <p><b>{c.title}</b><small>{c.nick ? `제보 ${c.nick}` : "제보자 없음"} · {!c.src ? <em>영상 없음</em> : youtube(c.src) ? "유튜브" : "영상 파일"}</small></p>
          <button type="button" aria-label="위로" disabled={busy || i === 0} onClick={() => run({ action: "move", id: c.id, dir: -1 })}><ArrowUp size={17} /></button>
          <button type="button" aria-label="아래로" disabled={busy || i === cat.clips.length - 1} onClick={() => run({ action: "move", id: c.id, dir: 1 })}><ArrowDown size={17} /></button>
          <button type="button" aria-label="고치기" onClick={() => setEdit(c)}><Pencil size={17} /></button>
          <button type="button" aria-label="삭제" disabled={busy} onClick={async () => { if (await confirmDialog(`‘${c.title}’ 후보를 삭제할까요? 올린 영상도 같이 지워져요.`, { danger: true })) await run({ action: "del", id: c.id }); }}><Trash2 size={17} /></button>
        </div>
      ))}
      {cat.clips.length < MAX_CLIPS && <button type="button" className={`btn btn-ghost ${s.add}`} onClick={() => setEdit("new")}>후보 추가</button>}
      {edit && <Editor cat={cat} clip={edit === "new" ? null : edit} run={run} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Editor({ cat, clip, run, onClose }: { cat: Cat; clip: Clip | null; run: Run; onClose: () => void }) {
  const [title, setTitle] = useState(clip?.title ?? "");
  const [nick, setNick] = useState(clip?.nick ?? "");
  const hadFile = !!clip?.src && !youtube(clip.src);
  const [link, setLink] = useState(hadFile ? "" : (clip?.src ?? ""));
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const badLink = !!link.trim() && !youtube(link.trim());
  const save = async () => {
    if (file && file.size > MAX_MB * 1024 * 1024) return toast(`영상은 ${MAX_MB}MB까지 올릴 수 있어요. 지금 파일은 ${Math.ceil(file.size / 1024 / 1024)}MB예요.`, "error");
    setSaving(true);
    try {
      const src = file ? await uploadClip(file) : link.trim() || (hadFile ? clip!.src : "");
      if (await run({ action: "save", id: clip?.id, catId: cat.id, title, nick, src })) onClose();
    } catch (e) {
      toast(awardErr(e), "error");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title={`${cat.name} 후보 ${clip ? "고치기" : "추가"}`}
      actions={<><button type="button" className="btn" disabled={saving} onClick={onClose}>닫기</button><button type="button" className="btn btn-primary" disabled={saving || !title.trim() || badLink} onClick={save}>{saving ? (file ? "영상 올리는 중" : "저장 중") : "저장"}</button></>}
    >
      <div className={s.form}>
        <label className="field"><span className="field-label">{cat.pick ? "상 이름" : "장면 제목"} (24자까지)</span><input className="input" maxLength={24} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span className="field-label">제보한 사람</span><input className="input" maxLength={20} value={nick} onChange={(e) => setNick(e.target.value)} /></label>
        <label className="field"><span className="field-label">영상 파일 (mp4, {MAX_MB}MB까지){hadFile && !file && " · 이미 올라가 있어요"}</span><input className="input" type="file" accept="video/mp4,video/webm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <label className="field"><span className="field-label">또는 유튜브 주소</span><input className="input" inputMode="url" placeholder="https://youtu.be/...?t=80" disabled={!!file} value={link} onChange={(e) => setLink(e.target.value)} /></label>
        <p className={s.hint}>{badLink ? "유튜브 주소만 넣을 수 있어요. 치지직 클립은 영상 파일로 올려주세요." : "영상은 나중에 넣어도 돼요. 주소 끝에 ?t=80을 붙이면 80초부터 나와요."}</p>
      </div>
    </Modal>
  );
}
