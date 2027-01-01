-- 폭탄 돌리기 보상 — 게임 서버 → bomb-reward 함수만 부름. 판마다 등수와 받은 포인트를 남김(업적·전적에도 쓸 수 있게 0P인 사람도 기록)
create table if not exists public.bomb_results (
  game_id text not null,
  channel_id text not null references public.users(channel_id),
  place integer not null check (place between 1 and 30),
  amount integer not null check (amount between 0 and 300),
  created_at timestamptz not null default now(),
  primary key (game_id, channel_id)
);
create index if not exists bomb_results_channel on public.bomb_results (channel_id);
alter table public.bomb_results enable row level security;
revoke all on public.bomb_results from anon, authenticated;

-- p_rows: [{ "id": channelId, "place": 등수, "amount": 보상 }]. 팬보드에 없는 아이디·이미 받은 사람은 건너뜀. 지급한 인원 수를 돌려줌
create or replace function public.bomb_reward_pay(p_game text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with ins as (
    insert into bomb_results (game_id, channel_id, place, amount)
    select p_game, r->>'id', (r->>'place')::int, (r->>'amount')::int
    from jsonb_array_elements(p_rows) r
    where (r->>'amount')::int between 0 and 300 and (r->>'place')::int between 1 and 30
      and exists (select 1 from users u where u.channel_id = r->>'id')
    on conflict do nothing
    returning channel_id, amount
  ), led as (
    insert into points_ledger (channel_id, amount, reason)
    select channel_id, amount, '폭탄 돌리기 보상' from ins where amount > 0
    returning 1
  )
  select count(*) into n from led;
  return n;
end $$;
revoke all on function public.bomb_reward_pay(text, jsonb) from public, anon, authenticated;
grant execute on function public.bomb_reward_pay(text, jsonb) to service_role;
