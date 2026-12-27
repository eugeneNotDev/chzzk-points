// 금지어 저챗(0142_taboo.sql). 전부 POST { action, ... }.
// 금지어·후보·제보 단어는 유진(관리자) 계정으로 부르면 절대 안 내려줌 — 판이 끝나고 승패가 났을 때만 공개.
// 적발 횟수·남은 시간처럼 누구나 봐도 되는 값은 taboo_public 테이블을 화면이 직접 읽음(실시간).
//
// tick    {}                    → { ok }   (로그인 없이 — 투표·판 시간이 다 됐으면 넘김)
// state   {}                    → 시청자: { now, suggestCount, mine, game }  / 관리자: { now, admin: true, suggestCount, game }
// suggest { word, line }        → { ok }   (단어 5글자까지, 한 사람이 아직 안 쓴 단어 5개까지)
// unsuggest { id }              → { ok }   (내가 낸 단어 지우기 — 아직 후보로 안 나온 것만)
// vote    { gameId, wordId }    → { ok }
// flag    { gameId, wordId }    → { ok, removed }  (이 단어 빼기)
// report  { gameId }            → { ok, count, need } | { ok, caught, catches } | { ok, late }
// 관리자: new { pay, voteSec, playSec } / start { gameId } / pause { gameId, on } / lock { gameId } / guess { gameId, text } / giveup { gameId } / redraw {} / cancel {}

import { getAdminClient, type Admin } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { OWNER_CHANNEL_ID } from "../_shared/config.ts";

const MAX_WORD = 5;
const MAX_LINE = 40;
const MAX_MINE = 5;
// 끝난 판의 결과는 10분 동안 보여줌
const RESULT_MS = 10 * 60_000;
// 흔한 욕설·비하 표현은 제보 단계에서 막음(나머지는 투표 화면의 "이 단어 빼기"로)
const BLOCKED = /[시씨쉬]+[이]*[발팔빨벌]|ㅅㅂ|ㅆㅂ|[병뼝]+[신싄]|ㅂㅅ|지랄|ㅈㄹ|좆|좃|존나|졸라|ㅈㄴ|개새|새끼|ㅅㄲ|씹|섹스|야동|느금|니애미|애미|애비|엠창|창녀|창년|걸레|한남|한녀|김치녀|된장녀|틀딱|급식충|장애|자살|강간|노무현|일베|메갈|fuck|shit|sex|bitch/i;

// 문장 속에선 평범한 말일 수 있어서("해보지 않은") 단어 하나로 냈을 때만 막음
const BLOCKED_WORD = /^(보지|자지)$/;

const norm = (s: string) => s.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]/g, "").toLowerCase();
// 범위(투표 10~300초, 저챗 1분~3시간)는 taboo_new가 맞춤
const secs = (v: unknown, fallback: number) => (typeof v === "number" && Number.isSafeInteger(v) ? Math.min(Math.max(v, 0), 86_400) : fallback);
const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

async function allowed(admin: Admin, key: string, windowSec: number, max: number) {
  const { data, error } = await admin.rpc("rate_limit_hit", { p_key: key, p_window_sec: windowSec, p_max: max });
  if (error) {
    console.error(`rate_limit_hit 실패: ${error.message}`);
    return true;
  }
  return data === true;
}

function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

async function rpc(admin: Admin, fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw new Error(`${fn} 실패: ${error.message}`);
  const d = (data ?? { ok: true }) as Record<string, unknown>;
  return json(d, d.error ? 400 : 200);
}

type Game = { id: number; status: string; pay: boolean; play_sec: number; word_id: number | null; guesses: string[]; winner: string | null; ended_at: string | null; catches: number };

async function latestGame(admin: Admin): Promise<Game | null> {
  const { data, error } = await admin
    .from("taboo_games")
    .select("id, status, pay, play_sec, word_id, guesses, winner, ended_at, catches")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`taboo_games 조회 실패: ${error.message}`);
  const g = data as Game | null;
  if (!g) return null;
  if (g.status === "end" && (!g.winner || Date.now() - Date.parse(g.ended_at ?? "") > RESULT_MS)) return null;
  return g;
}

async function wordOf(admin: Admin, id: number | null) {
  if (id === null) return null;
  const { data, error } = await admin.from("taboo_words").select("word, line").eq("id", id).maybeSingle();
  if (error) throw new Error(`taboo_words 조회 실패: ${error.message}`);
  return data as { word: string; line: string | null } | null;
}

async function suggestCount(admin: Admin) {
  const { count } = await admin
    .from("taboo_words")
    .select("id", { count: "exact", head: true })
    .not("channel_id", "is", null)
    .is("used_at", null)
    .eq("hidden", false);
  return count ?? 0;
}

