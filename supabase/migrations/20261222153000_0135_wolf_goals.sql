-- 늑대와 양떼 퀘스트 보너스와 업적. 게임 서버 → wolf-reward 함수 → wolf_goals_apply().
-- 업적은 stats가 있는 전적(이 기능이 들어간 뒤의 판)만 셈 — 2026-12-22 테스트 방송 판은 빠짐.
alter table wolf_results add column if not exists quest text;            -- 깬 퀘스트(못 깼으면 null)
alter table wolf_results add column if not exists quest_done boolean not null default false;
alter table wolf_results add column if not exists stats jsonb;           -- 업적용 기록

-- 보너스 지급 기록. key: 'quest:<판 번호>' 또는 'ach:<업적>' — 같은 key로 두 번 지급되지 않음
create table if not exists wolf_bonus (
  channel_id text not null references users(channel_id),
  key text not null,
  amount integer not null check (amount between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key (channel_id, key)
);
alter table wolf_bonus enable row level security;
revoke all on wolf_bonus from anon, authenticated;

-- 업적 목록(이름·보상은 web/src/pages/wolf/Goals.tsx의 ACHIEVEMENTS와 맞출 것)
create or replace function wolf_ach_defs() returns table (id text, name text, goal integer, reward integer)
language sql immutable set search_path = public as $$
  values
    ('first', '첫 발걸음', 1, 100), ('g10', '단골 양', 10, 200), ('g50', '터줏대감', 50, 500),
    ('t50', '성실한 양', 50, 300), ('q10', '퀘스트 수집가', 10, 300), ('ghost10', '유령의 의리', 10, 200),
    ('s10', '질긴 생명', 10, 300), ('maps', '어디든 내 집', 4, 400), ('last', '마지막 한 마리', 1, 300), ('nohide', '정면 승부', 1, 200),
    ('stun5', '문 앞에서 쿵', 5, 200), ('slip3', '미끄덩', 3, 200), ('free5', '덫 해체반', 5, 300), ('charm', '천만다행', 1, 200),
    ('blind', '시야 이슈', 1, 200), ('idle', '바지 양', 1, 100), ('trap2', '또 걸렸네', 1, 100), ('dodge', '종이 한 장 차이', 1, 200)
$$;
revoke all on function wolf_ach_defs() from public, anon, authenticated;

-- 업적마다 지금까지 채운 수
create or replace function wolf_ach_progress(p_channel text) returns table (id text, n integer)
language sql stable security definer set search_path = public as $$
  with r as (
    select map, won, survived, tasks, quest_done, stats from wolf_results
    where channel_id = p_channel and role = 'sheep' and stats is not null
  ), a as (
    select
      count(*)::int as games, coalesce(sum(tasks), 0)::int as tasks, (count(*) filter (where quest_done))::int as quests,
      coalesce(sum((stats->>'ghostTasks')::int), 0)::int as ghost, (count(*) filter (where survived))::int as surv,
      (count(distinct map) filter (where survived))::int as maps,
      coalesce(bool_or((stats->>'last')::boolean), false)::int as last,
      coalesce(bool_or(survived and (stats->>'hide')::int = 0), false)::int as nohide,
      coalesce(sum((stats->>'stun')::int), 0)::int as stun, coalesce(sum((stats->>'slip')::int), 0)::int as slip,
      coalesce(sum((stats->>'free')::int), 0)::int as free, coalesce(sum((stats->>'charm')::int), 0)::int as charm,
      coalesce(bool_or((stats->>'blind')::boolean), false)::int as blind,
      coalesce(bool_or(won and survived and tasks = 0), false)::int as idle,
      coalesce(bool_or((stats->>'trapped')::int >= 2), false)::int as trap2,
      coalesce(bool_or((stats->>'dodge')::int >= 3), false)::int as dodge
    from r
  )
  select v.id, v.n from a, lateral (values
    ('first', games), ('g10', games), ('g50', games), ('t50', tasks), ('q10', quests), ('ghost10', ghost),
    ('s10', surv), ('maps', maps), ('last', last), ('nohide', nohide),
    ('stun5', stun), ('slip3', slip), ('free5', free), ('charm', charm),
    ('blind', blind), ('idle', idle), ('trap2', trap2), ('dodge', dodge)
  ) v(id, n)
$$;
revoke all on function wolf_ach_progress(text) from public, anon, authenticated;

-- p_rows: [{ id, quest, done, stats }]. 전적 줄이 있는 사람(팬보드 회원)만. 새로 달성한 업적을 { 아이디: [업적…] }로 돌려줌.
create or replace function wolf_goals_apply(p_game text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  got text[];
  res jsonb := '{}'::jsonb;
begin
  for r in
    select x->>'id' as id, x->>'quest' as quest, coalesce((x->>'done')::boolean, false) as done, x->'stats' as stats
    from jsonb_array_elements(p_rows) x
    order by 1
  loop
    update wolf_results set quest = left(r.quest, 20), quest_done = r.done, stats = r.stats
    where game_id = p_game and channel_id = r.id and role = 'sheep';
    if not found then continue; end if;

    if r.done then
      with ins as (
        insert into wolf_bonus (channel_id, key, amount) values (r.id, 'quest:' || p_game, 100) on conflict do nothing returning amount
      )
      insert into points_ledger (channel_id, amount, reason) select r.id, amount, '늑대와 양떼 퀘스트 보너스' from ins;
    end if;

    with ins as (
      insert into wolf_bonus (channel_id, key, amount)
      select r.id, 'ach:' || d.id, d.reward from wolf_ach_defs() d join wolf_ach_progress(r.id) p on p.id = d.id
      where p.n >= d.goal
      on conflict do nothing
      returning key, amount
    ), led as (
      insert into points_ledger (channel_id, amount, reason)
      select r.id, ins.amount, '늑대와 양떼 업적: ' || d.name from ins join wolf_ach_defs() d on 'ach:' || d.id = ins.key
      returning 1
    )
    select array_agg(substr(key, 5)) into got from ins;
    if got is not null then res := res || jsonb_build_object(r.id, to_jsonb(got)); end if;
  end loop;
  return res;
end $$;
revoke all on function wolf_goals_apply(text, jsonb) from public, anon, authenticated;

-- 내 전적(0134) + 업적. 보상 합계에 퀘스트·업적 보너스도 더함
create or replace function wolf_stats(p_channel text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'games', count(*) filter (where role = 'sheep'),
    'wins', count(*) filter (where role = 'sheep' and won),
    'survived', count(*) filter (where role = 'sheep' and survived),
    'caught', count(*) filter (where role = 'sheep' and not survived),
    'tasks', coalesce(sum(tasks) filter (where role = 'sheep'), 0),
    'points', coalesce(sum(reward), 0) + (select coalesce(sum(amount), 0) from wolf_bonus where channel_id = p_channel),
    'wolfGames', count(*) filter (where role = 'wolf'),
    'wolfWins', count(*) filter (where role = 'wolf' and won),
    'ach', jsonb_build_object(
      'got', (select coalesce(jsonb_agg(substr(key, 5)), '[]'::jsonb) from wolf_bonus where channel_id = p_channel and key like 'ach:%'),
      'n', (select coalesce(jsonb_object_agg(p.id, p.n), '{}'::jsonb) from wolf_ach_progress(p_channel) p)
    ),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('at', r.created_at, 'map', r.map, 'role', r.role, 'won', r.won,
                                          'survived', r.survived, 'tasks', r.tasks, 'reward', r.reward) order by r.created_at desc)
      from (select * from wolf_results where channel_id = p_channel order by created_at desc limit 10) r
    ), '[]'::jsonb)
  )
  from wolf_results where channel_id = p_channel;
$$;
revoke all on function wolf_stats(text) from public, anon, authenticated;
