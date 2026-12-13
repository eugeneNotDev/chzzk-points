-- 지난달 1~3위 칭호도 보유 효과로 — 장착은 보여줄 칭호 고르기만, 보너스는 갖고 있으면 붙음(유진고사 수석 등과 중첩)
update public.user_special_titles set passive = true where source = 'monthly';

create or replace function public.record_monthly_champion()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := (date_trunc('month', now() at time zone 'Asia/Seoul') - interval '1 month')::date;
  v_new int;
begin
  insert into public.monthly_champions (month, channel_id, points)
  select v_month, t.channel_id, t.points from public.last_month_top3() t where t.rank = 1
  on conflict (month) do nothing;
  get diagnostics v_new = row_count;
  if v_new = 0 then
    return;
  end if;

  delete from public.user_special_titles where source = 'monthly';
  insert into public.user_special_titles (channel_id, name, color, source, rank, passive)
  select t.channel_id,
         '지난달 ' || t.rank || '위',
         case t.rank when 1 then 'shine-crown-d4af37' when 2 then 'shine-medal-c0c7d1' else 'shine-medal-cd7f32' end,
         'monthly',
         t.rank,
         true
  from public.last_month_top3() t;
end;
$$;
