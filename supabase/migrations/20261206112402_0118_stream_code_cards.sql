-- 방송 코드 카드 뽑기.
-- 관리자가 카드 2~10장과 각 카드의 포인트(0 = 꽝)를 정해서 코드를 만들면,
-- 시청자는 코드를 입력한 뒤 뒤집힌 카드 중 한 장을 골라 그 카드의 포인트를 받음.
--  - 코드 입력 때 서버가 카드 순서를 섞어서 저장(카드마다 같은 확률). 선착순·만료·중복 입력 규칙은 기존 그대로.
--  - 고르는 순간 포인트가 들어감(0P면 기록 없음). 이미 고른 건 다시 못 고름.
--  - 입력만 하고 안 고른 카드는 코드가 끝나도 나중에 다시 와서 고를 수 있음.
--  - 원장 사유는 일반 방송 코드와 같은 '방송 코드: <코드>' → 칭호 보너스·월간 랭킹에 똑같이 들어감.

alter table public.stream_codes add column if not exists cards integer[];
alter table public.stream_codes add constraint stream_codes_cards_check check (
  cards is null or (
    cardinality(cards) between 2 and 10
    and 0 <= all(cards) and 1000000 >= all(cards)
    and array_position(cards, null) is null
  )
);

alter table public.stream_code_redemptions add column if not exists cards integer[];   -- 섞인 카드 순서(카드 코드만)
alter table public.stream_code_redemptions add column if not exists picked integer;    -- 고른 카드 번호(0부터), 안 골랐으면 null
alter table public.stream_code_redemptions add column if not exists picked_at timestamptz;

create index if not exists stream_code_redemptions_pending_idx
  on public.stream_code_redemptions (channel_id, created_at desc)
  where cards is not null and picked is null;

-- 코드 만들기: p_cards가 있으면 카드 코드(points는 표시·제약용으로 가장 큰 카드 값, 최소 1)
drop function if exists public.create_stream_code(text, integer, integer, integer, integer);
create or replace function public.create_stream_code(
  p_code text, p_points integer, p_max_uses integer, p_minutes integer, p_points_max integer, p_cards integer[] default null
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_code text;
  v_row public.stream_codes%rowtype;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_points integer := p_points;
  v_points_max integer := p_points_max;
  i integer;
begin
  if p_cards is not null then
    if cardinality(p_cards) not between 2 and 10
       or array_position(p_cards, null) is not null
       or not (0 <= all(p_cards) and 1000000 >= all(p_cards))
       or not (0 < any(p_cards)) then
      raise exception 'invalid_cards';
    end if;
    select greatest(1, max(c)) into v_points from unnest(p_cards) c;
    v_points_max := null;
  else
    if v_points is null or v_points <= 0 or v_points > 1000000 then raise exception 'invalid_points'; end if;
    if v_points_max is not null and (v_points_max <= v_points or v_points_max > 1000000) then raise exception 'invalid_points_max'; end if;
  end if;
  if p_max_uses is not null and (p_max_uses <= 0 or p_max_uses > 100000) then raise exception 'invalid_max_uses'; end if;
  if p_minutes is not null and (p_minutes <= 0 or p_minutes > 100000) then raise exception 'invalid_minutes'; end if;

  v_code := public.stream_code_normalize(p_code);
  if v_code = '' then
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
  elsif length(v_code) < 2 or length(v_code) > 20 or v_code !~ '^[0-9A-Z가-힣]+$' then
    raise exception 'invalid_code';
  end if;

  update public.stream_codes set ended_at = now()
  where ended_at is null and expires_at > now() and (max_uses is null or used_count < max_uses);

  insert into public.stream_codes (code, code_key, points, points_max, max_uses, expires_at, cards)
  values (v_code, v_code, v_points, v_points_max, p_max_uses,
          case when p_minutes is null then 'infinity'::timestamptz else now() + make_interval(mins => p_minutes) end,
          p_cards)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'code', v_row.code, 'points', v_row.points, 'pointsMax', v_row.points_max,
                            'cards', v_row.cards,
                            'maxUses', v_row.max_uses, 'usedCount', v_row.used_count,
                            'createdAt', v_row.created_at,
                            'expiresAt', case when isfinite(v_row.expires_at) then v_row.expires_at end);
end;
$$;

-- 코드 입력: 카드 코드면 섞인 카드만 저장하고 포인트는 아직 안 줌
create or replace function public.redeem_stream_code(p_channel_id text, p_code text)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_key text;
  v_row public.stream_codes%rowtype;
  v_points integer;
  v_balance bigint;
  v_shuffled integer[];
