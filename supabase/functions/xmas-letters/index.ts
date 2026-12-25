// 크리스마스 편지 트리(0132_xmas_letters.sql). 전부 POST { action, ... }.
// 편지 내용·사진은 쓴 사람 본인과 관리자만 볼 수 있음 — 트리(별) 목록에는 닉네임·별빛·날짜·사진 장수만 나감.
// 유진의 편지는 편지가 30통 모이거나 관리자가 열면(published_at) 모두에게 공개.
//
// tree          {}                                   → { count, goal, deadline, closed, serverNow, stars, mine, ownerOpen }  (로그인 없이도 됨)
// owner-letter  {}                                   → { open, body }  (30통 전엔 관리자만 내용을 받음)
// upload-urls   { files: [{fileName,sizeBytes}] }   → { uploads: [{path,token}] }
// save          { body, images, anonymous, color, twinkle } → { ok, rewarded }  (처음 걸 때만 1,225P)
// admin-list    {}                                   → { letters: [...] }  (관리자 — 실제 닉네임·내용·사진)
// admin-owner   { body }                             → { ok }  (관리자 — 유진의 편지 저장)
// admin-delete  { id }                               → { ok }  (관리자 — 편지 지우기, 받은 1,225P 회수. 테스트 편지 정리용)
// admin-live    {}                                   → { key }  (관리자 — 방송 화면 주소에 넣는 열쇠)
// admin-show    { id|null, open, photo, page, seq } — id 0은 유진의 편지
//                     → { ok, obs }  (관리자 — 방송 화면에 띄울 편지. obs: 방송 화면이 지금 연결돼 있는지)
// admin-publish {}                                   → { ok }  (관리자 — 30통이 안 됐어도 유진의 편지를 모두에게 공개)
// live-show     { key, have }                        → { show }  (방송 화면 — 열쇠가 맞을 때만. have: 이미 받은 편지 번호면 내용은 빼고 보냄)
// 오류: 400 invalid_* / 401 unauthorized / 403 forbidden|banned|closed / 429 too_fast

import { getAdminClient, type Admin } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { OWNER_CHANNEL_ID } from "../_shared/config.ts";

const BUCKET = "xmas-letters";
const GOAL = 30;
const REWARD = 1225;
const DEADLINE = Date.parse("2026-12-25T19:00:00+09:00");
const MAX_BODY = 500;
const MAX_OWNER_BODY = 3000;
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_EXT = new Set(["jpg", "jpeg", "png", "gif", "webp"]);
const SIGN_SEC = 60 * 60;

type Letter = {
  id: number;
  channel_id: string;
  body: string;
  images: string[];
  anonymous: boolean;
  color: number;
  twinkle: number;
  created_at: string;
  updated_at: string;
};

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

async function signed(admin: Admin, paths: string[]) {
  if (!paths.length) return [];
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrls(paths, SIGN_SEC);
  if (error) throw new Error(`signed url 실패: ${error.message}`);
  return (data ?? []).map((d: { signedUrl: string | null }) => d.signedUrl ?? "").filter(Boolean);
}

async function names(admin: Admin, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const { data } = await admin.from("users").select("channel_id, channel_name").in("channel_id", ids);
  return new Map((data ?? []).map((u: { channel_id: string; channel_name: string | null }) => [u.channel_id, u.channel_name ?? "네루"]));
}

async function allLetters(admin: Admin) {
  const { data, error } = await admin.from("xmas_letters").select("*").order("created_at").order("id");
  if (error) throw new Error(`xmas_letters 조회 실패: ${error.message}`);
  return (data ?? []) as Letter[];
}

