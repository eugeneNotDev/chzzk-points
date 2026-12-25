-- 방송 화면에서 유진의 편지 공개: 지금 보여 주는 장(page)과, 30통이 안 돼도 관리자가 열었는지(published_at)
alter table xmas_live add column if not exists owner boolean not null default false;
alter table xmas_live add column if not exists page smallint not null default 0;
alter table xmas_owner_letter add column if not exists published_at timestamptz;
