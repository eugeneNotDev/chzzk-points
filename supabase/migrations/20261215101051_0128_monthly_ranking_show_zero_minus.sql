-- 이번 달 랭킹에 0점·마이너스도 보이게(이번 달 포인트 기록이 있는 사람 전부). 지난달 1~3위 칭호(last_month_top3)는 그대로 플러스만.
create or replace view public.ranking_monthly as
 WITH b AS (
         SELECT (date_trunc('month'::text, (now() AT TIME ZONE 'Asia/Seoul'::text)) AT TIME ZONE 'Asia/Seoul'::text) AS m
        ), s AS (
         SELECT l.channel_id,
            sum(l.amount) AS pts
           FROM points_ledger l
             CROSS JOIN b
          WHERE l.created_at >= b.m AND counts_for_monthly_score(l.reason)
          GROUP BY l.channel_id
        )
 SELECT
        CASE WHEN u.is_public THEN u.channel_id ELSE u.rank_key::text END AS channel_id,
        CASE WHEN u.is_public THEN u.channel_name ELSE '비공개'::text END AS channel_name,
    s.pts AS total_points,
    u.is_public,
        CASE WHEN u.is_public THEN tier.name ELSE NULL::text END AS tier_title_name,
        CASE WHEN u.is_public THEN tier.color ELSE NULL::text END AS tier_title_color,
        CASE WHEN u.is_public THEN shop.name ELSE NULL::text END AS shop_title_name,
        CASE WHEN u.is_public THEN shop.color ELSE NULL::text END AS shop_title_color,
        CASE WHEN u.is_public AND sp.name IS NOT NULL THEN jsonb_build_array(jsonb_build_object('name', sp.name, 'color', sp.color)) ELSE NULL::jsonb END AS special_titles
   FROM s
     JOIN users u ON u.channel_id = s.channel_id
     LEFT JOIN LATERAL ( SELECT t.name, t.color FROM titles t
          WHERE t.kind = 'tier'::text AND t.min_points <= u.max_balance_reached
          ORDER BY t.min_points DESC LIMIT 1) tier ON true
     LEFT JOIN titles shop ON shop.id = u.selected_title_id
     LEFT JOIN LATERAL ( SELECT x.name, x.color FROM user_special_titles x
          WHERE x.channel_id = u.channel_id AND (x.forced OR x.id = u.selected_special_id)
          ORDER BY x.forced DESC, x.id DESC LIMIT 1) sp ON true
  WHERE u.banned = false AND u.channel_id <> '37a1acfaa35d56311bf428dc96142e9f'::text
  ORDER BY s.pts DESC, u.created_at;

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
  where u.banned = false and u.channel_id <> '37a1acfaa35d56311bf428dc96142e9f'
  order by s.pts desc, u.created_at asc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke execute on function public.admin_ranking_monthly(integer) from public, anon, authenticated;
grant execute on function public.admin_ranking_monthly(integer) to service_role;
