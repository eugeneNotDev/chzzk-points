-- 금지어 저챗(베타). 네루가 유진 몰래 금지어를 정하고, 저챗 중 그 말을 하면 신고 → 여러 명이 모이면 적발.
-- 금지어·후보·제보는 전부 taboo 함수(service_role)로만 읽고 씀. 유진 계정과 방송 화면에는 판이 끝날 때까지 안 나감.
-- 누구나 읽는 건 taboo_public 한 줄뿐(적발 횟수·남은 시간 등) — 금지어는 판이 끝난 뒤에만 채워짐.
-- 기본 단어 목록은 저장소가 공개라 여기 안 적음(DB에 직접 넣음, channel_id가 null인 줄).

create table if not exists public.taboo_words (
  id bigint generated always as identity primary key,
  word text not null check (char_length(word) between 1 and 5),
  norm text not null unique,                 -- 띄어쓰기·기호 뺀 값(중복·정답 비교용)
  line text check (char_length(line) <= 40), -- "이렇게 말하면 걸려요" 예시 문장
  channel_id text references public.users(channel_id) on delete cascade, -- null이면 기본 단어
  hidden boolean not null default false,     -- 네루들이 뺀 단어
  used_at timestamptz,                       -- 금지어로 쓴 시각(다시 안 나옴)
  rewarded_at timestamptz,                   -- 후보로 뽑혀 제보 보상을 준 시각
  created_at timestamptz not null default now()
);

create table if not exists public.taboo_games (
  id bigint generated always as identity primary key,
  status text not null default 'vote' check (status in ('vote', 'ready', 'play', 'end')),
  pay boolean not null default false,        -- false면 테스트 판(포인트 안 줌)
  created_at timestamptz not null default now(),
  vote_ends_at timestamptz not null default now() + interval '60 seconds',
  play_sec integer not null default 1800,
  ends_at timestamptz,
  paused_left integer,                       -- 일시정지 중이면 남은 초
  word_id bigint references public.taboo_words(id) on delete set null,
  catches integer not null default 0,
  max_catches integer not null default 10,
  need integer not null default 2,           -- 적발에 필요한 신고 인원(보고 있는 네루의 20%)
  win_no integer not null default 0,         -- 신고 모으기 회차
  win_start timestamptz,                     -- 첫 신고가 들어온 시각(10초 동안 모음)
  win_count integer not null default 0,
  cool_until timestamptz,                    -- 적발 직후 늦은 신고를 버리는 시간
  lock_until timestamptz,                    -- 유진이 정답을 입력하는 동안 신고 멈춤
  last_catch_at timestamptz,
  guesses text[] not null default '{}',      -- 틀린 정답
  winner text check (winner in ('neru', 'eugene')), -- 끝났는데 null이면 취소(다시 뽑기)
  ended_at timestamptz
);
-- 진행 중인 판은 한 번에 하나
create unique index if not exists taboo_games_one_active on public.taboo_games ((true)) where status <> 'end';

