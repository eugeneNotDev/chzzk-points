-- 유진고사 이미지 보기 — 그림마다 짧은 글자(예: "1개월")를 붙일 수 있게. 4지선다·단답형은 빈 배열.
alter table public.quiz_questions add column if not exists choice_labels jsonb not null default '[]'::jsonb;
