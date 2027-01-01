-- 레벨(0~10) — 브론즈~다이아 등급을 대신함. 경험치는 포인트와 따로라 써도 안 줄어듦.
-- 경험치를 따로 쌓아 두지 않고 활동 기록에서 그때그때 계산함(user_xp). 2027-01-01 0시(KST) 기록부터 셈.
--   출석 50 · 출석 10번째마다 +100 · 무료 뽑기 10 · 방송 코드 10(하루 3번) · 시참 게임 한 판 20(모두 합쳐 하루 3판)
--   승부 예측 참여 10 · 유진고사 응시 100. 룰렛·홀짝 같은 오늘의 미니게임과 후원은 경험치 없음.
alter table public.users add column if not exists xp_base integer not null default 0;      -- 시작 경험치(기존 회원 100 = 1레벨)
alter table public.users add column if not exists level_paid smallint not null default 0;  -- 축하 포인트를 받은 레벨까지

-- 시참 게임 참가 기록 — 전용 기록 표가 없는 게임(폭탄 돌리기 등)이 한 판 끝날 때 여기에 한 줄 넣으면 경험치에 들어감
create table if not exists public.party_plays (
  channel_id text not null references public.users(channel_id) on delete cascade,
  game text not null,
  ref text not null,
  created_at timestamptz not null default now(),
  primary key (channel_id, game, ref)
);
alter table public.party_plays enable row level security;
revoke all on public.party_plays from anon, authenticated;

create or replace function public.level_need() returns integer[] language sql immutable set search_path = public as $$
  select array[100, 500, 1500, 3500, 6500, 11000, 17000, 25000, 36000, 50000];
$$;

create or replace function public.user_xp(p_channel text) returns integer
language sql stable security definer set search_path = public as $$
  with u as (
    select greatest(coalesce(reset_at, '-infinity'), timestamptz '2027-01-01 00:00+09') as since,
           coalesce(reset_at, '-infinity') as reset,
           case when reset_at > timestamptz '2027-01-01 00:00+09' then 0 else xp_base end as base
    from users where channel_id = p_channel
  ), att as (
    select count(*) as total, count(*) filter (where a.created_at >= u.since) as n
    from u join attendance a on a.channel_id = p_channel and a.created_at >= u.reset
  ), party as (
    select w.created_at from u join wolf_results w on w.channel_id = p_channel and w.created_at >= u.since
    union all
    select g.created_at from u join taboo_games g on g.pay and g.created_at >= u.since
      where exists (select 1 from taboo_votes v where v.game_id = g.id and v.channel_id = p_channel)
         or exists (select 1 from taboo_reports r where r.game_id = g.id and r.channel_id = p_channel)
    union all
    select p.created_at from u join party_plays p on p.channel_id = p_channel and p.created_at >= u.since
  )
  select (u.base
    + 50 * att.n + 100 * (att.total / 10 - (att.total - att.n) / 10)
    + 10 * (select count(*) from free_box_draws f where f.channel_id = p_channel and f.created_at >= u.since)
    + 10 * (select coalesce(sum(least(q.k, 3)), 0) from (
        select count(*) k from stream_code_redemptions s where s.channel_id = p_channel and s.created_at >= u.since
        group by (s.created_at at time zone 'Asia/Seoul')::date) q)
    + 20 * (select coalesce(sum(least(q.k, 3)), 0) from (
        select count(*) k from party group by (created_at at time zone 'Asia/Seoul')::date) q)
    + 10 * (select count(*) from prediction_bets b where b.channel_id = p_channel and b.created_at >= u.since)
    + 100 * (select count(*) from quiz_exam_submissions e join quizzes z on z.id = e.quiz_id
        where e.channel_id = p_channel and e.submitted_at >= u.since and not z.is_test)
  )::integer
  from u, att;
$$;

