// 유진 어워드(0153_award.sql). 전부 POST { action, ... }.
// 지금 띄울 화면은 award_public 테이블을 화면이 직접 읽음(실시간). 득표수는 발표 전엔 관리자에게도 안 내려줌(조작판이 방송에 비쳐도 안전).
//
// now   {}                → { now }           (로그인 없이 — 방송 화면이 남은 시간을 맞추는 용)
// state {}                → 시청자: { now, myVote } / 관리자: { now, cats: [{ ...상, clips }] }
// vote  { clipId }        → { ok }            (마감 전까지 바꿀 수 있음)
// 관리자: save { id?, catId, title, nick, src } / del { id } / move { id, dir } / upload { fileName, sizeBytes }
//         show { scene, catId?, n?, sec?, clipId? } / play { cmd } / close / extend { sec } / revote { sec } / open { on } / reset

import { getAdminClient, type Admin } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { OWNER_CHANNEL_ID } from "../_shared/config.ts";

const BUCKET = "award-clips";
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_CLIPS = 6; // 투표 화면에 한 번에 들어가는 개수
const YOUTUBE = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/|youtu\.be\/)\S+$/;
const FILE = /^[0-9a-f-]{36}\.(mp4|webm)$/;

type Clip = { id: number; cat_id: number; pos: number; title: string; nick: string; src: string };
type Cat = { id: number; name: string; descr: string; pick: boolean; vote_ends_at: string | null; winner_id: number | null; winner_pct: number | null };
type Row = Record<string, unknown>;

// deno-lint-ignore no-explicit-any
function must<T>(what: string, r: { data: any; error: { message: string } | null }): T {
  if (r.error) throw new Error(`${what} 실패: ${r.error.message}`);
  return r.data as T;
}
const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const secs = (v: unknown) => Math.min(600, Math.max(10, Math.round(Number(v)) || 60));
const bad = (error: string, extra: Row = {}) => json({ error, ...extra }, 400);
const after = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();

async function load(admin: Admin) {
  const [cats, clips] = await Promise.all([
    admin.from("award_cats").select("*").order("id"),
    admin.from("award_clips").select("id, cat_id, pos, title, nick, src").order("pos").order("id"),
  ]);
  const all = must<Clip[]>("후보 조회", clips);
  return must<Cat[]>("상 조회", cats).map((c) => ({ ...c, clips: all.filter((x) => x.cat_id === c.id) }));
}
type Full = Awaited<ReturnType<typeof load>>[number];

const setPublic = async (admin: Admin, patch: Row) => {
  must("공개 상태 저장", await admin.from("award_public").update(patch).eq("id", 1));
  return json({ ok: true });
};
const setCat = async (admin: Admin, id: number, patch: Row) => must("상 저장", await admin.from("award_cats").update(patch).eq("id", id));
const current = async (admin: Admin) => must<Row>("공개 상태 조회", await admin.from("award_public").select("*").eq("id", 1).single());

async function countVotes(admin: Admin, catId: number) {
  const votes = must<{ clip_id: number }[]>("투표 조회", await admin.from("award_votes").select("clip_id").eq("cat_id", catId));
  const by = new Map<number, number>();
  for (const v of votes) by.set(v.clip_id, (by.get(v.clip_id) ?? 0) + 1);
  return { by, total: votes.length };
}

// 투표를 새로 엶(이전 표는 지움)
async function openVote(admin: Admin, cat: Full, sec: number) {
  const ends = after(sec);
  must("투표 비우기", await admin.from("award_votes").delete().eq("cat_id", cat.id));
  await setCat(admin, cat.id, { vote_ends_at: ends, winner_id: null, winner_pct: null });
  return ends;
}

