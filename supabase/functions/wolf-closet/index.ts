// 늑대와 양떼 옷장 상자(0147_wolf_closet.sql). 뽑기·값·중복 처리는 전부 DB 함수가 함.
// 화면이 부를 때(Authorization: Bearer <세션토큰>)
//   GET → { owned: ["hair:3", …], yarn, pity, tickets, balance }
//   POST { action: "open", n: 1|10, ticket?: true } → 위 값 + { items: [{ id, dup, yarn }] }
//   POST { action: "swap", item: "acc:3" } → 위 값
//   POST { action: "color", color: "outfit:1#2" | "dye:hair#3" } → 위 값(색 열기, 0151_wolf_closet_colors.sql)
//   실패: 401 unauthorized · 400 { error }: insufficient_balance / no_ticket / not_enough_yarn / already_owned / …
// 게임 서버가 부를 때(헤더 x-wolf-secret: WOLF_REWARD_SECRET) — 안 가진 옷을 입고 들어오지 못하게 확인
//   POST { action: "owned", id: channelId } → { owned }
import { getAdminClient } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";

function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const admin = getAdminClient();
    const call = async (fn: string, args: Record<string, unknown>) => {
      const { data, error } = await admin.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return data as Record<string, unknown> | null;
    };
    const body = req.method === "POST" ? await req.json().catch(() => null) : null;

    if (body?.action === "owned") {
      const secret = Deno.env.get("WOLF_REWARD_SECRET")?.trim();
      if (!secret || !sameSecret((req.headers.get("x-wolf-secret") ?? "").trim(), secret)) return json({ error: "forbidden" }, 403);
      if (typeof body.id !== "string" || body.id.length > 64) return json({ error: "invalid_id" }, 400);
      return json({ owned: (await call("wolf_closet_get", { p_channel: body.id }))?.owned ?? [] });
    }

    const session = await requireSession(req);
    if (!session) return json({ error: "unauthorized" }, 401);
    const me = session.channelId;
    let data: Record<string, unknown> | null;
    if (req.method === "GET") data = (await call("wolf_closet_get", { p_channel: me })) ?? { error: "user_not_found" };
    else if (body?.action === "open") data = await call("wolf_box_open", { p_channel: me, p_n: body.n === 10 ? 10 : 1, p_ticket: body.ticket === true });
    else if (body?.action === "swap" && typeof body.item === "string") data = await call("wolf_item_swap", { p_channel: me, p_item: body.item });
    else if (body?.action === "color" && typeof body.color === "string") data = await call("wolf_color_buy", { p_channel: me, p_color: body.color });
    else return json({ error: "invalid_action" }, 400);
    return json(data, data?.error ? 400 : 200);
  } catch (err) {
    console.error(`옷장 상자 실패: ${err instanceof Error ? err.message : err}`);
    return json({ error: "closet_failed" }, 500);
  }
});
