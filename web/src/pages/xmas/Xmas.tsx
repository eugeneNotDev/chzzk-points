// 크리스마스 편지 트리 — 네루가 유진에게 편지(글·사진)를 별로 띄움. 한 사람당 한 통, 처음 걸면 1,225P.
// 편지 내용은 쓴 사람과 관리자만 볼 수 있고, 유진의 편지는 유진이 팬보드에 열었을 때만 꼭대기 별이 켜지면서 모두에게 열림.
// 12월 25일 저녁 7시에 편지 받기가 끝남(서버 xmas-letters 함수가 마감·보상을 정함).
import { Navigate } from "react-router-dom";
import { XMAS_END } from "../../nav";
import "@fontsource/gaegu/400.css";
import "@fontsource/gaegu/700.css";
import "@fontsource/noto-serif-kr/700.css";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, ImagePlus, Lock, Mail, Trash2, X } from "lucide-react";
import { Modal } from "../../components/ui";
import { Lightbox } from "../../components/Lightbox";
import { LoadError } from "../../components/LoadError";
import { startLogin, useAuth } from "../../lib/auth";
import { confirmDialog, toast } from "../../lib/dialog";
import { fmt } from "../../lib/format";
import { shrinkImage } from "../../lib/board";
import { supabase } from "../../lib/supabase";
import {
  MAX_LETTER,
  MAX_LETTER_IMAGES,
  STAR_COLORS,
  TWINKLES,
  dayText,
  fetchLiveShow,
  leftText,
  letterPages,
  splitPages,
  useTree,
  xmasCall,
  xmasErrText,
  type AdminLetter,
  type Star,
  type TreeState,
} from "../../lib/xmas";
import { APEX, H, W, meteors, pctX, pctY, skyDots, snowFlakes, starLook, starSlots, treeDust } from "./scene";
import { LiveLetter } from "./LiveLetter";
import liveStyles from "./LiveLetter.module.css";
import { OwnerLight } from "./OwnerLight";
import styles from "./Xmas.module.css";
import "./xmas-anim.css";

const BUCKET = "xmas-letters";
const STAGES = [
  { goal: 10, name: "첫눈이 내려요", short: "첫눈" },
  { goal: 20, name: "유성우가 쏟아져요", short: "유성우" },
  { goal: 30, name: "트리가 완성돼요", short: "트리 완성" },
];

function useNow(serverNow?: string) {
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (serverNow) offset.current = new Date(serverNow).getTime() - Date.now();
  }, [serverNow]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now + offset.current;
}

export default function Xmas() {
  // OBS 브라우저 소스용 방송 화면 — xmas.html?live=1 (트리 정보는 원래 공개라 로그인 없이도 뜸)
  if (new URLSearchParams(location.search).get("live") === "1") return <LiveView />;
  return <XmasGate />;
}

// 이벤트가 끝나면 시청자는 홈으로 보내고, 관리자만 주소로 들어와 편지를 다시 볼 수 있음
function XmasGate() {
  const { isAdmin } = useAuth();
  if (Date.now() >= XMAS_END && !isAdmin) return <Navigate to="/" replace />;
  return <XmasPage />;
}

function XmasPage() {
  const { isLoggedIn, isAdmin } = useAuth();
  const q = useTree();
  const [picked, setPicked] = useState<number | null>(null);
  const [writeOpen, setWriteOpen] = useState(false);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const [ownerEditOpen, setOwnerEditOpen] = useState(false);
  const [ownerLiveOpen, setOwnerLiveOpen] = useState(false);
  const now = useNow(q.data?.serverNow);

  if (q.isError && !q.data) return <div className="page"><LoadError what="편지 트리" onRetry={() => q.refetch()} /></div>;
  const s = q.data;
  const stars = s?.stars ?? [];
  const mineStar = stars.find((x) => x.mine);
  const sel = stars.find((x) => x.id === picked) ?? mineStar ?? stars[stars.length - 1] ?? null;
  const count = s?.count ?? 0;
  const next = STAGES.find((g) => count < g.goal);
  const left = s ? new Date(s.deadline).getTime() - now : 0;
  const closed = !!s && (s.closed || left <= 0);

  const cta = () => {
    if (!isLoggedIn) return startLogin();
    setWriteOpen(true);
  };

  return (
    <div className={`page ${styles.page}`}>
      <div className={styles.layout}>
        <Tree state={s} selectedId={sel?.id ?? null} onSelect={setPicked} onOpenOwner={() => setOwnerOpen(true)} />

        <div className={styles.side}>
          <section className={styles.card}>
            <h2 className={styles.title}>네루들의 편지 트리</h2>
            <p className={styles.lead}>
              유진에게 하고 싶은 말이나 사진을 별로 띄워주세요. 편지는 봉인돼서 나와 유진만 볼 수 있고, 25일 방송에서 하나씩 열어볼게요.
            </p>
            <div className={styles.countdown}>
              <span>{closed ? "편지 받기가 끝났어요" : "편지 마감까지"}</span>
              {!closed && <b className="num">{s ? leftText(left) : "-"}</b>}
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.rowBetween}>
              <span className={styles.cardTitle}>트리 꾸미기</span>
              <span className={styles.muted}>{s?.ownerOpen ? "유진의 편지가 열렸어요. 꼭대기 별을 눌러보세요" : next ? `${next.goal - count}통 더 모이면 ${next.short}` : "트리 완성!"}</span>
            </div>
            <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.min(count, 30)} aria-label="편지 개수">
              <div style={{ width: `${(Math.min(count, 30) / 30) * 100}%` }} />
            </div>
            <ul className={styles.stages}>
              {STAGES.map((g) => {
                const done = count >= g.goal;
                return (
                  <li key={g.goal} className={done ? styles.stageDone : undefined}>
                    <span className="num">{g.goal}통</span>
                    <span>{g.name}</span>
                    {done && <Check size={18} aria-label="달성" />}
                  </li>
                );
              })}
            </ul>
          </section>

          <SelectedCard star={sel} onOpenMine={() => setWriteOpen(true)} />

          <div className={styles.ctaBox}>
            <button type="button" className={`btn btn-primary btn-lg btn-block ${styles.cta}`} onClick={cta} disabled={!s || (closed && !s.mine)}>
              {!isLoggedIn ? "로그인하고 편지 걸기" : s?.mine ? (closed ? "내 편지 보기" : "내 편지 보기·고치기") : closed ? "편지 받기가 끝났어요" : "트리에 편지 걸기"}
            </button>
            <p className={styles.note}>
              한 사람당 한 통이고, 25일 저녁 7시까지 고칠 수 있어요.
              <br />
              처음 걸면 {fmt(s?.reward ?? 1225)}P를 드려요.
            </p>
          </div>
        </div>
      </div>

      {isAdmin && s && (
        <section className={`${styles.card} ${styles.adminBar}`}>
          <span className={styles.adminTag}>관리자</span>
          <span className={styles.muted}>편지 {count}통</span>
          <button type="button" className="btn btn-sm" onClick={() => setReaderOpen(true)} disabled={!count}>
            편지 열기
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setOwnerEditOpen(true)}>
            유진의 편지 쓰기
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setOwnerLiveOpen(true)}>
            유진의 편지 공개
          </button>
          <CopyLiveUrl />
        </section>
      )}

      {s && writeOpen && <WriteModal state={s} closed={closed} onClose={() => setWriteOpen(false)} />}
      {ownerOpen && <OwnerLetterDialog count={count} onClose={() => setOwnerOpen(false)} />}
      {readerOpen && <AdminReader onClose={() => setReaderOpen(false)} />}
      {ownerLiveOpen && <OwnerReader onClose={() => setOwnerLiveOpen(false)} />}
      {ownerEditOpen && <OwnerEditor onClose={() => setOwnerEditOpen(false)} />}
    </div>
  );
}

