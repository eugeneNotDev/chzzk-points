-- 유진고사 듣기 문제 — 문항마다 소리 파일 하나(선택). 그림과 같이 공개 읽기 버킷 + admin-quiz signed upload URL로만 업로드.
alter table public.quiz_questions add column if not exists audio_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quiz-audio', 'quiz-audio', true, 15728640, array['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/aac'])
on conflict (id) do nothing;
