// 늑대와 양떼 네루 승리 보상 — 게임 서버(Cloudflare Worker)만 부름(0133_wolf_rewards.sql).
// POST { gameId, rewards: [{ id: channelId, amount: 500|250 }] }, 헤더 x-wolf-secret: WOLF_REWARD_SECRET
// → { paid: 지급한 인원 수 }. 같은 gameId로 다시 보내도 중복 지급 없음.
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
  const secret = Deno.env.get("WOLF_REWARD_SECRET");
  if (!secret || !sameSecret(req.headers.get("x-wolf-secret") ?? "", secret)) return json({ error: "forbidden" }, 403);

  const body = await req.json().catch(() => null);
  const gameId = body?.gameId;
  const rewards = body?.rewards;
  if (typeof gameId !== "string" || !/^[0-9a-f-]{36}$/.test(gameId)) return json({ error: "invalid_game" }, 400);
  if (!Array.isArray(rewards) || rewards.length === 0 || rewards.length > 30) return json({ error: "invalid_rewards" }, 400);
  if (!rewards.every((r) => typeof r?.id === "string" && r.id.length <= 64 && (r.amount === 500 || r.amount === 250))) {
    return json({ error: "invalid_rewards" }, 400);
  }

  try {
    const { data, error } = await getAdminClient().rpc("wolf_reward_pay", { p_game: gameId, p_rows: rewards });
    if (error) throw new Error(error.message);
    return json({ paid: data ?? 0 });
  } catch (err) {
    console.error(`wolf_reward_pay 실패: ${err instanceof Error ? err.message : err}`);
    return json({ error: "reward_failed" }, 500);
  }
});