// 트리의 눈·별똥별·반짝임은 이벤트 연출이라 운영체제에서 애니메이션을 꺼 둔 PC에서도 움직임(칭호와 같은 방식).
// 움직임 값을 --mv에 담아 두면 .mv가 그 설정보다 우선해서 적용함
const mv = (animation?: string) => (animation ? { "--mv": animation } : {}) as CSSProperties;

// ---------- 트리 ----------
function Tree({ state, selectedId, onSelect, onOpenOwner, live, fresh, apexLit }: { apexLit?: boolean; state?: TreeState; selectedId: number | null; onSelect: (id: number) => void; onOpenOwner: () => void; live?: boolean; fresh?: number | null }) {
  const count = state?.count ?? 0;
  const stars = state?.stars ?? [];
  const slots = useMemo(() => starSlots(stars.length), [stars.length]);
  const dust = useMemo(() => treeDust(count), [count]);
  const sky = useMemo(() => skyDots(), []);
  const snow = useMemo(() => snowFlakes(), []);
  const mets = useMemo(() => meteors(), []);
  const lit = apexLit ?? !!state?.ownerOpen;

  return (
    <section className={`${styles.tree} ${live ? styles.treeLive : ""}`} aria-label="편지 트리">
      {!live && sky.map((k, i) => (
        <span key={i} aria-hidden="true" className={`${styles.dot} ${styles.mv}`} style={{ left: `${k.x}%`, top: `${k.y}%`, width: k.s, height: k.s, background: "#dfe7ff", opacity: k.op, ...mv(k.anim ? `xmasTwinkle ${k.anim}` : undefined) }} />
      ))}
      {count >= 20 &&
        mets.map((m, i) => (
          <span key={i} aria-hidden="true" className={`${styles.meteor} ${styles.mv}`} style={{ left: pctX(m.x), top: pctY(m.y), width: m.len, ...mv(`xmasMeteor ${m.dur}s cubic-bezier(.3,.1,.6,1) ${m.delay}s infinite`) }}>
            <span />
            <i />
          </span>
        ))}
      {count >= 10 &&
        !live &&
        snow.map((f, i) => (
          <span key={i} aria-hidden="true" className={`${styles.flakeFall} ${styles.mv}`} style={{ left: `${f.left}%`, ...mv(`xmasFall ${f.dur}s linear ${f.delay}s infinite`) }}>
            <span className={`${styles.flake} ${styles.mv}`} style={{ top: `${f.top}%`, width: f.size, height: f.size, opacity: f.op, filter: f.blur ? `blur(${f.blur}px)` : undefined, ...mv(`xmasSway ${f.sway}s ease-in-out ${f.delay}s infinite alternate`) }} />
          </span>
        ))}
      {dust.map((d, i) => (
        <span key={i} aria-hidden="true" className={`${styles.dot} ${styles.mv}`} style={{ left: pctX(d.x), top: pctY(d.y), width: d.s, height: d.s, background: d.c, opacity: d.op, ...mv(d.anim ? `xmasTwinkle ${d.anim}` : undefined) }} />
      ))}

      <div aria-hidden="true" data-star="0" className={`${styles.apex} ${lit ? styles.apexLit : ""}`} style={{ left: pctX(APEX.x), top: pctY(APEX.y) }}>
        <span className={styles.apexGlow} />
        <span className={styles.apexH} />
        <span className={styles.apexV} />
        <span className={styles.apexCore} />
      </div>
      {lit ? (
        <>
          <button type="button" className={styles.apexBtn} aria-label="유진의 편지 열기" onClick={onOpenOwner} style={{ left: pctX(APEX.x), top: pctY(APEX.y) }} />
          <button type="button" className={styles.apexChip} onClick={onOpenOwner} style={{ left: pctX(APEX.x), top: pctY(APEX.y) }}>
            <Mail size={14} aria-hidden="true" />
            유진의 편지가 열렸어요
          </button>
        </>
      ) : (
        <span className={styles.apexLocked} style={{ left: pctX(APEX.x), top: pctY(APEX.y) }}>
          <Lock size={13} aria-hidden="true" />
          유진의 편지는 아직 봉인 중이에요
        </span>
      )}

      {stars.map((st, i) => (
        <StarButton key={st.id} star={st} at={slots[i]} selected={st.id === selectedId} onSelect={onSelect} fresh={st.id === fresh} />
      ))}

      {!live && (
        <>
          <div className={styles.pill}>12월 25일 방송에서 개봉</div>
          <div className={styles.count}>
            <b className="num">{state ? count : "-"}</b>
            <span className="num">/ 30</span>
          </div>
        </>
      )}
      <p className={styles.hint} hidden={live}>{stars.length ? "별 하나가 편지 한 통이에요. 눌러서 누가 띄웠는지 볼 수 있어요." : "아직 뜬 별이 없어요. 첫 번째 별을 띄워주세요."}</p>
    </section>
  );
}

