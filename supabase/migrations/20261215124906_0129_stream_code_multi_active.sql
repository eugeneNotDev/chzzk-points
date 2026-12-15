-- 방송 코드 여러 개 동시 진행 — 새 코드를 만들어도 진행 중인 코드를 끝내지 않음.
--   진행 중인 코드는 최대 5개(too_many_active). 진행 중인 코드와 같은 코드는 못 만듦(duplicate_code) — 시청자 입력은 코드 글자로 찾으니까.
--   랜덤 코드는 진행 중인 것과 겹치면 다시 뽑음. 입력(redeem_stream_code)은 그대로 — 같은 글자의 가장 최근 코드를 찾음.
create or replace function public.create_stream_code(
  p_code text, p_points integer, p_max_uses integer, p_minutes integer, p_points_max integer, p_cards integer[] default null
)
returns jsonb as $$
declare
  v_code text;
  v_row public.stream_codes%rowtype;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_points integer := p_points;
  v_points_max integer := p_points_max;
  i integer;
  tries integer := 0;
begin
  if p_cards is not null then
    if cardinality(p_cards) not between 2 and 10
       or array_position(p_cards, null) is not null
       or not (0 <= all(p_cards) and 1000000 >= all(p_cards))
       or not (0 < any(p_cards)) then
      raise exception 'invalid_cards';
    end if;
    select greatest(1, max(c)) into v_points from unnest(p_cards) c;
    v_points_max := null;
  else
    if v_points is null or v_points <= 0 or v_points > 1000000 then raise exception 'invalid_points'; end if;
    if v_points_max is not null and (v_points_max <= v_points or v_points_max > 1000000) then raise exception 'invalid_points_max'; end if;
  end if;
  if p_max_uses is not null and (p_max_uses <= 0 or p_max_uses > 100000) then raise exception 'invalid_max_uses'; end if;
  if p_minutes is not null and (p_minutes <= 0 or p_minutes > 100000) then raise exception 'invalid_minutes'; end if;

  -- 동시에 만드는 요청끼리 개수·중복 검사가 엇갈리지 않게
  perform pg_advisory_xact_lock(hashtext('create_stream_code'));

  if (select count(*) from public.stream_codes
      where ended_at is null and expires_at > now() and (max_uses is null or used_count < max_uses)) >= 5 then
    raise exception 'too_many_active';
  end if;

  v_code := public.stream_code_normalize(p_code);
  if v_code = '' then
    loop
      v_code := '';
      for i in 1..6 loop
        v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
      end loop;
      tries := tries + 1;
      exit when tries >= 20 or not exists (
        select 1 from public.stream_codes
        where code_key = v_code and ended_at is null and expires_at > now() and (max_uses is null or used_count < max_uses));
    end loop;
  elsif length(v_code) < 2 or length(v_code) > 20 or v_code !~ '^[0-9A-Z가-힣]+$' then
    raise exception 'invalid_code';
  elsif exists (
    select 1 from public.stream_codes
    where code_key = v_code and ended_at is null and expires_at > now() and (max_uses is null or used_count < max_uses)) then
    raise exception 'duplicate_code';
  end if;

  insert into public.stream_codes (code, code_key, points, points_max, max_uses, expires_at, cards)
  values (v_code, v_code, v_points, v_points_max, p_max_uses,
          case when p_minutes is null then 'infinity'::timestamptz else now() + make_interval(mins => p_minutes) end,
          p_cards)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'code', v_row.code, 'points', v_row.points, 'pointsMax', v_row.points_max,
                            'cards', v_row.cards,
                            'maxUses', v_row.max_uses, 'usedCount', v_row.used_count,
                            'createdAt', v_row.created_at,
                            'expiresAt', case when isfinite(v_row.expires_at) then v_row.expires_at end);
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function public.create_stream_code(text, integer, integer, integer, integer, integer[]) from public, anon, authenticated;
grant execute on function public.create_stream_code(text, integer, integer, integer, integer, integer[]) to service_role;
