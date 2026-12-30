// 퀴즈(유진고사) — 모의고사(시청자). 제출 마감 전까진 시험지를 풀고 몇 번이든 다시 제출할 수 있음.
// 채점은 방송에서 시험지를 한 장씩 띄워 놓고 함(관리자 화면). 결과 발표 뒤엔 맞은 수·순위·내 시험지 채점 결과.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, PencilLine, Trophy } from "lucide-react";
import { Card } from "../../components/Card";
import { apiFetch, ApiError } from "../../lib/auth";
import { API } from "../../lib/config";
import { confirmDialog, toast } from "../../lib/dialog";
import { fmt } from "../../lib/format";
import { QUIZ_ERRORS, underlineParts, type Doodle, type ExamView, type QType } from "../../lib/quiz";
import { readStorage, writeStorage } from "../../lib/storage";
import styles from "./Quiz.module.css";
import { DoodleEditor, DoodleLayer, FixedPaper } from "./Doodle";

const CIRCLED = ["①", "②", "③", "④"];
const draftKey = (id: number) => `chzzk_quiz_draft_${id}`;
const doodleKey = (id: number) => `chzzk_quiz_doodle_${id}`;

export const leftText = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Prompt({ text }: { text: string }) {
  return (
    <>
      {underlineParts(text).map((p, i) => (p.u ? <u key={i}>{p.t}</u> : <span key={i}>{p.t}</span>))}
    </>
  );
}

// 빨간 펜 채점 표시 — 손으로 그린 듯한 동그라미(맞음)·빗금(틀림). 나타날 때 펜으로 긋는 것처럼 그려짐.
export function PenMark({ kind, size = "md" }: { kind: "o" | "x"; size?: "md" | "sm" }) {
  return kind === "o" ? (
    <svg className={`${styles.penMark} ${size === "sm" ? styles.penSm : styles.penMd}`} viewBox="0 0 64 48" aria-hidden="true">
      <path d="M36 6 C 17 3, 4 12, 5 25 C 6 39, 29 45, 47 39 C 60 34, 62 17, 50 9 C 42 4, 30 4, 21 8" />
    </svg>
  ) : (
    <svg className={`${styles.penMark} ${styles.penSlash} ${size === "sm" ? styles.penSm : styles.penMd}`} viewBox="0 0 64 48" aria-hidden="true">
      <path d="M44 2 C 36 14, 24 30, 11 47" />
      <path d="M48 7 C 40 18, 30 31, 19 44" className={styles.penThin} />
    </svg>
  );
}

export type PaperQuestion = { id: number; qtype: QType; prompt: string; imageUrl: string | null; audioUrl?: string | null; choices: string[]; choiceLabels?: string[]; answer?: string };

