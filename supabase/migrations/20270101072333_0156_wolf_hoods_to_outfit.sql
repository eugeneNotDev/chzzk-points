-- 늑대와 양떼 옷장 — 후드 4종(늑대 가죽 망토·여우·판다·양털)을 스페셜에서 일반 옷(특별 등급)으로 옮김.
-- 등급이 같아서 상자 확률은 그대로. 이미 가진 사람·뽑은 기록도 새 번호로(skin:45~48 → outfit:34~37).
insert into public.wolf_items (id, name, tier) values
  ('outfit:34', '늑대 가죽 망토', 2), ('outfit:35', '여우 후드', 2), ('outfit:36', '판다 후드', 2), ('outfit:37', '양털 후드', 2);
update public.wolf_closet set item = 'outfit:' || (split_part(item, ':', 2)::int - 11) where item in ('skin:45', 'skin:46', 'skin:47', 'skin:48');
update public.wolf_pulls set item = 'outfit:' || (split_part(item, ':', 2)::int - 11) where item in ('skin:45', 'skin:46', 'skin:47', 'skin:48');
delete from public.wolf_items where id in ('skin:45', 'skin:46', 'skin:47', 'skin:48');