async function count(admin: Admin, table: string, gameId: number) {
  const { count: n } = await admin.from(table).select("channel_id", { count: "exact", head: true }).eq("game_id", gameId);
  return n ?? 0;
}

// 관리자용 — 단어에 관한 건 개수만. 끝난 판이면 금지어까지
async function adminState(admin: Admin) {
  const [g, suggestions] = await Promise.all([latestGame(admin), suggestCount(admin)]);
  if (!g) return json({ now: Date.now(), admin: true, suggestCount: suggestions, game: null });
  const [seen, votes, word] = await Promise.all([
    count(admin, "taboo_seen", g.id),
    count(admin, "taboo_votes", g.id),
    g.status === "end" ? wordOf(admin, g.word_id) : Promise.resolve(null),
  ]);
  return json({
    now: Date.now(),
    admin: true,
    suggestCount: suggestions,
    game: { id: g.id, status: g.status, pay: g.pay, playSec: g.play_sec, guesses: g.guesses, winner: g.winner, seen, votes, word: word?.word ?? null },
  });
}

async function viewerState(admin: Admin, me: string) {
  const [g, suggestions, { data: mine, error: mErr }] = await Promise.all([
    latestGame(admin),
    suggestCount(admin),
    admin.from("taboo_words").select("id, word, rewarded_at").eq("channel_id", me).is("used_at", null).eq("hidden", false).order("id"),
  ]);
  if (mErr) throw new Error(`taboo_words 조회 실패: ${mErr.message}`);
  const base = {
    now: Date.now(),
    suggestCount: suggestions,
    mine: (mine ?? []).map((w: { id: number; word: string; rewarded_at: string | null }) => ({ id: w.id, word: w.word, picked: !!w.rewarded_at })),
  };
  if (!g) return json({ ...base, game: null });

  if (g.status !== "end") {
    // 보고 있는 네루로 셈(적발에 필요한 인원 계산용)
    const { error } = await admin.from("taboo_seen").upsert({ game_id: g.id, channel_id: me, seen_at: new Date().toISOString() });
    if (error) console.error(`taboo_seen 기록 실패: ${error.message}`);
  }
  const game: Record<string, unknown> = { id: g.id, status: g.status, pay: g.pay, winner: g.winner, votes: await count(admin, "taboo_votes", g.id) };

  if (g.status === "vote") {
    const [{ data: cands, error: cErr }, { data: vote }, { data: flags }] = await Promise.all([
      admin.from("taboo_candidates").select("word_id, pos, taboo_words(word, line)").eq("game_id", g.id).eq("removed", false).order("pos"),
      admin.from("taboo_votes").select("word_id").eq("game_id", g.id).eq("channel_id", me).maybeSingle(),
      admin.from("taboo_flags").select("word_id").eq("game_id", g.id).eq("channel_id", me),
    ]);
    if (cErr) throw new Error(`taboo_candidates 조회 실패: ${cErr.message}`);
    const flagged = new Set((flags ?? []).map((f: { word_id: number }) => f.word_id));
    // deno-lint-ignore no-explicit-any
    game.candidates = (cands ?? []).map((c: any) => ({ id: c.word_id, word: c.taboo_words.word, line: c.taboo_words.line, flagged: flagged.has(c.word_id) }));
    game.myVote = vote?.word_id ?? null;
  } else {
    const w = await wordOf(admin, g.word_id);
    game.word = w?.word ?? null;
    game.line = w?.line ?? null;
  }
  if (g.status === "end") {
    const [{ data: pays }, { count: caught }] = await Promise.all([
      admin.from("taboo_pays").select("amount").eq("game_id", g.id).eq("channel_id", me),
      admin.from("taboo_reports").select("win_no", { count: "exact", head: true }).eq("game_id", g.id).eq("channel_id", me).eq("caught", true),
    ]);
    game.guesses = g.guesses;
    game.reward = (pays ?? []).reduce((t: number, p: { amount: number }) => t + p.amount, 0);
    game.myCaught = caught ?? 0;
  }
  return json({ ...base, game });
}