create table if not exists public.taboo_candidates (
  game_id bigint not null references public.taboo_games(id) on delete cascade,
  word_id bigint not null references public.taboo_words(id) on delete cascade,
  pos integer not null,
  removed boolean not null default false,
  primary key (game_id, word_id)
);
create table if not exists public.taboo_votes (
  game_id bigint not null references public.taboo_games(id) on delete cascade,
  channel_id text not null references public.users(channel_id) on delete cascade,
  word_id bigint not null references public.taboo_words(id) on delete cascade,
  primary key (game_id, channel_id)
);
create table if not exists public.taboo_flags (
  game_id bigint not null references public.taboo_games(id) on delete cascade,
  word_id bigint not null references public.taboo_words(id) on delete cascade,
  channel_id text not null references public.users(channel_id) on delete cascade,
  primary key (game_id, word_id, channel_id)
);
create table if not exists public.taboo_seen (
  game_id bigint not null references public.taboo_games(id) on delete cascade,
  channel_id text not null references public.users(channel_id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (game_id, channel_id)
);
create table if not exists public.taboo_reports (
  game_id bigint not null references public.taboo_games(id) on delete cascade,
  win_no integer not null,
  channel_id text not null references public.users(channel_id) on delete cascade,
  caught boolean not null default false,
  primary key (game_id, win_no, channel_id)
);
create table if not exists public.taboo_pays (
  game_id bigint not null references public.taboo_games(id) on delete cascade,
  channel_id text not null references public.users(channel_id) on delete cascade,
  kind text not null check (kind in ('win', 'cand', 'pick')),
  amount integer not null,
  created_at timestamptz not null default now(),
  primary key (game_id, channel_id, kind)
);

-- 공개 상태 한 줄 — 방송 화면·시청자 화면이 실시간으로 받음
create table if not exists public.taboo_public (
  id smallint primary key default 1 check (id = 1),
  game_id bigint,
  status text not null default 'end',
  catches integer not null default 0,
  max_catches integer not null default 10,
  need integer not null default 2,
  win_start timestamptz,
  win_count integer not null default 0,
  vote_ends_at timestamptz,
  ends_at timestamptz,
  paused_left integer,
  lock_until timestamptz,
  last_catch_at timestamptz,
  wrong integer not null default 0,
  winner text,
  word text,                                 -- 판이 끝난 뒤에만
  ended_at timestamptz,
  rev bigint not null default 0
);
insert into public.taboo_public (id) values (1) on conflict (id) do nothing;

do $$ declare t text; begin
  foreach t in array array['taboo_words','taboo_games','taboo_candidates','taboo_votes','taboo_flags','taboo_seen','taboo_reports','taboo_pays'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
alter table public.taboo_public enable row level security;
revoke all on public.taboo_public from anon, authenticated;
grant select on public.taboo_public to anon, authenticated;
drop policy if exists taboo_public_read on public.taboo_public;
create policy taboo_public_read on public.taboo_public for select to anon, authenticated using (true);

create or replace function public.taboo_norm(p text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(coalesce(p, ''), '[^가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]', '', 'g'));
$$;

-- 판이 바뀔 때마다 공개 상태에 옮겨 적음. 금지어는 승패가 난 판에서만 공개(다시 뽑기로 취소된 판은 비공개)
create or replace function public.taboo_publish() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update taboo_public set
    game_id = new.id, status = new.status, catches = new.catches, max_catches = new.max_catches, need = new.need,
    win_start = new.win_start, win_count = new.win_count, vote_ends_at = new.vote_ends_at, ends_at = new.ends_at,
    paused_left = new.paused_left, lock_until = new.lock_until, last_catch_at = new.last_catch_at,
    wrong = cardinality(new.guesses), winner = new.winner, ended_at = new.ended_at,
    word = case when new.status = 'end' and new.winner is not null then (select w.word from taboo_words w where w.id = new.word_id) end,
    rev = rev + 1
  where id = 1;
  return null;
end $$;
drop trigger if exists taboo_games_publish on public.taboo_games;
create trigger taboo_games_publish after insert or update on public.taboo_games
  for each row execute function public.taboo_publish();

-- 후보가 바뀌었다는 신호만 보냄(내용은 안 담음)
create or replace function public.taboo_ping() returns void
language sql security definer set search_path = public as $$
  update taboo_public set rev = rev + 1 where id = 1;
$$;

-- 적발에 필요한 인원: 최근 90초 안에 보고 있던 네루의 20%, 최소 2명(혼자뿐이면 1명 — 테스트용)
create or replace function public.taboo_need(p_game bigint) returns integer
language sql stable security definer set search_path = public as $$
  select case when count(*) <= 1 then 1 else greatest(2, ceil(count(*) * 0.2))::int end
  from taboo_seen where game_id = p_game and seen_at > now() - interval '90 seconds';
$$;

-- 새 판: 제보에서 최대 3개(한 사람당 1개), 나머지는 기본 단어로 채워 5개
create or replace function public.taboo_new(p_pay boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_n integer;
begin
  if exists (select 1 from taboo_games where status <> 'end') then return jsonb_build_object('error', 'active'); end if;
  insert into taboo_games (pay) values (coalesce(p_pay, false)) returning id into v_id;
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

create or replace function public.taboo_finish(p_game bigint, p_winner text) returns void
language plpgsql security definer set search_path = public as $$
declare g taboo_games;
begin
  update taboo_games set status = 'end', winner = p_winner, ended_at = now(), paused_left = null, win_start = null, win_count = 0, lock_until = null
    where id = p_game and status <> 'end' returning * into g;
  if not found then return; end if;
  -- 나온 금지어는(취소된 판에서 새어 나간 것도) 다시 안 씀
  update taboo_words set used_at = now() where id = g.word_id;
  if not g.pay or p_winner is null then return; end if;
  with due as (
    -- 네루가 이기면 투표했거나 신고한 사람 전원 500P
    select p.channel_id, 'win' as kind, 500 as amount from (
      select channel_id from taboo_votes where game_id = g.id
      union select channel_id from taboo_reports where game_id = g.id
    ) p where p_winner = 'neru'
    union all
    -- 제보한 단어가 금지어로 선정되면 합쳐서 300P(전에 후보로 100P를 받은 단어면 200P만 더)
    select w.channel_id, 'pick', case when w.rewarded_at is null then 300 else 200 end from taboo_words w
    where w.id = g.word_id and w.channel_id is not null
    union all
    -- 후보에만 뽑히면 100P(단어마다 한 번)
    select w.channel_id, 'cand', 100 from taboo_candidates c join taboo_words w on w.id = c.word_id
    where c.game_id = g.id and not c.removed and c.word_id <> g.word_id and w.channel_id is not null and w.rewarded_at is null
  ), ins as (
    insert into taboo_pays (game_id, channel_id, kind, amount)
      select distinct on (channel_id, kind) g.id, channel_id, kind, amount from due
      on conflict do nothing returning channel_id, kind, amount
  )
  insert into points_ledger (channel_id, amount, reason)
    select channel_id, amount, case kind when 'win' then '금지어 저챗 승리 보상' when 'pick' then '금지어 제보 선정 보상' else '금지어 제보 후보 보상' end from ins;
  update taboo_words w set rewarded_at = now() from taboo_candidates c
    where c.game_id = g.id and c.word_id = w.id and not c.removed and w.channel_id is not null and w.rewarded_at is null;
end $$;

-- 시간이 다 된 투표·판을 넘김. 화면들이 마감 시각에 맞춰 부름(여러 번 불러도 한 번만 처리)
create or replace function public.taboo_tick() returns void
language plpgsql security definer set search_path = public as $$
declare g taboo_games; v_word bigint;
begin
  select * into g from taboo_games where status <> 'end' for update;
  if not found then return; end if;
  if g.status = 'vote' and now() >= g.vote_ends_at then
    select c.word_id into v_word from taboo_candidates c
      left join taboo_votes v on v.game_id = c.game_id and v.word_id = c.word_id
      where c.game_id = g.id and not c.removed
      group by c.word_id order by count(v.channel_id) desc, random() limit 1;
    update taboo_games set status = 'ready', word_id = v_word, need = taboo_need(g.id) where id = g.id;
  elsif g.status = 'play' and g.paused_left is null and now() >= g.ends_at then
    perform taboo_finish(g.id, 'neru');
  end if;
end $$;

create or replace function public.taboo_vote(p_game bigint, p_channel text, p_word bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from taboo_games where id = p_game and status = 'vote' and now() < vote_ends_at for share;
  if not found then return jsonb_build_object('error', 'closed'); end if;
  if not exists (select 1 from taboo_candidates where game_id = p_game and word_id = p_word and not removed) then
    return jsonb_build_object('error', 'invalid_word');
  end if;
  insert into taboo_votes (game_id, channel_id, word_id) values (p_game, p_channel, p_word)
    on conflict (game_id, channel_id) do update set word_id = excluded.word_id;
  return jsonb_build_object('ok', true);
end $$;

-- "이 단어 빼기" — 3명(보고 있는 사람이 적으면 2명, 혼자면 1명)이 누르면 빠지고, 기본 단어 하나로 채움
create or replace function public.taboo_flag(p_game bigint, p_channel text, p_word bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_n integer; v_seen integer; v_new bigint; v_pos integer;
begin
  perform 1 from taboo_games where id = p_game and status = 'vote' and now() < vote_ends_at for update;
  if not found then return jsonb_build_object('error', 'closed'); end if;
  select pos into v_pos from taboo_candidates where game_id = p_game and word_id = p_word and not removed;
  if not found then return jsonb_build_object('error', 'invalid_word'); end if;
  insert into taboo_flags (game_id, word_id, channel_id) values (p_game, p_word, p_channel) on conflict do nothing;
  select count(*) into v_n from taboo_flags where game_id = p_game and word_id = p_word;
  select count(*) into v_seen from taboo_seen where game_id = p_game and seen_at > now() - interval '90 seconds';
  if v_n < (case when v_seen <= 1 then 1 when v_seen <= 6 then 2 else 3 end) then return jsonb_build_object('ok', true, 'removed', false); end if;
  update taboo_candidates set removed = true where game_id = p_game and word_id = p_word;
  update taboo_words set hidden = true where id = p_word and channel_id is not null;
  delete from taboo_votes where game_id = p_game and word_id = p_word;
  select w.id into v_new from taboo_words w
    where not w.hidden and w.used_at is null and w.channel_id is null
      and not exists (select 1 from taboo_candidates c where c.game_id = p_game and c.word_id = w.id)
    order by random() limit 1;
  if v_new is not null then insert into taboo_candidates (game_id, word_id, pos) values (p_game, v_new, v_pos); end if;
  -- 남은 후보가 하나도 없으면 되살림(기본 단어까지 다 떨어졌을 때만)
  if not exists (select 1 from taboo_candidates where game_id = p_game and not removed) then
    update taboo_candidates set removed = false where game_id = p_game and word_id = p_word;
  end if;
  perform taboo_ping();
  return jsonb_build_object('ok', true, 'removed', true);
end $$;

create or replace function public.taboo_start(p_game bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update taboo_games set status = 'play', ends_at = now() + make_interval(secs => play_sec), need = taboo_need(id)
    where id = p_game and status = 'ready';
  return case when found then jsonb_build_object('ok', true) else jsonb_build_object('error', 'closed') end;
end $$;

-- 신고. 첫 신고부터 10초 동안 모아서 need명이 되면 적발 1회(같은 사람은 한 번만 셈). 적발 뒤 5초 동안 온 신고는 버림
create or replace function public.taboo_report(p_game bigint, p_channel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g taboo_games; v_need integer; v_n integer;
begin
  select * into g from taboo_games where id = p_game for update;
  if not found or g.status <> 'play' or now() >= g.ends_at and g.paused_left is null then return jsonb_build_object('error', 'closed'); end if;
  if g.paused_left is not null then return jsonb_build_object('error', 'paused'); end if;
  if g.lock_until > now() then return jsonb_build_object('error', 'locked'); end if;
  if g.cool_until > now() then return jsonb_build_object('ok', true, 'late', true); end if;
  if g.win_start is null or g.win_start < now() - interval '10 seconds' then
    g.win_no := g.win_no + 1; g.win_start := now(); g.win_count := 0;
  end if;
  insert into taboo_reports (game_id, win_no, channel_id) values (g.id, g.win_no, p_channel) on conflict do nothing;
  select count(*) into v_n from taboo_reports where game_id = g.id and win_no = g.win_no;
  v_need := taboo_need(g.id);
  if v_n < v_need then
    update taboo_games set win_no = g.win_no, win_start = g.win_start, win_count = v_n, need = v_need where id = g.id;
    return jsonb_build_object('ok', true, 'count', v_n, 'need', v_need);
  end if;
  update taboo_reports set caught = true where game_id = g.id and win_no = g.win_no;
  update taboo_games set catches = catches + 1, last_catch_at = now(), cool_until = now() + interval '5 seconds',
      win_no = g.win_no, win_start = null, win_count = 0, need = v_need where id = g.id returning catches into v_n;
  if v_n >= g.max_catches then perform taboo_finish(g.id, 'neru'); end if;
  return jsonb_build_object('ok', true, 'caught', true, 'catches', v_n);
end $$;

create or replace function public.taboo_pause(p_game bigint, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_on then
    update taboo_games set paused_left = greatest(1, ceil(extract(epoch from ends_at - now())))::int, win_start = null, win_count = 0
      where id = p_game and status = 'play' and paused_left is null and ends_at > now();
  else
    update taboo_games set ends_at = now() + make_interval(secs => paused_left), paused_left = null
      where id = p_game and status = 'play' and paused_left is not null;
  end if;
  return case when found then jsonb_build_object('ok', true) else jsonb_build_object('error', 'closed') end;
end $$;

-- 유진이 정답을 치는 동안 신고를 멈춤. 방송이 몇 초 늦게 보이는 것까지 봐서 20초
create or replace function public.taboo_lock(p_game bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update taboo_games set lock_until = now() + interval '20 seconds', win_start = null, win_count = 0
    where id = p_game and status = 'play' and cardinality(guesses) < 3;
  return case when found then jsonb_build_object('ok', true) else jsonb_build_object('error', 'closed') end;
end $$;

create or replace function public.taboo_guess(p_game bigint, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g taboo_games; v_norm text;
begin
  select * into g from taboo_games where id = p_game for update;
  if not found or g.status <> 'play' or (g.paused_left is null and now() >= g.ends_at) then return jsonb_build_object('error', 'closed'); end if;
  if cardinality(g.guesses) >= 3 then return jsonb_build_object('error', 'no_chance'); end if;
  if taboo_norm(p_text) = '' then return jsonb_build_object('error', 'empty'); end if;
  select norm into v_norm from taboo_words where id = g.word_id;
  if taboo_norm(p_text) = v_norm then
    perform taboo_finish(g.id, 'eugene');
    return jsonb_build_object('ok', true, 'correct', true);
  end if;
  -- 같은 오답을 또 치면 기회를 안 깎음
  if exists (select 1 from unnest(g.guesses) x where taboo_norm(x) = taboo_norm(p_text)) then return jsonb_build_object('error', 'same'); end if;
  -- 틀린 말을 방송에서 읽는 동안도 신고가 안 되게
  update taboo_games set guesses = guesses || left(btrim(p_text), 20), lock_until = now() + interval '12 seconds', win_start = null, win_count = 0 where id = g.id;
  return jsonb_build_object('ok', true, 'correct', false);
end $$;

-- 다시 뽑기: 지금 판을 취소(금지어 비공개)하고 새 투표를 엶
create or replace function public.taboo_redraw() returns jsonb
language plpgsql security definer set search_path = public as $$
declare g taboo_games;
begin
  select * into g from taboo_games where status <> 'end' for update;
  if not found then return jsonb_build_object('error', 'closed'); end if;
  perform taboo_finish(g.id, null);
  return taboo_new(g.pay);
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'taboo\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'taboo_public') then
    alter publication supabase_realtime add table public.taboo_public;
  end if;
end $$;
