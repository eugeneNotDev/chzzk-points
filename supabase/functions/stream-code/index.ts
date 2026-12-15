// 방송 코드 — 시청자 입력 + 오버레이 초기 상태 (0047_stream_codes.sql).
//
// POST { code }  (로그인 필요) → 성공 { ok, points, rank, usedCount, maxUses, balance }
//   카드 뽑기 코드면 포인트 대신 { ok, card: true, codeId, code, cardCount, rank, usedCount, maxUses } (0118_stream_code_cards.sql)
//   실패 400 { error }: invalid_code / expired / sold_out / already_redeemed / too_many_attempts / user_not_found
// POST { action: "pick", codeId, index }  (로그인 필요) → { ok, points, picked, cards(섞인 순서 전체), balance }
//   이미 고른 카드면 처음 고른 결과를 그대로 돌려줌. 실패 400: not_found / invalid_index / user_not_found
// POST { action: "pending" }  (로그인 필요) → { pending: { codeId, code, cardCount } | null } — 입력만 하고 안 고른 카드
// GET ?key=<오버레이 키>  (overlay.html 전용) → { actives: [{ id, code, points, maxUses, usedCount, expiresAt }, ...], active(제일 최근 것, 예전 오버레이용), serverNow }
//   키가 틀리면 401. 코드는 이 키를 가진 오버레이한테만 알려줌.

import { getAdminClient } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { broadcastToOverlay, getActiveCodes, getOverlayKey, sameString, toStreamCode } from "../_shared/stream-code.ts";

const KNOWN_ERRORS = ["invalid_code", "expired", "sold_out", "already_redeemed", "too_many_attempts", "user_not_found"];
const PICK_ERRORS = ["not_found", "invalid_index", "user_not_found"];

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;

  try {
    const admin = getAdminClient();

    if (req.method === "GET") {
      const given = new URL(req.url).searchParams.get("key") ?? "";
      const key = await getOverlayKey(admin);
      if (!key || !given || !sameString(given, key)) return json({ error: "unauthorized" }, 401);
      const actives = (await getActiveCodes(admin)).map(toStreamCode);
      return json({ actives, active: actives.at(-1) ?? null, serverNow: new Date().toISOString() }, 200);
    }

    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const session = await requireSession(req);
    if (!session) return json({ error: "unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));

    if (body.action === "pending") {
      const { data, error } = await admin.rpc("pending_stream_code_card", { p_channel_id: session.channelId });
      if (error) throw new Error(`pending_stream_code_card 실패: ${error.message}`);
      return json({ pending: data ?? null }, 200);
    }

    if (body.action === "pick") {
      const codeId = Number(body.codeId);
      const index = Number(body.index);
      if (!Number.isSafeInteger(codeId) || codeId <= 0) return json({ error: "not_found" }, 400);
      if (!Number.isSafeInteger(index)) return json({ error: "invalid_index" }, 400);
      const { data, error } = await admin.rpc("pick_stream_code_card", { p_channel_id: session.channelId, p_code_id: codeId, p_index: index });
      if (error) throw new Error(`pick_stream_code_card 실패: ${error.message}`);
      if (data?.error) return json({ error: PICK_ERRORS.includes(data.error) ? data.error : "pick_failed" }, 400);
      return json(data, 200);
    }

    const code = typeof body.code === "string" ? body.code.slice(0, 40) : "";
    if (!code.trim()) return json({ error: "invalid_code" }, 400);

    const { data, error } = await admin.rpc("redeem_stream_code", { p_channel_id: session.channelId, p_code: code });
    if (error) throw new Error(`redeem_stream_code 실패: ${error.message}`);
    if (data?.error) return json({ error: KNOWN_ERRORS.includes(data.error) ? data.error : "redeem_failed" }, 400);

    await broadcastToOverlay(admin, "update", { id: data.codeId, usedCount: data.usedCount, maxUses: data.maxUses });
    return json(data, 200);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "stream_code_failed" }, 500);
  }
});
