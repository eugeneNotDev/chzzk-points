-- 레벨 필요 경험치: 6레벨부터 올림(1~5는 그대로)
create or replace function public.level_need() returns integer[] language sql immutable set search_path = public as $$
  select array[100, 500, 1500, 3500, 6500, 12000, 20000, 31000, 45000, 65000];
$$;
