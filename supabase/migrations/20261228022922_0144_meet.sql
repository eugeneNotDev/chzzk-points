-- 스케줄 회의(베타). 네루가 안건(요일+방송 제목)을 올리고 찬성 → 유진이 승인/거절 → 확정하면 방송 스케줄에 반영.
-- 안건·찬성은 meet 함수(service_role)로만 읽고 씀. 누구나 읽는 건 meet_public 한 줄뿐(OBS 방송 화면이 실시간으로 받음).

create table if not exists public.meet_items (
  id bigint generated always as identity primary key,
  week date not null,                        -- 그 주 월요일
  day smallint not null check (day between 0 and 6), -- 0=월 … 6=일
  title text not null check (char_length(title) between 1 and 14),
  norm text not null,                        -- 띄어쓰기·기호 뺀 값(중복 확인용)
  channel_id text not null references public.users(channel_id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'ok', 'no', 'hidden')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (week, day, norm)
);
create table if not exists public.meet_votes (
  item_id bigint not null references public.meet_items(id) on delete cascade,
  channel_id text not null references public.users(channel_id) on delete cascade,
  primary key (item_id, channel_id)
);

create table if not exists public.meet_public (
  id smallint primary key default 1 check (id = 1),
  week date not null,
  -- 이번 회의에서 바꾼 요일만 { "2": { off, time, title, memo } } — 확정 전 초안. 나머지 요일은 broadcast_schedule 그대로
  draft jsonb not null default '{}',
  seals smallint[] not null default '{}',    -- 승인 도장이 찍힌 요일
  open boolean not null default false,       -- 안건 보기 중
  run integer not null default 0,            -- 안건 보기를 누른 회차
  cur jsonb,                                 -- 지금 결재판에 끼워진 안건 { id, day, title, nick, n }
  log jsonb not null default '[]',           -- 이번 회차에 처리한 안건들(순서대로, ok 포함)
  confirmed_at timestamptz,
  rev bigint not null default 0
);
insert into public.meet_public (id, week) values (1, (date_trunc('week', now() at time zone 'Asia/Seoul') + interval '7 days')::date) on conflict (id) do nothing;

alter table public.meet_items enable row level security;
alter table public.meet_votes enable row level security;
alter table public.meet_public enable row level security;
revoke all on public.meet_items, public.meet_votes, public.meet_public from anon, authenticated;
grant select on public.meet_public to anon, authenticated;
drop policy if exists meet_public_read on public.meet_public;
create policy meet_public_read on public.meet_public for select to anon, authenticated using (true);

-- 회의할 주를 고름. 초안·도장은 새로 시작
create or replace function public.meet_set_week(p_week date) returns jsonb
language sql security definer set search_path = public as $$
  update meet_public set week = p_week, draft = '{}', seals = '{}', open = false, cur = null, log = '[]', confirmed_at = null, rev = rev + 1
    where id = 1 and week <> p_week;
  select jsonb_build_object('ok', true);
$$;

-- 지난 주에 머물러 있으면 다음 주로 넘김(확정까지 끝난 주는 그 주가 시작되면 바로)
create or replace function public.meet_roll() returns void
language plpgsql security definer set search_path = public as $$
declare v_mon date := date_trunc('week', now() at time zone 'Asia/Seoul')::date; p meet_public;
begin
  select * into p from meet_public where id = 1;
  if p.week < v_mon or (p.week = v_mon and p.confirmed_at is not null and p.confirmed_at < (v_mon::timestamp at time zone 'Asia/Seoul')) then
    perform meet_set_week(v_mon + 7);
  end if;
end $$;

-- 남은 안건 중 찬성이 가장 많은 것(같으면 먼저 올린 것). 이름을 숨긴 네루는 이름 없이
create or replace function public.meet_next(p_week date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', i.id, 'day', i.day, 'title', i.title, 'nick', case when u.is_public then u.channel_name end, 'n', v.n)
    from meet_items i join users u on u.channel_id = i.channel_id
    cross join lateral (select count(*) as n from meet_votes where item_id = i.id) v
    where i.week = p_week and i.status = 'open'
    order by v.n desc, i.id limit 1;
$$;

create or replace function public.meet_open() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p meet_public; v_cur jsonb;
begin
  select * into p from meet_public where id = 1 for update;
  v_cur := meet_next(p.week);
  if v_cur is null then return jsonb_build_object('error', 'no_item'); end if;
  update meet_public set open = true, run = run + 1, cur = v_cur, log = '[]', rev = rev + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.meet_close() returns jsonb
language sql security definer set search_path = public as $$
  update meet_public set open = false, cur = null, rev = rev + 1 where id = 1 and open;
  select jsonb_build_object('ok', true);
$$;

-- 승인/거절. 승인이면 그 요일 초안에 넣고 도장. 남은 안건이 있으면 바로 다음 안건, 없으면 회차를 끝냄
create or replace function public.meet_decide(p_id bigint, p_ok boolean) returns jsonb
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
    log = p.log || jsonb_build_array(p.cur || jsonb_build_object('ok', p_ok)), cur = v_next, open = v_next is not null, rev = rev + 1
    where id = 1;
  return jsonb_build_object('ok', true, 'left', v_next is not null);
end $$;

-- 요일 하나를 직접 고침. 제목이 바뀌면 그 요일의 승인 도장은 지움
create or replace function public.meet_day(p_week date, p_day smallint, p_row jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update meet_public set
    seals = case when (p_row->>'off')::boolean or (draft ? p_day::text and draft->p_day::text->>'title' is distinct from p_row->>'title') then array_remove(seals, p_day) else seals end,
    draft = draft || jsonb_build_object(p_day::text, p_row), confirmed_at = null, rev = rev + 1
    where id = 1 and week = p_week;
  return case when found then jsonb_build_object('ok', true) else jsonb_build_object('error', 'week_changed') end;
end $$;

-- 확정: 초안에 있는 요일만 방송 스케줄에 반영(비워 둔 요일은 일정 삭제)
create or replace function public.meet_confirm(p_week date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p meet_public; k text; r jsonb; v_date date;
begin
  select * into p from meet_public where id = 1 for update;
  if p.week <> p_week then return jsonb_build_object('error', 'week_changed'); end if;
  if p.open then return jsonb_build_object('error', 'opened'); end if;
  for k, r in select * from jsonb_each(p.draft) loop
    v_date := p.week + k::int;
    if not (r->>'off')::boolean and coalesce(r->>'title', '') = '' then
      delete from broadcast_schedule where day = v_date;
    else
      insert into broadcast_schedule (day, kind, start_time, title, memo, updated_at)
        values (v_date, case when (r->>'off')::boolean then 'off' else 'live' end,
          case when (r->>'off')::boolean then null else r->>'time' end,
          case when (r->>'off')::boolean then '' else r->>'title' end, coalesce(r->>'memo', ''), now())
        on conflict (day) do update set kind = excluded.kind, start_time = excluded.start_time, title = excluded.title, memo = excluded.memo, updated_at = now();
    end if;
  end loop;
  update meet_public set draft = '{}', confirmed_at = now(), rev = rev + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- 안건·찬성이 바뀌었다는 신호(내용은 안 담음)
create or replace function public.meet_ping() returns void
language sql security definer set search_path = public as $$
  update meet_public set rev = rev + 1 where id = 1;
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'meet\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'meet_public') then
    alter publication supabase_realtime add table public.meet_public;
  end if;
end $$;
