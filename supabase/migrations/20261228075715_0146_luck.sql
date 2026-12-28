-- 운세(베타). 네루가 신청 → 유진이 부르면 카드 36장 중 3장을 고름 → 방송에서 칸을 하나씩 열며 풀이 → 네루가 쪽지로 답.
-- 신청·고른 물건·쪽지는 luck 함수(service_role)로만 읽고 씀. 누구나 읽는 건 luck_public 한 줄뿐(OBS 방송 화면이 실시간으로 받음)
-- 이고, 거기엔 이미 연 칸의 물건과 유진이 띄운 쪽지만 들어감. 하루는 아침 6시에 바뀌고 그때 전부 지움.

create table if not exists public.luck_turns (
  id bigint generated always as identity primary key,
  day date not null,                         -- 운세 하루(아침 6시 기준)
  channel_id text not null references public.users(channel_id) on delete cascade,
  status text not null default 'wait' check (status in ('wait', 'now', 'done')),
  deck smallint[],                           -- 부를 때 섞은 카드 36장(번호 = 물건)
  items smallint[],                          -- 고른 물건 3개(순서대로)
  created_at timestamptz not null default now(),
  unique (day, channel_id)
);
create unique index if not exists luck_turns_one_now on public.luck_turns (day) where status = 'now';
create table if not exists public.luck_notes (
  id bigint generated always as identity primary key,
  turn_id bigint not null references public.luck_turns(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 100),
  seen boolean not null default false,       -- 방송에 띄운 적 있음(도장)
  created_at timestamptz not null default now()
);
create index if not exists luck_notes_turn on public.luck_notes (turn_id, id);

create table if not exists public.luck_public (
  id smallint primary key default 1 check (id = 1),
  day date not null,
  taking boolean not null default false,     -- 신청 받는 중
  turn bigint,                               -- 지금 보는 차례
  nick text,                                 -- 이름을 숨긴 네루는 '익명의 네루'
  phase text not null default 'idle' check (phase in ('idle', 'pick', 'open')),
  picks smallint not null default 0,         -- 지금까지 고른 장수
  items smallint[] not null default '{}',    -- 이미 연 칸의 물건만
  chat boolean not null default false,       -- 아래 칸에 쪽지를 보여주는 중(아니면 물건 뜻)
  air jsonb not null default '[]',           -- 띄운 쪽지 [{ i, x }]
  rev bigint not null default 0
);
insert into public.luck_public (id, day) values (1, ((now() at time zone 'Asia/Seoul') - interval '6 hours')::date) on conflict (id) do nothing;

alter table public.luck_turns enable row level security;
alter table public.luck_notes enable row level security;
alter table public.luck_public enable row level security;
revoke all on public.luck_turns, public.luck_notes, public.luck_public from anon, authenticated;
grant select on public.luck_public to anon, authenticated;
create policy luck_public_read on public.luck_public for select to anon, authenticated using (true);

create or replace function public.luck_ping() returns void
language sql security definer set search_path = public as $$
  update luck_public set rev = rev + 1 where id = 1;
$$;

-- 아침 6시가 지났으면 전부 지우고 새 하루로
create or replace function public.luck_roll() returns void
language plpgsql security definer set search_path = public as $$
declare v_day date := ((now() at time zone 'Asia/Seoul') - interval '6 hours')::date;
begin
  perform 1 from luck_public where id = 1 and day < v_day for update;
  if not found then return; end if;
  delete from luck_turns where day < v_day;
  update luck_public set day = v_day, taking = false, turn = null, nick = null, phase = 'idle', picks = 0, items = '{}', chat = false, air = '[]', rev = rev + 1 where id = 1;
end $$;

