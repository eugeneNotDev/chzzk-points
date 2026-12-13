-- 이번 달 랭킹 점수 = 이번 달 포인트 순증가(보유 포인트가 늘어난 만큼). 상점·우진 키우기에 쓴 것도 빠짐.
-- ranking_monthly 뷰, month_score, admin_ranking_monthly, last_month_top3가 모두 이 함수를 씀.
create or replace function public.counts_for_monthly_score(p_reason text)
returns boolean
language sql
immutable
as $$
  select true;
$$;
