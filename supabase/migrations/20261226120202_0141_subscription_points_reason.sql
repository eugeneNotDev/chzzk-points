-- 0141: 본인이 직접 한 구독(SUB) 적립 문구 — 포인트 로그에 "구독 적립: 2티어 17개월"처럼 보이게.
-- 적립 금액·조건은 그대로(donation_points), donation-relay 함수의 "sub"가 부름. 함수 본문에서 문구 부분만 바꿈.
do $mig$
declare v text; v_old text := $o$else format('후원 적립: %s치즈', to_char(p_amount, 'FM999,999,999')) end);$o$;
begin
  v := pg_get_functiondef('public.record_donation(text,text,text,integer,text,text)'::regprocedure);
  if position(v_old in v) = 0 then raise exception 'record_donation 문구를 못 찾음'; end if;
  v := replace(v, v_old, $n$when p_donation_type = 'SUB'
                 then format('구독 적립: %s', left(p_message, 50))
                 else format('후원 적립: %s치즈', to_char(p_amount, 'FM999,999,999')) end);$n$);
  execute v;
end $mig$;
