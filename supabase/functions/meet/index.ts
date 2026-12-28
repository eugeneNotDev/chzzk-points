// 스케줄 회의(0144_meet.sql). 전부 POST { action, ... }.
// 회의 중인 주·초안·지금 안건은 meet_public 테이블을 화면이 직접 읽음(실시간). 여기선 안건 목록과 바꾸는 일만.
//
// state   {}                     → { items: [{ id, day, title, nick, n, me, mine, status }] }  (찬성 많은 순, 처리된 안건은 뒤로)
// propose { week, day, title, anon } → { ok }   (한 주에 한 사람 3개까지, 올리면 자동으로 찬성. 유진은 채팅에 나온 안건을 대신 적을 수 있게 제한 없음)
// vote    { id }                 → { ok }   (찬성 누르기/취소)
// remove  { id }                 → { ok }   (내가 올린 안건 지우기. 유진은 아무 안건이나 조용히 빼기)
// 유진만: open {} / close {} / decide { id, ok, at } / clear { week, day|null } / sweep { week } / day { week, day, off, time, title, memo } / week { week } / confirm { week }

import { getAdminClient, type Admin } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { OWNER_CHANNEL_ID } from "../_shared/config.ts";

const MAX_TITLE = 14;
const MAX_MINE = 3;
// 방송 화면에 그대로 나가는 글이라 흔한 욕설·비하 표현은 올릴 때 막음(taboo 함수와 같은 목록)
const BLOCKED = /[시씨쉬]+[이]*[발팔빨벌]|ㅅㅂ|ㅆㅂ|[병뼝]+[신싄]|ㅂㅅ|지랄|ㅈㄹ|좆|좃|존나|졸라|ㅈㄴ|개새|새끼|ㅅㄲ|씹|섹스|야동|느금|니애미|애미|애비|엠창|창녀|창년|걸레|한남|한녀|김치녀|된장녀|틀딱|급식충|장애|자살|강간|노무현|일베|메갈|fuck|shit|sex|bitch/i;