function StarButton({ star, at, selected, onSelect, fresh }: { star: Star; at: { x: number; y: number }; selected: boolean; onSelect: (id: number) => void; fresh?: boolean }) {
  const lk = starLook(star.id);
  const c = STAR_COLORS[star.color] ?? STAR_COLORS[0];
  const flip = at.x > W * 0.66;
  const anim = star.twinkle === 0 ? undefined : star.twinkle === 2 ? `xmasBreathe 3.2s ease-in-out ${lk.delay}s infinite` : `xmasShine ${lk.dur}s ease-in-out ${lk.delay}s infinite`;
  return (
    <button
      type="button"
      className={`${styles.orn} ${selected ? styles.ornSel : ""} ${fresh ? styles.ornFresh : ""}`}
      aria-label={`${star.nick}의 편지${star.mine ? " (내 편지)" : ""}`}
      aria-pressed={selected}
      data-star={star.id}
      onClick={() => onSelect(star.id)}
      style={{ left: pctX(at.x), top: pctY(at.y), "--tint": c[1], "--halo": c[2] } as CSSProperties}
    >
      <span aria-hidden="true" className={`${styles.rays} ${styles.mv}`} style={mv(anim)}>
        <span style={{ width: lk.ray }} />
        <span style={{ height: lk.ray }} />
      </span>
      <span aria-hidden="true" className={styles.core} style={{ width: lk.core, height: lk.core }} />
      <span aria-hidden="true" className={`${styles.tip} ${flip ? styles.tipFlip : ""}`}>
        <i />
        <span>
          <b>{star.mine ? "나 (내 편지)" : star.nick}</b>
          <small>{dayText(star.at)}에 걸었어요</small>
        </span>
      </span>
    </button>
  );
}

function StarIcon({ color, size = 26 }: { color: number; size?: number }) {
  const c = STAR_COLORS[color] ?? STAR_COLORS[0];
  return (
    <span aria-hidden="true" className={styles.starIcon} style={{ width: size, height: size, "--tint": c[1] } as CSSProperties}>
      <span />
      <span />
      <i />
    </span>
  );
}

function SelectedCard({ star, onOpenMine }: { star: Star | null; onOpenMine: () => void }) {
  return (
    <article className={styles.card} aria-live="polite">
      {star ? (
        <>
          <div className={styles.selHead}>
            <StarIcon color={star.color} />
            <b>{star.mine ? "내 편지" : star.nick}</b>
            <span className={styles.muted}>{dayText(star.at)}</span>
          </div>
          <div className={styles.selDesc}>
            <Lock size={16} aria-hidden="true" />
            <span>{star.mine ? "나와 유진만 볼 수 있어요." : "봉인된 편지예요. 25일 방송에서 열려요."}</span>
            {star.photos > 0 && <span className={styles.photoChip}>사진 {star.photos}장</span>}
          </div>
          {star.mine && (
            <button type="button" className="btn btn-sm" onClick={onOpenMine}>
              내 편지 열어보기
            </button>
          )}
        </>
      ) : (
        <div className={styles.selHead}>
          <StarIcon color={0} />
          <b>아직 뜬 별이 없어요</b>
        </div>
      )}
    </article>
  );
}

// ---------- 편지 카드(밤하늘) ----------
function NightCard({ color, children, className }: { color: number; children: ReactNode; className?: string }) {
  const c = STAR_COLORS[color] ?? STAR_COLORS[0];
  const dots = useMemo(() => skyDots(12, 5), []);
  return (
    <div className={`${styles.night} ${className ?? ""}`} style={{ "--glow": c[4] } as CSSProperties}>
      {dots.map((d, i) => (
        <span key={i} aria-hidden="true" className={styles.dot} style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.s, height: d.s, background: "#dfe7ff", opacity: d.op * 0.7, animation: d.anim ? `xmasTwinkle ${d.anim}` : undefined }} />
      ))}
      {children}
    </div>
  );
}

// ---------- 편지 쓰기·보기 ----------
type Img = { key: number; path?: string; url: string; file?: File };
let imgKey = 0;

