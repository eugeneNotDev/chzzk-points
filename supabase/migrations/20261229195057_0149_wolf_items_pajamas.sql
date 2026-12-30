-- 옷장 상자에 스페셜 의상 7개 추가. 새 품목은 화면(web/src/lib/wolfCloset.ts)·그림·게임 서버를 먼저 배포한 뒤에 넣을 것
insert into public.wolf_items (id, name, tier) values
  ('skin:39', '개구리 잠옷', 2),
  ('skin:40', '호랑이 잠옷', 2),
  ('skin:41', '늑대 잠옷', 2),
  ('skin:42', '백호 잠옷', 2),
  ('skin:43', '청소부', 0),
  ('skin:44', '청소부 2', 0),
  ('skin:45', '늑대 가죽 망토', 2);
