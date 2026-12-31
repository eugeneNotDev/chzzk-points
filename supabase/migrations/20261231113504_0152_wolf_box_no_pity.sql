-- 늑대와 양떼 옷장 상자 — 확률을 화면 표시와 같은 일반 65 · 희귀 30 · 특별 5로 맞추고, 10번 안에 희귀 확정을 없앰.
-- (wolf_wallet.pity 칸은 예전 화면이 읽을 수 있어서 남겨두고 늘 0으로 둠)
create or replace function public.wolf_box_open(p_channel text, p_n integer, p_ticket boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  c_price constant integer := 500;
  v_cost integer := case when p_ticket then 0 else c_price * p_n end;
  v_balance bigint;
  w wolf_wallet;
  it wolf_items;
  r double precision;
  v_tier integer;
  v_dup boolean;
  v_yarn integer;
  v_list jsonb := '[]'::jsonb;
begin
  if p_n is null or p_n not in (1, 10) or (p_ticket and p_n <> 1) then return jsonb_build_object('error', 'invalid_count'); end if;
  -- 이 사람 줄을 잠가서, 동시에 두 번 눌러도 차례로 처리
  select balance into v_balance from users where channel_id = p_channel and banned = false for update;
  if not found then return jsonb_build_object('error', 'user_not_found'); end if;
  insert into wolf_wallet (channel_id) values (p_channel) on conflict do nothing;
  select * into w from wolf_wallet where channel_id = p_channel for update;
  if p_ticket then
    if w.tickets < 1 then return jsonb_build_object('error', 'no_ticket'); end if;
    w.tickets := w.tickets - 1;
  else
    if v_balance < v_cost then return jsonb_build_object('error', 'insufficient_balance', 'balance', v_balance); end if;
    insert into points_ledger (channel_id, amount, reason)
      values (p_channel, -v_cost, case when p_n = 1 then '늑대와 양떼 옷장 상자' else '늑대와 양떼 옷장 상자 ' || p_n || '번' end);
  end if;
  for i in 1..p_n loop
    r := random();
    v_tier := case when r < 0.05 then 2 when r < 0.35 then 1 else 0 end;
    select * into it from wolf_items where tier = v_tier order by random() limit 1;
    insert into wolf_closet (channel_id, item) values (p_channel, it.id) on conflict do nothing;
    v_dup := not found;
    v_yarn := case when v_dup then (array[1, 3, 5])[v_tier + 1] else 0 end;
    w.yarn := w.yarn + v_yarn;
    insert into wolf_pulls (channel_id, item, tier, dup, paid) values (p_channel, it.id, v_tier, v_dup, v_cost / p_n);
    v_list := v_list || jsonb_build_object('id', it.id, 'dup', v_dup, 'yarn', v_yarn);
  end loop;
  update wolf_wallet set yarn = w.yarn, pity = 0, tickets = w.tickets where channel_id = p_channel;
  return jsonb_build_object('items', v_list) || wolf_closet_get(p_channel);
end $function$;
update public.wolf_wallet set pity = 0 where pity <> 0;