async function tree(admin: Admin, me: string | null) {
  const letters = await allLetters(admin);
  const { data: ownerLetterRow } = await admin.from("xmas_owner_letter").select("published_at").eq("id", 1).maybeSingle();
  const nm = await names(admin, letters.filter((l) => !l.anonymous || l.channel_id === me).map((l) => l.channel_id));
  const stars = letters.map((l) => ({
    id: l.id,
    nick: l.anonymous ? "익명의 네루" : nm.get(l.channel_id) ?? "네루",
    color: l.color,
    twinkle: l.twinkle,
    at: l.created_at,
    photos: l.images.length,
    mine: l.channel_id === me,
  }));
  const own = me ? letters.find((l) => l.channel_id === me) : undefined;
  const mine = own
    ? { id: own.id, body: own.body, images: own.images, imageUrls: await signed(admin, own.images), anonymous: own.anonymous, color: own.color, twinkle: own.twinkle, at: own.created_at, updatedAt: own.updated_at }
    : null;
  return json({
    count: letters.length,
    goal: GOAL,
    reward: REWARD,
    deadline: new Date(DEADLINE).toISOString(),
    closed: Date.now() >= DEADLINE,
    serverNow: new Date().toISOString(),
    ownerOpen: letters.length >= GOAL || !!ownerLetterRow?.published_at,
    stars,
    mine,
  });
}

async function ownerLetter(admin: Admin, isAdmin: boolean) {
  const { count } = await admin.from("xmas_letters").select("id", { count: "exact", head: true });
  const { data } = await admin.from("xmas_owner_letter").select("body, updated_at, published_at").eq("id", 1).maybeSingle();
  const open = (count ?? 0) >= GOAL || !!data?.published_at;
  if (!open && !isAdmin) return json({ open: false, body: null });
  return json({ open, body: data?.body ?? "", updatedAt: data?.updated_at ?? null });
}

async function uploadUrls(admin: Admin, body: any, me: string) {
  if (Date.now() >= DEADLINE) return json({ error: "closed" }, 403);
  const files = body.files;
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_IMAGES) return json({ error: "invalid_files" }, 400);
  if (!(await allowed(admin, `xmas_upload:${me}`, 600, 10))) return json({ error: "too_fast" }, 429);
  const uploads = [];
  for (const f of files) {
    const name = typeof f?.fileName === "string" ? f.fileName : "";
    const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
    if (!IMAGE_EXT.has(ext)) return json({ error: "unsupported_file_type" }, 400);
    if (typeof f.sizeBytes !== "number" || f.sizeBytes > MAX_IMAGE_BYTES) return json({ error: "file_too_large" }, 400);
    const path = `letters/${me}/${crypto.randomUUID()}.${ext}`;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error) throw new Error(`signed upload url 실패: ${error.message}`);
    uploads.push({ path: data.path, token: data.token });
  }
  return json({ uploads });
}

async function save(admin: Admin, body: any, me: string) {
  if (Date.now() >= DEADLINE) return json({ error: "closed" }, 403);
  if (!(await allowed(admin, `xmas_save:${me}`, 60, 10))) return json({ error: "too_fast" }, 429);
  const text = typeof body.body === "string" ? body.body.replace(/\r\n/g, "\n").trim() : "";
  if (text.length > MAX_BODY) return json({ error: "invalid_body" }, 400);
  const images: string[] = Array.isArray(body.images) ? body.images : [];
  const prefix = `letters/${me}/`;
  if (
    images.length > MAX_IMAGES ||
    new Set(images).size !== images.length ||
    !images.every((p) => typeof p === "string" && p.startsWith(prefix) && /^[0-9a-f-]{36}\.(jpg|jpeg|png|gif|webp)$/.test(p.slice(prefix.length)))
  ) {
    return json({ error: "invalid_images" }, 400);
  }
  if (!text && !images.length) return json({ error: "empty" }, 400);
  const color = Number(body.color);
  const twinkle = Number(body.twinkle);
  if (!Number.isInteger(color) || color < 0 || color > 5 || !Number.isInteger(twinkle) || twinkle < 0 || twinkle > 2) {
    return json({ error: "invalid_style" }, 400);
  }
  const anonymous = body.anonymous === true;

  const { data: old } = await admin.from("xmas_letters").select("id, images").eq("channel_id", me).maybeSingle();
  if (old) {
    const { error } = await admin
      .from("xmas_letters")
      .update({ body: text, images, anonymous, color, twinkle, updated_at: new Date().toISOString() })
      .eq("id", old.id);
    if (error) throw new Error(`편지 수정 실패: ${error.message}`);
    const removed = (old.images as string[]).filter((p) => !images.includes(p));
    if (removed.length) await admin.storage.from(BUCKET).remove(removed);
    return json({ ok: true, rewarded: 0 });
  }
  const { error } = await admin.from("xmas_letters").insert({ channel_id: me, body: text, images, anonymous, color, twinkle });
  if (error) {
    // 동시에 두 번 눌렀을 때(unique) — 이미 걸린 편지가 있음
    if (error.code === "23505") return json({ error: "already" }, 409);
    throw new Error(`편지 저장 실패: ${error.message}`);
  }
  const { error: lErr } = await admin.from("points_ledger").insert({ channel_id: me, amount: REWARD, reason: "크리스마스 편지 트리 보상" });
  if (lErr) {
    await admin.from("xmas_letters").delete().eq("channel_id", me);
    throw new Error(`편지 보상 지급 실패: ${lErr.message}`);
  }
  return json({ ok: true, rewarded: REWARD });
}

