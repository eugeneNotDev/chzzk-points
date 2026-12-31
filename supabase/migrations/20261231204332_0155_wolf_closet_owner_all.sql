-- 늑대와 양떼 옷장 — 관리자(방송 주인) 계정은 옷·색을 전부 가진 것으로 보여줌.
-- 줄을 넣어 두지 않고 목록에서 바로 읽어서, 나중에 옷이 늘어도 저절로 열림. 다른 사람은 그대로(산 것만).
create or replace function public.wolf_closet_get(p_channel text) returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'owned', case when p_channel = '37a1acfaa35d56311bf428dc96142e9f' -- OWNER_CHANNEL_ID (config.ts)
      then (select jsonb_agg(o.id order by o.id) from (select id from wolf_items union all select id from wolf_colors) o)
      else (select coalesce(jsonb_agg(o.id order by o.at, o.id), '[]'::jsonb) from (
        select item id, created_at at from wolf_closet where channel_id = p_channel
        union all select color, created_at from wolf_color_closet where channel_id = p_channel) o) end,
    'yarn', coalesce(w.yarn, 0), 'pity', coalesce(w.pity, 0), 'tickets', coalesce(w.tickets, 0), 'balance', u.balance)
  from users u left join wolf_wallet w on w.channel_id = u.channel_id
  where u.channel_id = p_channel;
$function$;
