-- 늑대와 양떼 네루 승리 보상 (게임 서버 → wolf-reward 함수 → 여기). 판 번호(game_id)마다 한 사람에게 한 번만 지급.
create table if not exists wolf_rewards (
  game_id text not null,
  channel_id text not null references users(channel_id),
  amount integer not null check (amount in (250, 500)),
  created_at timestamptz not null default now(),
  primary key (game_id, channel_id)
);
alter table wolf_rewards enable row level security;
revoke all on wolf_rewards from anon, authenticated;

-- p_rows: [{ "id": channelId, "amount": 500|250 }]. 팬보드에 없는 아이디·이미 받은 사람은 건너뜀. 지급한 인원 수를 돌려줌.
create or replace function wolf_reward_pay(p_game text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with ins as (
    insert into wolf_rewards (game_id, channel_id, amount)
    select p_game, r->>'id', (r->>'amount')::int
    from jsonb_array_elements(p_rows) r
    where (r->>'amount')::int in (250, 500)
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
