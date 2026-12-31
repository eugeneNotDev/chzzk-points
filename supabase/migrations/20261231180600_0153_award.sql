-- 유진 어워드(베타). 상마다 후보 영상을 보고 팬보드에서 투표 → 1위 발표.
-- 후보·투표는 전부 award 함수(service_role)로만 읽고 씀. 득표수는 발표 전까지 어디에도 안 내려줌.
-- 누구나 읽는 건 award_public 한 줄뿐 — 지금 방송 화면에 띄울 내용만 담음(다음 후보는 안 담음).

create table if not exists public.award_cats (
  id smallint primary key,                   -- 진행 순서
  name text not null,
  descr text not null,
  pick boolean not null default false,       -- 투표 없이 유진이 직접 고르는 상(OO상)
  vote_ends_at timestamptz,                  -- 투표를 한 번이라도 열었으면 채워짐
  winner_id bigint,
  winner_pct integer                         -- 발표할 때의 득표율(직접 고른 상은 null)
);
create table if not exists public.award_clips (
  id bigint generated always as identity primary key,
  cat_id smallint not null references public.award_cats(id) on delete cascade,
  pos bigint not null default 0,             -- 후보 순서(작은 것부터)
  title text not null check (char_length(title) between 1 and 24), -- OO상은 상 이름
  nick text not null default '' check (char_length(nick) <= 20),   -- 제보자
  src text not null default '',              -- 올린 파일 경로 또는 유튜브 주소. 비어 있으면 아직 영상 없음
  created_at timestamptz not null default now()
);
create index if not exists award_clips_cat on public.award_clips (cat_id, pos);
create table if not exists public.award_votes (
  cat_id smallint not null references public.award_cats(id) on delete cascade,
  channel_id text not null references public.users(channel_id) on delete cascade,
  clip_id bigint not null references public.award_clips(id) on delete cascade,
  primary key (cat_id, channel_id)
);
create index if not exists award_votes_clip on public.award_votes (clip_id);
create index if not exists award_votes_channel on public.award_votes (channel_id);

create table if not exists public.award_public (
  id smallint primary key default 1 check (id = 1),
  is_open boolean not null default false,    -- 꺼져 있으면 시청자 화면은 대기 화면(리허설용)
  scene text not null default 'open' check (scene in ('open', 'intro', 'clip', 'vote', 'win', 'fin')),
  cat_id smallint,
  n integer not null default 0,              -- 몇 번째 후보 영상인지(1부터)
  votes integer not null default 0,          -- 참여 인원만
  vote_ends_at timestamptz,
  cmd text not null default 'pause',         -- 영상 조작: play / pause / restart
  cmd_rev bigint not null default 0,
  data jsonb not null default '{}'           -- 화면에 띄울 내용
);
insert into public.award_public (id) values (1) on conflict (id) do nothing;
insert into public.award_cats (id, name, descr, pick) values
  (1, '웃음상', '제일 웃겼던 장면', false),
  (2, '바보상', '제일 바보 같았던 장면', false),
  (3, '유능상', '웬일로 유능했던 장면', false),
  (4, '억까상', '제일 억울하게 당한 장면', false),
  (5, 'OO상', '네루가 이름 지은 상', true)
on conflict (id) do nothing;
update public.award_public set data = jsonb_build_object('cats', (select jsonb_agg(jsonb_build_object('name', name, 'descr', descr) order by id) from public.award_cats))
  where scene = 'open';

do $$ declare t text; begin
  foreach t in array array['award_cats','award_clips','award_votes','award_public'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select on public.award_public to anon, authenticated;
drop policy if exists award_public_read on public.award_public;
create policy award_public_read on public.award_public for select to anon, authenticated using (true);
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'award_public') then
    alter publication supabase_realtime add table public.award_public;
  end if;
end $$;

-- 투표: 마감 직전에 몰려도 마감 뒤 표가 섞이지 않게 상태 줄을 잠그고 확인·기록·인원 세기까지 한 번에
create or replace function public.award_vote(p_channel text, p_clip bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p award_public;
begin
  select * into p from award_public where id = 1 for update;
  if not p.is_open or p.scene <> 'vote' or p.vote_ends_at is null or p.vote_ends_at <= now() then
    return jsonb_build_object('error', 'closed');
  end if;
  if not exists (select 1 from award_clips where id = p_clip and cat_id = p.cat_id) then
    return jsonb_build_object('error', 'closed');
  end if;
  insert into award_votes (cat_id, channel_id, clip_id) values (p.cat_id, p_channel, p_clip)
    on conflict (cat_id, channel_id) do update set clip_id = excluded.clip_id;
  update award_public set votes = (select count(*) from award_votes where cat_id = p.cat_id) where id = 1;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.award_vote(text, bigint) from public, anon, authenticated;
grant execute on function public.award_vote(text, bigint) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('award-clips', 'award-clips', true, 52428800, array['video/mp4', 'video/webm'])
  on conflict (id) do nothing;
