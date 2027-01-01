-- 관리자(채널 주인)는 레벨 대신 α로 보여서 축하 포인트를 안 줌. 나머지는 0157_levels.sql 그대로
create or replace function public.level_sync(p_channel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := level_state(p_channel);
  v_lv integer := (v->>'level')::int;
  v_paid integer;
begin
  if p_channel = '37a1acfaa35d56311bf428dc96142e9f' then return v; end if; -- OWNER_CHANNEL_ID (config.ts)
  select level_paid into v_paid from users where channel_id = p_channel and not banned;
  if not found or v_lv <= v_paid then return v; end if;
  select level_paid into v_paid from users where channel_id = p_channel for update;
  if v_lv <= v_paid then return v; end if;
  update users set level_paid = v_lv where channel_id = p_channel;
  insert into points_ledger (channel_id, amount, reason)
    select p_channel, n * 200, '레벨 ' || n || ' 달성 축하' from generate_series(v_paid + 1, v_lv) n;
  return v || jsonb_build_object('up', jsonb_build_object('level', v_lv,
    'points', (select sum(n) * 200 from generate_series(v_paid + 1, v_lv) n)));
end $$;
