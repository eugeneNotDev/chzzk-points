-- 스케줄 회의 보완: 익명·대신 올린 안건 이름, 초기화, 팬보드와 방송 화면이 같은 순간에 도장을 찍게 맞추는 시각.

-- 방송에 닉네임 대신 보일 이름(유진이 대신 올린 안건은 '네루', 익명으로 올리면 '익명의 네루')
alter table public.meet_items add column if not exists alias text;
update public.meet_items set alias = '네루' where channel_id = '37a1acfaa35d56311bf428dc96142e9f' and alias is null;

create or replace function public.meet_next(p_week date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', i.id, 'day', i.day, 'title', i.title, 'nick', coalesce(i.alias, case when u.is_public then u.channel_name end), 'n', v.n)
    from meet_items i join users u on u.channel_id = i.channel_id
    cross join lateral (select count(*) as n from meet_votes where item_id = i.id) v
    where i.week = p_week and i.status = 'open'
    order by v.n desc, i.id limit 1;
$$;

-- p_at: 도장을 찍을 시각(유진 PC 시계, ms). 팬보드와 OBS가 같은 PC라 둘 다 이 시각에 맞춰 찍음
drop function if exists public.meet_decide(bigint, boolean);
create or replace function public.meet_decide(p_id bigint, p_ok boolean, p_at bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p meet_public; v_day int; v_title text; v_time text; v_next jsonb;
begin
  select * into p from meet_public where id = 1 for update;
  if not p.open or p.cur is null or (p.cur->>'id')::bigint is distinct from p_id then return jsonb_build_object('error', 'closed'); end if;
  update meet_items set status = case when p_ok then 'ok' else 'no' end, decided_at = now() where id = p_id and status = 'open';
  if not found then return jsonb_build_object('error', 'closed'); end if;
  v_day := (p.cur->>'day')::int; v_title := p.cur->>'title';
  if p_ok then
    -- 원래 적혀 있던 시간이 있으면 그대로, 없으면 오후 7시
    v_time := case when p.draft ? v_day::text then p.draft->v_day::text->>'time' else (select start_time from broadcast_schedule where day = p.week + v_day) end;
    p.draft := p.draft || jsonb_build_object(v_day::text, jsonb_build_object('off', false, 'time', coalesce(v_time, '19:00'), 'title', v_title, 'memo', ''));
    p.seals := array_append(array_remove(p.seals, v_day::smallint), v_day::smallint);
    p.confirmed_at := null;
  end if;
  v_next := meet_next(p.week);
  update meet_public set draft = p.draft, seals = p.seals, confirmed_at = p.confirmed_at,
    log = p.log || jsonb_build_array(p.cur || jsonb_build_object('ok', p_ok, 'at', p_at)), cur = v_next, open = v_next is not null, rev = rev + 1
    where id = 1;
  return jsonb_build_object('ok', true, 'left', v_next is not null);
end $$;

-- 요일 비우기(p_day가 null이면 7일 전부). 방송 스케줄에 원래 일정이 없던 요일은 초안에서도 빼서 "바뀐 것 없음"으로 돌아감
create or replace function public.meet_clear(p_week date, p_day smallint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p meet_public; d int; v_blank constant jsonb := '{"off": false, "time": null, "title": "", "memo": ""}';
begin
  select * into p from meet_public where id = 1 for update;
  if p.week <> p_week then return jsonb_build_object('error', 'week_changed'); end if;
  if p.open then return jsonb_build_object('error', 'opened'); end if;
  for d in select generate_series(0, 6) loop
    continue when p_day is not null and p_day <> d;
    p.seals := array_remove(p.seals, d::smallint);
    p.draft := p.draft - d::text;
    if exists (select 1 from broadcast_schedule where day = p.week + d) then
      p.draft := p.draft || jsonb_build_object(d::text, v_blank);
      p.confirmed_at := null;
    end if;
  end loop;
  update meet_public set draft = p.draft, seals = p.seals, confirmed_at = p.confirmed_at, rev = rev + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- 처리한 안건(승인·거절) 목록 비우기. 지운 만큼 네루가 다시 올릴 수 있음
create or replace function public.meet_sweep(p_week date) returns jsonb
language sql security definer set search_path = public as $$
  delete from meet_items where week = p_week and status in ('ok', 'no');
  update meet_public set rev = rev + 1 where id = 1;
  select jsonb_build_object('ok', true);
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'meet\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