create or replace function public.luck_join(p_channel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p luck_public; v_status text;
begin
  select * into p from luck_public where id = 1 for update;
  if not p.taking then return jsonb_build_object('error', 'not_taking'); end if;
  insert into luck_turns (day, channel_id) values (p.day, p_channel) on conflict do nothing;
  if not found then
    select status into v_status from luck_turns where day = p.day and channel_id = p_channel;
    return jsonb_build_object('error', case v_status when 'done' then 'used' else 'joined' end);
  end if;
  perform luck_ping();
  return jsonb_build_object('ok', true);
end $$;

-- 지금 차례를 끝냄(고르기 전에 넘어가면 기회가 남게 신청 자체를 지움)
create or replace function public.luck_finish() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p luck_public;
begin
  select * into p from luck_public where id = 1 for update;
  delete from luck_turns where id = p.turn and items is null;
  update luck_turns set status = 'done' where id = p.turn;
  update luck_public set turn = null, nick = null, phase = 'idle', picks = 0, items = '{}', chat = false, air = '[]', rev = rev + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- 부르기. p_id가 없으면 먼저 신청한 순서대로
create or replace function public.luck_call(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p luck_public; t luck_turns;
begin
  select * into p from luck_public where id = 1 for update;
  select * into t from luck_turns where day = p.day and status = 'wait' and (p_id is null or id = p_id) order by id limit 1 for update;
  if t.id is null then return jsonb_build_object('error', 'nobody'); end if;
  perform luck_finish();
  update luck_turns set status = 'now', deck = (select array_agg(g order by random()) from generate_series(0, 35) g) where id = t.id;
  update luck_public set turn = t.id, phase = 'pick', rev = rev + 1,
    nick = coalesce((select channel_name from users where channel_id = t.channel_id and is_public), '익명의 네루')
    where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- 고르는 중 몇 장 골랐는지(방송에 숫자만)
create or replace function public.luck_picking(p_channel text, p_n smallint) returns jsonb
language sql security definer set search_path = public as $$
  update luck_public p set picks = p_n, rev = rev + 1 from luck_turns t
    where p.id = 1 and t.id = p.turn and t.channel_id = p_channel and p.phase = 'pick' and p.picks <> p_n;
  select jsonb_build_object('ok', true);
$$;

-- 카드 3장 정하기. p_cards는 자리 번호(0~35). p_channel이 null이면 유진이 대신 뽑음(이미 섞인 카드라 앞의 3장)
create or replace function public.luck_choose(p_channel text, p_cards smallint[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p luck_public; t luck_turns;
begin
  select * into p from luck_public where id = 1 for update;
  select * into t from luck_turns where id = p.turn;
  if p.phase <> 'pick' or t.id is null or (p_channel is not null and t.channel_id <> p_channel) then return jsonb_build_object('error', 'not_turn'); end if;
  if p_channel is null then p_cards := '{0,1,2}'; end if;
  if cardinality(p_cards) <> 3 or (select count(distinct c) from unnest(p_cards) c where c between 0 and 35) <> 3 then return jsonb_build_object('error', 'invalid_cards'); end if;
  update luck_turns set items = (select array_agg(t.deck[c + 1] order by o) from unnest(p_cards) with ordinality x(c, o)) where id = t.id;
  update luck_public set phase = 'open', picks = 3, rev = rev + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- 다음 칸 열기. p_n은 지금 열린 칸 수(두 번 눌려도 한 칸만 열리게)
create or replace function public.luck_door(p_turn bigint, p_n int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update luck_public p set items = p.items || t.items[p_n + 1], rev = rev + 1 from luck_turns t
    where p.id = 1 and p.turn = p_turn and t.id = p_turn and p.phase = 'open' and p_n < 3 and cardinality(p.items) = p_n;
  return case when found then jsonb_build_object('ok', true) else jsonb_build_object('error', 'changed') end;
end $$;

-- 아래 칸을 쪽지로 넘기거나(p_on) 물건 뜻으로 되돌림. 칸이 다 열린 뒤에만
create or replace function public.luck_chat(p_turn bigint, p_on boolean, p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update luck_public set chat = p_on, air = '[]', rev = rev + 1 where id = 1 and turn = p_turn and phase = 'open' and cardinality(items) = 3;
  if not found then return jsonb_build_object('error', 'changed'); end if;
  if p_on and cardinality(p_ids) > 0 then return luck_air(p_turn, p_ids); end if;
  return jsonb_build_object('ok', true);
end $$;

-- 띄울 쪽지(순서대로 한 장에 이어짐). 비우면 내림. 공개되는 줄이라 쪽지 화면일 때만 담고, 그때 도장이 찍힘
create or replace function public.luck_air(p_turn bigint, p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update luck_public set rev = rev + 1,
    air = coalesce((select jsonb_agg(jsonb_build_object('i', id, 'x', body) order by id) from luck_notes where turn_id = p_turn and id = any(p_ids)), '[]')
    where id = 1 and turn = p_turn and chat;
  if not found then return jsonb_build_object('error', 'changed'); end if;
  update luck_notes set seen = true where turn_id = p_turn and id = any(p_ids) and not seen;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.luck_note(p_channel text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_turn bigint;
begin
  select p.turn into v_turn from luck_public p join luck_turns t on t.id = p.turn where p.id = 1 and p.phase = 'open' and t.channel_id = p_channel;
  if v_turn is null then return jsonb_build_object('error', 'not_turn'); end if;
  if (select count(*) from luck_notes where turn_id = v_turn) >= 80 then return jsonb_build_object('error', 'too_many'); end if;
  insert into luck_notes (turn_id, body) values (v_turn, p_body);
  perform luck_ping();
  return jsonb_build_object('ok', true);
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'luck\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'luck_public') then
    alter publication supabase_realtime add table public.luck_public;
  end if;
end $$;

-- 매일 아침 6시(한국)에 지움. 아무도 안 들어와도 쪽지가 남지 않게
select cron.schedule('luck-roll', '0 21 * * *', $$ select public.luck_roll() $$);
