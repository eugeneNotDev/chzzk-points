-- 늑대와 양떼 옷장 상자 — 옷장 품목(모양)을 포인트 상자에서 뽑아 가짐. wolf-closet 함수와 게임 서버만 부름.
-- 한 번 500P. 일반 60% · 희귀 32% · 특별 8%, 같은 등급 안에서는 모두 같은 확률.
-- 일반만 9번 이어지면 다음(10번째)은 희귀 이상(희귀 80% · 특별 20%).
-- 이미 가진 것이 나오면 털실 1·3·5개, 털실 10·20·30개로 원하는 품목과 바꿈.
-- 확률·가격을 바꾸면 화면(web/src/lib/wolfCloset.ts)도 같이 고칠 것.

create table public.wolf_items (
  id text primary key check (id ~ '^(hair|outfit|acc|skin):[0-9]+$'), -- 부위:모양 번호(chars/index.json의 s)
  name text not null,
  tier smallint not null check (tier between 0 and 2)                 -- 0 일반 · 1 희귀 · 2 특별
);
create table public.wolf_closet (
  channel_id text not null references public.users(channel_id) on delete cascade,
  item text not null references public.wolf_items(id),
  created_at timestamptz not null default now(),
  primary key (channel_id, item)
);
create table public.wolf_wallet (
  channel_id text primary key references public.users(channel_id) on delete cascade,
  yarn integer not null default 0 check (yarn >= 0),
  pity integer not null default 0 check (pity between 0 and 9), -- 일반만 이어서 나온 횟수
  tickets integer not null default 1 check (tickets >= 0)       -- 무료 뽑기권(처음 여는 사람 모두 1장)
);
-- 뽑은 기록(문의가 왔을 때 확인용)
create table public.wolf_pulls (
  id bigint generated always as identity primary key,
  channel_id text not null references public.users(channel_id) on delete cascade,
  item text not null,
  tier smallint not null,
  dup boolean not null,
  paid integer not null, -- 낸 포인트(뽑기권이면 0)
  created_at timestamptz not null default now()
);
create index wolf_pulls_channel_idx on public.wolf_pulls (channel_id, id desc);
create index wolf_closet_item_idx on public.wolf_closet (item);
-- 정식 출시 시각 — 업적은 이 뒤의 판만 셈
create table public.wolf_launch_at (one boolean primary key default true check (one), at timestamptz not null default now());

alter table public.wolf_items enable row level security;
alter table public.wolf_closet enable row level security;
alter table public.wolf_wallet enable row level security;
alter table public.wolf_pulls enable row level security;
alter table public.wolf_launch_at enable row level security;
revoke all on public.wolf_items, public.wolf_closet, public.wolf_wallet, public.wolf_pulls, public.wolf_launch_at from anon, authenticated;

