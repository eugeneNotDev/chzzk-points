-- 금지어 저챗: 투표 시간·저챗 시간을 유진이 판마다 정함(안 정하면 60초·30분). 다시 뽑기는 같은 시간으로 엶.
alter table public.taboo_games add column if not exists vote_sec integer not null default 60;

drop function if exists public.taboo_new(boolean);
create or replace function public.taboo_new(p_pay boolean, p_vote_sec integer default 60, p_play_sec integer default 1800) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_n integer; v_vote integer := least(300, greatest(10, coalesce(p_vote_sec, 60)));
begin
  if exists (select 1 from taboo_games where status <> 'end') then return jsonb_build_object('error', 'active'); end if;
  insert into taboo_games (pay, vote_sec, vote_ends_at, play_sec)
    values (coalesce(p_pay, false), v_vote, now() + make_interval(secs => v_vote), least(10800, greatest(60, coalesce(p_play_sec, 1800))))
    returning id into v_id;
  insert into taboo_candidates (game_id, word_id, pos)
    select v_id, x.id, 0 from (
      select y.id from (
        select distinct on (channel_id) id from taboo_words
        where channel_id is not null and not hidden and used_at is null order by channel_id, random()
      ) y order by random() limit 3
    ) x;
  select count(*) into v_n from taboo_candidates where game_id = v_id;
  -- 기본 단어 → 모자라면 남은 제보 → 그래도 모자라면 오래전에 쓴 단어 순
  insert into taboo_candidates (game_id, word_id, pos)
    select v_id, w.id, 0 from taboo_words w
    where not w.hidden and not exists (select 1 from taboo_candidates c where c.game_id = v_id and c.word_id = w.id)
    order by (w.used_at is not null), (w.channel_id is not null), w.used_at, random()
    limit 5 - v_n;
  update taboo_candidates c set pos = r.n
    from (select word_id, row_number() over (order by random()) n from taboo_candidates where game_id = v_id) r
    where c.game_id = v_id and c.word_id = r.word_id;
  select count(*) into v_n from taboo_candidates where game_id = v_id;
  if v_n < 2 then raise exception 'taboo: 단어가 모자람'; end if;
  perform taboo_ping();
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.taboo_redraw() returns jsonb
language plpgsql security definer set search_path = public as $$
declare g taboo_games;
begin
  select * into g from taboo_games where status <> 'end' for update;
  if not found then return jsonb_build_object('error', 'closed'); end if;
  perform taboo_finish(g.id, null);
  return taboo_new(g.pay, g.vote_sec, g.play_sec);
end $$;

revoke all on function public.taboo_new(boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.taboo_new(boolean, integer, integer) to service_role;
