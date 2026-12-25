-- 편지 트리 방송 화면(OBS)에 지금 열려 있는 편지. 관리자가 "편지 열기"에서 누르는 대로 바뀌고, OBS가 1초마다 읽음.
-- live_key를 아는 방송 화면만 편지 내용을 받음 — 이 표도 xmas-letters 함수(service_role)로만 읽고 씀.
create table if not exists xmas_live (
  id smallint primary key default 1 check (id = 1),
  letter_id bigint references xmas_letters(id) on delete set null, -- null이면 트리만 보임
  opened boolean not null default false,   -- false: 봉인(보낸 사람만) / true: 펼침
  photo smallint,                          -- 크게 보는 사진 번호(0부터), 없으면 null
  seq bigint not null default 0,           -- 누른 순서(늦게 도착한 옛 요청은 버림)
  live_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  seen_at timestamptz                      -- 방송 화면이 마지막으로 읽은 시각(OBS 연결 확인용)
);
insert into xmas_live (id) values (1) on conflict (id) do nothing;
alter table xmas_live enable row level security;
revoke all on xmas_live from anon, authenticated;
