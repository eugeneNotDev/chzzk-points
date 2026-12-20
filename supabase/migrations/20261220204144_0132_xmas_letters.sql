-- 크리스마스 편지 트리 (2026-12). 한 사람당 한 통, 처음 걸면 1,225P, 12월 25일 19시(KST)까지 받음.
-- 편지 내용·사진은 쓴 사람과 관리자만 봄 → 테이블·사진 버킷 전부 비공개, 읽기/쓰기는 xmas-letters 함수(service_role)로만.
create table if not exists xmas_letters (
  id bigint generated always as identity primary key,
  channel_id text not null unique references users(channel_id),
  body text not null default '',
  images text[] not null default '{}',          -- 비공개 버킷 xmas-letters 안의 경로(letters/<channelId>/...)
  anonymous boolean not null default false,
  color smallint not null default 0 check (color between 0 and 5),   -- 별빛 색
  twinkle smallint not null default 1 check (twinkle between 0 and 2), -- 반짝임(은은하게·반짝반짝·숨쉬기)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 유진(관리자)이 쓰는 편지 — 30통이 모이면 모두에게 공개
create table if not exists xmas_owner_letter (
  id smallint primary key default 1 check (id = 1),
  body text not null default '',
  updated_at timestamptz not null default now()
);

alter table xmas_letters enable row level security;
alter table xmas_owner_letter enable row level security;
revoke all on xmas_letters, xmas_owner_letter from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('xmas-letters', 'xmas-letters', false, 5242880, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
