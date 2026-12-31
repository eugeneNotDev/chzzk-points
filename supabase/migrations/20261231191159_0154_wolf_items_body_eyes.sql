-- 늑대와 양떼 옷장 — 피부·눈을 상자 품목으로. 기본(갈색·밝은 피부, 갈색 눈)은 처음부터 모두 가짐
alter table public.wolf_items drop constraint wolf_items_id_check;
alter table public.wolf_items add constraint wolf_items_id_check check (id ~ '^(hair|outfit|acc|skin|body|eyes):[0-9]+$');
insert into public.wolf_items (id, name, tier) values
  ('body:3', '살구 피부', 0), ('body:4', '구릿빛 피부', 0), ('body:7', '햇볕 피부', 0), ('body:5', '올리브 피부', 1), ('body:6', '잿빛 피부', 1),
  ('body:8', '분홍 피부', 2), ('body:9', '푸른 피부', 2),
  ('eyes:2', '초록 눈', 0), ('eyes:3', '연두 눈', 0), ('eyes:4', '남색 눈', 0), ('eyes:5', '호박색 눈', 0), ('eyes:6', '파란 눈', 1), ('eyes:7', '빛나는 눈', 2);