-- { xp, level, from(이 레벨 시작), to(다음 레벨, 10레벨이면 null) }
create or replace function public.level_state(p_channel text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('xp', x.xp, 'level', l.lv, 'from', coalesce((level_need())[l.lv], 0), 'to', (level_need())[l.lv + 1])
  from (select coalesce(user_xp(p_channel), 0) as xp) x,
  lateral (select count(*)::int as lv from unnest(level_need()) n where x.xp >= n) l;
$$;

-- 지금 레벨 + 새로 오른 레벨이 있으면 축하 포인트(레벨 × 200P)를 한 번만 지급. 올랐으면 up: { level, points }
create or replace function public.level_sync(p_channel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := level_state(p_channel);
  v_lv integer := (v->>'level')::int;
  v_paid integer;
begin
  select level_paid into v_paid from users where channel_id = p_channel and not banned;
  if not found or v_lv <= v_paid then return v; end if;
  select level_paid into v_paid from users where channel_id = p_channel for update;
  if v_lv <= v_paid then return v; end if;
  update users set level_paid = v_lv where channel_id = p_channel;
  insert into points_ledger (channel_id, amount, reason)
    select p_channel, n * 200, '레벨 ' || n || ' 달성 축하' from generate_series(v_paid + 1, v_lv) n;
  return v || jsonb_build_object('up', jsonb_build_object('level', v_lv,
    'points', (select sum(n) * 200 from generate_series(v_paid + 1, v_lv) n)));
end $$;

revoke execute on function public.level_need(), public.user_xp(text), public.level_state(text), public.level_sync(text) from public, anon, authenticated;
grant execute on function public.level_need(), public.user_xp(text), public.level_state(text), public.level_sync(text) to service_role;

-- 기존 회원: 가입만 하고 아무것도 안 한 사람을 빼고 1레벨에서 시작(축하 포인트는 2레벨부터)
update public.users u set xp_base = 100, level_paid = 1
where exists (select 1 from public.points_ledger l where l.channel_id = u.channel_id and not l.admin_action and l.reason not like '관리자%')
   or exists (select 1 from public.attendance x where x.channel_id = u.channel_id)
   or exists (select 1 from public.stream_code_redemptions x where x.channel_id = u.channel_id)
   or exists (select 1 from public.wolf_results x where x.channel_id = u.channel_id)
   or exists (select 1 from public.song_requests x where x.channel_id = u.channel_id)
   or exists (select 1 from public.mystery_votes x where x.channel_id = u.channel_id)
   or exists (select 1 from public.quiz_exam_submissions x where x.channel_id = u.channel_id)
   or exists (select 1 from public.quiz_ox_answers x where x.channel_id = u.channel_id)
   or exists (select 1 from public.xmas_letters x where x.channel_id = u.channel_id)
   or exists (select 1 from public.board_posts x where x.channel_id = u.channel_id)
   or exists (select 1 from public.board_comments x where x.channel_id = u.channel_id)
   or exists (select 1 from public.board_post_likes x where x.channel_id = u.channel_id)
   or exists (select 1 from public.life_lives x where x.channel_id = u.channel_id)
   or exists (select 1 from public.drawings x where x.channel_id = u.channel_id);

-- 오늘의 미니게임 입장: 브론즈 등급(최고 1,000P) → 1레벨
do $do$
declare r record; d text; n text;
begin
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('roulette_spin', 'rps_play', 'odd_even_play', 'ladder_play') loop
    d := replace(pg_get_functiondef(r.oid), E'\r', '');
    n := replace(d, E'  select coalesce(min(min_points), 0) into v_required from public.titles where kind = ''tier'';\n  if v_max < v_required then raise exception ''tier_required''; end if;',
                    E'  if (public.level_state(p_channel_id)->>''level'')::int < 1 then raise exception ''level_required''; end if;');
    if n = d then raise exception '% 못 바꿈', r.proname; end if;
    n := replace(replace(replace(n, E'  v_required bigint;\n', ''), E'  v_max bigint;\n', ''), 'select balance, max_balance_reached, banned into v_balance, v_max, v_banned', 'select balance, banned into v_balance, v_banned');
    execute n;
  end loop;
end $do$;