async function adminList(admin: Admin) {
  const letters = await allLetters(admin);
  const nm = await names(admin, letters.map((l) => l.channel_id));
  const out = [];
  for (const l of letters) {
    out.push({
      id: l.id,
      realNick: nm.get(l.channel_id) ?? "네루",
      anonymous: l.anonymous,
      body: l.body,
      imageUrls: await signed(admin, l.images),
      color: l.color,
      at: l.created_at,
      updatedAt: l.updated_at,
    });
  }
  return json({ letters: out });
}

async function adminOwner(admin: Admin, body: any) {
  const text = typeof body.body === "string" ? body.body.replace(/\r\n/g, "\n").trim() : "";
  if (text.length > MAX_OWNER_BODY) return json({ error: "invalid_body" }, 400);
  const { error } = await admin.from("xmas_owner_letter").upsert({ id: 1, body: text, updated_at: new Date().toISOString() });
  if (error) throw new Error(`유진 편지 저장 실패: ${error.message}`);
  return json({ ok: true });
}

async function adminDelete(admin: Admin, body: any) {
  const id = Number(body.id);
  if (!Number.isSafeInteger(id) || id <= 0) return json({ error: "invalid_id" }, 400);
  const { data: l } = await admin.from("xmas_letters").select("channel_id, images").eq("id", id).maybeSingle();
  if (!l) return json({ error: "not_found" }, 404);
  const { error } = await admin.from("xmas_letters").delete().eq("id", id);
  if (error) throw new Error(`편지 삭제 실패: ${error.message}`);
  if ((l.images as string[]).length) await admin.storage.from(BUCKET).remove(l.images as string[]);
  await admin.from("points_ledger").insert({ channel_id: l.channel_id, amount: -REWARD, reason: "크리스마스 편지 삭제 (보상 회수)" });
  return json({ ok: true });
}

type Live = { owner: boolean; page: number; letter_id: number | null; opened: boolean; photo: number | null; seq: number; live_key: string; seen_at: string | null };

async function liveRow(admin: Admin) {
  const { data, error } = await admin.from("xmas_live").select("*").eq("id", 1).maybeSingle();
  if (error || !data) throw new Error(`xmas_live 조회 실패: ${error?.message ?? "없음"}`);
  return data as Live;
}

async function adminShow(admin: Admin, body: any) {
  const id = body.id === null ? null : Number(body.id);
  if (id !== null && (!Number.isSafeInteger(id) || id < 0)) return json({ error: "invalid_id" }, 400);
  const owner = id === 0;
  const page = Number.isInteger(body.page) && body.page >= 0 && body.page < 100 ? body.page : 0;
  const photo = Number.isInteger(body.photo) && body.photo >= 0 && body.photo < MAX_IMAGES ? body.photo : null;
  const seq = Number(body.seq);
  if (!Number.isSafeInteger(seq)) return json({ error: "invalid_seq" }, 400);
  const { error } = await admin
    .from("xmas_live")
    .update({ letter_id: owner ? null : id, owner, page: owner ? page : 0, opened: id !== null && body.open === true, photo: id === null || owner ? null : photo, seq })
    .eq("id", 1)
    .lt("seq", seq);
  if (error) throw new Error(`방송 화면 바꾸기 실패: ${error.message}`);
  const row = await liveRow(admin);
  return json({ ok: true, obs: !!row.seen_at && Date.now() - Date.parse(row.seen_at) < 30_000 });
}

