-- 이번 달 점수가 0점 미만이면 랭킹 목록에서 뺌(0점부터 다시 나옴). 점수 계산·칭호 지급은 그대로.
-- 공개 뷰(ranking_monthly)와 관리자용(admin_ranking_monthly) 둘 다 같은 조건.
-- 되돌리려면 두 곳의 "s.pts >= 0" 조건만 빼면 됨.
do $$
declare d text; nd text; opts text;
begin
  select pg_get_viewdef('public.ranking_monthly'::regclass) into d;
  nd := replace(d, 'WHERE ((u.banned = false) AND', 'WHERE ((s.pts >= 0) AND (u.banned = false) AND');
  if nd = d then raise exception 'ranking_monthly: where text not found'; end if;
  select array_to_string(reloptions, ', ') into opts from pg_class where oid = 'public.ranking_monthly'::regclass;
  execute 'create or replace view public.ranking_monthly' || case when opts is null then '' else ' with (' || opts || ')' end || ' as ' || nd;

  select pg_get_functiondef('public.admin_ranking_monthly(integer)'::regprocedure) into d;
  nd := replace(d, 'where u.banned = false and u.channel_id', 'where s.pts >= 0 and u.banned = false and u.channel_id');
  if nd = d then raise exception 'admin_ranking_monthly: where text not found'; end if;
  execute nd;
end $$;
