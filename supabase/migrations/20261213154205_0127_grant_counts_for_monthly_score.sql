-- 0126에서 함수를 바꾼 뒤 공개 랭킹(ranking_monthly 뷰)이 anon/authenticated로 이 함수를 부르다 권한 오류가 남 → 실행 권한 부여
grant execute on function public.counts_for_monthly_score(text) to anon, authenticated, service_role;