const norm = (s: string) => s.replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]/g, "").toLowerCase();
const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const okDay = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 6;
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const kstMonday = () => {
  const d = new Date(Date.now() + 9 * 3600_000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 86400_000).toISOString().slice(0, 10);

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

async function currentWeek(admin: Admin) {
  const { error: rErr } = await admin.rpc("meet_roll");
  if (rErr) throw new Error(`meet_roll 실패: ${rErr.message}`);
  const { data, error } = await admin.from("meet_public").select("week").eq("id", 1).single();
  if (error) throw new Error(`meet_public 조회 실패: ${error.message}`);
  return data.week as string;
}

async function state(admin: Admin, me: string) {
  const week = await currentWeek(admin);
  const { data, error } = await admin
    .from("meet_items")
    .select("id, day, title, channel_id, status, alias, users!meet_items_channel_id_fkey(channel_name, is_public), meet_votes(channel_id)")
    .eq("week", week)
    .neq("status", "hidden");
  if (error) throw new Error(`meet_items 조회 실패: ${error.message}`);
  // deno-lint-ignore no-explicit-any
  const items = (data ?? []).map((r: any) => ({
    id: r.id as number,
    day: r.day as number,
    title: r.title as string,
    nick: (r.alias ?? (r.users?.is_public ? r.users.channel_name : null)) as string | null,
    n: r.meet_votes.length as number,
    me: r.meet_votes.some((v: { channel_id: string }) => v.channel_id === me),
    mine: r.channel_id === me,
    status: r.status as string,
  }));
  items.sort((a, b) => Number(a.status !== "open") - Number(b.status !== "open") || b.n - a.n || a.id - b.id);
  return json({ week, items });
}

async function propose(admin: Admin, me: string, isAdmin: boolean, body: Record<string, unknown>) {
  const title = clean(body.title);
  if (!norm(title) || [...title].length > MAX_TITLE) return json({ error: "invalid_title" }, 400);
  if (!okDay(body.day)) return json({ error: "invalid_day" }, 400);
  if (BLOCKED.test(norm(title))) return json({ error: "blocked" }, 400);
  const alias = isAdmin ? "네루" : body.anon === true ? "익명의 네루" : null; // 방송에 닉네임 대신 보일 이름
  const week = await currentWeek(admin);
  if (body.week !== week) return json({ error: "week_changed" }, 409);
  if (addDays(week, body.day) < kstToday()) return json({ error: "past_day" }, 400);
  const { count } = await admin.from("meet_items").select("id", { count: "exact", head: true }).eq("week", week).eq("channel_id", me);
  if (!isAdmin && (count ?? 0) >= MAX_MINE) return json({ error: "too_many" }, 400);
  const { data, error } = await admin.from("meet_items").insert({ week, day: body.day, title, norm: norm(title), channel_id: me, alias }).select("id").single();
  if (error) {
    if (error.code === "23505") return json({ error: "duplicate" }, 409);
    throw new Error(`안건 저장 실패: ${error.message}`);
  }
  await admin.from("meet_votes").insert({ item_id: data.id, channel_id: me });
  await admin.rpc("meet_ping");
  return json({ ok: true });
}

async function vote(admin: Admin, me: string, id: number) {
  const { data: item } = await admin.from("meet_items").select("status").eq("id", id).maybeSingle();
  if (item?.status !== "open") return json({ error: "closed" }, 400);
  const { data: gone, error } = await admin.from("meet_votes").delete().eq("item_id", id).eq("channel_id", me).select("item_id");
  if (error) throw new Error(`찬성 취소 실패: ${error.message}`);
  if (!gone.length) {
    const { error: e2 } = await admin.from("meet_votes").upsert({ item_id: id, channel_id: me });
    if (e2) throw new Error(`찬성 실패: ${e2.message}`);
  }
  await admin.rpc("meet_ping");
  return json({ ok: true });
}

// 결재판에 이미 끼워진 안건은 못 뺌. 유진이 빼면 기록은 남기고 숨기기만(같은 안건이 또 올라오지 않게)
async function remove(admin: Admin, me: string, isAdmin: boolean, id: number) {
  const { data: pub } = await admin.from("meet_public").select("cur").eq("id", 1).single();
  if ((pub?.cur as { id?: number } | null)?.id === id) return json({ error: "on_desk" }, 400);
  const q = isAdmin
    ? admin.from("meet_items").update({ status: "hidden" }).eq("id", id).eq("status", "open")
    : admin.from("meet_items").delete().eq("id", id).eq("channel_id", me).eq("status", "open");
  const { data, error } = await q.select("id");
  if (error) throw new Error(`안건 빼기 실패: ${error.message}`);
  if (!data.length) return json({ error: "closed" }, 400);
  await admin.rpc("meet_ping");
  return json({ ok: true });
}

async function saveDay(admin: Admin, body: Record<string, unknown>) {
  if (!okDay(body.day)) return json({ error: "invalid_day" }, 400);
  const off = body.off === true;
  const time = body.time === null || off ? null : body.time;
  const title = off ? "" : clean(body.title);
  const memo = clean(body.memo);
  if (time !== null && (typeof time !== "string" || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))) return json({ error: "invalid_time" }, 400);
  if (title.length > 30) return json({ error: "invalid_title" }, 400);
  if (memo.length > 200) return json({ error: "invalid_memo" }, 400);
  return await rpc(admin, "meet_day", { p_week: body.week, p_day: body.day, p_row: { off, time, title, memo } });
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
    if (!(await allowed(admin, `meet:${me}`, 10, 40))) return json({ error: "too_fast" }, 429);

    if (action === "state") return await state(admin, me);
    const id = Number(body.id);
    if (action === "remove") return Number.isSafeInteger(id) ? await remove(admin, me, isAdmin, id) : json({ error: "invalid_request" }, 400);

    if (isAdmin) {
      if (action === "open") return await rpc(admin, "meet_open");
      if (action === "close") return await rpc(admin, "meet_close");
      if (action === "decide" && Number.isSafeInteger(id)) return await rpc(admin, "meet_decide", { p_id: id, p_ok: body.ok === true, p_at: Number.isSafeInteger(body.at) ? body.at : null });
      if (action === "clear" && (body.day === null || okDay(body.day))) return await rpc(admin, "meet_clear", { p_week: body.week, p_day: body.day });
      if (action === "sweep") return await rpc(admin, "meet_sweep", { p_week: body.week });
      if (action === "day") return await saveDay(admin, body);
      if (action === "confirm") return await rpc(admin, "meet_confirm", { p_week: body.week });
      if (action === "week") {
        const mon = kstMonday();
        if (body.week !== mon && body.week !== addDays(mon, 7)) return json({ error: "invalid_request" }, 400);
        return await rpc(admin, "meet_set_week", { p_week: body.week });
      }
      if (action !== "propose") return json({ error: "forbidden" }, 403);
    }

    if (action === "propose") {
      if (!(await allowed(admin, `meet_propose:${me}`, 60, 10))) return json({ error: "too_fast" }, 429);
      return await propose(admin, me, isAdmin, body);
    }
    if (action === "vote" && Number.isSafeInteger(id)) return await vote(admin, me, id);
    return json({ error: "invalid_request" }, 400);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "meet_failed" }, 500);
  }
});
