-- 사다리 — 양 로켓 자리를 대신하는 미니게임.
-- 줄 6개, 가로줄 9단. 출발 줄을 고르면 서버가 가로줄과 아래 칸 순서를 새로 만들고, 그 사다리를 따라 도착 칸을 정함.
-- 아래 칸: 꽝 3 / x1 / x1.7 / x3 → 어느 줄로 가든 칸마다 1/6 → 평균 돌려받는 비율 95%(홀짝과 같음).
-- 한 판 100~10,000P, 쿨타임 3초. 양 로켓은 새 판 시작을 막음(남은 기록·정산 함수는 그대로).

create table if not exists public.ladder_games (
  id bigint generated always as identity primary key,
  channel_id text not null references public.users(channel_id) on delete cascade,
  bet bigint not null check (bet > 0),
  lane smallint not null check (lane between 1 and 6),
  slot smallint not null check (slot between 1 and 6),
  multiplier numeric(4, 2) not null check (multiplier >= 0),
  payout bigint not null check (payout >= 0),
  rungs jsonb not null,  -- [[단(1~9), 왼쪽 줄(1~5)], …] 가로줄은 그 줄과 오른쪽 줄을 이음
  slots jsonb not null,  -- 아래 칸 6개의 배수(왼쪽부터)
  created_at timestamptz not null default now()
);
create index if not exists ladder_games_channel_created_idx on public.ladder_games (channel_id, created_at desc);
alter table public.ladder_games enable row level security;
revoke all on public.ladder_games from anon, authenticated;

create or replace function public.ladder_play(p_channel_id text, p_bet bigint, p_lane int)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_balance bigint;
  v_max bigint;
  v_banned boolean;
  v_required bigint;
  v_last timestamptz;
  v_rungs_json jsonb := '[]'::jsonb;
  v_slots numeric[];
  v_k int;
  v_i int;
  v_made int;
  v_lane int;
  v_mult numeric;
  v_payout bigint;
  v_net bigint;
  v_label text;
begin
  if p_bet is null or p_bet < 100 or p_bet > 10000 then raise exception 'invalid_bet'; end if;
  if p_lane is null or p_lane < 1 or p_lane > 6 then raise exception 'invalid_lane'; end if;

  select balance, max_balance_reached, banned into v_balance, v_max, v_banned
  from public.users where channel_id = p_channel_id for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_banned then raise exception 'banned'; end if;

  select coalesce(min(min_points), 0) into v_required from public.titles where kind = 'tier';
  if v_max < v_required then raise exception 'tier_required'; end if;

  select created_at into v_last from public.ladder_games
  where channel_id = p_channel_id order by created_at desc limit 1;
  if v_last is not null and v_last > now() - interval '3 seconds' then
    raise exception 'cooldown:%', greatest(1, ceil(extract(epoch from (v_last + interval '3 seconds' - now())))::int);
  end if;

  if v_balance < p_bet then raise exception 'insufficient_balance'; end if;

  -- 가로줄: 단마다 왼쪽부터 42% 확률로 놓되 붙어 있는 두 개는 안 놓음, 하나도 없으면 아무 데나 하나
  for v_k in 1..9 loop
    v_made := 0;
    v_i := 1;
    while v_i <= 5 loop
      if random() < 0.42 then
        v_rungs_json := v_rungs_json || jsonb_build_array(jsonb_build_array(v_k, v_i));
        v_made := v_made + 1;
        v_i := v_i + 2;
      else
        v_i := v_i + 1;
      end if;
    end loop;
    if v_made = 0 then
      v_rungs_json := v_rungs_json || jsonb_build_array(jsonb_build_array(v_k, 1 + floor(random() * 5)::int));
    end if;
  end loop;

  -- 아래 칸 순서 섞기
  select array_agg(m order by random()) into v_slots
  from unnest(array[0, 0, 0, 1, 1.7, 3]::numeric[]) as m;

  -- 사다리 타기
  v_lane := p_lane;
  for v_k in 1..9 loop
    if v_rungs_json @> jsonb_build_array(jsonb_build_array(v_k, v_lane)) then
      v_lane := v_lane + 1;
    elsif v_lane > 1 and v_rungs_json @> jsonb_build_array(jsonb_build_array(v_k, v_lane - 1)) then
      v_lane := v_lane - 1;
    end if;
  end loop;

  v_mult := v_slots[v_lane];
  v_payout := floor(p_bet * v_mult)::bigint;
  v_net := v_payout - p_bet;
  v_label := case when v_mult = 0 then '꽝' else 'x' || trim(trailing '.' from trim(trailing '0' from v_mult::text)) end;

  insert into public.points_ledger (channel_id, amount, reason)
  values (p_channel_id, v_net, format('사다리 %s (%s번 출발, %sP 걸음)', v_label, p_lane, p_bet));

  insert into public.ladder_games (channel_id, bet, lane, slot, multiplier, payout, rungs, slots)
  values (p_channel_id, p_bet, p_lane, v_lane, v_mult, v_payout, v_rungs_json, to_jsonb(v_slots));

  select balance into v_balance from public.users where channel_id = p_channel_id;

  return jsonb_build_object(
    'lane', p_lane,
    'slot', v_lane,
    'multiplier', v_mult,
    'payout', v_payout,
    'net', v_net,
    'balance', v_balance,
    'rungs', v_rungs_json,
    'slots', to_jsonb(v_slots)
  );
end;
$function$;

revoke all on function public.ladder_play(text, bigint, int) from public, anon, authenticated;
grant execute on function public.ladder_play(text, bigint, int) to service_role;

-- 양 로켓: 새 판 시작 막기(이미 끝난 판 기록·정산은 그대로)
do $$
declare d text; nd text;
begin
  select pg_get_functiondef('public.rocket_start'::regproc) into d;
  nd := replace(d, 'if p_bet is null or p_bet < 100 or p_bet > 10000 then raise exception ''invalid_bet''; end if;',
                   'raise exception ''closed''; -- 양 로켓 종료(사다리로 교체)
  if p_bet is null or p_bet < 100 or p_bet > 10000 then raise exception ''invalid_bet''; end if;');
  if nd = d then raise exception 'rocket_start: bet check text not found'; end if;
  execute nd;
end $$;
