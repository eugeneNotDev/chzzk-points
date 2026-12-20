-- 월간 랭킹 A안: 순위 = 그달에 번 포인트(매달 1일 0부터). 포인트 쓰기(상점·우진 키우기)만 빼고 전부 합산
-- → 활동 보상·후원 적립·퀴즈·관리자 지급/차감은 받은 만큼, 미니게임·투표·현야기담 베팅은 건 것과 받은 것이 같이 잡혀 순이익으로 반영.
create or replace function public.counts_for_monthly_score(p_reason text)
returns boolean
language sql
immutable
as $$
  select not (p_reason like '포인트 상점 사용%' or p_reason like '우진 키우기%');
$$;

create index if not exists points_ledger_channel_created_idx on public.points_ledger (channel_id, created_at);

-- 이번 달 랭킹(랭킹 화면용) — ranking 뷰와 같은 모양, total_points = 이번 달 점수
create or replace view public.ranking_monthly as
with b as (
  select (date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') as m
), s as (
  select l.channel_id, sum(l.amount)::bigint as pts
  from public.points_ledger l cross join b
  where l.created_at >= b.m and public.counts_for_monthly_score(l.reason)
  group by l.channel_id
)
select
  case when u.is_public then u.channel_id else u.rank_key::text end as channel_id,
  case when u.is_public then u.channel_name else '비공개' end as channel_name,
  s.pts as total_points,
  u.is_public,
  case when u.is_public then tier.name end as tier_title_name,
  case when u.is_public then tier.color end as tier_title_color,
  case when u.is_public then shop.name end as shop_title_name,
  case when u.is_public then shop.color end as shop_title_color,
  case when u.is_public and sp.name is not null then jsonb_build_array(jsonb_build_object('name', sp.name, 'color', sp.color)) end as special_titles
from s
join public.users u on u.channel_id = s.channel_id
left join lateral (
  select t.name, t.color from public.titles t
  where t.kind = 'tier' and t.min_points <= u.max_balance_reached
  order by t.min_points desc limit 1
) tier on true
left join public.titles shop on shop.id = u.selected_title_id
left join lateral (
  select x.name, x.color from public.user_special_titles x
  where x.channel_id = u.channel_id and (x.forced or x.id = u.selected_special_id)
  order by x.forced desc, x.id desc limit 1
) sp on true
where s.pts > 0 and u.banned = false and u.channel_id <> '37a1acfaa35d56311bf428dc96142e9f'
order by s.pts desc, u.created_at;

grant select on public.ranking_monthly to anon, authenticated;

-- (last_month_top3는 0124에서 한국 시간 기준으로 다시 정의)
