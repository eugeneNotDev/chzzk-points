-- 늑대와 양떼 옷장 — 이벤트 옷(등급 3). 상자는 등급 0~2만 뽑아서 안 나오고, 털실로도 못 바꿈.
-- 나눠 줄 땐 wolf_closet에 직접 넣음. 첫 이벤트 옷: 붉은 양(2027 붉은 양의 해).
alter table public.wolf_items drop constraint wolf_items_tier_check;
alter table public.wolf_items add constraint wolf_items_tier_check check (tier between 0 and 3);

create or replace function public.wolf_item_swap(p_channel text, p_item text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_tier integer;
  v_cost integer;
begin
  select tier into v_tier from wolf_items where id = p_item;
  if not found or v_tier > 2 then return jsonb_build_object('error', 'invalid_item'); end if;
  v_cost := (array[10, 20, 30])[v_tier + 1];
  perform 1 from users where channel_id = p_channel and banned = false for update;
  if not found then return jsonb_build_object('error', 'user_not_found'); end if;
  if exists (select 1 from wolf_closet where channel_id = p_channel and item = p_item) then return jsonb_build_object('error', 'already_owned'); end if;
  update wolf_wallet set yarn = yarn - v_cost where channel_id = p_channel and yarn >= v_cost;
  if not found then return jsonb_build_object('error', 'not_enough_yarn'); end if;
  insert into wolf_closet (channel_id, item) values (p_channel, p_item);
  return wolf_closet_get(p_channel);
end $$;

insert into public.wolf_items (id, name, tier) values ('outfit:38', '붉은 양', 3) on conflict do nothing;