async function show(admin: Admin, body: Row) {
  const cats = await load(admin);
  const scene = body.scene;
  if (scene === "open") return await setPublic(admin, { scene, cat_id: null, n: 0, votes: 0, vote_ends_at: null, cmd: "pause", data: { cats: cats.map((c) => ({ name: c.name, descr: c.descr })) } });
  if (scene === "fin") {
    const wins = cats.flatMap((c) => {
      const w = c.clips.find((x) => x.id === c.winner_id);
      return w ? [{ name: c.name, title: w.title, nick: w.nick }] : [];
    });
    return await setPublic(admin, { scene, cat_id: null, n: 0, votes: 0, vote_ends_at: null, cmd: "pause", data: { wins } });
  }

  const cat = cats.find((c) => c.id === body.catId);
  if (!cat || !cat.clips.length) return bad("invalid_request");
  // 후보가 있는 상끼리만 순서를 셈
  const used = cats.filter((c) => c.clips.length);
  const base = { no: used.indexOf(cat) + 1, of: used.length, name: cat.name, descr: cat.descr, pick: cat.pick, total: cat.clips.length };
  const common = { scene, cat_id: cat.id, n: 0, votes: 0, vote_ends_at: null, cmd: "pause" };

  if (scene === "intro") return await setPublic(admin, { ...common, data: base });
  if (scene === "clip") {
    const n = Number(body.n);
    const c = cat.clips[n - 1];
    if (!c) return bad("invalid_request");
    const p = await current(admin);
    return await setPublic(admin, { ...common, n, cmd: "play", cmd_rev: Number(p.cmd_rev) + 1, data: { ...base, title: c.title, nick: c.nick, src: c.src } });
  }
  if (scene === "vote") {
    if (cat.pick) return bad("invalid_request");
    if (cat.clips.length < 2) return bad("need_two");
    // 이미 열었던 투표면 그대로 보여주기만 함(다시 하려면 revote)
    const ends = cat.vote_ends_at ?? (await openVote(admin, cat, secs(body.sec)));
    const { total } = await countVotes(admin, cat.id);
    return await setPublic(admin, { ...common, votes: total, vote_ends_at: ends, data: { ...base, clips: cat.clips.map((c) => ({ id: c.id, title: c.title, src: c.src })) } });
  }
  if (scene === "win") {
    const { by, total } = cat.pick ? { by: new Map<number, number>(), total: 0 } : await countVotes(admin, cat.id);
    if (!cat.pick && cat.clips.length > 1 && (!cat.vote_ends_at || Date.parse(cat.vote_ends_at) > Date.now())) return bad("voting");
    const max = Math.max(...cat.clips.map((c) => by.get(c.id) ?? 0));
    const top = cat.clips.filter((c) => (by.get(c.id) ?? 0) === max);
    // 1위가 하나면 그대로. 동점이거나 직접 고르는 상이면 유진이 고른 후보
    const win = top.find((c) => c.id === body.clipId) ?? top.find((c) => c.id === cat.winner_id) ?? (top.length === 1 ? top[0] : null);
    if (!win) return bad("choose", { ids: top.map((c) => c.id) });
    const pct = (id: number) => (total ? Math.round(((by.get(id) ?? 0) * 100) / total) : null);
    await setCat(admin, cat.id, { winner_id: win.id, winner_pct: pct(win.id) });
    const others = cat.clips.map((c, i) => ({ n: i + 1, id: c.id, title: c.title, pct: pct(c.id) })).filter((c) => c.id !== win.id);
    if (total) others.sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
    return await setPublic(admin, { ...common, votes: total, data: { ...base, title: win.title, nick: win.nick, src: win.src, pct: pct(win.id), others } });
  }
  return bad("invalid_request");
}

async function dropFile(admin: Admin, src: string) {
  if (!FILE.test(src)) return;
  const { error } = await admin.storage.from(BUCKET).remove([src]);
  if (error) console.error(`영상 삭제 실패: ${error.message}`);
}

async function save(admin: Admin, body: Row) {
  const title = clean(body.title);
  const nick = clean(body.nick);
  const src = clean(body.src);
  if (!title || title.length > 24) return bad("invalid_title");
  if (nick.length > 20) return bad("invalid_nick");
  if (src && !FILE.test(src) && !YOUTUBE.test(src)) return bad("invalid_src");
  const cat = (await load(admin)).find((c) => c.id === body.catId);
  if (!cat) return bad("invalid_request");
  if (body.id === undefined) {
    if (cat.clips.length >= MAX_CLIPS) return bad("too_many");
    must("후보 저장", await admin.from("award_clips").insert({ cat_id: cat.id, pos: Date.now(), title, nick, src }));
    return json({ ok: true });
  }
  const old = cat.clips.find((c) => c.id === body.id);
  if (!old) return bad("invalid_request");
  must("후보 저장", await admin.from("award_clips").update({ title, nick, src }).eq("id", old.id));
  if (old.src !== src) await dropFile(admin, old.src);
  return json({ ok: true });
}