async function suggest(admin: Admin, me: string, body: Record<string, unknown>) {
  if (!(await allowed(admin, `taboo_suggest:${me}`, 60, 10))) return json({ error: "too_fast" }, 429);
  const word = clean(body.word);
  const line = clean(body.line);
  const n = norm(word);
  if (!n || [...word].length > MAX_WORD || !/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9 ]+$/.test(word)) return json({ error: "invalid_word" }, 400);
  if ([...line].length > MAX_LINE) return json({ error: "invalid_line" }, 400);
  if (line && !line.includes(word)) return json({ error: "line_without_word" }, 400);
  if (BLOCKED.test(n) || BLOCKED_WORD.test(n) || BLOCKED.test(norm(line))) return json({ error: "blocked" }, 400);

  const { count: mine } = await admin.from("taboo_words").select("id", { count: "exact", head: true }).eq("channel_id", me).is("used_at", null).eq("hidden", false);
  if ((mine ?? 0) >= MAX_MINE) return json({ error: "too_many" }, 400);
  const { error } = await admin.from("taboo_words").insert({ word, norm: n, line: line || null, channel_id: me });
  if (error) {
    if (error.code === "23505") return json({ error: "duplicate" }, 409);
    throw new Error(`제보 저장 실패: ${error.message}`);
  }
  return json({ ok: true });
}

async function unsuggest(admin: Admin, me: string, body: Record<string, unknown>) {
  const id = Number(body.id);
  if (!Number.isSafeInteger(id)) return json({ error: "invalid_request" }, 400);
  const { count: used } = await admin.from("taboo_candidates").select("word_id", { count: "exact", head: true }).eq("word_id", id);
  if (used) return json({ error: "already_candidate" }, 400);
  const { error } = await admin.from("taboo_words").delete().eq("id", id).eq("channel_id", me).is("used_at", null);
  if (error) throw new Error(`제보 삭제 실패: ${error.message}`);
  return json({ ok: true });
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const session = await requireSession(req);
  const me = session?.channelId ?? null;
  const isAdmin = me === OWNER_CHANNEL_ID;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = body?.action;

  try {
    const admin = getAdminClient();
    if (action === "tick") {
      if (!(await allowed(admin, `taboo_tick:${me ?? clientIp(req)}`, 60, 60))) return json({ error: "too_fast" }, 429);
      return await rpc(admin, "taboo_tick");
    }

    if (!me) return json({ error: "unauthorized" }, 401);
    const { data: user } = await admin.from("users").select("banned").eq("channel_id", me).maybeSingle();
    if (!user) return json({ error: "unauthorized" }, 401);
    if (user.banned) return json({ error: "banned" }, 403);
    if (!(await allowed(admin, `taboo:${me}`, 10, 40))) return json({ error: "too_fast" }, 429);

    const p_game = Number(body.gameId);
    const okGame = Number.isSafeInteger(p_game);

    if (isAdmin) {
      if (action === "state") return await adminState(admin);
      if (action === "new") return await rpc(admin, "taboo_new", { p_pay: body.pay === true, p_vote_sec: secs(body.voteSec, 60), p_play_sec: secs(body.playSec, 1800) });
      if (action === "redraw") return await rpc(admin, "taboo_redraw");
      if (!okGame) return json({ error: "invalid_request" }, 400);
      if (action === "start") return await rpc(admin, "taboo_start", { p_game });
      if (action === "pause") return await rpc(admin, "taboo_pause", { p_game, p_on: body.on === true });
      if (action === "lock") return await rpc(admin, "taboo_lock", { p_game });
      if (action === "guess") return await rpc(admin, "taboo_guess", { p_game, p_text: clean(body.text).slice(0, 20) });
      // 포기하고 공개 — 저챗 중에만 네루 승리로 끝남. cancel은 승패 없이 접음(금지어 비공개)
      if (action === "giveup") {
        const g = await latestGame(admin);
        if (g?.id !== p_game || g.status !== "play") return json({ error: "closed" }, 400);
        return await rpc(admin, "taboo_finish", { p_game, p_winner: "neru" });
      }
      if (action === "cancel") return await rpc(admin, "taboo_finish", { p_game, p_winner: null });
      return json({ error: "forbidden" }, 403); // 투표·신고·제보는 유진 계정으로는 못 함
    }

    if (action === "state") return await viewerState(admin, me);
    if (action === "suggest") return await suggest(admin, me, body);
    if (action === "unsuggest") return await unsuggest(admin, me, body);
    if (!okGame) return json({ error: "invalid_request" }, 400);
    if (action === "report") return await rpc(admin, "taboo_report", { p_game, p_channel: me });
    const p_word = Number(body.wordId);
    if (!Number.isSafeInteger(p_word)) return json({ error: "invalid_request" }, 400);
    if (action === "vote") return await rpc(admin, "taboo_vote", { p_game, p_channel: me, p_word });
    if (action === "flag") return await rpc(admin, "taboo_flag", { p_game, p_channel: me, p_word });
    return json({ error: "invalid_request" }, 400);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "taboo_failed" }, 500);
  }
});
