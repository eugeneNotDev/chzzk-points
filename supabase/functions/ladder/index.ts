// 사다리 엔드포인트. 오늘의 미니게임(minigame.html) 사다리 화면이 호출함(Authorization: Bearer <세션토큰>).
//
// GET  → 사다리 화면에 필요한 내 상태
//   { balance, maxBalanceReached, requiredPoints, requiredTierName, eligible, blocked, blockedUntil, minBet, slots(아래 칸 배수들),
//     serverNow(서버 시각 — 오늘의 게임 계산용), cooldownSeconds(지금 남은 쿨타임, 없으면 0),
//     recent: [{ bet, lane, slot, multiplier, payout, createdAt }] }
// POST { bet: number, lane: 1~6 } → 한 판
//   성공: { lane, slot(도착 칸 1~6), multiplier, payout, net, balance, rungs: [[단, 왼쪽 줄]…], slots: [칸별 배수 6개] }
//   실패: 401 unauthorized / 403 banned · minigame_blocked(관리자가 미니게임 참여를 막음) · not_today(오늘의 미니게임이 아님)
//         400 { error: "invalid_bet" | "invalid_lane" | "tier_required" | "insufficient_balance" | "cooldown" (retryAfterSeconds 포함) }
//
// 가로줄·칸 순서·결과는 DB 함수 ladder_play()가 유저 행을 잠근 채로 정하고 포인트 기록까지 한 번에 처리함(0131_ladder.sql).

import { getAdminClient } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { handleCors } from "../_shared/cors.ts";
import { requireSession } from "../_shared/session.ts";
import { nextChangeAt, notToday, todayGame } from "../_shared/rotation.ts";

const MIN_BET = 100;
const RECENT_LIMIT = 10;
const COOLDOWN_SECONDS = 3; // ladder_play()의 쿨타임과 같은 값(화면 안내용)
const SLOTS = [0, 0, 0, 1, 1.7, 3]; // ladder_play()의 아래 칸과 같은 값(화면 안내용)
const LANES = 6;

type Admin = ReturnType<typeof getAdminClient>;

// 가장 낮은 구간 칭호(브론즈) 기준 포인트와 이름.
async function getRequiredTier(admin: Admin): Promise<{ points: number; name: string | null }> {
  const { data, error } = await admin
    .from("titles")
    .select("name, min_points")
    .eq("kind", "tier")
    .order("min_points", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`titles 조회 실패: ${error.message}`);
  return { points: Number(data?.min_points ?? 0), name: data?.name ?? null };
}

// minigame_blocked_until → { blocked, until }. "infinity"(기간 없이 계속)면 until은 null.
function minigameBlock(raw: string | null): { blocked: boolean; until: string | null } {
  if (!raw) return { blocked: false, until: null };
  if (raw === "infinity") return { blocked: true, until: null };
  const t = new Date(raw).getTime();
  return Number.isFinite(t) && t > Date.now() ? { blocked: true, until: raw } : { blocked: false, until: null };
}

async function handleGet(admin: Admin, channelId: string) {
  const { data: user, error: userError } = await admin
    .from("users")
    .select("balance, max_balance_reached, banned, minigame_blocked_until")
    .eq("channel_id", channelId)
    .maybeSingle();
  if (userError) throw new Error(`users 조회 실패: ${userError.message}`);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (user.banned) return json({ error: "banned" }, 403);

  const required = await getRequiredTier(admin);

  const { data: recent, error: recentError } = await admin
    .from("ladder_games")
    .select("bet, lane, slot, multiplier, payout, created_at")
    .eq("channel_id", channelId)
    .order("created_at", { ascending: false })
    .limit(RECENT_LIMIT);
  if (recentError) throw new Error(`ladder_games 조회 실패: ${recentError.message}`);

  let cooldownSeconds = 0;
  if (recent && recent.length > 0) {
    const elapsed = (Date.now() - new Date(recent[0].created_at).getTime()) / 1000;
    if (elapsed < COOLDOWN_SECONDS) cooldownSeconds = Math.ceil(COOLDOWN_SECONDS - elapsed);
  }

  const maxBalanceReached = Number(user.max_balance_reached);
  const block = minigameBlock(user.minigame_blocked_until);
  return json(
    {
      balance: Number(user.balance),
      maxBalanceReached,
      requiredPoints: required.points,
      requiredTierName: required.name,
      eligible: maxBalanceReached >= required.points && !block.blocked,
      // 관리자가 미니게임 참여를 막은 유저(0053_minigame_block.sql). blockedUntil: 끝나는 시각, 기간 없이 계속이면 null.
      blocked: block.blocked,
      blockedUntil: block.until,
      minBet: MIN_BET,
      rotation: { today: todayGame(), nextChangeAt: nextChangeAt() },
      slots: SLOTS,
      serverNow: new Date().toISOString(),
      cooldownSeconds,
      recent: (recent ?? []).map((r) => ({
        bet: Number(r.bet),
        lane: Number(r.lane),
        slot: Number(r.slot),
        multiplier: Number(r.multiplier),
        payout: Number(r.payout),
        createdAt: r.created_at,
      })),
    },
    200,
  );
}