async function adminAction(admin: Admin, action: unknown, body: Row): Promise<Response> {
  if (action === "state") return json({ now: Date.now(), cats: await load(admin) });
  if (action === "show") return await show(admin, body);
  if (action === "save") return await save(admin, body);
  if (action === "del" || action === "move") {
    const cat = (await load(admin)).find((c) => c.clips.some((x) => x.id === body.id));
    if (!cat) return bad("invalid_request");
    const i = cat.clips.findIndex((x) => x.id === body.id);
    if (action === "del") {
      must("후보 삭제", await admin.from("award_clips").delete().eq("id", cat.clips[i].id));
      if (cat.winner_id === cat.clips[i].id) await setCat(admin, cat.id, { winner_id: null, winner_pct: null });
      await dropFile(admin, cat.clips[i].src);
      return json({ ok: true });
    }
    const other = cat.clips[i + (body.dir === -1 ? -1 : 1)];
    if (!other) return json({ ok: true });
    must("순서 저장", await admin.from("award_clips").update({ pos: other.pos }).eq("id", cat.clips[i].id));
    must("순서 저장", await admin.from("award_clips").update({ pos: cat.clips[i].pos }).eq("id", other.id));
    return json({ ok: true });
  }
  if (action === "upload") {
    const ext = String(body.fileName ?? "").split(".").pop()!.toLowerCase();
    if (ext !== "mp4" && ext !== "webm") return bad("unsupported_file_type");
    if (typeof body.sizeBytes !== "number" || body.sizeBytes > MAX_BYTES) return bad("file_too_large");
    const up = must<{ path: string; token: string }>("업로드 주소", await admin.storage.from(BUCKET).createSignedUploadUrl(`${crypto.randomUUID()}.${ext}`));
    return json({ path: up.path, token: up.token });
  }
  if (action === "open") return await setPublic(admin, { is_open: body.on === true });
  if (action === "reset") {
    must("투표 비우기", await admin.from("award_votes").delete().gte("cat_id", 0));
    must("상 초기화", await admin.from("award_cats").update({ vote_ends_at: null, winner_id: null, winner_pct: null }).gte("id", 0));
    return await show(admin, { scene: "open" });
  }

  const p = await current(admin);
  if (action === "play") {
    if (!["play", "pause", "restart"].includes(String(body.cmd))) return bad("invalid_request");
    return await setPublic(admin, { cmd: body.cmd, cmd_rev: Number(p.cmd_rev) + 1 });
  }
  // 여기부터는 투표 화면에서만
  if (p.scene !== "vote") return bad("invalid_request");
  const catId = Number(p.cat_id);
  if (action === "revote") {
    const cat = (await load(admin)).find((c) => c.id === catId)!;
    return await setPublic(admin, { votes: 0, vote_ends_at: await openVote(admin, cat, secs(body.sec)) });
  }
  const left = Date.parse(String(p.vote_ends_at)) - Date.now();
  if (left <= 0) return bad("closed");
  if (action === "close" || action === "extend") {
    const ends = action === "close" ? new Date().toISOString() : after(left / 1000 + secs(body.sec));
    await setCat(admin, catId, { vote_ends_at: ends });
    return await setPublic(admin, { vote_ends_at: ends });
  }
  return bad("invalid_request");
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = (await req.json().catch(() => ({}))) as Row;
  const action = body?.action;
  if (action === "now") return json({ now: Date.now() });

  try {
    const me = (await requireSession(req))?.channelId;
    if (!me) return json({ error: "unauthorized" }, 401);
    const admin = getAdminClient();
    if (me === OWNER_CHANNEL_ID) return await adminAction(admin, action, body);

    const user = must<{ banned: boolean } | null>("유저 조회", await admin.from("users").select("banned").eq("channel_id", me).maybeSingle());
    if (!user) return json({ error: "unauthorized" }, 401);
    if (user.banned) return json({ error: "banned" }, 403);
    if (must<boolean>("횟수 확인", await admin.rpc("rate_limit_hit", { p_key: `award:${me}`, p_window_sec: 10, p_max: 30 })) !== true) return json({ error: "too_fast" }, 429);

    if (action === "state") {
      const p = await current(admin);
      const mine = p.cat_id === null ? null : must<{ clip_id: number } | null>("내 투표 조회", await admin.from("award_votes").select("clip_id").eq("cat_id", p.cat_id).eq("channel_id", me).maybeSingle());
      return json({ now: Date.now(), myVote: mine?.clip_id ?? null });
    }
    if (action === "vote") {
      if (!Number.isSafeInteger(body.clipId)) return bad("invalid_request");
      const d = must<Row>("투표", await admin.rpc("award_vote", { p_channel: me, p_clip: body.clipId }));
      return json(d, d.error ? 400 : 200);
    }
    return bad("invalid_request");
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "award_failed" }, 500);
  }
});
