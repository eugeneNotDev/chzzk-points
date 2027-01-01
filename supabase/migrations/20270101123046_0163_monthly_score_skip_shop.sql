-- 상점·옷장에서 쓴 포인트는 이번 달 랭킹 점수에서 빼지 않음(칭호를 사면 마이너스가 돼서 랭킹에서 사라지던 것).
-- 구매를 실행취소해서 돌려준 줄도 같이 제외해야 점수가 공짜로 안 늘어남. 우진 키우기는 그대로 빠짐.
-- ranking_monthly 뷰, month_score, admin_ranking_monthly, last_month_top3가 모두 이 함수를 씀.
create or replace function public.counts_for_monthly_score(p_reason text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_reason, '') !~ '^(실행취소: )?(포인트 상점 사용|늑대와 양떼 옷장)';
$$;
