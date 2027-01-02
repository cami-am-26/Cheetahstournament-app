-- The daily maximum is 100: exercise 20 (was 30), lunch 11 and dinner 11 (were 12 each).
create or replace view public.daily_scores with (security_invoker = true) as
with quiz as (
  select a.player_id, a.day, a.kind, a.finished_at,
    sum(case when qa.correct then (array[2,2,3,3,5])[qa.position] else 0 end)::int as points
  from public.quiz_attempts a join public.quiz_answers qa using (player_id, day, kind)
  where a.finished_at is not null
  group by a.player_id, a.day, a.kind, a.finished_at
), task as (
  select player_id, day, count(*) filter (where done and btrim(title) <> '') = 3 as all_done
  from public.tasks group by player_id, day
), p as (
  select l.player_id, l.day, l.paused,
    case when l.exercised and not l.paused then 20 else 0 end as exercise,
    case when l.paused then 0 else coalesce(t.points, 0) end as trivia,
    case when not l.paused and extract(hour from t.finished_at at time zone 'America/New_York') < 12 then 5 else 0 end as early_trivia,
    case when l.paused then 0 else coalesce(m.points, 0) end as math,
    case when l.paused then 0 else l.breakfast::int * 8 + (l.lunch_or_dinner::int + l.dinner::int) * 11 end as meals,
    case when k.all_done and not l.paused then 15 else 0 end as tasks,
    case when l.paused then 0 else coalesce(l.exercised, false)::int + (t.day is not null)::int + (m.day is not null)::int
      + (l.breakfast or l.lunch_or_dinner or l.dinner)::int + coalesce(k.all_done, false)::int end as activities
  from public.daily_logs l
  left join quiz t on t.player_id = l.player_id and t.day = l.day and t.kind = 'trivia'
  left join quiz m on m.player_id = l.player_id and m.day = l.day and m.kind = 'math'
  left join task k on k.player_id = l.player_id and k.day = l.day
)
select *, exercise + trivia + early_trivia + math + meals + tasks as total from p;