async function adminPublish(admin: Admin) {
  const { data, error } = await admin.from("xmas_owner_letter").update({ published_at: new Date().toISOString() }).eq("id", 1).select("body");
  if (error) throw new Error(`유진 편지 공개 실패: ${error.message}`);
  return data?.length ? json({ ok: true }) : json({ error: "empty" }, 400);
}

async function liveShow(admin: Admin, body: any, req: Request) {
  const row = await liveRow(admin);
  if (typeof body.key !== "string" || body.key !== row.live_key) {
    if (!(await allowed(admin, `xmas_live:${clientIp(req)}`, 60, 90))) return json({ error: "too_fast" }, 429);
    return json({ error: "bad_key" }, 403);
  }
  if (!row.seen_at || Date.now() - Date.parse(row.seen_at) > 10_000) {
    await admin.from("xmas_live").update({ seen_at: new Date().toISOString() }).eq("id", 1);
  }
  if (row.owner) {
    const state = { id: 0, owner: true, open: row.opened, photo: null, page: row.page };
    if (body.have === 0) return json({ show: state });
    const [{ data }, { count }] = await Promise.all([
      admin.from("xmas_owner_letter").select("body, updated_at").eq("id", 1).maybeSingle(),
      admin.from("xmas_letters").select("id", { count: "exact", head: true }),
    ]);
    return json({ show: { ...state, n: 0, total: count ?? 0, nick: "유진", color: 0, at: data?.updated_at ?? "", body: data?.body ?? "", imageUrls: [] } });
  }
  if (row.letter_id === null) return json({ show: null });
  const state = { id: row.letter_id, open: row.opened, photo: row.photo };
  if (body.have === row.letter_id) return json({ show: state });
  const letters = await allLetters(admin);
  const n = letters.findIndex((l) => l.id === row.letter_id);
  if (n < 0) return json({ show: null });
  const l = letters[n];
  const nick = l.anonymous ? "익명의 네루" : (await names(admin, [l.channel_id])).get(l.channel_id) ?? "네루";
  return json({ show: { ...state, n: n + 1, total: letters.length, nick, color: l.color, at: l.created_at, body: l.body, imageUrls: await signed(admin, l.images) } });
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const session = await requireSession(req);
  const me = session?.channelId ?? null;
  const isAdmin = me === OWNER_CHANNEL_ID;
  const body = await req.json().catch(() => ({}));
  const action = body?.action;

  try {
    const admin = getAdminClient();
    if (action === "tree" || action === "owner-letter") {
      if (!(await allowed(admin, `xmas_read:${me ?? clientIp(req)}`, 60, 120))) return json({ error: "too_fast" }, 429);
      return action === "tree" ? await tree(admin, me) : await ownerLetter(admin, isAdmin);
    }

    if (action === "live-show") return await liveShow(admin, body, req);

    if (!me) return json({ error: "unauthorized" }, 401);
    const { data: user } = await admin.from("users").select("channel_id, banned").eq("channel_id", me).maybeSingle();
    if (!user) return json({ error: "unauthorized" }, 401);
    if (user.banned) return json({ error: "banned" }, 403);

    if (action === "upload-urls") return await uploadUrls(admin, body, me);
    if (action === "save") return await save(admin, body, me);
    if (action === "admin-list") return isAdmin ? await adminList(admin) : json({ error: "forbidden" }, 403);
    if (action === "admin-live") return isAdmin ? json({ key: (await liveRow(admin)).live_key }) : json({ error: "forbidden" }, 403);
    if (action === "admin-show") return isAdmin ? await adminShow(admin, body) : json({ error: "forbidden" }, 403);
    if (action === "admin-publish") return isAdmin ? await adminPublish(admin) : json({ error: "forbidden" }, 403);
    if (action === "admin-owner") return isAdmin ? await adminOwner(admin, body) : json({ error: "forbidden" }, 403);
    if (action === "admin-delete") return isAdmin ? await adminDelete(admin, body) : json({ error: "forbidden" }, 403);
    return json({ error: "invalid_action" }, 400);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "xmas_failed" }, 500);
  }
});
