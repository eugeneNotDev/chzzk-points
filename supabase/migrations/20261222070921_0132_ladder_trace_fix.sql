-- 사다리 경로 계산 버그 수정.
-- 0131에서 가로줄을 jsonb @> 로 찾았는데, 배열 포함 검사는 순서를 안 봐서 [단, 줄] = [1,3]이 [3,1]에도 걸렸음.
-- 그래서 서버가 정한 도착 칸이 화면에 그려진 사다리와 달랐음. 단·줄을 정확히 비교하도록 바꿈.
do $$
declare d text; nd text;
begin
  select pg_get_functiondef('public.ladder_play(text,bigint,integer)'::regprocedure) into d;
  nd := replace(d,
    'if v_rungs_json @> jsonb_build_array(jsonb_build_array(v_k, v_lane)) then',
    'if exists (select 1 from jsonb_array_elements(v_rungs_json) e where (e->>0)::int = v_k and (e->>1)::int = v_lane) then');
  nd := replace(nd,
    'elsif v_lane > 1 and v_rungs_json @> jsonb_build_array(jsonb_build_array(v_k, v_lane - 1)) then',
    'elsif v_lane > 1 and exists (select 1 from jsonb_array_elements(v_rungs_json) e where (e->>0)::int = v_k and (e->>1)::int = v_lane - 1) then');
  if nd = d or position('@>' in nd) > 0 then raise exception 'ladder_play: trace text not found'; end if;
  execute nd;
end $$;
