// 운세(0146_luck.sql). 전부 POST { action, ... }.
// 지금 차례·연 칸·띄운 쪽지는 luck_public 테이블을 화면이 직접 읽음(실시간). 여기선 내 상태·쪽지·신청 목록과 바꾸는 일만.
//
// state  {}  → 네루: { mine: { status, ahead } | null, waiting, notes: [{ id, x, at, seen }] }
//              유진: { queue: [{ id, nick }], done: [{ id, nick }], items: 고른 물건 3개 | null, notes }
// join {} / leave {} / picking { n } / choose { cards: [자리 3개] } / note { text }
// 유진만: taking { on } / call { id|null } / finish {} / drop { id } (목록에서 빼기, 이미 본 네루면 다시 신청할 수 있게 풀기)
//         auto {} (대신 뽑기) / door { turn, n } / chat { turn, on, ids } / air { turn, ids }

import { getAdminClient, type Admin } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { OWNER_CHANNEL_ID } from "../_shared/config.ts";

const MAX_NOTE = 100;
const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

async function allowed(admin: Admin, key: string, windowSec: number, max: number) {
  const { data, error } = await admin.rpc("rate_limit_hit", { p_key: key, p_window_sec: windowSec, p_max: max });
  if (error) {
    console.error(`rate_limit_hit 실패: ${error.message}`);
    return true;
  }
  return data === true;
}

async function rpc(admin: Admin, fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw new Error(`${fn} 실패: ${error.message}`);
  const d = (data ?? { ok: true }) as Record<string, unknown>;
  return json(d, d.error ? 400 : 200);
}

async function state(admin: Admin, me: string, isAdmin: boolean) {
  const { data: pub, error: pErr } = await admin.from("luck_public").select("day, turn").eq("id", 1).single();
  if (pErr) throw new Error(`luck_public 조회 실패: ${pErr.message}`);
  const { data, error } = await admin
    .from("luck_turns")
    .select("id, channel_id, status, items, users(channel_name, is_public)")
    .eq("day", pub.day)
    .order("id");
  if (error) throw new Error(`luck_turns 조회 실패: ${error.message}`);
  // deno-lint-ignore no-explicit-any
  const turns = (data ?? []) as any[];
  const now = turns.find((t) => t.id === pub.turn);
  const wait = turns.filter((t) => t.status === "wait");
  let notes: unknown[] = [];
  if (now && (isAdmin || now.channel_id === me)) {
    const { data: n, error: nErr } = await admin.from("luck_notes").select("id, body, seen, created_at").eq("turn_id", now.id).order("id");
    if (nErr) throw new Error(`luck_notes 조회 실패: ${nErr.message}`);
    notes = (n ?? []).map((r) => ({ id: r.id, x: r.body, at: Date.parse(r.created_at), seen: r.seen }));
  }
  if (isAdmin) {
    const row = (t: { id: number; users: { channel_name: string; is_public: boolean } | null }) => ({ id: t.id, nick: t.users?.is_public ? t.users.channel_name : "익명의 네루" });
    return json({ turn: pub.turn, queue: wait.map(row), done: turns.filter((t) => t.status === "done").map(row), items: now?.items ?? null, notes });
  }
  const mine = turns.find((t) => t.channel_id === me);
  // 고른 물건은 방송에서 칸이 열릴 때까지 본인에게도 안 알려줌
  return json({ turn: pub.turn, mine: mine ? { status: mine.status, ahead: wait.filter((t) => t.id < mine.id).length } : null, waiting: wait.length, notes });
}

// 유진은 아직 안 부른 네루나 이미 본 네루를, 네루는 기다리는 자기 신청만 지움
async function drop(admin: Admin, by: { id: number } | { channel: string }) {
  const q = admin.from("luck_turns").delete();
  const { data, error } = await ("id" in by ? q.eq("id", by.id).neq("status", "now") : q.eq("channel_id", by.channel).eq("status", "wait")).select("id");
  if (error) throw new Error(`신청 지우기 실패: ${error.message}`);
  if (!data.length) return json({ error: "changed" }, 400);
  await admin.rpc("luck_ping");
  return json({ ok: true });
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const session = await requireSession(req);
  const me = session?.channelId ?? null;
  if (!me) return json({ error: "unauthorized" }, 401);
  const isAdmin = me === OWNER_CHANNEL_ID;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = body?.action;

  try {
    const admin = getAdminClient();
    const { data: user } = await admin.from("users").select("banned").eq("channel_id", me).maybeSingle();
    if (!user) return json({ error: "unauthorized" }, 401);
    if (user.banned) return json({ error: "banned" }, 403);
    if (!(await allowed(admin, `luck:${me}`, 10, 60))) return json({ error: "too_fast" }, 429);
    const { error: rErr } = await admin.rpc("luck_roll");
    if (rErr) throw new Error(`luck_roll 실패: ${rErr.message}`);

    if (action === "state") return await state(admin, me, isAdmin);

    if (isAdmin) {
      if (action === "taking") {
        const { error } = await admin.from("luck_public").update({ taking: body.on === true }).eq("id", 1);
        if (error) throw new Error(`신청 여닫기 실패: ${error.message}`);
        await admin.rpc("luck_ping");
        return json({ ok: true });
      }
      if (action === "call" && (body.id === null || isId(body.id))) return await rpc(admin, "luck_call", { p_id: body.id });
      if (action === "finish") return await rpc(admin, "luck_finish");
      if (action === "drop" && isId(body.id)) return await drop(admin, { id: body.id });
      if (action === "auto") return await rpc(admin, "luck_choose", { p_channel: null, p_cards: null });
      if (action === "door" && isId(body.turn) && Number.isInteger(body.n)) return await rpc(admin, "luck_door", { p_turn: body.turn, p_n: body.n });
      const ids = Array.isArray(body.ids) && body.ids.length <= 80 && body.ids.every(isId) ? body.ids : null;
      if (action === "chat" && isId(body.turn) && ids) return await rpc(admin, "luck_chat", { p_turn: body.turn, p_on: body.on === true, p_ids: ids });
      if (action === "air" && isId(body.turn) && ids) return await rpc(admin, "luck_air", { p_turn: body.turn, p_ids: ids });
      return json({ error: "forbidden" }, 403);
    }

    if (action === "join") return await rpc(admin, "luck_join", { p_channel: me });
    if (action === "leave") return await drop(admin, { channel: me });
    if (action === "picking" && (body.n === 0 || body.n === 1 || body.n === 2 || body.n === 3)) return await rpc(admin, "luck_picking", { p_channel: me, p_n: body.n });
    if (action === "choose" && Array.isArray(body.cards) && body.cards.length === 3 && body.cards.every((c) => Number.isInteger(c) && c >= 0 && c < 36)) {
      return await rpc(admin, "luck_choose", { p_channel: me, p_cards: body.cards });
    }
    if (action === "note") {
      const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
      if (!text || text.length > MAX_NOTE) return json({ error: "invalid_text" }, 400);
      if (!(await allowed(admin, `luck_note:${me}`, 60, 30))) return json({ error: "too_fast" }, 429);
      return await rpc(admin, "luck_note", { p_channel: me, p_body: text });
    }
    return json({ error: "invalid_request" }, 400);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "luck_failed" }, 500);
  }
});
