-- 시참 게임(폭탄 돌리기·무궁화 꽃이 피었습니다) 전적·보상·업적. 게임 서버 → party-reward 함수만 부름.
-- 예전 bomb_results·bomb_reward_pay(0162)는 새 게임 서버가 올라가면 더는 안 쓰임(기록은 남겨 둠).
create table if not exists public.party_results (
  game text not null check (game in ('bomb', 'mugung')),
  game_id text not null,
  channel_id text not null references public.users(channel_id) on delete cascade,
  place integer not null check (place between 1 and 30),
  amount integer not null check (amount between 0 and 300),
  stats jsonb not null default '{}'::jsonb, -- 업적용 기록(game-server의 각 game.ts Tally)
  created_at timestamptz not null default now(),
  primary key (game_id, channel_id)
);
create index if not exists party_results_channel on public.party_results (channel_id, game);
-- 달성한 업적 — 같은 업적은 한 번만 지급
create table if not exists public.party_bonus (
  channel_id text not null references public.users(channel_id) on delete cascade,
  game text not null,
  key text not null,
  amount integer not null check (amount between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key (channel_id, game, key)
);
alter table public.party_results enable row level security;
alter table public.party_bonus enable row level security;
revoke all on public.party_results, public.party_bonus from anon, authenticated;

-- 업적 목록(이름·보상은 web/src/pages/bomb/goals.ts, web/src/pages/mugung/goals.ts와 맞출 것)
create or replace function public.party_ach_defs() returns table (game text, id text, name text, goal integer, reward integer)
language sql immutable set search_path = public as $$
  values
    ('bomb', 'first', '첫 불꽃', 1, 100), ('bomb', 'g10', '폭탄 단골', 10, 200), ('bomb', 'g50', '화약 냄새', 50, 500), ('bomb', 'pass50', '폭탄 택배', 50, 300),
    ('bomb', 'win1', '마지막 한 명', 1, 300), ('bomb', 'win5', '불사조', 5, 500), ('bomb', 'top10', '시상대 단골', 10, 300), ('bomb', 'clean', '빈손', 1, 300),
    ('bomb', 'hot5', '종이 한 장 차이', 5, 300), ('bomb', 'quick10', '뜨거운 감자', 10, 200), ('bomb', 'peel5', '바나나 장수', 5, 200), ('bomb', 'trap', '완벽한 함정', 1, 300),
    ('bomb', 'opening', '개막 불꽃놀이', 1, 100), ('bomb', 'caught', '옆자리의 비극', 1, 100), ('bomb', 'pop', '인기 폭발', 1, 200), ('bomb', 'slipwin', '넘어져도 일등', 1, 200),
    ('mugung', 'first', '첫걸음', 1, 100), ('mugung', 'g10', '무궁화 단골', 10, 200), ('mugung', 'g50', '만개', 50, 500), ('mugung', 'km', '1km 달리기', 1000, 300), ('mugung', 'stop30', '얼음 조각상', 30, 300),
    ('mugung', 'pass1', '결승선 너머', 1, 200), ('mugung', 'pass10', '통과 전문', 10, 300), ('mugung', 'win1', '선두', 1, 300), ('mugung', 'walk', '느긋한 산책', 1, 300), ('mugung', 'fast', '바람처럼', 1, 300),
    ('mugung', 'bait', '억울합니다', 1, 200), ('mugung', 'bait5', '오발 유도', 5, 300), ('mugung', 'aimed10', '눈싸움', 10, 300), ('mugung', 'lucky5', '완전 범죄', 5, 200), ('mugung', 'save10', '아슬아슬', 10, 200),
    ('mugung', 'near', '코앞에서', 1, 100), ('mugung', 'start', '출발선 지킴이', 1, 100), ('mugung', 'opener', '첫 손님', 1, 100)
$$;

-- 업적마다 지금까지 채운 수
create or replace function public.party_ach_progress(p_channel text, p_kind text) returns table (id text, n integer)
language sql stable security definer set search_path = public as $$
  with r as (
    select r.place, s.* from party_results r, lateral jsonb_to_record(r.stats) as s(
      pass integer, get integer, quick integer, hot integer, peel integer, trap integer, slip integer, caught integer, first integer, n integer,
      dist integer, stops integer, sprint integer, aimed integer, bait integer, lucky integer, save integer, near integer, start integer, sec integer, win integer)
    where r.channel_id = p_channel and r.game = p_kind
  ), a as (
    select count(*)::int as games, coalesce(sum(pass), 0)::int as pass, coalesce(sum(quick), 0)::int as quick, coalesce(sum(hot), 0)::int as hot, coalesce(sum(peel), 0)::int as peel,
      coalesce(sum(trap), 0)::int as trap, coalesce(sum(caught), 0)::int as caught, coalesce(sum(first), 0)::int as firsts,
      (count(*) filter (where place = 1))::int as top1, (count(*) filter (where place <= 3 and r.n >= 5))::int as top3, (count(*) filter (where place <= 3 and r.n >= 5 and get = 0))::int as clean,
      (count(*) filter (where get >= 6))::int as pop, (count(*) filter (where place = 1 and slip > 0))::int as slipwin,
      coalesce(sum(dist), 0)::int as dist, coalesce(sum(stops), 0)::int as stops, coalesce(sum(win), 0)::int as win, coalesce(sum(bait), 0)::int as bait, coalesce(sum(aimed), 0)::int as aimed,
      coalesce(sum(lucky), 0)::int as lucky, coalesce(sum(save), 0)::int as save, coalesce(sum(near), 0)::int as near, coalesce(sum(start), 0)::int as start,
      -- sec 999: 오발 3번으로 통과한 것(결승선을 넘은 게 아님)
      (count(*) filter (where pass = 1 and sprint = 0 and sec < 999))::int as walk, (count(*) filter (where pass = 1 and sec <= 60))::int as fast
    from r
  )
  select v.id, v.n from a, lateral (values
    ('bomb', 'first', games), ('bomb', 'g10', games), ('bomb', 'g50', games), ('bomb', 'pass50', pass), ('bomb', 'win1', top1), ('bomb', 'win5', top1), ('bomb', 'top10', top3), ('bomb', 'clean', clean),
    ('bomb', 'hot5', hot), ('bomb', 'quick10', quick), ('bomb', 'peel5', peel), ('bomb', 'trap', trap), ('bomb', 'opening', firsts), ('bomb', 'caught', caught), ('bomb', 'pop', pop), ('bomb', 'slipwin', slipwin),
    ('mugung', 'first', games), ('mugung', 'g10', games), ('mugung', 'g50', games), ('mugung', 'km', dist), ('mugung', 'stop30', stops), ('mugung', 'pass1', pass), ('mugung', 'pass10', pass), ('mugung', 'win1', win),
    ('mugung', 'walk', walk), ('mugung', 'fast', fast), ('mugung', 'bait', bait), ('mugung', 'bait5', bait), ('mugung', 'aimed10', aimed), ('mugung', 'lucky5', lucky), ('mugung', 'save10', save),
    ('mugung', 'near', near), ('mugung', 'start', start), ('mugung', 'opener', firsts)
  ) v(game, id, n) where v.game = p_kind
$$;

-- p_rows: [{ id, place, amount, stats }]. 팬보드에 없는 아이디·이미 받은 판은 건너뜀. { paid: 포인트 받은 인원, achieved: { 아이디: [새 업적…] } }
-- 경험치(시참 한 판 20, 하루 3판까지 — 0157_levels.sql)에도 들어가게 party_plays에 한 줄씩 남김
create or replace function public.party_reward_pay(p_kind text, p_game text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  label text := case p_kind when 'bomb' then '폭탄 돌리기' when 'mugung' then '무궁화 꽃이 피었습니다' end;
  r record;
  got text[];
  paid integer := 0;
  res jsonb := '{}'::jsonb;
begin
  if label is null then raise exception 'bad_game'; end if;
  for r in
    select x->>'id' as id, (x->>'place')::int as place, (x->>'amount')::int as amount, coalesce(x->'stats', '{}'::jsonb) as stats
    from jsonb_array_elements(p_rows) x where exists (select 1 from users u where u.channel_id = x->>'id')
    order by 1
  loop
    insert into party_results (game, game_id, channel_id, place, amount, stats) values (p_kind, p_game, r.id, r.place, r.amount, r.stats) on conflict do nothing;
    if not found then continue; end if;
    -- 한 번도 안 움직여서 보상이 0인 판은 경험치·업적에서 뺌
    if r.amount = 0 then continue; end if;
    insert into points_ledger (channel_id, amount, reason) values (r.id, r.amount, label || ' 보상');
    insert into party_plays (channel_id, game, ref) values (r.id, p_kind, p_game) on conflict do nothing;
    paid := paid + 1;
    with ins as (
      insert into party_bonus (channel_id, game, key, amount)
      select r.id, p_kind, d.id, d.reward from party_ach_defs() d join party_ach_progress(r.id, p_kind) p on p.id = d.id
      where d.game = p_kind and p.n >= d.goal
      on conflict do nothing
      returning key, amount
    ), led as (
      insert into points_ledger (channel_id, amount, reason)
      select r.id, ins.amount, label || ' 업적: ' || d.name from ins join party_ach_defs() d on d.game = p_kind and d.id = ins.key
      returning 1
    )
    select array_agg(key) into got from ins;
    if got is not null then res := res || jsonb_build_object(r.id, to_jsonb(got)); end if;
  end loop;
  return jsonb_build_object('paid', paid, 'achieved', res);
end $$;

-- 내 전적과 업적
create or replace function public.party_stats(p_channel text, p_kind text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'games', count(*), 'wins', count(*) filter (where place = 1),
    'points', coalesce(sum(amount), 0) + (select coalesce(sum(amount), 0) from party_bonus where channel_id = p_channel and game = p_kind),
    'ach', jsonb_build_object(
      'got', (select coalesce(jsonb_agg(key), '[]'::jsonb) from party_bonus where channel_id = p_channel and game = p_kind),
      'n', (select coalesce(jsonb_object_agg(p.id, p.n), '{}'::jsonb) from party_ach_progress(p_channel, p_kind) p)))
  from party_results where channel_id = p_channel and game = p_kind;
$$;
revoke all on function public.party_ach_defs(), public.party_ach_progress(text, text), public.party_reward_pay(text, text, jsonb), public.party_stats(text, text) from public, anon, authenticated;
grant execute on function public.party_reward_pay(text, text, jsonb), public.party_stats(text, text) to service_role;
