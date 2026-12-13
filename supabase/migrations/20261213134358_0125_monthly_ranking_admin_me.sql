-- 이번 달 점수: 관리자 랭킹(비공개도 실제 이름) + 내 점수(마이/랭킹 내 순위 카드용). 둘 다 서버(service_role)만 부름.
create or replace function public.month_score(p_channel_id text)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(l.amount), 0)::bigint
  from public.points_ledger l
  where l.channel_id = p_channel_id
    and l.created_at >= (date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
    and public.counts_for_monthly_score(l.reason);
$$;
revoke execute on function public.month_score(text) from public, anon, authenticated;
grant execute on function public.month_score(text) to service_role;

create or replace function public.admin_ranking_monthly(p_limit integer default 50)
returns table (channel_id text, channel_name text, total_points bigint, is_public boolean, tier_title_name text, tier_title_color text, shop_title_name text, shop_title_color text)
language sql
stable
security definer
set search_path = public
as $$
  with s as (
    select l.channel_id, sum(l.amount)::bigint as pts
    from public.points_ledger l
    where l.created_at >= (date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
      and public.counts_for_monthly_score(l.reason)
    group by l.channel_id
  )
  select u.channel_id, u.channel_name, s.pts, u.is_public, tier.name, tier.color, shop.name, shop.color
  from s
  join public.users u on u.channel_id = s.channel_id
  left join lateral (
    select t.name, t.color from public.titles t
    where t.kind = 'tier' and t.min_points <= u.max_balance_reached
    order by t.min_points desc limit 1
  ) tier on true
  left join public.titles shop on shop.id = u.selected_title_id
  where s.pts > 0 and u.banned = false and u.channel_id <> '37a1acfaa35d56311bf428dc96142e9f'
  order by s.pts desc, u.created_at asc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke execute on function public.admin_ranking_monthly(integer) from public, anon, authenticated;
grant execute on function public.admin_ranking_monthly(integer) to service_role;
