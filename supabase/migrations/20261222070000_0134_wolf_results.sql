-- 늑대와 양떼 전적. 연습 판이 아닌 판이 끝나면 게임 서버 → wolf-reward 함수 → wolf_result_record()로 한 줄씩 남음.
-- 판 번호(game_id)마다 한 사람 한 줄이라 같은 판을 두 번 보내도 중복으로 쌓이지 않음.
create table if not exists wolf_results (
  game_id text not null,
  channel_id text not null references users(channel_id),
  map text not null default '',
  role text not null check (role in ('sheep', 'wolf')),
  won boolean not null,
  survived boolean not null, -- 플레이어: 끝까지 안 잡힘 / 늑대: 항상 true
  tasks integer not null default 0 check (tasks between 0 and 1000),
  reward integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (game_id, channel_id)
);
create index if not exists wolf_results_channel_idx on wolf_results (channel_id, created_at desc);
alter table wolf_results enable row level security;
revoke all on wolf_results from anon, authenticated;

-- p_rows: [{ id, role, survived, tasks, reward }]. 팬보드에 없는 아이디는 건너뜀. 남긴 줄 수를 돌려줌.
create or replace function wolf_result_record(p_game text, p_map text, p_winner text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_winner not in ('sheep', 'wolf') then raise exception 'invalid_winner'; end if;
  with ins as (
    insert into wolf_results (game_id, channel_id, map, role, won, survived, tasks, reward)
    select p_game, r->>'id', left(coalesce(p_map, ''), 20), r->>'role', (r->>'role') = p_winner,
           coalesce((r->>'survived')::boolean, false), least(greatest(coalesce((r->>'tasks')::int, 0), 0), 1000),
           coalesce((r->>'reward')::int, 0)
    from jsonb_array_elements(p_rows) r
    where r->>'role' in ('sheep', 'wolf')
      and exists (select 1 from users u where u.channel_id = r->>'id')
    on conflict do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;
revoke all on function wolf_result_record(text, text, text, jsonb) from public, anon, authenticated;

-- 내 전적 요약 + 최근 10판 (wolf-stats 함수가 부름)
create or replace function wolf_stats(p_channel text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'games', count(*) filter (where role = 'sheep'),
    'wins', count(*) filter (where role = 'sheep' and won),
    'survived', count(*) filter (where role = 'sheep' and survived),
    'caught', count(*) filter (where role = 'sheep' and not survived),
    'tasks', coalesce(sum(tasks) filter (where role = 'sheep'), 0),
    'points', coalesce(sum(reward), 0),
    'wolfGames', count(*) filter (where role = 'wolf'),
    'wolfWins', count(*) filter (where role = 'wolf' and won),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('at', r.created_at, 'map', r.map, 'role', r.role, 'won', r.won,
                                          'survived', r.survived, 'tasks', r.tasks, 'reward', r.reward) order by r.created_at desc)
      from (select * from wolf_results where channel_id = p_channel order by created_at desc limit 10) r
    ), '[]'::jsonb)
  )
  from wolf_results where channel_id = p_channel;
$$;
revoke all on function wolf_stats(text) from public, anon, authenticated;
