-- 옷장 상자에 새 액세서리 5종, 스페셜 4종 추가(그림: game-server/tools/made_outfits.py)
insert into public.wolf_items (id, name, tier) values
  ('acc:20', '왕관', 2), ('acc:21', '천사 고리', 2), ('acc:22', '병아리', 1), ('acc:23', '토끼 귀', 1), ('acc:24', '양 뿔', 1),
  ('skin:46', '여우 후드', 2), ('skin:47', '판다 후드', 2), ('skin:48', '양털 후드', 2), ('skin:49', '뱀파이어', 2)
on conflict do nothing;
