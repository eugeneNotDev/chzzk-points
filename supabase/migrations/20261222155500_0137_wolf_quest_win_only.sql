-- 퀘스트 보너스는 이긴 판에만 줌(게임 서버가 done을 보냄). 깬 횟수(업적 '퀘스트 수집가')는 진 판도 셈 — quest가 있으면 깬 것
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
    update wolf_results set quest = left(r.quest, 20), quest_done = r.quest is not null, stats = r.stats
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
