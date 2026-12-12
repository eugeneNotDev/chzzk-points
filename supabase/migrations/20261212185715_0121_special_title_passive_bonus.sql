-- 특수 칭호 '보유 효과'(passive): 장착 안 해도 갖고만 있으면 적립 보너스가 붙음(예: 유진고사 수석).
-- 장착(또는 고정) 칭호 보너스 + 보유 효과 칭호 보너스를 각각 따로 적립(중첩).
-- 보너스 대상 적립도 넓힘: 오늘의 미니게임·후원 적립·관리자 지급·환불/취소를 뺀 활동 보상 전부.
alter table public.user_special_titles add column if not exists passive boolean not null default false;

create or replace function public.title_bonus_on_earn()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_equipped bigint;
  r record;
begin
  if new.amount <= 0 then
    return null;
  end if;
  if not (new.reason = '출석체크'
          or new.reason like '출석체크 %'
          or new.reason like '방송 코드:%'
          or new.reason = '방송 후기 보상'
          or new.reason like '게시판 활동 보상 (%'
          or new.reason = '무료 뽑기'
          or (new.reason like '투표 정산:%' and new.reason not like '%적중자 없음, 환불')
          or new.reason like '미스테리 라디오 보상:%'
          or new.reason like '미스테리 라디오 베팅 정산:%'
          or new.reason like '유진고사 보상:%') then
    return null;
  end if;

  -- 장착 칭호(고정이 있으면 고정 우선)
  select s2.id into v_equipped
  from public.users u
  join public.user_special_titles s2 on s2.channel_id = u.channel_id and (s2.forced or s2.id = u.selected_special_id)
  where u.channel_id = new.channel_id
  order by s2.forced desc, s2.id desc
  limit 1;

  for r in
    select s.name, s.bonus_pct
    from public.user_special_titles s
    where s.channel_id = new.channel_id
      and coalesce(s.bonus_pct, 0) > 0
      and (s.id = v_equipped or s.passive)
    order by (s.id = v_equipped) desc, s.id
  loop
    insert into public.points_ledger (channel_id, amount, reason)
    values (new.channel_id, greatest(1, round(new.amount * r.bonus_pct / 100.0)::int),
            '칭호 보너스 (' || r.name || ' +' || r.bonus_pct || '%)');
  end loop;
  return null;
end;
$$;