function WriteModal({ state, closed, onClose }: { state: TreeState; closed: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const mine = state.mine;
  const [body, setBody] = useState(mine?.body ?? "");
  const [imgs, setImgs] = useState<Img[]>(() => (mine ? mine.images.map((p, i) => ({ key: ++imgKey, path: p, url: mine.imageUrls[i] ?? "" })) : []));
  const [color, setColor] = useState(mine?.color ?? 0);
  const [twinkle, setTwinkle] = useState(mine?.twinkle ?? 1);
  const [anon, setAnon] = useState(mine?.anonymous ?? false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lb, setLb] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const readOnly = closed;

  useEffect(() => () => imgs.forEach((i) => i.file && URL.revokeObjectURL(i.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const room = MAX_LETTER_IMAGES - imgs.length;
    const picked = Array.from(list).filter((f) => /^image\/(jpeg|png|gif|webp)$/.test(f.type)).slice(0, room);
    if (list.length > room) toast(`사진은 ${MAX_LETTER_IMAGES}장까지 올릴 수 있어요.`, "info");
    setImgs((cur) => [...cur, ...picked.map((f) => ({ key: ++imgKey, url: URL.createObjectURL(f), file: f }))]);
  };

  const save = async () => {
    const text = body.trim();
    if (!text && !imgs.length) return setErr("글이나 사진 중 하나는 있어야 해요.");
    setSaving(true);
    setErr(null);
    try {
      const fresh = imgs.filter((i) => i.file);
      let uploads: { path: string; token: string }[] = [];
      if (fresh.length) {
        const files = await Promise.all(fresh.map((i) => shrinkImage(i.file!)));
        ({ uploads } = await xmasCall<{ uploads: { path: string; token: string }[] }>({
          action: "upload-urls",
          files: files.map((f) => ({ fileName: f.name, sizeBytes: f.size })),
        }));
        for (let i = 0; i < files.length; i++) {
          const { error } = await supabase.storage.from(BUCKET).uploadToSignedUrl(uploads[i].path, uploads[i].token, files[i], { contentType: files[i].type });
          if (error) throw new Error("upload_failed");
        }
      }
      let k = 0;
      const paths = imgs.map((im) => im.path ?? uploads[k++].path);
      const r = await xmasCall<{ ok: boolean; rewarded: number }>({ action: "save", body: text, images: paths, anonymous: anon, color, twinkle });
      toast(r.rewarded ? `트리에 별이 떴어요! ${fmt(r.rewarded)}P를 받았어요.` : "편지를 고쳤어요.");
      qc.invalidateQueries({ queryKey: ["xmas"] });
      if (r.rewarded) qc.invalidateQueries({ queryKey: ["me"] });
      onClose();
    } catch (e) {
      setSaving(false);
      setErr(e instanceof Error && e.message === "upload_failed" ? "사진을 올리지 못했어요. 다시 시도해주세요." : xmasErrText(e));
    }
  };

  const c = STAR_COLORS[color];
  return (
    <Modal
      open
      onClose={onClose}
      title={mine ? "내 편지" : "트리에 편지 걸기"}
      subtitle={readOnly ? "편지 받기가 끝나서 더 고칠 수 없어요." : mine ? "25일 저녁 7시까지 고칠 수 있어요." : undefined}
      actions={
        readOnly ? (
          <button type="button" className="btn" onClick={onClose}>
            닫기
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              취소
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? "거는 중..." : mine ? "고친 편지 저장" : `트리에 걸기 (+${fmt(state.reward)}P)`}
            </button>
          </>
        )
      }
    >
      <div className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="xmas-letter" className={styles.label}>
            유진에게
          </label>
          <NightCard color={color} className={styles.writeCard}>
            {readOnly ? (
              <p className={styles.hand}>{body || "(글 없이 사진만 보냈어요)"}</p>
            ) : (
              <textarea id="xmas-letter" className={styles.handInput} value={body} maxLength={MAX_LETTER} placeholder="하고 싶은 말을 적어주세요" onChange={(e) => setBody(e.target.value)} />
            )}
          </NightCard>
          {!readOnly && (
            <span className={`${styles.muted} ${styles.counter} num`}>
              {body.length} / {MAX_LETTER}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <div className={styles.rowBetween}>
            <span className={styles.label}>사진 첨부</span>
            <span className={`${styles.muted} num`}>
              {imgs.length} / {MAX_LETTER_IMAGES}
            </span>
          </div>
          <div className={styles.photos}>
            {imgs.map((im, i) => (
              <div key={im.key} className={styles.photo}>
                <button type="button" className={styles.photoOpen} onClick={() => setLb(i)} aria-label={`첨부 사진 ${i + 1} 크게 보기`}>
                  <img src={im.url} alt="" />
                </button>
                {!readOnly && (
                  <button type="button" className={styles.photoDel} aria-label={`첨부 사진 ${i + 1} 빼기`} onClick={() => setImgs((cur) => cur.filter((x) => x.key !== im.key))}>
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
            {!readOnly && imgs.length < MAX_LETTER_IMAGES && (
              <button type="button" className={styles.photoAdd} onClick={() => fileRef.current?.click()}>
                <ImagePlus size={22} aria-hidden="true" />
                사진 추가
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" multiple hidden onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }} />
          {!readOnly && <p className={styles.small}>글이나 사진 중 하나만 있어도 걸 수 있어요. 사진은 3장까지 올릴 수 있어요.</p>}
        </div>

        {!readOnly && (
          <div className={styles.styleBox}>
            <div className={styles.preview} style={{ "--tint": c[1], "--halo": c[2] } as CSSProperties}>
              <span aria-hidden="true" className={styles.rays} style={{ animation: twinkle === 0 ? undefined : twinkle === 2 ? "xmasBreathe 3.2s ease-in-out infinite" : "xmasShine 1.8s ease-in-out infinite" }}>
                <span style={{ width: 52 }} />
                <span style={{ height: 52 }} />
              </span>
              <span aria-hidden="true" className={styles.core} style={{ width: 6, height: 6 }} />
            </div>
            <div className={styles.styleOpts}>
              <div role="group" aria-label="별빛 색" className={styles.swatches}>
                {STAR_COLORS.map((sc, i) => (
                  <button key={i} type="button" aria-label={`${sc[0]} 별빛`} aria-pressed={i === color} className={`${styles.swatch} ${i === color ? styles.swatchOn : ""}`} style={{ background: sc[3] }} onClick={() => setColor(i)} />
                ))}
              </div>
              <div role="group" aria-label="반짝임" className={styles.modes}>
                {TWINKLES.map((t, i) => (
                  <button key={t} type="button" aria-pressed={i === twinkle} className={`${styles.mode} ${i === twinkle ? styles.modeOn : ""}`} onClick={() => setTwinkle(i)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {!readOnly && (
          <div className={styles.field}>
            <label className={styles.check}>
              <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} />
              익명의 네루로 걸기
            </label>
            <p className={`${styles.small} ${styles.checkNote}`}>트리와 방송 화면에 닉네임 대신 익명의 네루로 나와요.</p>
          </div>
        )}
        {err && (
          <p className={styles.err} role="alert">
            {err}
          </p>
        )}
      </div>
      <Lightbox images={imgs.map((i) => i.url)} index={lb} onIndex={setLb} onClose={() => setLb(null)} />
    </Modal>
  );
}

// ---------- 유진의 편지(꼭대기 별) ----------
function OwnerLetterDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const q = useQuery({ queryKey: ["xmas", "owner"], queryFn: () => xmasCall<{ open: boolean; body: string | null }>({ action: "owner-letter" }) });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    d.showModal();
    const onCancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };
    d.addEventListener("cancel", onCancel);
    return () => d.removeEventListener("cancel", onCancel);
  }, []);
  const sky = useMemo(() => skyDots(60, 7), []);
  const paras = (q.data?.body ?? "").split(/\n+/).filter(Boolean);

  return (
    <dialog ref={ref} className={styles.ownerDialog} aria-labelledby="xmas-owner-title" onClick={(e) => e.target === ref.current && onClose()}>
      <div className={styles.ownerPanel}>
        {sky.map((k, i) => (
          <span key={i} aria-hidden="true" className={styles.dot} style={{ left: `${k.x}%`, top: `${k.y}%`, width: k.s, height: k.s, background: "#dfe7ff", opacity: k.op, animation: k.anim ? `xmasTwinkle ${k.anim}` : undefined }} />
        ))}
        <div className={styles.ownerHead}>
          <div>
            <span className={styles.litChip}>
              <i aria-hidden="true" />
              꼭대기 별이 켜졌어요
            </span>
            <h2 id="xmas-owner-title">유진이 네루들에게</h2>
            <p>네루들의 편지 {count}통에 보내는 답장이에요.</p>
          </div>
          <button type="button" className={styles.ownerClose} aria-label="닫기" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {!opened ? (
          <div className={styles.sealWrap}>
            <button type="button" className={styles.seal} aria-label="별을 눌러 편지 열기" onClick={() => setOpened(true)} disabled={!q.data}>
              <span aria-hidden="true" className={styles.sealRays}>
                <span />
                <span />
                <span />
                <span />
              </span>
              <span aria-hidden="true" className={styles.sealCore} />
            </button>
            <b>별을 눌러 편지를 열어보세요</b>
            <span>한 번 열면 언제든 다시 읽을 수 있어요</span>
          </div>
        ) : (
          <>
            <article className={styles.ownerLetter}>
              {q.data?.open && paras.length ? paras.map((p, i) => <p key={i}>{p}</p>) : <p>{q.data?.open ? "편지를 준비하고 있어요." : "아직 열리지 않은 편지예요."}</p>}
              <div className={styles.ownerSign}>
                <span>2026년 12월 25일</span>
                <b>유진 알파가</b>
              </div>
            </article>
            <div className={styles.ownerActions}>
              <button type="button" className={styles.ghostNight} onClick={() => setOpened(false)}>
                다시 접기
              </button>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                트리로 돌아가기
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

// ---------- 관리자: 편지 열기 ----------
function AdminReader({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["xmas", "admin-list"], queryFn: () => xmasCall<{ letters: AdminLetter[] }>({ action: "admin-list" }) });
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [lb, setLb] = useState<number | null>(null);
  const list = q.data?.letters ?? [];
  const l = list[Math.min(i, list.length - 1)];
  // 방송 화면(OBS)도 여기서 누르는 대로 — 봉인된 채로 먼저 뜨고, 펼치기를 누르면 글이 나옴
  const [open, setOpen] = useState(false);
  const [obs, setObs] = useState<boolean | null>(null);
  const id = l?.id;
  const [page, setPage] = useState(0);
  const pages = useMemo(() => (l ? letterPages({ body: l.body, photos: l.imageUrls.length }) : []), [l]);
  const more = open && page < pages.length - 1;
  // 장을 넘기면 창도 지금 장(사진 장이면 사진)으로 내려감
  const here = useRef<HTMLSpanElement>(null);
  const pics = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || pages.length < 2) return;
    (pages[page]?.photos ? pics : here).current?.scrollIntoView({ block: page ? "center" : "nearest" });
  }, [page, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!id) return;
    let live = true;
    xmasCall<{ obs: boolean }>({ action: "admin-show", id, open, photo: open ? lb : null, page, seq: Date.now() })
      .then((r) => live && setObs(r.obs))
      .catch((e) => live && toast(`방송 화면에 보내지 못했어요. ${xmasErrText(e)}`, "error"));
    return () => {
      live = false;
    };
  }, [id, open, lb, page]);
  useEffect(() => () => void xmasCall({ action: "admin-show", id: null, seq: Date.now() }).catch(() => {}), []);
  const go = (d: number) => {
    setShown(false);
    setOpen(false);
    setLb(null);
    setPage(0);
    setI((x) => Math.max(0, Math.min(list.length - 1, x + d)));
  };
  const del = async () => {
    if (!l) return;
    const ok = await confirmDialog("이 편지를 지울까요? 받은 1,225P도 회수돼요. 되돌릴 수 없어요.", { okText: "지우기", danger: true });
    if (!ok) return;
    try {
      await xmasCall({ action: "admin-delete", id: l.id });
      toast("편지를 지웠어요.");
      await qc.invalidateQueries({ queryKey: ["xmas"] });
      setI((x) => Math.max(0, x - 1));
    } catch (e) {
      toast(xmasErrText(e), "error");
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={
        <span className={styles.readerTitle}>
          <span className={styles.adminTag}>관리자</span>편지 열기<span className={`${styles.muted} num`}>{list.length ? `${i + 1} / ${list.length}` : ""}</span>
        </span>
      }
      actions={
        <>
          <button type="button" className="btn" onClick={() => (page > 0 ? setPage(page - 1) : go(-1))} disabled={i <= 0 && page <= 0}>
            <ChevronLeft size={18} aria-hidden="true" />
            {page > 0 ? "이전 장" : "이전"}
          </button>
          {!open ? (
            <button type="button" className={`btn btn-primary ${styles.stepBtn}`} onClick={() => setOpen(true)} disabled={!l}>
              <Mail size={18} aria-hidden="true" />
              방송에 펼치기
            </button>
          ) : more ? (
            <button type="button" className={`btn btn-primary ${styles.stepBtn}`} onClick={() => setPage(page + 1)}>
              {pages[page + 1].photos ? "사진 보여주기" : "다음 장"}
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className={`btn btn-primary ${styles.stepBtn}`} onClick={() => go(1)} disabled={i >= list.length - 1}>
              {i >= list.length - 1 ? "마지막 편지예요" : "다음 편지"}
              {i < list.length - 1 && <ChevronRight size={18} aria-hidden="true" />}
            </button>
          )}
        </>
      }
    >
      {q.isLoading ? (
        <p className={styles.muted}>편지를 불러오는 중...</p>
      ) : !l ? (
        <p className={styles.muted}>아직 편지가 없어요.</p>
      ) : (
        <div className={styles.form}>
          <p className={`${styles.onAir} ${open ? styles.onAirOpen : ""}`} role="status">
            <i aria-hidden="true" />
            <b>방송 화면</b>
            <span>{obs === false ? "OBS가 연결되지 않았어요. 방송 화면 주소를 새로 복사해 OBS에 넣어주세요." : lb !== null ? `사진 ${lb + 1}번을 크게 보여주는 중` : open ? (pages.length < 2 ? "편지를 펼쳤어요" : `${page + 1} / ${pages.length}장 ${pages[page]?.photos ? "사진을" : "글을"} 보여주는 중`) : "보낸 사람만 보여요. 글은 아직 봉인 중이에요."}</span>
          </p>
          <div className={styles.sender}>
            <StarIcon color={l.color} size={28} />
            <div>
              <b>{l.anonymous ? (shown ? `익명의 네루 (실제: ${l.realNick})` : "익명의 네루") : l.realNick}</b>
              <small>{l.anonymous ? (shown ? "방송 화면에는 계속 익명으로 나와요" : "익명으로 걸린 편지예요") : `${dayText(l.at)}에 걸었어요`}</small>
            </div>
            {l.anonymous && (
              <button type="button" className="btn btn-sm" aria-pressed={shown} onClick={() => setShown((v) => !v)}>
                {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                {shown ? "다시 가리기" : "보낸 사람 확인"}
              </button>
            )}
          </div>
          <NightCard color={l.color} className={styles.readCard}>
            <p className={styles.hand}>
              {!l.body
                ? "(글 없이 사진만 보냈어요)"
                : pages.map((p, k) =>
                    p.photos ? null : (
                      <span key={k} ref={k === page ? here : undefined} className={pages.length > 1 && open && k !== page ? styles.offPage : undefined}>
                        {p.text}
                        {k < pages.length - 1 && !pages[k + 1].photos ? "\n\n" : ""}
                      </span>
                    ),
                  )}
            </p>
          </NightCard>
          {l.imageUrls.length > 0 && (
            <div ref={pics} className={styles.readPhotos}>
              {l.imageUrls.map((u, k) => (
                <button key={u} type="button" className={styles.photoOpen} onClick={() => setLb(k)} aria-label={`첨부 사진 ${k + 1} 크게 보기`}>
                  <img src={u} alt="" />
                </button>
              ))}
            </div>
          )}
          <button type="button" className={`btn btn-sm btn-ghost ${styles.delBtn}`} onClick={del}>
            <Trash2 size={15} aria-hidden="true" />이 편지 지우기
          </button>
          <Lightbox images={l.imageUrls} index={lb} onIndex={setLb} onClose={() => setLb(null)} />
        </div>
      )}
    </Modal>
  );
}

// ---------- 관리자: 유진의 편지 쓰기 ----------
function OwnerEditor({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["xmas", "owner"], queryFn: () => xmasCall<{ open: boolean; body: string | null }>({ action: "owner-letter" }) });
  const [body, setBody] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const text = body ?? q.data?.body ?? "";
  const save = async () => {
    setSaving(true);
    try {
      await xmasCall({ action: "admin-owner", body: text });
      toast("유진의 편지를 저장했어요.");
      qc.invalidateQueries({ queryKey: ["xmas", "owner"] });
      onClose();
    } catch (e) {
      setSaving(false);
      toast(xmasErrText(e), "error");
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="유진의 편지 쓰기"
      subtitle="방송에서 보여준 뒤, 유진의 편지 공개에서 팬보드에 열면 모두가 꼭대기 별을 눌러 읽을 수 있어요. 줄을 바꾸면 문단이 나뉘어요."
      actions={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            취소
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || q.isLoading}>
            {saving ? "저장 중..." : "저장"}
          </button>
        </>
      }
    >
      <NightCard color={0} className={styles.writeCard}>
        <textarea className={`${styles.handInput} ${styles.ownerInput}`} value={text} maxLength={3000} placeholder={q.isLoading ? "불러오는 중..." : "네루들에게 하고 싶은 말을 적어주세요"} onChange={(e) => setBody(e.target.value)} aria-label="유진의 편지" />
      </NightCard>
    </Modal>
  );
}


// ---------- 관리자: 유진의 편지를 방송에 공개 ----------
// 창을 열어도 방송 화면은 그대로 → 꼭대기 별 켜기 → 방송에 펼치기 → 다음 장
function OwnerReader({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["xmas", "owner"], queryFn: () => xmasCall<{ open: boolean; body: string | null }>({ action: "owner-letter" }) });
  const body = q.data?.body ?? "";
  const pages = useMemo(() => splitPages(body), [body]);
  const [step, setStep] = useState(0); // 0 시작 전 · 1 별 켬(봉인) · 2~ 펼친 장
  const [obs, setObs] = useState<boolean | null>(null);
  const page = Math.max(0, step - 2);
  useEffect(() => {
    if (!step) return;
    xmasCall<{ obs: boolean }>({ action: "admin-show", id: 0, open: step > 1, photo: null, page, seq: Date.now() })
      .then((r) => setObs(r.obs))
      .catch((e) => toast(`방송 화면에 보내지 못했어요. ${xmasErrText(e)}`, "error"));
  }, [step, page]);
  useEffect(() => () => void xmasCall({ action: "admin-show", id: null, seq: Date.now() }).catch(() => {}), []);
  const last = step - 1 >= pages.length;
  // 팬보드에서 모두가 읽을 수 있게 열고 닫기 — 편지 개수와 상관없이 여기서만 바뀜
  const isOpen = !!q.data?.open;
  const publish = async () => {
    if (!isOpen && !(await confirmDialog("팬보드에서도 모두가 유진의 편지를 읽을 수 있게 열까요?", { okText: "열기" }))) return;
    try {
      await xmasCall({ action: "admin-publish", open: !isOpen });
      toast(isOpen ? "팬보드에서 유진의 편지를 닫았어요." : "팬보드에서도 유진의 편지가 열렸어요.");
      await qc.invalidateQueries({ queryKey: ["xmas"] });
    } catch (e) {
      toast(xmasErrText(e), "error");
    }
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={
        <span className={styles.readerTitle}>
          <span className={styles.adminTag}>관리자</span>유진의 편지 공개<span className={`${styles.muted} num`}>{pages.length > 1 ? `${page + 1} / ${pages.length}장` : ""}</span>
        </span>
      }
      actions={
        <>
          <button type="button" className="btn" onClick={() => setStep((x) => x - 1)} disabled={step < 3}>
            <ChevronLeft size={18} aria-hidden="true" />
            이전 장
          </button>
          <button type="button" className={`btn btn-primary ${styles.stepBtn}`} onClick={() => setStep((x) => x + 1)} disabled={!body || (step > 1 && last)}>
            {step === 0 ? "꼭대기 별 켜기" : step === 1 ? "방송에 펼치기" : last ? "마지막 장이에요" : "다음 장"}
          </button>
        </>
      }
    >
      <div className={styles.form}>
        <p className={`${styles.onAir} ${step > 1 ? styles.onAirOpen : ""}`} role="status">
          <i aria-hidden="true" />
          <b>방송 화면</b>
          <span>
            {obs === false
              ? "OBS가 연결되지 않았어요. 방송 화면 주소를 새로 복사해 OBS에 넣어주세요."
              : step === 0
                ? "아직 그대로예요. 별을 켜면 시작돼요."
                : step === 1
                  ? "꼭대기 별이 켜졌어요. 글은 아직 봉인 중이에요."
                  : pages.length > 1
                    ? `${page + 1}장을 펼쳤어요`
                    : "편지를 펼쳤어요"}
          </span>
        </p>
        <NightCard color={0} className={styles.readCard}>
          <p className={styles.hand}>{q.isLoading ? "불러오는 중..." : body ? pages[page] : "아직 편지를 쓰지 않았어요. 유진의 편지 쓰기에서 먼저 써주세요."}</p>
        </NightCard>
        {body && (
          <div className={styles.publishRow}>
            <span>{isOpen ? "지금 팬보드에서 모두가 읽을 수 있어요." : "팬보드에서는 아직 아무도 못 읽어요."}</span>
            <button type="button" className="btn btn-sm" onClick={publish}>
              {isOpen ? "팬보드에서 닫기" : "팬보드에도 열기"}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------- 관리자: 방송 화면 주소 복사(주소는 화면에 안 보이게) ----------
function CopyLiveUrl() {
  const [copied, setCopied] = useState(false);
  // 편지 내용이 나가는 주소라 열쇠를 붙임 — 화면엔 안 보이고 복사만 됨
  const q = useQuery({ queryKey: ["xmas", "live-key"], queryFn: () => xmasCall<{ key: string }>({ action: "admin-live" }), staleTime: Infinity });
  const copy = async () => {
    if (!q.data) {
      void q.refetch();
      return toast("주소를 아직 못 받았어요. 잠시 후 다시 눌러주세요.", "error");
    }
    const url = `${location.origin}${import.meta.env.BASE_URL}xmas.html?live=1&key=${q.data.key}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("복사하지 못했어요. 다시 눌러주세요.", "error");
    }
  };
  return (
    <button type="button" className={`btn btn-sm ${styles.copyBtn}`} onClick={copy}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      {copied ? "복사했어요" : "방송 화면 주소 복사 (OBS)"}
    </button>
  );
}

// ---------- 방송 화면(OBS) ----------
// 별빛이 모이는 동안 왼쪽에 뜨는 말
function GatherText({ count, lit }: { count: number; lit: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    ref.current?.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 900, delay: 500, easing: "ease-out", fill: "both" });
  }, []);
  useEffect(() => {
    if (lit) ref.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1100, delay: 1900, fill: "forwards" });
  }, [lit]);
  return (
    <p ref={ref} className={liveStyles.gather}>
      네루들의 별 {count}개가
      <br />
      꼭대기 별을 밝혀요
    </p>
  );
}

// 화면 전체에 까는 밤하늘과 눈 — 트리가 옆으로 비켜나도 하늘은 그대로
function LiveSky({ zoom, snow }: { zoom: number; snow: boolean }) {
  const sky = useMemo(() => skyDots(240, 7), []);
  const flakes = useMemo(() => snowFlakes(1.7), []);
  return (
    <div aria-hidden="true" className={`${styles.tree} ${styles.liveSky}`} style={{ zoom }}>
      {sky.map((k, i) => (
        <span key={i} className={`${styles.dot} ${styles.mv}`} style={{ left: `${k.x}%`, top: `${k.y}%`, width: k.s, height: k.s, background: "#dfe7ff", opacity: k.op, ...mv(k.anim ? `xmasTwinkle ${k.anim}` : undefined) }} />
      ))}
      {snow &&
        flakes.map((f, i) => (
          <span key={i} className={`${styles.flakeFall} ${styles.mv}`} style={{ left: `${f.left}%`, ...mv(`xmasFall ${f.dur}s linear ${f.delay}s infinite`) }}>
            <span className={`${styles.flake} ${styles.mv}`} style={{ top: `${f.top}%`, width: f.size, height: f.size, opacity: f.op, filter: f.blur ? `blur(${f.blur}px)` : undefined, ...mv(`xmasSway ${f.sway}s ease-in-out ${f.delay}s infinite alternate`) }} />
          </span>
        ))}
    </div>
  );
}

// 1920×1080 브라우저 소스에 맞춤. 1분마다 개수를 다시 불러오고, 그 사이 새 별이 떴으면 알림을 띄우고 그 별을 반짝이게 함.
function LiveView() {
  const q = useQuery({
    queryKey: ["xmas", "live"],
    queryFn: () => xmasCall<TreeState>({ action: "tree" }),
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
  const s = q.data;
  const liveKey = new URLSearchParams(location.search).get("key") ?? "";
  const showQ = useQuery({
    queryKey: ["xmas", "show"],
    queryFn: () => fetchLiveShow(liveKey),
    enabled: !!liveKey, // 열쇠 없는 예전 주소는 트리만 보여 줌
    refetchInterval: 1000,
    refetchIntervalInBackground: true,
    retry: false,
  });
  const show = showQ.data ?? null;
  const [alerts, setAlerts] = useState<Star[]>([]);
  const [fresh, setFresh] = useState<number | null>(null);
  const seen = useRef<Set<number> | null>(null);

  useEffect(() => {
    document.title = "편지 트리 방송화면 · 유진 팬보드";
  }, []);
  useEffect(() => {
    if (!s) return;
    if (!seen.current) {
      seen.current = new Set(s.stars.map((x) => x.id));
      return;
    }
    const added = s.stars.filter((x) => !seen.current!.has(x.id));
    added.forEach((x) => seen.current!.add(x.id));
    if (!added.length) return;
    setAlerts((cur) => [...cur, ...added].slice(-3));
    setFresh(added[added.length - 1].id);
    // 다음 확인 때 지워지지 않게 정리 타이머는 따로 두지 않고 8초 뒤에만 뺌
    setTimeout(() => setAlerts((cur) => cur.filter((a) => !added.includes(a))), 8000);
  }, [s]);

  // 트리는 시안 크기(712×640) 그대로 그리고 화면 높이에 맞춰 통째로 키움 — 별·글씨 크기까지 같이 커지게
  // 유진의 편지 — 꼭대기 별이 켜졌는지. 다른 편지를 보다가 넘어오면 트리가 이미 비켜나 있어 바로 시작
  const [lit, setLit] = useState(false);
  const wasOpen = useRef(false);
  const owner = !!show?.owner;
  useEffect(() => {
    if (!owner) setLit(false);
    else return () => void q.refetch(); // 공개가 끝나면 트리에도 꼭대기 별이 켜진 채로 남게
    if (!owner) wasOpen.current = !!show;
  }, [owner, !!show]); // eslint-disable-line react-hooks/exhaustive-deps
  const starColors = useMemo(() => new Map((s?.stars ?? []).map((x) => [x.id, x.color])), [s?.stars]);

  const [k, setK] = useState(() => window.innerHeight / H);
  useEffect(() => {
    const on = () => setK(window.innerHeight / H);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  const count = s?.count ?? 0;
  const next = STAGES.find((g) => count < g.goal);
  const recent = (s?.stars ?? []).slice(-5).reverse();

  return (
    <div className={`${styles.live} ${show ? styles.liveOpen : ""}`}>
      <LiveSky zoom={k} snow={count >= 10} />
      <div className={styles.liveTreeBox} style={{ zoom: k }}>
        <Tree state={s} selectedId={show && !show.owner ? show.id : null} onSelect={() => {}} onOpenOwner={() => {}} live fresh={fresh} apexLit={show?.owner ? lit : undefined} />
      </div>
      {show && (
        <div className={styles.liveLetterBox} style={{ zoom: k * (H / 1080) }}>
          {show.owner && <OwnerLight key="light" colors={starColors} wait={wasOpen.current ? 250 : 1250} onIgnite={() => setLit(true)} />}
          {show.owner && <GatherText count={count} lit={lit} />}
          <LiveLetter show={show} ready={!show.owner || lit} />
        </div>
      )}
      <aside className={styles.livePanel}>
        <div>
          <h1 className={styles.liveTitle}>네루들의 편지 트리</h1>
          <p className={styles.liveSub}>팬보드 → 이벤트 → 편지 트리에서 유진에게 편지를 걸어주세요</p>
        </div>
        <div className={styles.liveCount}>
          <b className="num">{s ? count : "-"}</b>
          <span className="num">/ 30통</span>
        </div>
        <div className={styles.liveBar}>
          <div style={{ width: `${(Math.min(count, 30) / 30) * 100}%` }} />
        </div>
        <ul className={styles.liveStages}>
          {STAGES.map((g) => (
            <li key={g.goal} className={count >= g.goal ? styles.liveDone : undefined}>
              <span className="num">{g.goal}통</span>
              <span>{g.name}</span>
              {count >= g.goal && <Check size={26} aria-hidden="true" />}
            </li>
          ))}
        </ul>
        <p className={styles.liveNext}>{s?.ownerOpen ? "유진의 편지가 열렸어요" : next ? `${next.goal - count}통 더 모이면 ${next.short}` : "트리 완성!"}</p>
        {recent.length > 0 && (
          <div className={styles.liveRecent}>
            <span>최근에 뜬 별</span>
            <ul>
              {recent.map((r) => (
                <li key={r.id}>
                  <StarIcon color={r.color} size={30} />
                  <b>{r.nick}</b>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
      <div className={styles.liveAlerts} aria-live="polite">
        {alerts.map((a) => (
          <div key={a.id} className={styles.liveAlert} style={{ "--tint": (STAR_COLORS[a.color] ?? STAR_COLORS[0])[1] } as CSSProperties}>
            <StarIcon color={a.color} size={44} />
            <span>
              <b>{a.nick}</b>님이 트리에 별을 띄웠어요
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
