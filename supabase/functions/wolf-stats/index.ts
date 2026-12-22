// 늑대와 양떼 내 전적. 늑대와 양떼 화면이 부름(Authorization: Bearer <세션토큰>).
// GET → { games, wins, survived, caught, tasks, points, wolfGames, wolfWins,
//         ach: { got: [달성한 업적], n: { 업적: 진행 수 } },
//         recent: [{ at, map, role, won, survived, tasks, reward }] }   (최근 10판, 연습 판 제외)
//   실패: 401 unauthorized
import { getAdminClient } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const session = await requireSession(req);
  if (!session) return json({ error: "unauthorized" }, 401);
  try {
    const { data, error } = await getAdminClient().rpc("wolf_stats", { p_channel: session.channelId });
    if (error) throw new Error(error.message);
    return json(data);
  } catch (err) {
    console.error(`wolf_stats 실패: ${err instanceof Error ? err.message : err}`);
    return json({ error: "stats_failed" }, 500);
  }
});
