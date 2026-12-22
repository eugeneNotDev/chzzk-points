// 늑대와 양떼 네루 승리 보상 — 게임 서버(Cloudflare Worker)만 부름(0133_wolf_rewards.sql).
// POST { gameId, rewards: [{ id: channelId, amount: 500|250 }],
//        result?: { map, winner: "sheep"|"wolf", players: [{ id, role, survived, tasks, reward }] } }
//   헤더 x-wolf-secret: WOLF_REWARD_SECRET
// → { paid: 지급한 인원 수, recorded: 전적 남긴 인원 수 }. 같은 gameId로 다시 보내도 중복 지급·중복 기록 없음.
// result는 전적(0134_wolf_results.sql)용. 늑대가 이긴 판은 rewards가 비어 있고 result만 옴.
import { getAdminClient } from "../_shared/db.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  // 대시보드에 붙여넣을 때 줄바꿈·공백이 섞여도 맞게 앞뒤 공백은 무시
  const secret = Deno.env.get("WOLF_REWARD_SECRET")?.trim();
  if (!secret || !sameSecret((req.headers.get("x-wolf-secret") ?? "").trim(), secret)) return json({ error: "forbidden" }, 403);

  const body = await req.json().catch(() => null);
  const gameId = body?.gameId;
  const rewards = body?.rewards;
  if (typeof gameId !== "string" || !/^[0-9a-f-]{36}$/.test(gameId)) return json({ error: "invalid_game" }, 400);
  const result = body?.result;
  if (!Array.isArray(rewards) || rewards.length > 30) return json({ error: "invalid_rewards" }, 400);
  if (!rewards.every((r) => typeof r?.id === "string" && r.id.length <= 64 && (r.amount === 500 || r.amount === 250))) {
    return json({ error: "invalid_rewards" }, 400);
  }
  const validResult =
    result &&
    typeof result.map === "string" &&
    result.map.length <= 20 &&
    (result.winner === "sheep" || result.winner === "wolf") &&
    Array.isArray(result.players) &&
    result.players.length > 0 &&
    result.players.length <= 31 &&
    result.players.every(
      (p: Record<string, unknown>) =>
        typeof p?.id === "string" &&
        (p.id as string).length <= 64 &&
        (p.role === "sheep" || p.role === "wolf") &&
        typeof p.survived === "boolean" &&
        Number.isInteger(p.tasks) &&
        Number.isInteger(p.reward),
    );
  if (result !== undefined && !validResult) return json({ error: "invalid_result" }, 400);
  if (rewards.length === 0 && !validResult) return json({ error: "invalid_rewards" }, 400);

  try {
    const admin = getAdminClient();
    let paid = 0;
    if (rewards.length) {
      const { data, error } = await admin.rpc("wolf_reward_pay", { p_game: gameId, p_rows: rewards });
      if (error) throw new Error(error.message);
      paid = data ?? 0;
    }
    let recorded = 0;
    if (validResult) {
      const { data, error } = await admin.rpc("wolf_result_record", {
        p_game: gameId,
        p_map: result.map,
        p_winner: result.winner,
        p_rows: result.players.map((p: Record<string, unknown>) => ({ id: p.id, role: p.role, survived: p.survived, tasks: p.tasks, reward: p.reward })),
      });
      // 전적 기록이 실패해도 보상은 이미 나갔으니 실패로 돌려주지 않음(다시 보내면 보상은 중복 없이 건너뛰고 기록만 재시도됨)
      if (error) console.error(`wolf_result_record 실패: ${error.message}`);
      else recorded = data ?? 0;
    }
    return json({ paid, recorded });
  } catch (err) {
    console.error(`wolf_reward_pay 실패: ${err instanceof Error ? err.message : err}`);
    return json({ error: "reward_failed" }, 500);
  }
});
