-- The tournament started on January 1, 2027. Earlier days were a test: they stay
-- in the tables but never count in weekly or monthly scores.
create function private.launch_day() returns date language sql immutable set search_path = ''
as $$ select date '2027-01-01' $$;
revoke all on function private.launch_day() from public, anon, authenticated;
grant execute on function private.launch_day() to authenticated;

-- The first week (Jan 1-3, 2027) is not a full week, so it has no bonuses.
create or replace view public.weekly_scores with (security_invoker = true) as
with weeks as (
  select p.id as player_id, w::date as week_start,
    greatest(0, private.launch_day() - w::date) as test_days
  from public.players p cross join generate_series(
    date_trunc('week', private.launch_day()::timestamp),
    date_trunc('week', private.today()::timestamp), interval '7 days') w
), s as (
  select w.player_id, w.week_start, w.test_days,
    coalesce(sum(d.total), 0)::int as daily_points,
    count(*) filter (where d.exercise > 0)::int as exercise_days,
    count(*) filter (where d.paused)::int as pause_days,
    coalesce(sum(d.activities), 0)::int as activities,
    (7 - w.test_days - count(*) filter (where d.paused))::int * 5 as possible
  from weeks w left join public.daily_scores d
    on d.player_id = w.player_id and d.day between w.week_start and w.week_start + 6 and d.day >= private.launch_day()
  group by w.player_id, w.week_start, w.test_days
), prev as (
  select *, lag(activities) over x as prev_activities, lag(possible) over x as prev_possible,
    week_start + 6 < private.today() as ended
  from s window x as (partition by player_id order by week_start)
)
select player_id, week_start, week_start + 6 as week_end, daily_points, exercise_days, pause_days, activities, possible, ended,
  case when ended and test_days = 0 and exercise_days >= 5 - pause_days then 5 else 0 end as consistency_bonus,
  case when ended and test_days = 0 and possible > 0 and (activities * 10 >= possible * 9
    or activities * prev_possible > prev_activities * possible) then 5 else 0 end as improvement_bonus
from prev;

create or replace view public.monthly_scores with (security_invoker = true) as
with months as (
  select p.id as player_id, m::date as month
  from public.players p cross join generate_series(
    date_trunc('month', private.launch_day()::timestamp),
    date_trunc('month', private.today()::timestamp), interval '1 month') m
), t as (
  select m.player_id, m.month,
    (select coalesce(sum(total), 0)::int from public.daily_scores d
      where d.player_id = m.player_id and date_trunc('month', d.day::timestamp)::date = m.month) as daily_points,
    (select coalesce(sum(consistency_bonus + improvement_bonus), 0)::int from public.weekly_scores w
      where w.player_id = m.player_id and date_trunc('month', w.week_end::timestamp)::date = m.month) as bonus_points,
    private.today() > (m.month + interval '1 month')::date as closed
  from months m
)
select *, daily_points + bonus_points as total,
  closed and daily_points + bonus_points = max(daily_points + bonus_points) over (partition by month) as winner
from t;

-- Everything the Metrics and Summary tabs need, in one answer. It shows topics and
-- results of finished quizzes, never questions or answers.
create function public.stats() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.me() is null then raise exception 'Not a player'; end if;
  return jsonb_build_object(
    'launch', private.launch_day(), 'today', private.today(),
    'days', (select coalesce(jsonb_agg(jsonb_build_object(
        'player', s.player_id, 'day', s.day, 'paused', s.paused,
        'points', jsonb_build_object('ex', s.exercise, 'tr', s.trivia + s.early_trivia, 'ma', s.math, 'me', s.meals, 'ta', s.tasks),
        'breakfast', l.breakfast, 'lunch', l.lunch_or_dinner, 'dinner', l.dinner,
        'sports', (select coalesce(jsonb_agg(jsonb_build_array(e.sport, e.minutes)), '[]')
          from public.exercise_entries e where e.player_id = s.player_id and e.day = s.day),
        'tasks_done', (select count(*) from public.tasks t
          where t.player_id = s.player_id and t.day = s.day and t.done and btrim(t.title) <> ''),
        'quizzes', (select coalesce(jsonb_object_agg(a.kind, jsonb_build_object(
            'seconds', a.duration_seconds,
            'hour', extract(epoch from (a.finished_at at time zone 'America/New_York')::time) / 3600,
            'correct', (select jsonb_agg(qa.correct order by qa.position) from public.quiz_answers qa
              where (qa.player_id, qa.day, qa.kind) = (a.player_id, a.day, a.kind)),
            'topics', (select jsonb_agg(q.topic order by dq.position) from public.daily_questions dq
              join public.questions q on q.id = dq.question_id
              where (dq.player_id, dq.day, dq.kind) = (a.player_id, a.day, a.kind)))), '{}')
          from public.quiz_attempts a
          where a.player_id = s.player_id and a.day = s.day and a.finished_at is not null)
      )), '[]')
      from public.daily_scores s join public.daily_logs l using (player_id, day) where s.day >= private.launch_day()),
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object('player', player_id, 'end', week_end,
        'bonus', consistency_bonus + improvement_bonus)), '[]') from public.weekly_scores where ended),
    'months', (select jsonb_agg(jsonb_build_object('player', player_id, 'month', month, 'total', total,
        'closed', closed, 'winner', winner)) from public.monthly_scores));
end $$;
revoke all on function public.stats() from public, anon;
grant execute on function public.stats() to authenticated;