async function handlePost(admin: Admin, channelId: string, req: Request) {
  // 관리자가 미니게임 참여를 막은 유저면 거절(0053_minigame_block.sql).
  const { data: blockRow, error: blockError } = await admin
    .from("users")
    .select("minigame_blocked_until")
    .eq("channel_id", channelId)
    .maybeSingle();
  if (blockError) throw new Error(`users 조회 실패: ${blockError.message}`);
  const block = minigameBlock(blockRow?.minigame_blocked_until ?? null);
  if (block.blocked) return json({ error: "minigame_blocked", blockedUntil: block.until }, 403);
  // 오늘의 미니게임이 아니면 거절(_shared/rotation.ts)
  const off = notToday("ladder", channelId);
  if (off) return off;

  const body = await req.json().catch(() => ({}));
  const bet = typeof body.bet === "number" ? body.bet : Number.NaN;
  if (!Number.isInteger(bet) || bet < MIN_BET) return json({ error: "invalid_bet" }, 400);
  const lane = typeof body.lane === "number" ? body.lane : Number.NaN;
  if (!Number.isInteger(lane) || lane < 1 || lane > LANES) return json({ error: "invalid_lane" }, 400);

  const { data, error } = await admin.rpc("ladder_play", { p_channel_id: channelId, p_bet: bet, p_lane: lane });
  if (error) {
    const msg = error.message || "";
    if (msg.includes("banned")) return json({ error: "banned" }, 403);
    if (msg.includes("user_not_found")) return json({ error: "unauthorized" }, 401);
    if (msg.includes("invalid_bet")) return json({ error: "invalid_bet" }, 400);
    if (msg.includes("invalid_lane")) return json({ error: "invalid_lane" }, 400);
    if (msg.includes("tier_required")) return json({ error: "tier_required" }, 400);
    if (msg.includes("insufficient_balance")) return json({ error: "insufficient_balance" }, 400);
    const cooldown = msg.match(/cooldown:(\d+)/);
    if (cooldown) return json({ error: "cooldown", retryAfterSeconds: Number(cooldown[1]) }, 400);
    throw new Error(`ladder_play 실패: ${msg}`);
  }

  return json(
    {
      lane: Number(data.lane),
      slot: Number(data.slot),
      multiplier: Number(data.multiplier),
      payout: Number(data.payout),
      net: Number(data.net),
      balance: Number(data.balance),
      rungs: data.rungs,
      slots: (data.slots as unknown[]).map(Number),
    },
    200,
  );
}

Deno.serve(async (req: Request) => {
  const preflight = handleCors(req);
  if (preflight) return preflight;

  const session = await requireSession(req);
  if (!session) return json({ error: "unauthorized" }, 401);

  try {
    const admin = getAdminClient();
    if (req.method === "GET") return await handleGet(admin, session.channelId);
    if (req.method === "POST") return await handlePost(admin, session.channelId, req);
    return json({ error: "method_not_allowed" }, 405);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return json({ error: "ladder_failed" }, 500);
  }
});
