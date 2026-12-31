-- 늑대와 양떼 옷장 — 색은 하나씩 포인트로 사기(하나 500P).
-- ── 색 ── 원래 색 "부위:모양#색 번호"(chars/index.json의 v, 첫 번째 색은 옷과 같이 줘서 목록에 없음), 물들이기 "dye:부위#번호"
create table public.wolf_colors (
  id text primary key,
  item text -- 이 색이 딸린 옷("hair:3"). 물들이기면 null
);
create table public.wolf_color_closet (
  channel_id text not null references public.users(channel_id) on delete cascade,
  color text not null references public.wolf_colors(id),
  paid integer not null, -- 낸 포인트(예전에 가진 옷이라 그냥 준 색은 0)
  created_at timestamptz not null default now(),
  primary key (channel_id, color)
);
alter table public.wolf_colors enable row level security;
alter table public.wolf_color_closet enable row level security;
revoke all on public.wolf_colors, public.wolf_color_closet from anon, authenticated;

insert into public.wolf_colors (id, item)
select t.item || '#' || v, t.item from (values
  ('hair:1', '{2,3,4,5,6,7}'),
  ('hair:2', '{2,3,4,5,6,7}'),
  ('hair:3', '{2,3,4,5,6,7}'),
  ('hair:4', '{2,3,4,5,6,7}'),
  ('hair:5', '{2,3,4,5,6,7}'),
  ('hair:6', '{2,3,4,5,6,7}'),
  ('hair:7', '{2,3,4,5,6,7}'),
  ('hair:8', '{2,3,4,5,6,7}'),
  ('hair:9', '{2,3,4,5,6,7}'),
  ('hair:10', '{2,3,4,5,6,7}'),
  ('hair:11', '{2,3,4,5,6,7}'),
  ('hair:12', '{2,3,4,5,6,7}'),
  ('hair:13', '{2,3,4,5,6,7}'),
  ('hair:14', '{2,3,4,5,6,7}'),
  ('hair:15', '{2,3,4,5,6,7}'),
  ('hair:16', '{2,3,4,5,6,7}'),
  ('hair:17', '{2,3,4,5,6,7}'),
  ('hair:18', '{2,3,4,5,6,7}'),
  ('hair:19', '{2,3,4,5,6,7}'),
  ('hair:20', '{2,3,4,5,6,7}'),
  ('hair:21', '{2,3,4,5,6,7}'),
  ('hair:22', '{2,3,4,5,6,7}'),
  ('hair:23', '{2,3,4,5,6,7}'),
  ('hair:24', '{2,3,4,5,6,7}'),
  ('hair:25', '{2,3,4,5,6,7}'),
  ('hair:26', '{2,3,4,5,6,7}'),
  ('hair:27', '{2,3,4,5,6}'),
  ('hair:28', '{2,3,4,5,6}'),
  ('hair:29', '{2,3,4,5,6}'),
  ('outfit:1', '{2,3,4,5,6,7,8,9,10}'),
  ('outfit:2', '{2,3,4}'),
  ('outfit:3', '{2,3,4}'),
  ('outfit:4', '{2,3}'),
  ('outfit:5', '{2,3,4,5}'),
  ('outfit:6', '{2,3,4}'),
  ('outfit:7', '{2,3,4}'),
  ('outfit:8', '{2,3}'),
  ('outfit:9', '{2,3}'),
  ('outfit:10', '{2,3,4,5}'),
  ('outfit:11', '{2,3,4}'),
  ('outfit:12', '{2,3}'),
  ('outfit:13', '{2,3,4}'),
  ('outfit:14', '{2,3,4,5}'),
  ('outfit:15', '{2,3}'),
  ('outfit:16', '{2,3}'),
  ('outfit:17', '{2,3}'),
  ('outfit:18', '{2,3,4}'),
  ('outfit:19', '{2,3,4}'),
  ('outfit:20', '{2,3}'),
  ('outfit:21', '{2,3,4}'),
  ('outfit:22', '{2,3,4}'),
  ('outfit:23', '{2,3,4}'),
  ('outfit:24', '{2,3,4}'),
  ('outfit:25', '{2,3,4,5}'),
  ('outfit:26', '{2,3}'),
  ('outfit:27', '{2,3}'),
  ('outfit:28', '{2,3,4}'),
  ('outfit:29', '{2,3,4}'),
  ('outfit:30', '{2,3}'),
  ('outfit:31', '{2,3,4,5}'),
  ('outfit:32', '{2,3,4,5}'),
  ('outfit:33', '{2,3}'),
  ('acc:1', '{2,3,4}'),
  ('acc:2', '{2,3}'),
  ('acc:3', '{2,3,4,5,6,7,8,9,10}'),
  ('acc:4', '{2,3,4,5,6}'),
  ('acc:5', '{2,3}'),
  ('acc:6', '{2,3,4,5,6}'),
  ('acc:7', '{2,3}'),
  ('acc:8', '{2,3}'),
  ('acc:9', '{2,3}'),
  ('acc:10', '{2,3}'),
  ('acc:11', '{2,3,4,5}'),
  ('acc:12', '{2,3,4,5}'),
  ('acc:13', '{2,3,4,5}'),
  ('acc:14', '{2,3,4}'),
  ('acc:15', '{2,3,4,5,6}'),
  ('acc:16', '{2,3}'),
  ('acc:17', '{2,3,4,5}'),
  ('acc:18', '{2,3}'),
  ('acc:19', '{2,3,4}')
) t(item, vs), unnest(t.vs::int[]) v;
insert into public.wolf_colors (id) select 'dye:' || p || '#' || k from unnest(array['hair', 'outfit', 'acc']) p, generate_series(1, 11) k;