// 시험지 한 장. 실제 시험지처럼 왼쪽 단을 위에서 아래로 다 채운 뒤 오른쪽 단으로 넘어감(폰에선 한 단).
//  - onPick: 시청자가 푸는 중
//  - marks: 채점 결과(빨간 펜 ○/✕) — 관리자 채점 화면, 결과 발표 뒤 내 시험지
//  - onMark: 관리자가 단답형에 ○/✕를 매김
//  - picks / onKeyPick: 객관식 채점 — 관리자가 정답 번호를 누르면 그 번호가 정답(제출한 번호와 같으면 ○, 다르면 ✕)
//  - showKey: 정답 표시(관리자)
export function ExamPaper({
  title,
  subtitle,
  questions,
  answers,
  onPick,
  marks,
  onMark,
  picks,
  onKeyPick,
  showKey = false,
}: {
  title: string;
  subtitle: string;
  questions: PaperQuestion[];
  answers: Record<string, string>;
  onPick?: (qid: number, v: string) => void;
  marks?: Record<string, boolean | undefined>;
  onMark?: (qid: number, v: boolean | null) => void;
  picks?: Record<string, string | undefined>;
  onKeyPick?: (qid: number, v: string | null) => void;
  showKey?: boolean;
}) {
  const half = Math.ceil(questions.length / 2);
  const cols = [questions.slice(0, half), questions.slice(half)];
  const editable = !!onPick;

  const renderQ = (q: PaperQuestion, no: number) => {
    const mine = answers[String(q.id)] ?? "";
    const mark = marks?.[String(q.id)];
    const key = showKey ? q.answer : undefined;
    const pen = picks?.[String(q.id)]; // 채점 때 관리자가 고른 정답 번호(빨간 펜 동그라미)
    const choose = (v: string) => (onKeyPick ? onKeyPick(q.id, pen === v ? null : v) : onPick?.(q.id, v));
    return (
      <div key={q.id} id={`q-${q.id}`} className={styles.q}>
        <div className={styles.qTitle}>
          <span className={styles.qNo}>
            {no}.
            {mark !== undefined && <PenMark key={String(mark)} kind={mark ? "o" : "x"} />}
          </span>
          <span className={`${styles.flex1} ${styles.minW0}`}>
            <Prompt text={q.prompt} />
            {q.audioUrl && <span className={styles.qMeta}>[듣기]</span>}
            {q.qtype === "short" && <span className={styles.qMeta}>[단답형]</span>}
          </span>
        </div>
        {q.imageUrl && <img className={styles.qImage} src={q.imageUrl} alt="문제 그림" />}
        {q.audioUrl && <audio className={styles.qAudio} src={q.audioUrl} controls preload="none" controlsList="nodownload" aria-label={`${no}번 듣기`} />}

        {q.qtype === "choice" && (
          <div className={styles.choices} role={editable ? "radiogroup" : undefined} aria-label={`${no}번 보기`}>
            {q.choices.map((c, k) => {
              const v = String(k + 1);
              const picked = mine === v;
              return (
                <button
                  key={k}
                  type="button"
                  role={editable ? "radio" : undefined}
                  aria-checked={editable ? picked : undefined}
                  aria-label={onKeyPick ? `${no}번 정답을 ${k + 1}번으로` : undefined}
                  disabled={!editable && !onKeyPick}
                  className={`${styles.choice} ${picked ? styles.picked : ""} ${key === v ? styles.keyed : ""} ${pen === v ? styles.pen : ""} ${onKeyPick ? styles.choiceGrade : ""}`}
                  onClick={() => choose(v)}
                >
                  <span className={styles.num}>
                    {k + 1}
                    {pen === v && <PenMark kind="o" size="sm" />}
                  </span>
                  <span>{c}</span>
                </button>
              );
            })}
          </div>
        )}

        {q.qtype === "image" && (
          <div className={styles.imgChoices} role={editable ? "radiogroup" : undefined} aria-label={`${no}번 보기`}>
            {q.choices.map((src, k) => {
              const v = String(k + 1);
              const picked = mine === v;
              const label = q.choiceLabels?.[k] ?? "";
              const num = (
                <span className={styles.num}>
                  {k + 1}
                  {pen === v && <PenMark kind="o" size="sm" />}
                </span>
              );
              return (
                <button
                  key={k}
                  type="button"
                  role={editable ? "radio" : undefined}
                  aria-checked={editable ? picked : undefined}
                  aria-label={onKeyPick ? `${no}번 정답을 ${k + 1}번 그림으로` : `${k + 1}번 그림${label ? ` ${label}` : ""}`}
                  disabled={!editable && !onKeyPick}
                  className={`${styles.imgChoice} ${picked ? styles.picked : ""} ${key === v ? styles.keyed : ""} ${pen === v ? styles.pen : ""} ${onKeyPick ? styles.choiceGrade : ""}`}
                  onClick={() => choose(v)}
                >
                  <img src={src} alt="" />
                  {label ? (
                    <span className={styles.imgCaption}>
                      {num}
                      <span className={styles.imgLabel}>{label}</span>
                    </span>
                  ) : (
                    num
                  )}
                </button>
              );
            })}
          </div>
        )}

        {q.qtype === "short" && (
          <label className={styles.short}>
            <span className={styles.shortLabel}>답</span>
            <ShortAnswer value={mine} editable={editable} onChange={(v) => onPick?.(q.id, v)} />
            {key && <span className={styles.shortKey}>정답: {key}</span>}
          </label>
        )}

        {onKeyPick && q.qtype !== "short" && pen === undefined && <span className={styles.pickHint}>정답 번호를 누르면 채점돼요</span>}

        {onMark && q.qtype === "short" && (
          <div className={styles.markBar}>
            <span className={styles.markLabel}>채점</span>
            <button type="button" className={`${styles.markBtn} ${mark === true ? styles.markBtnO : ""}`} aria-label={`${no}번 맞음`} aria-pressed={mark === true} onClick={() => onMark(q.id, mark === true ? null : true)}>
              ○ 맞음
            </button>
            <button type="button" className={`${styles.markBtn} ${mark === false ? styles.markBtnX : ""}`} aria-label={`${no}번 틀림`} aria-pressed={mark === false} onClick={() => onMark(q.id, mark === false ? null : false)}>
              ✕ 틀림
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    // 채점용 표시(정답 고르기 안내·맞음/틀림 버튼·정답)는 시험지 흐름 밖에 띄워서, 시청자가 낙서할 때 본 시험지와 문항 위치가 똑같게
    <section className={`${styles.paper} ${onKeyPick || onMark || showKey ? styles.paperGrading : ""}`} aria-label="시험지">
      <div className={styles.paperHead}>
        <span className={styles.paperRound}>{title}</span>
        {subtitle && <span className={styles.paperArea}>{subtitle}</span>}
      </div>
      <div className={styles.paperRule} />
      <div className={styles.questions}>
        {cols.map((col, ci) => (
          <div key={ci} className={styles.qCol}>
            {col.map((q, i) => renderQ(q, ci * half + i + 1))}
          </div>
        ))}
      </div>
    </section>
  );
}

export function ExamPanel({ quiz }: { quiz: ExamView }) {
  const qc = useQueryClient();
  const isOpen = quiz.status === "open";
  const submitted = !!quiz.mine;
  const canEdit = isOpen && !submitted; // 제출은 한 번만 — 낸 뒤엔 고칠 수 없음
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(readStorage(draftKey(quiz.id)) || "{}");
    } catch {
      return {};
    }
  });
  const [busy, setBusy] = useState(false);
  // 시험지 낙서(제출 전엔 이 브라우저에 임시저장 — 답안과 같이 제출)
  const [doodle, setDoodle] = useState<Doodle | null>(() => {
    try {
      return JSON.parse(readStorage(doodleKey(quiz.id)) || "null");
    } catch {
      return null;
    }
  });
  const [doodling, setDoodling] = useState(false);
  const saveDoodle = (d: Doodle | null) => {
    setDoodle(d);
    writeStorage(doodleKey(quiz.id), d ? JSON.stringify(d) : null);
  };

  // 제출 전 임시저장(새로고침해도 고른 답이 남게)
  useEffect(() => {
    if (canEdit) writeStorage(draftKey(quiz.id), JSON.stringify(answers));
  }, [answers, canEdit, quiz.id]);

  const shown = submitted ? quiz.mine!.answers : answers;
  const done = quiz.questions.filter((q) => (shown[String(q.id)] ?? "").trim() !== "").length;

  async function submit() {
    const left = quiz.questions.length - done;
    const msg = `${left > 0 ? `안 푼 문항이 ${left}개 있어요. ` : ""}제출하면 고칠 수 없어요. 제출할까요?`;
    if (!(await confirmDialog(msg, { okText: "제출" }))) return;
    setBusy(true);
    try {
      await apiFetch(API.quiz, { body: { action: "submit-exam", quizId: quiz.id, answers, doodle } });
      writeStorage(draftKey(quiz.id), null);
      writeStorage(doodleKey(quiz.id), null);
      toast("답안을 제출했어요.");
    } catch (e) {
      const code = e instanceof ApiError ? String(e.body.error ?? "") : "";
      toast(QUIZ_ERRORS[code] || "제출에 실패했어요. 다시 눌러주세요.", "error");
    } finally {
      setBusy(false);
      qc.invalidateQueries({ queryKey: ["quiz"] });
    }
  }

  if (quiz.status === "revealed") return <ExamResult quiz={quiz} />;

  const pick = (qid: number, v: string) => setAnswers((a) => ({ ...a, [String(qid)]: v }));

  return (
    <div className="split">
      <div className="split-main">
        {submitted && quiz.mine?.doodle ? (
          <FixedPaper overlay={() => <DoodleLayer doodle={quiz.mine!.doodle!} />}>
            <ExamPaper title={quiz.title} subtitle={quiz.subtitle} questions={quiz.questions} answers={shown} />
          </FixedPaper>
        ) : (
          <ExamPaper title={quiz.title} subtitle={quiz.subtitle} questions={quiz.questions} answers={shown} onPick={canEdit ? pick : undefined} />
        )}
        {canEdit && (
          <div className={styles.paperFoot}>
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={submit}>
              답안 제출 ({done}/{quiz.questions.length})
            </button>
            <button type="button" className="btn btn-lg" onClick={() => setDoodling(true)}>
              <PencilLine size={17} aria-hidden="true" /> {doodle ? "낙서 고치기" : "시험지에 낙서하기"}
            </button>
            <span className={`muted ${styles.fs12}`}>
              한 번 제출하면 고칠 수 없어요.{doodle ? " 낙서도 같이 제출돼요." : ""}
            </span>
          </div>
        )}
        {doodling && (
          <DoodleEditor
            paper={<ExamPaper title={quiz.title} subtitle={quiz.subtitle} questions={quiz.questions} answers={shown} />}
            initial={doodle}
            onSave={saveDoodle}
            onClose={() => setDoodling(false)}
          />
        )}
      </div>
      <aside className="split-aside split-aside-first">
        <Card title="답안지" tone={canEdit ? "feature" : undefined}>
          <div className={styles.sheetBody}>
            <div className={styles.sheetTop}>
              <span className={`${styles.timer} ${isOpen ? "" : styles.urgent}`}>{isOpen ? "제출 받는 중" : "제출 마감 · 방송에서 채점 중"}</span>
              <b className="num">
                {done} / {quiz.questions.length}
              </b>
            </div>
            <div className={styles.omr}>
              {quiz.questions.map((q, i) => {
                const v = (shown[String(q.id)] ?? "").trim();
                const label = !v ? "–" : q.qtype === "short" ? "작성" : CIRCLED[Number(v) - 1];
                return (
                  <button
                    key={q.id}
                    type="button"
                    className={`${styles.omrCell} ${v ? styles.omrDone : ""}`}
                    aria-label={`${i + 1}번${v ? ", 푼 문항" : ", 안 푼 문항"}`}
                    onClick={() => document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  >
                    <small>{i + 1}</small>
                    <b>{label}</b>
                  </button>
                );
              })}
            </div>
            {submitted && (
              <p className={`${styles.banner} ${styles.bannerOk}`}>
                <Check size={16} aria-hidden="true" /> 제출 완료! 방송에서 채점한 뒤 결과를 발표해요.
              </p>
            )}
            {canEdit && (
              <>
                <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={submit}>
                  답안 제출
                </button>
                <button type="button" className="btn" onClick={() => setDoodling(true)}>
                  <PencilLine size={16} aria-hidden="true" /> {doodle ? `낙서 고치기 (${doodle.ops.length}획)` : "시험지에 낙서하기"}
                </button>
                <p className={`muted ${styles.fs12} ${styles.m0}`}>
                  한 번 제출하면 고칠 수 없어요.
                </p>
              </>
            )}
            {!isOpen && !submitted && <p className={styles.banner}><span>제출이 마감됐어요.<br />이번 회차엔 제출하지 않았어요.</span></p>}
          </div>
        </Card>
        <Card title="이번 시험" tone="quiet">
          <div className={styles.rows}>
            <div className={styles.row}>
              <span>문항</span>
              <b>{quiz.questions.length}문항 · 맞힌 개수로 순위</b>
            </div>
            {quiz.rewardRanks.length > 0 && (
              <div className={styles.row}>
                <span>보상</span>
                <b className={`${styles.cGold} ${styles.taRight}`}>{quiz.rewardRanks.map((p, i) => `${i + 1}등 ${fmt(p)}P`).join(" · ")}</b>
              </div>
            )}
            <div className={styles.row}>
              <span>제출</span>
              <b className="num">{quiz.participants}명</b>
            </div>
          </div>
        </Card>
      </aside>
    </div>
  );
}

const rankClass = (r: number) => (r === 1 ? styles.gold : r === 2 ? styles.silver : r === 3 ? styles.bronze : "");

function ExamResult({ quiz }: { quiz: ExamView }) {
  const [onlyWrong, setOnlyWrong] = useState(false);
  const mine = quiz.mine;
  const correct = quiz.questions.filter((q) => q.myCorrect).length;
  const killer = useMemo(() => [...quiz.questions].sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0))[0], [quiz.questions]);
  const rows = quiz.questions.map((q, i) => ({ q, no: i + 1 })).filter(({ q }) => !onlyWrong || !q.myCorrect);
  const show = (qtype: QType, v: string | undefined) => (!v ? "–" : qtype === "short" ? v : CIRCLED[Number(v) - 1] ?? v);
  const marks = useMemo(() => Object.fromEntries(quiz.questions.map((q) => [String(q.id), q.myCorrect ?? undefined])), [quiz.questions]);

  return (
    <div className="split">
      <div className="split-main">
        <Card tone="feature">
          {mine ? (
            <div className={styles.score}>
              <div className={`${styles.scoreItem} ${styles.scoreBig}`}>
                <span>맞힌 문항</span>
                <b>
                  {correct}
                  <small> / {quiz.questions.length}</small>
                </b>
              </div>
              <div className={styles.divider} />
              <div className={styles.scoreItem}>
                <span>순위</span>
                <b className={rankClass(mine.rank ?? 0)}>
                  {mine.rank}위<small> / {quiz.participants}명</small>
                </b>
              </div>
              {quiz.myReward && (
                <p className={`${styles.banner} ${styles.bannerOk} ${styles.mlAuto}`}>
                  <Trophy size={16} aria-hidden="true" /> {quiz.myReward.label} 보상 +{fmt(quiz.myReward.amount)}P{quiz.isTest ? " (테스트라 실제 지급 안 됨)" : ""}
                </p>
              )}
            </div>
          ) : (
            <p className={styles.banner}><span>이번 회차엔 제출하지 않았어요.<br />정답과 순위는 아래에서 볼 수 있어요.</span></p>
          )}
        </Card>

        <Card
          title="문항별 결과"
          extra={
            mine && (
              <div className={`segment ${styles.mlAuto}`} role="tablist">
                <button type="button" role="tab" aria-selected={!onlyWrong} onClick={() => setOnlyWrong(false)}>
                  전체
                </button>
                <button type="button" role="tab" aria-selected={onlyWrong} onClick={() => setOnlyWrong(true)}>
                  틀린 문항만
                </button>
              </div>
            )
          }
        >
          <div className={styles.table}>
            <div className={`${styles.tr} ${styles.th}`}>
              <span>번호</span>
              <span>문제</span>
              <span>내 답</span>
              <span>정답</span>
              <span>정답률</span>
            </div>
            {rows.map(({ q, no }) => (
              <div key={q.id} className={`${styles.tr} ${mine && !q.myCorrect ? styles.trWrong : ""}`}>
                <b className={`num ${mine ? (q.myCorrect ? styles.ok : styles.no) : ""}`}>
                  {mine ? (q.myCorrect ? "○" : "✕") : ""} {no}
                </b>
                <span className={styles.ellipsis}>{q.prompt.replace(/__/g, "")}</span>
                <b>{show(q.qtype, mine?.answers[String(q.id)])}</b>
                <b>{show(q.qtype, q.answer)}</b>
                <span className={styles.bar}>
                  <span>
                    <i style={{ width: `${q.rate ?? 0}%` }} />
                  </span>
                  <b className="num">{q.rate ?? 0}%</b>
                </span>
              </div>
            ))}
          </div>
        </Card>

        {mine &&
          (mine.doodle ? (
            <FixedPaper overlay={() => <DoodleLayer doodle={mine.doodle!} />}>
              <ExamPaper title={quiz.title} subtitle={quiz.subtitle} questions={quiz.questions} answers={mine.answers} marks={marks} />
            </FixedPaper>
          ) : (
            <ExamPaper title={quiz.title} subtitle={quiz.subtitle} questions={quiz.questions} answers={mine.answers} marks={marks} />
          ))}
      </div>
      <aside className="split-aside">
        <Card title="이번 회차 순위">
          <ol className={styles.rank}>
            {quiz.ranking.map((r) => (
              <li key={r.rank} className={r.isMe ? styles.me : ""}>
                <b className={`${styles.rankNo} ${rankClass(r.rank)}`}>{r.rank}</b>
                <span className={styles.rankName}>{r.name}</span>
                <b className="num">{r.score}개</b>
              </li>
            ))}
          </ol>
          <p className={`muted ${styles.fs12} ${styles.mt10}`}>
            맞힌 개수가 같으면 먼저 제출한 사람이 위예요.
          </p>
        </Card>
        {killer && (
          <Card title="킬러 문항">
            <div className={styles.killer}>
              <b>
                {quiz.questions.indexOf(killer) + 1}. <Prompt text={killer.prompt} />
              </b>
              <span className={`muted ${styles.fs13}`}>
                정답률 <b className="num">{killer.rate}%</b>
              </span>
            </div>
          </Card>
        )}
      </aside>
    </div>
  );
}

// 단답형 답 칸 — 한 줄 입력처럼 쓰되(줄바꿈 X) 길면 다음 줄로 넘어가며 칸이 늘어남.
// 예전엔 한 줄짜리 input이라 긴 답(번외 "남길 말" 등)이 시험지·채점 화면에서 잘려 보였음.
function ShortAnswer({ value, editable, onChange }: { value: string; editable: boolean; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return (
    <textarea
      ref={ref}
      className={styles.shortInput}
      rows={1}
      maxLength={100}
      value={value}
      readOnly={!editable}
      placeholder={editable ? "여기에 적어요" : "안 적음"}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.preventDefault();
      }}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
    />
  );
}