begin
  if not exists (select 1 from public.users where channel_id = p_channel_id and banned = false) then
    return jsonb_build_object('error', 'user_not_found');
  end if;
  if (select count(*) from public.stream_code_failures
      where channel_id = p_channel_id and created_at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;

  v_key := public.stream_code_normalize(p_code);
  select * into v_row from public.stream_codes
  where code_key = v_key and length(v_key) between 1 and 20
  order by created_at desc limit 1
  for update;

  if not found then
    insert into public.stream_code_failures (channel_id) values (p_channel_id);
    return jsonb_build_object('error', 'invalid_code');
  end if;
  if exists (select 1 from public.stream_code_redemptions where code_id = v_row.id and channel_id = p_channel_id) then
    return jsonb_build_object('error', 'already_redeemed');
  end if;
  if v_row.ended_at is not null or v_row.expires_at <= now() then
    return jsonb_build_object('error', 'expired');
  end if;
  if v_row.max_uses is not null and v_row.used_count >= v_row.max_uses then
    return jsonb_build_object('error', 'sold_out');
  end if;

  if v_row.cards is not null then
    select array_agg(c order by random()) into v_shuffled from unnest(v_row.cards) c;
    insert into public.stream_code_redemptions (code_id, channel_id, points, cards)
    values (v_row.id, p_channel_id, 0, v_shuffled);
    update public.stream_codes set used_count = used_count + 1 where id = v_row.id returning * into v_row;
    return jsonb_build_object('ok', true, 'card', true, 'cardCount', cardinality(v_shuffled),
                              'rank', v_row.used_count, 'usedCount', v_row.used_count,
                              'maxUses', v_row.max_uses, 'codeId', v_row.id, 'code', v_row.code);
  end if;

  v_points := case when v_row.points_max is null then v_row.points
                   else v_row.points + floor(random() * (v_row.points_max - v_row.points + 1))::int end;

  insert into public.stream_code_redemptions (code_id, channel_id, points) values (v_row.id, p_channel_id, v_points);
  update public.stream_codes set used_count = used_count + 1 where id = v_row.id returning * into v_row;
  insert into public.points_ledger (channel_id, amount, reason)
  values (p_channel_id, v_points, format('방송 코드: %s', v_row.code));
  select balance into v_balance from public.users where channel_id = p_channel_id;

  return jsonb_build_object('ok', true, 'points', v_points, 'rank', v_row.used_count, 'usedCount', v_row.used_count,
                            'maxUses', v_row.max_uses, 'codeId', v_row.id, 'balance', v_balance);
end;
$$;

-- 카드 고르기 (p_index: 0부터)
create or replace function public.pick_stream_code_card(p_channel_id text, p_code_id bigint, p_index integer)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_red public.stream_code_redemptions%rowtype;
  v_code text;
  v_points integer;
  v_balance bigint;
begin
  if not exists (select 1 from public.users where channel_id = p_channel_id and banned = false) then
    return jsonb_build_object('error', 'user_not_found');
  end if;
  select * into v_red from public.stream_code_redemptions
  where code_id = p_code_id and channel_id = p_channel_id
  for update;
  if not found or v_red.cards is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  if v_red.picked is null then
    if p_index is null or p_index < 0 or p_index >= cardinality(v_red.cards) then
      return jsonb_build_object('error', 'invalid_index');
    end if;
    v_points := v_red.cards[p_index + 1];
    update public.stream_code_redemptions
    set picked = p_index, picked_at = now(), points = v_points
    where code_id = p_code_id and channel_id = p_channel_id
    returning * into v_red;
    if v_points > 0 then
      select code into v_code from public.stream_codes where id = p_code_id;
      insert into public.points_ledger (channel_id, amount, reason)
      values (p_channel_id, v_points, format('방송 코드: %s', v_code));
    end if;
  end if;

  select balance into v_balance from public.users where channel_id = p_channel_id;
  return jsonb_build_object('ok', true, 'points', v_red.points, 'picked', v_red.picked,
                            'cards', v_red.cards, 'balance', v_balance);
end;
$$;

-- 아직 안 고른 카드(가장 최근 것 하나)
create or replace function public.pending_stream_code_card(p_channel_id text)
returns jsonb
language sql security definer set search_path to 'public'
as $$
  select jsonb_build_object('codeId', r.code_id, 'code', c.code, 'cardCount', cardinality(r.cards))
  from public.stream_code_redemptions r
  join public.stream_codes c on c.id = r.code_id
  where r.channel_id = p_channel_id and r.cards is not null and r.picked is null
  order by r.created_at desc
  limit 1;
$$;

revoke all on function public.create_stream_code(text, integer, integer, integer, integer, integer[]) from public, anon, authenticated;
revoke all on function public.pick_stream_code_card(text, bigint, integer) from public, anon, authenticated;
revoke all on function public.pending_stream_code_card(text) from public, anon, authenticated;
