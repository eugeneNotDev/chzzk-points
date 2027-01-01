-- 경험치 추가: 후원한 날 50(하루 한 번, 금액 무관 — 포인트가 적립된 후원만) · 현야기담 투표 10(이야기마다) · OX 퀴즈 참가 50(회차마다)
-- 나머지 규칙은 0157_levels.sql 그대로
create or replace function public.user_xp(p_channel text) returns integer
language sql stable security definer set search_path = public as $$
  with u as (
    select greatest(coalesce(reset_at, '-infinity'), timestamptz '2027-01-01 00:00+09') as since,
           coalesce(reset_at, '-infinity') as reset,
           case when reset_at > timestamptz '2027-01-01 00:00+09' then 0 else xp_base end as base
    from users where channel_id = p_channel
  ), att as (
    select count(*) as total, count(*) filter (where a.created_at >= u.since) as n
    from u join attendance a on a.channel_id = p_channel and a.created_at >= u.reset
  ), party as (
    select w.created_at from u join wolf_results w on w.channel_id = p_channel and w.created_at >= u.since
    union all
    select g.created_at from u join taboo_games g on g.pay and g.created_at >= u.since
      where exists (select 1 from taboo_votes v where v.game_id = g.id and v.channel_id = p_channel)
         or exists (select 1 from taboo_reports r where r.game_id = g.id and r.channel_id = p_channel)
    union all
    select p.created_at from u join party_plays p on p.channel_id = p_channel and p.created_at >= u.since
  )
  select (u.base
    + 50 * att.n + 100 * (att.total / 10 - (att.total - att.n) / 10)
    + 10 * (select count(*) from free_box_draws f where f.channel_id = p_channel and f.created_at >= u.since)
    + 10 * (select coalesce(sum(least(q.k, 3)), 0) from (
        select count(*) k from stream_code_redemptions s where s.channel_id = p_channel and s.created_at >= u.since
        group by (s.created_at at time zone 'Asia/Seoul')::date) q)
    + 20 * (select coalesce(sum(least(q.k, 3)), 0) from (
        select count(*) k from party group by (created_at at time zone 'Asia/Seoul')::date) q)
    + 50 * (select count(distinct (d.created_at at time zone 'Asia/Seoul')::date) from donations d
        where d.credited_channel_id = p_channel and d.status in ('credited', 'anonymous_credited') and d.created_at >= u.since)
    + 10 * (select count(*) from prediction_bets b where b.channel_id = p_channel and b.created_at >= u.since)
    + 10 * (select count(distinct q.set_id) from mystery_votes v join mystery_questions q on q.id = v.question_id join mystery_sets s on s.id = q.set_id
        where v.channel_id = p_channel and v.created_at >= u.since and not s.is_test)
    + 50 * (select count(distinct o.quiz_id) from quiz_ox_answers o join quizzes z on z.id = o.quiz_id
        where o.channel_id = p_channel and o.answered_at >= u.since and not z.is_test)
    + 100 * (select count(*) from quiz_exam_submissions e join quizzes z on z.id = e.quiz_id
        where e.channel_id = p_channel and e.submitted_at >= u.since and not z.is_test)
  )::integer
  from u, att;
$$;
