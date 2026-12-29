-- 옷장 상자 무료 뽑기권을 주지 않음 — 처음 0장, 출시 때 추가 지급도 없음.
-- 화면은 뽑기권이 0장이면 관련 표시를 안 함. 나중에 이벤트로 주고 싶으면 wolf_wallet.tickets만 올리면 됨.
alter table public.wolf_wallet alter column tickets set default 0;
update public.wolf_wallet set tickets = 0 where tickets <> 0;

create or replace function public.wolf_closet_get(p_channel text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'owned', (select coalesce(jsonb_agg(item order by created_at, item), '[]'::jsonb) from wolf_closet where channel_id = p_channel),
    'yarn', coalesce(w.yarn, 0), 'pity', coalesce(w.pity, 0), 'tickets', coalesce(w.tickets, 0), 'balance', u.balance)
  from users u left join wolf_wallet w on w.channel_id = u.channel_id
  where u.channel_id = p_channel;
$$;

-- 정식 출시 — 테스트 기간 업적을 비움(받은 포인트는 그대로). 한 번만 됨: select wolf_launch();
create or replace function public.wolf_launch() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare a integer;
begin
  insert into wolf_launch_at default values on conflict do nothing;
  if not found then return jsonb_build_object('error', 'already_launched'); end if;
  update wolf_bonus set key = 'beta:' || key where key like 'ach:%';
  get diagnostics a = row_count;
  return jsonb_build_object('ach', a);
end $$;