insert into public.wolf_items (id, name, tier) values
  ('hair:2', '볼륨 머리', 0),
  ('hair:3', '잔머리 삐침', 0),
  ('hair:5', '삐죽 머리', 1),
  ('hair:6', '짧은 가르마', 0),
  ('hair:7', '가운데 가르마', 0),
  ('hair:8', '풍성한 머리', 0),
  ('hair:9', '옆으로 넘긴 머리', 0),
  ('hair:10', '일자 앞머리', 0),
  ('hair:11', '뿔 묶음', 1),
  ('hair:12', '단발', 0),
  ('hair:13', '짧은 앞머리', 0),
  ('hair:14', '십자 스크래치', 1),
  ('hair:15', '옆가르마 긴 머리', 0),
  ('hair:16', '단정한 머리', 0),
  ('hair:17', '올린 앞머리', 0),
  ('hair:18', '한쪽 가림', 1),
  ('hair:19', '넓은 이마', 0),
  ('hair:20', '투블럭', 0),
  ('hair:21', '동물 귀', 2),
  ('hair:22', '바가지 머리', 0),
  ('hair:23', '양 갈래', 0),
  ('hair:24', '헝클 머리', 1),
  ('hair:25', '비스듬한 앞머리', 0),
  ('hair:26', '새싹 머리', 1),
  ('hair:27', '긴 염색', 1),
  ('hair:28', '고양이 귀', 2),
  ('hair:29', '뾰족 염색', 2),
  ('outfit:2', '재킷', 0),
  ('outfit:3', '명찰 셔츠', 0),
  ('outfit:4', '주머니 티', 0),
  ('outfit:5', '정장', 1),
  ('outfit:6', '넥타이 정장', 1),
  ('outfit:7', '겉옷 티', 0),
  ('outfit:8', '요리사 옷', 1),
  ('outfit:9', '정육점 옷', 1),
  ('outfit:10', '남방', 0),
  ('outfit:11', '카디건', 0),
  ('outfit:12', '의사 가운', 1),
  ('outfit:13', '앞치마', 0),
  ('outfit:14', '무늬 니트', 0),
  ('outfit:15', '도복', 1),
  ('outfit:16', '죄수복', 1),
  ('outfit:17', '수술복', 1),
  ('outfit:18', '체크 남방', 0),
  ('outfit:19', '경찰 제복', 1),
  ('outfit:20', '후드티', 0),
  ('outfit:21', '집업', 0),
  ('outfit:22', '조끼', 0),
  ('outfit:23', '줄무늬 잠옷', 1),
  ('outfit:24', '꽃무늬 기모노', 2),
  ('outfit:25', '기모노', 2),
  ('outfit:26', '악단 제복', 1),
  ('outfit:27', '긴 코트', 1),
  ('outfit:28', '세일러복', 2),
  ('outfit:29', '벨트 셔츠', 0),
  ('outfit:30', '닌자복', 2),
  ('outfit:31', '수영 바지', 1),
  ('outfit:32', '비키니', 1),
  ('outfit:33', '드레스', 2),
  ('acc:1', '무당벌레', 2),
  ('acc:2', '꿀벌', 2),
  ('acc:3', '백팩', 1),
  ('acc:4', '스냅백', 1),
  ('acc:5', '공룡 스냅백', 2),
  ('acc:6', '경찰 모자', 1),
  ('acc:7', '복면', 1),
  ('acc:8', '탐정 모자', 2),
  ('acc:9', '좀비 뇌', 2),
  ('acc:10', '머리 나사', 2),
  ('acc:11', '비니', 1),
  ('acc:12', '콧수염', 1),
  ('acc:13', '턱수염', 1),
  ('acc:14', '장갑', 1),
  ('acc:15', '안경', 1),
  ('acc:16', '외눈 안경', 1),
  ('acc:17', '마스크', 1),
  ('acc:18', '셰프 모자', 1),
  ('acc:19', '파티 고깔', 2),
  ('skin:0', '산타', 2),
  ('skin:1', '의사', 1),
  ('skin:2', '의사 2', 1),
  ('skin:3', '간호사', 1),
  ('skin:4', '간호사 2', 1),
  ('skin:5', '요리사', 2),
  ('skin:6', '요리사 2', 1),
  ('skin:7', '정육점', 1),
  ('skin:8', '정육점 2', 2),
  ('skin:9', '생선가게', 1),
  ('skin:10', '생선가게 2', 1),
  ('skin:11', '죄수', 1),
  ('skin:12', '죄수 2', 1),
  ('skin:13', '죄수 3', 2),
  ('skin:14', '경호원', 2),
  ('skin:15', '정장', 1),
  ('skin:16', '정장 2', 1),
  ('skin:17', '핼러윈 유령', 2),
  ('skin:18', '할머니', 2),
  ('skin:19', '꼬마 애비', 1),
  ('skin:20', '꼬마 미티', 1),
  ('skin:21', '꼬마 오스카', 1),
  ('skin:22', '꼬마 로미오', 1),
  ('skin:23', '꼬마 팀', 1),
  ('skin:24', '꼬마 캐런', 1),
  ('skin:25', '아담', 0),
  ('skin:26', '알렉스', 0),
  ('skin:27', '아멜리아', 0),
  ('skin:28', '애쉬', 0),
  ('skin:29', '밥', 0),
  ('skin:30', '브루스', 0),
  ('skin:31', '댄', 0),
  ('skin:32', '에드워드', 0),
  ('skin:33', '루시', 0),
  ('skin:34', '몰리', 0),
  ('skin:35', '피어', 0),
  ('skin:36', '롭', 0),
  ('skin:37', '로키', 0),
  ('skin:38', '새뮤얼', 0);

