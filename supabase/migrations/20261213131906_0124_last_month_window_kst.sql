-- 지난달 1~3위(칭호 지급용) — 지난달 1일 ~ 이번 달 1일(한국 시간) 사이에 번 포인트 기준
create or replace function public.last_month_top3()
returns table (channel_id text, rank int, points bigint)
language sql
stable
security definer
set search_path = public
as $$
  with b as (
    select (date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') as m,
           ((date_trunc('month', now() at time zone 'Asia/Seoul') - interval '1 month') at time zone 'Asia/Seoul') as pm
  ), s as (
    select l.channel_id, sum(l.amount)::bigint as pts
    from public.points_ledger l cross join b
    where l.created_at >= b.pm
      and l.created_at < b.m
      and public.counts_for_monthly_score(l.reason)
    group by l.channel_id
  ), r as (
    select u.channel_id, s.pts as points,
           row_number() over (order by s.pts desc, u.created_at asc)::int as rank
    from s join public.users u on u.channel_id = s.channel_id
    where s.pts > 0 and u.banned = false and u.channel_id <> '37a1acfaa35d56311bf428dc96142e9f'
  )
  select r.channel_id, r.rank, r.points from r where r.rank <= 3 order by r.rank;
$$;
