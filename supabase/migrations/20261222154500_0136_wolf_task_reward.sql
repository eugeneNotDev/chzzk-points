-- 늑대와 양떼 승리 보상을 기본(300/150) + 임무 하나당 30으로 바꿈 → 금액이 여러 가지라 1~600 사이면 받음(예전 500·250도 그대로 됨)
alter table wolf_rewards drop constraint if exists wolf_rewards_amount_check;
alter table wolf_rewards add constraint wolf_rewards_amount_check check (amount between 1 and 600);

create or replace function wolf_reward_pay(p_game text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with ins as (
    insert into wolf_rewards (game_id, channel_id, amount)
    select p_game, r->>'id', (r->>'amount')::int
    from jsonb_array_elements(p_rows) r
    where (r->>'amount')::int between 1 and 600
      and exists (select 1 from users u where u.channel_id = r->>'id')
    on conflict do nothing
    returning channel_id, amount
  ), led as (
    insert into points_ledger (channel_id, amount, reason)
    select channel_id, amount, '늑대와 양떼 승리 보상' from ins
    returning 1
  )
  select count(*) into n from led;
  return n;
end $$;
revoke all on function wolf_reward_pay(text, jsonb) from public, anon, authenticated;
