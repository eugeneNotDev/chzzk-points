// 시참 게임(폭탄 돌리기·무궁화)의 내 전적과 업적(Authorization: Bearer <세션토큰>).
// GET ?game=bomb|mugung → { games, wins, points, ach: { got: [달성한 업적], n: { 업적: 진행 수 } } }
//   실패: 400 invalid_game, 401 unauthorized
import { getAdminClient } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const game = new URL(req.url).searchParams.get("game");
  if (game !== "bomb" && game !== "mugung") return json({ error: "invalid_game" }, 400);
  const session = await requireSession(req);
  if (!session) return json({ error: "unauthorized" }, 401);
  try {
    const { data, error } = await getAdminClient().rpc("party_stats", { p_channel: session.channelId, p_kind: game });
    if (error) throw new Error(error.message);
    return json(data);
  } catch (err) {
    console.error(`party_stats 실패: ${err instanceof Error ? err.message : err}`);
    return json({ error: "stats_failed" }, 500);
  }
});
