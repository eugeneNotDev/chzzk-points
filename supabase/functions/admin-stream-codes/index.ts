// 관리자 "방송 코드" 탭 (0047_stream_codes.sql, 0118_stream_code_cards.sql, 0129_stream_code_multi_active.sql). 관리자 세션 필수.
//
// GET ?page=N → { actives: [...], past: [...], page, totalPages, overlayUrl, serverNow }
//   actives: 진행 중인 코드들(먼저 만든 순, 최대 5개) / past: 지난 코드 5개씩 (최신순)
//   overlayUrl: 방송 코드를 띄우는 오버레이 주소(OBS 브라우저 소스에 넣는 주소 — 키 포함)
// POST { action: "create", code?, points, pointsMax?, cards?, maxUses?, minutes? } → 만든 코드 (진행 중인 코드는 그대로 — 여러 개 동시 진행)
//   minutes: 지속 시간(분, 비우면 무제한 — 직접 종료할 때까지) / pointsMax: 있으면 points~pointsMax 랜덤 (0051_stream_code_options.sql)
//   cards: 있으면 카드 뽑기 코드 — 카드 2~10장, 장마다 포인트(0 = 꽝, 한 장 이상은 1P 이상). points·pointsMax는 무시 (0118_stream_code_cards.sql)
// POST { action: "end", id }                        → { ok: true }
// 오류 400: invalid_code / invalid_points / invalid_points_max / invalid_cards / invalid_max_uses / invalid_minutes / not_active
//          / duplicate_code(진행 중인 코드와 같은 글자) / too_many_active(이미 5개 진행 중)

import { getAdminClient } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { OWNER_CHANNEL_ID } from "../_shared/config.ts";
import { broadcastToOverlay, getActiveCodes, getOverlayKey, toStreamCode } from "../_shared/stream-code.ts";

const PAGE_SIZE = 5;
// invalid_points_max가 invalid_points보다 먼저 와야 함(knownError가 앞에서부터 포함 여부로 찾음).
const KNOWN_ERRORS = ["invalid_code", "invalid_points_max", "invalid_points", "invalid_cards", "invalid_max_uses", "invalid_minutes", "not_active", "duplicate_code", "too_many_active"];
const SITE_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "https://eugene4lpha.com";

function knownError(message: string): string | null {
  return KNOWN_ERRORS.find((e) => message.includes(e)) ?? null;
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;

  const session = await requireSession(req);
  if (!session) return json({ error: "unauthorized" }, 401);
  if (session.channelId !== OWNER_CHANNEL_ID) return json({ error: "forbidden" }, 403);

  try {
    const admin = getAdminClient();

    if (req.method === "GET") {
      const pageParam = Number(new URL(req.url).searchParams.get("page") ?? 1);
      const page = Number.isSafeInteger(pageParam) && pageParam > 0 ? pageParam : 1;
      const actives = await getActiveCodes(admin);

      let query = admin
        .from("stream_codes")
        .select("id, code, points, points_max, cards, max_uses, used_count, created_at, expires_at, ended_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      if (actives.length) query = query.not("id", "in", `(${actives.map((a) => a.id).join(",")})`);
      const { data, count, error } = await query;
      if (error) throw new Error(`stream_codes 조회 실패: ${error.message}`);

      const key = await getOverlayKey(admin);
      return json({
        actives: actives.map(toStreamCode),
        past: (data ?? []).map(toStreamCode),
        page,
        totalPages: Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE)),
        overlayUrl: key ? `${SITE_ORIGIN}/overlay.html?key=${key}` : null,
        serverNow: new Date().toISOString(),
      }, 200);
    }

    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const body = await req.json().catch(() => ({}));

    if (body.action === "create") {
      const code = typeof body.code === "string" ? body.code.slice(0, 40) : "";
      const points = Number(body.points);
      const optionalInt = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
      const maxUses = optionalInt(body.maxUses);
      const minutes = optionalInt(body.minutes);
      const pointsMax = optionalInt(body.pointsMax);
      let cards: number[] | null = null;
      if (body.cards !== null && body.cards !== undefined) {
        if (!Array.isArray(body.cards) || body.cards.length < 2 || body.cards.length > 10) return json({ error: "invalid_cards" }, 400);
        const parsed: number[] = body.cards.map(Number);
        if (!parsed.every((c) => Number.isSafeInteger(c) && c >= 0 && c <= 1_000_000) || !parsed.some((c) => c > 0)) {
          return json({ error: "invalid_cards" }, 400);
        }
        cards = parsed;
      }
      if (!cards && !Number.isSafeInteger(points)) return json({ error: "invalid_points" }, 400);
      if (!cards && pointsMax !== null && !Number.isSafeInteger(pointsMax)) return json({ error: "invalid_points_max" }, 400);
      if (maxUses !== null && !Number.isSafeInteger(maxUses)) return json({ error: "invalid_max_uses" }, 400);
      if (minutes !== null && !Number.isSafeInteger(minutes)) return json({ error: "invalid_minutes" }, 400);

      const { data, error } = await admin.rpc("create_stream_code", {
        p_code: code, p_points: cards ? 1 : points, p_max_uses: maxUses, p_minutes: minutes,
        p_points_max: cards ? null : pointsMax, p_cards: cards,
      });
      if (error) {
        const known = knownError(error.message);
        if (known) return json({ error: known }, 400);
        throw new Error(`create_stream_code 실패: ${error.message}`);
      }
      await broadcastToOverlay(admin, "code", data);
      return json(data, 200);
    }

    if (body.action === "end") {
      const id = Number(body.id);
      if (!Number.isSafeInteger(id) || id <= 0) return json({ error: "missing_id" }, 400);
      const { error } = await admin.rpc("end_stream_code", { p_id: id });
      if (error) {
        const known = knownError(error.message);
        if (known) return json({ error: known }, 400);
        throw new Error(`end_stream_code 실패: ${error.message}`);
      }
      await broadcastToOverlay(admin, "end", { id });
      return json({ ok: true }, 200);
    }

    return json({ error: "unknown_action" }, 400);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "admin_stream_codes_failed" }, 500);
  }
});