-- 색이 모두 무료일 때 뽑은 사람은 그 옷의 원래 색을 그대로 가짐
insert into public.wolf_color_closet (channel_id, color, paid)
select w.channel_id, c.id, 0 from public.wolf_closet w join public.wolf_colors c on c.item = w.item;

create or replace function public.wolf_closet_get(p_channel text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'owned', (select coalesce(jsonb_agg(o.id order by o.at, o.id), '[]'::jsonb) from (
      select item id, created_at at from wolf_closet where channel_id = p_channel
      union all select color, created_at from wolf_color_closet where channel_id = p_channel) o),
    'yarn', coalesce(w.yarn, 0), 'pity', coalesce(w.pity, 0), 'tickets', coalesce(w.tickets, 0), 'balance', u.balance)
  from users u left join wolf_wallet w on w.channel_id = u.channel_id
  where u.channel_id = p_channel;
$$;

create function public.wolf_color_buy(p_channel text, p_color text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  c_price constant integer := 500;
  v_item text;
  v_balance bigint;
begin
  select item into v_item from wolf_colors where id = p_color;
  if not found then return jsonb_build_object('error', 'invalid_color'); end if;
  -- 이 사람 줄을 잠가서, 동시에 두 번 눌러도 한 번만 삼
  select balance into v_balance from users where channel_id = p_channel and banned = false for update;
  if not found then return jsonb_build_object('error', 'user_not_found'); end if;
  if exists (select 1 from wolf_color_closet where channel_id = p_channel and color = p_color) then return jsonb_build_object('error', 'color_owned'); end if;
  -- 옷이 있어야 그 옷의 색을 삼(기본 옷은 wolf_items에 없음)
  if v_item is not null and exists (select 1 from wolf_items where id = v_item)
     and not exists (select 1 from wolf_closet where channel_id = p_channel and item = v_item) then return jsonb_build_object('error', 'item_missing'); end if;
  if v_balance < c_price then return jsonb_build_object('error', 'insufficient_balance', 'balance', v_balance); end if;
  insert into points_ledger (channel_id, amount, reason) values (p_channel, -c_price, '늑대와 양떼 옷장 색');
  insert into wolf_color_closet (channel_id, color, paid) values (p_channel, p_color, c_price);
  return wolf_closet_get(p_channel);
end $$;
revoke all on function public.wolf_color_buy(text, text) from public, anon, authenticated;
grant execute on function public.wolf_color_buy(text, text) to service_role;