-- 내 옷장
create function public.wolf_closet_get(p_channel text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'owned', (select coalesce(jsonb_agg(item order by created_at, item), '[]'::jsonb) from wolf_closet where channel_id = p_channel),
    'yarn', coalesce(w.yarn, 0), 'pity', coalesce(w.pity, 0), 'tickets', coalesce(w.tickets, 1), 'balance', u.balance)
  from users u left join wolf_wallet w on w.channel_id = u.channel_id
  where u.channel_id = p_channel;
$$;

-- 상자 열기 — p_n: 1 또는 10, p_ticket: 무료 뽑기권으로(한 번만)
create function public.wolf_box_open(p_channel text, p_n integer, p_ticket boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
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
    v_tier := case
      when w.pity >= 9 then case when r < 0.2 then 2 else 1 end
      when r < 0.08 then 2
      when r < 0.40 then 1
      else 0 end;
    select * into it from wolf_items where tier = v_tier order by random() limit 1;
    insert into wolf_closet (channel_id, item) values (p_channel, it.id) on conflict do nothing;
    v_dup := not found;
    v_yarn := case when v_dup then (array[1, 3, 5])[v_tier + 1] else 0 end;
    w.yarn := w.yarn + v_yarn;
    w.pity := case when v_tier = 0 then w.pity + 1 else 0 end;
    insert into wolf_pulls (channel_id, item, tier, dup, paid) values (p_channel, it.id, v_tier, v_dup, v_cost / p_n);
    v_list := v_list || jsonb_build_object('id', it.id, 'dup', v_dup, 'yarn', v_yarn);
  end loop;
  update wolf_wallet set yarn = w.yarn, pity = w.pity, tickets = w.tickets where channel_id = p_channel;
  return jsonb_build_object('items', v_list) || wolf_closet_get(p_channel);
end $$;

-- 털실로 바꾸기
create function public.wolf_item_swap(p_channel text, p_item text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_tier integer;
  v_cost integer;
begin
  select tier into v_tier from wolf_items where id = p_item;
  if not found then return jsonb_build_object('error', 'invalid_item'); end if;
  v_cost := (array[10, 20, 30])[v_tier + 1];
  perform 1 from users where channel_id = p_channel and banned = false for update;
  if not found then return jsonb_build_object('error', 'user_not_found'); end if;
  if exists (select 1 from wolf_closet where channel_id = p_channel and item = p_item) then return jsonb_build_object('error', 'already_owned'); end if;
  update wolf_wallet set yarn = yarn - v_cost where channel_id = p_channel and yarn >= v_cost;
  if not found then return jsonb_build_object('error', 'not_enough_yarn'); end if;
  insert into wolf_closet (channel_id, item) values (p_channel, p_item);
  return wolf_closet_get(p_channel);
end $$;

-- 정식 출시 — 테스트 기간 업적을 비우고(받은 포인트는 그대로) 테스트에 참여한 사람에게 뽑기권 2장 더(모두 3장).
-- 한 번만 됨. 출시하는 날 SQL로 직접 부름: select wolf_launch();
create function public.wolf_launch() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare a integer; b integer;
begin
  insert into wolf_launch_at default values on conflict do nothing;
  if not found then return jsonb_build_object('error', 'already_launched'); end if;
  update wolf_bonus set key = 'beta:' || key where key like 'ach:%';
  get diagnostics a = row_count;
  insert into wolf_wallet (channel_id, tickets) select distinct channel_id, 3 from wolf_results
    on conflict (channel_id) do update set tickets = wolf_wallet.tickets + 2;
  get diagnostics b = row_count;
  return jsonb_build_object('ach', a, 'testers', b);
end $$;

-- 업적 — 새 스킬·상자 6개 추가, 소화기 업적 이름 맞춤
create or replace function public.wolf_ach_defs() returns table(id text, name text, goal integer, reward integer)
language sql immutable set search_path to 'public' as $$
  values
    ('first', '첫 발걸음', 1, 100), ('g10', '단골 양', 10, 200), ('g50', '터줏대감', 50, 500),
    ('t50', '성실한 양', 50, 300), ('q10', '퀘스트 수집가', 10, 300), ('ghost10', '유령의 의리', 10, 200),
    ('s10', '질긴 생명', 10, 300), ('maps', '어디든 내 집', 4, 400), ('last', '마지막 한 마리', 1, 300), ('nohide', '정면 승부', 1, 200),
    ('stun5', '문 앞에서 쿵', 5, 200), ('slip3', '소화기 명사수', 3, 200), ('free5', '덫 해체반', 5, 300), ('charm', '천만다행', 1, 200),
    ('blind', '시야 이슈', 1, 200), ('idle', '바지 양', 1, 100), ('trap2', '또 걸렸네', 1, 100), ('dodge', '종이 한 장 차이', 1, 200),
    ('rope5', '줄타기 명수', 5, 200), ('hookout', '다시 만나지 말자', 1, 300), ('unmask', '탈 검사관', 1, 300),
    ('medic5', '야전 병원', 5, 300), ('box30', '상자 사냥꾼', 30, 300), ('notme', '저 아니에요', 3, 100)
$$;

create or replace function public.wolf_ach_progress(p_channel text) returns table(id text, n integer)
language sql stable security definer set search_path to 'public' as $$
  with r as (
    select map, won, survived, tasks, quest_done, stats from wolf_results
    where channel_id = p_channel and role = 'sheep' and stats is not null
      and created_at >= coalesce((select at from wolf_launch_at), '-infinity'::timestamptz)
  ), a as (
    select
      count(*)::int as games, coalesce(sum(tasks), 0)::int as tasks, (count(*) filter (where quest_done))::int as quests,
      coalesce(sum((stats->>'ghostTasks')::int), 0)::int as ghost, (count(*) filter (where survived))::int as surv,
      (count(distinct map) filter (where survived))::int as maps,
      coalesce(bool_or((stats->>'last')::boolean), false)::int as last,
      coalesce(bool_or(survived and (stats->>'hide')::int = 0), false)::int as nohide,
      coalesce(sum((stats->>'stun')::int), 0)::int as stun, coalesce(sum((stats->>'slip')::int), 0)::int as slip,
      coalesce(sum((stats->>'free')::int), 0)::int as free, coalesce(sum((stats->>'charm')::int), 0)::int as charm,
      coalesce(bool_or((stats->>'blind')::boolean), false)::int as blind,
      coalesce(bool_or(won and survived and tasks = 0), false)::int as idle,
      coalesce(bool_or((stats->>'trapped')::int >= 2), false)::int as trap2,
      coalesce(bool_or((stats->>'dodge')::int >= 3), false)::int as dodge,
      coalesce(sum((stats->>'hookDodge')::int), 0)::int as rope,
      coalesce(bool_or(survived and (stats->>'hooked')::int > 0), false)::int as hookout,
      coalesce(sum((stats->>'unmask')::int), 0)::int as unmask, coalesce(sum((stats->>'heal')::int), 0)::int as medic,
      coalesce(sum((stats->>'box')::int), 0)::int as box, coalesce(sum((stats->>'copied')::int), 0)::int as copied
    from r
  )
  select v.id, v.n from a, lateral (values
    ('first', games), ('g10', games), ('g50', games), ('t50', tasks), ('q10', quests), ('ghost10', ghost),
    ('s10', surv), ('maps', maps), ('last', last), ('nohide', nohide),
    ('stun5', stun), ('slip3', slip), ('free5', free), ('charm', charm),
    ('blind', blind), ('idle', idle), ('trap2', trap2), ('dodge', dodge),
    ('rope5', rope), ('hookout', hookout), ('unmask', unmask), ('medic5', medic), ('box30', box), ('notme', copied)
  ) v(id, n)
$$;

revoke all on function public.wolf_closet_get(text), public.wolf_box_open(text, integer, boolean), public.wolf_item_swap(text, text), public.wolf_launch() from public, anon, authenticated;
grant execute on function public.wolf_closet_get(text), public.wolf_box_open(text, integer, boolean), public.wolf_item_swap(text, text) to service_role;
