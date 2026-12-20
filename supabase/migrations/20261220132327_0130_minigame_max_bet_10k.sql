-- 미니게임 한 판 최대 베팅 10,000P (룰렛·가위바위보·홀짝·양 로켓)
-- 기존 범위 검사(p_bet > 아주 큰 값)의 상한만 10000으로 바꿈. 넘으면 기존과 같은 invalid_bet.
do $$
declare
  r record;
  d text;
  nd text;
begin
  for r in select * from (values
    ('roulette_spin', 'p_bet > 200000000'),
    ('rps_play', 'p_bet > 400000000'),
    ('odd_even_play', 'p_bet > 400000000'),
    ('rocket_start', 'p_bet > 10000000')
  ) as t(fn, old) loop
    select pg_get_functiondef(p.oid) into d
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = r.fn;
    nd := replace(d, r.old, 'p_bet > 10000');
    if nd = d then raise exception '% : bet limit text not found', r.fn; end if;
    execute nd;
  end loop;
end $$;
