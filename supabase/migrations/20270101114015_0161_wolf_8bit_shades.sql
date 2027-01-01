-- 옷장 상자에 8비트 선글라스(액세서리, 특별) 추가
insert into public.wolf_items (id, name, tier) values ('acc:25', '8비트 선글라스', 2) on conflict do nothing;
