// 시참 게임(폭탄 돌리기·무궁화) 보상과 업적 — 게임 서버만 부름(0165_party_goals.sql). 판 번호로 한 번만 지급(다시 보내도 중복 없음).
// POST { game: "bomb"|"mugung", gameId, players: [{ id: channelId, place: 등수, amount: 보상(0~300), stats: 업적용 기록 }] }
//   헤더 x-wolf-secret: WOLF_REWARD_SECRET(늑대와 양떼와 같은 값)
// → { paid: 지급한 인원 수, achieved: { 아이디: [이번에 새로 달성한 업적] } }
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
const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const secret = Deno.env.get("WOLF_REWARD_SECRET")?.trim();
  if (!secret || !sameSecret((req.headers.get("x-wolf-secret") ?? "").trim(), secret)) return json({ error: "forbidden" }, 403);
  const body = await req.json().catch(() => null);
  const game = body?.game, gameId = body?.gameId, players = body?.players;
  if (game !== "bomb" && game !== "mugung") return json({ error: "invalid_game" }, 400);
  if (typeof gameId !== "string" || !/^[0-9a-f-]{36}$/.test(gameId)) return json({ error: "invalid_game" }, 400);
  const ok = (p: Record<string, unknown>) =>
    typeof p?.id === "string" && p.id.length <= 64 && int(p.place, 1, 30) && int(p.amount, 0, 300) && !!p.stats && typeof p.stats === "object" && Object.keys(p.stats).length <= 20 && Object.values(p.stats).every((v) => int(v, 0, 10000));
  if (!Array.isArray(players) || !players.length || players.length > 30 || !players.every(ok)) return json({ error: "invalid_players" }, 400);
  try {
    const { data, error } = await getAdminClient().rpc("party_reward_pay", { p_kind: game, p_game: gameId, p_rows: players.map((p) => ({ id: p.id, place: p.place, amount: p.amount, stats: p.stats })) });
    if (error) throw new Error(error.message);
    return json(data);
  } catch (err) {
    console.error(`시참 게임 보상 실패(${game}): ${err instanceof Error ? err.message : err}`);
    return json({ error: "reward_failed" }, 500);
  }
});
