-- 카드 뽑기 꽝(0P)도 포인트 로그에 남김 — '방송 코드: <코드>' 0P 한 줄.
-- 0P라 보유 포인트·월간 랭킹·칭호 보너스(0 이하는 건너뜀)에는 영향 없음.
-- 이미 꽝을 뽑은 기록도 뽑은 시각 그대로 한 줄씩 채워 넣음.

create or replace function public.pick_stream_code_card(p_channel_id text, p_code_id bigint, p_index integer)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_red public.stream_code_redemptions%rowtype;
  v_code text;
  v_points integer;
  v_balance bigint;
begin
  if not exists (select 1 from public.users where channel_id = p_channel_id and banned = false) then
    return jsonb_build_object('error', 'user_not_found');
  end if;
  select * into v_red from public.stream_code_redemptions
  where code_id = p_code_id and channel_id = p_channel_id
  for update;
  if not found or v_red.cards is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  if v_red.picked is null then
    if p_index is null or p_index < 0 or p_index >= cardinality(v_red.cards) then
      return jsonb_build_object('error', 'invalid_index');
    end if;
    v_points := v_red.cards[p_index + 1];
    update public.stream_code_redemptions
    set picked = p_index, picked_at = now(), points = v_points
    where code_id = p_code_id and channel_id = p_channel_id
    returning * into v_red;
    select code into v_code from public.stream_codes where id = p_code_id;
    insert into public.points_ledger (channel_id, amount, reason)
    values (p_channel_id, v_points, format('방송 코드: %s', v_code));
  end if;

  select balance into v_balance from public.users where channel_id = p_channel_id;
  return jsonb_build_object('ok', true, 'points', v_red.points, 'picked', v_red.picked,
                            'cards', v_red.cards, 'balance', v_balance);
end;
$$;

insert into public.points_ledger (channel_id, amount, reason, created_at)
select r.channel_id, 0, format('방송 코드: %s', c.code), r.picked_at
from public.stream_code_redemptions r
join public.stream_codes c on c.id = r.code_id
where r.cards is not null and r.picked is not null and r.points = 0
  and not exists (
    select 1 from public.points_ledger l
    where l.channel_id = r.channel_id and l.amount = 0 and l.reason = format('방송 코드: %s', c.code)
  );
