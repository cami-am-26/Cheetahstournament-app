-- Lunch and dinner count separately. daily_logs.lunch_or_dinner now means lunch.
alter table public.daily_logs add column dinner boolean not null default false;

-- Optional tasks never earn points, so they live apart from the 3 that do.
create table public.extra_tasks (
  player_id text not null,
  day date not null,
  position smallint not null check (position between 1 and 5),
  title text not null default '' check (char_length(title) <= 80), -- blank means removed
  done boolean not null default false,
  primary key (player_id, day, position),
  foreign key (player_id, day) references public.daily_logs(player_id, day)
);
alter table public.extra_tasks enable row level security;
revoke all on public.extra_tasks from public, anon, authenticated;
grant select, insert, update on public.extra_tasks to authenticated;
create policy "players see all" on public.extra_tasks for select to authenticated using ((select private.me()) is not null);
create policy "add own" on public.extra_tasks for insert to authenticated
  with check (player_id = (select private.me()) and private.can_edit(day));
create policy "edit own" on public.extra_tasks for update to authenticated
  using (player_id = (select private.me()) and private.can_edit(day))
  with check (player_id = (select private.me()) and private.can_edit(day));

-- Today's questions the player has already answered, with their answers.
-- Used by the back button and by the math review.
create function public.review_quiz(p_kind text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('position', dq.position, 'topic', q.topic, 'difficulty', q.difficulty,
      'prompt', q.prompt, 'answer', q.answer, 'options', q.options, 'correct_option', q.correct_option,
      'explanation', q.explanation, 'chosen', qa.chosen_option, 'correct', qa.correct) order by dq.position), '[]')
  from public.quiz_answers qa
  join public.daily_questions dq using (player_id, day, kind, position)
  join public.questions q on q.id = dq.question_id
  where qa.player_id = private.me() and qa.day = private.today() and qa.kind = p_kind and qa.correct is not null
$$;
revoke all on function public.review_quiz(text) from public, anon;
grant execute on function public.review_quiz(text) to authenticated;

-- Same view as before, with dinner added to meals and activities.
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
    case when l.exercised and not l.paused then 30 else 0 end as exercise,
    case when l.paused then 0 else coalesce(t.points, 0) end as trivia,
    case when not l.paused and extract(hour from t.finished_at at time zone 'America/New_York') < 12 then 5 else 0 end as early_trivia,
    case when l.paused then 0 else coalesce(m.points, 0) end as math,
    case when l.paused then 0 else l.breakfast::int * 8 + (l.lunch_or_dinner::int + l.dinner::int) * 12 end as meals,
    case when k.all_done and not l.paused then 15 else 0 end as tasks,
    case when l.paused then 0 else coalesce(l.exercised, false)::int + (t.day is not null)::int + (m.day is not null)::int
      + (l.breakfast or l.lunch_or_dinner or l.dinner)::int + coalesce(k.all_done, false)::int end as activities
  from public.daily_logs l
  left join quiz t on t.player_id = l.player_id and t.day = l.day and t.kind = 'trivia'
  left join quiz m on m.player_id = l.player_id and m.day = l.day and m.kind = 'math'
  left join task k on k.player_id = l.player_id and k.day = l.day
)
select *, exercise + trivia + early_trivia + math + meals + tasks as total from p;
