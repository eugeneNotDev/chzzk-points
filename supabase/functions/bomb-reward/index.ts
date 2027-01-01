// 폭탄 돌리기 보상 — 게임 서버만 부름(0162_bomb_rewards.sql). 판 번호로 한 번만 지급(다시 보내도 중복 없음).
// POST { gameId, players: [{ id: channelId, place: 등수, amount: 보상(0~300) }] }, 헤더 x-wolf-secret: WOLF_REWARD_SECRET(늑대와 양떼와 같은 값)
// → { paid: 지급한 인원 수 }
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
  const secret = Deno.env.get("WOLF_REWARD_SECRET")?.trim();
  if (!secret || !sameSecret((req.headers.get("x-wolf-secret") ?? "").trim(), secret)) return json({ error: "forbidden" }, 403);
  const body = await req.json().catch(() => null);
  const gameId = body?.gameId, players = body?.players;
  if (typeof gameId !== "string" || !/^[0-9a-f-]{36}$/.test(gameId)) return json({ error: "invalid_game" }, 400);
  const ok = (p: Record<string, unknown>) =>
    typeof p?.id === "string" && p.id.length <= 64 && Number.isInteger(p.place) && (p.place as number) >= 1 && (p.place as number) <= 30 && Number.isInteger(p.amount) && (p.amount as number) >= 0 && (p.amount as number) <= 300;
  if (!Array.isArray(players) || !players.length || players.length > 30 || !players.every(ok)) return json({ error: "invalid_players" }, 400);
  try {
    const { data, error } = await getAdminClient().rpc("bomb_reward_pay", { p_game: gameId, p_rows: players.map((p) => ({ id: p.id, place: p.place, amount: p.amount })) });
    if (error) throw new Error(error.message);
    return json({ paid: data ?? 0 });
  } catch (err) {
    console.error(`폭탄 돌리기 보상 실패: ${err instanceof Error ? err.message : err}`);
    return json({ error: "reward_failed" }, 500);
  }
});
