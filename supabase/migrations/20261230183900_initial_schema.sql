-- Cheetah's tournament: tables, permissions, quiz functions and scores.
-- Points are never stored. They are calculated by the views at the end.

create schema if not exists private;

-- ---------- tables ----------
create table public.players (
  id text primary key check (id in ('C','M')),
  user_id uuid unique references auth.users(id) on delete set null
);
insert into public.players (id) values ('C'),('M');

create table public.daily_logs (
  player_id text not null references public.players(id),
  day date not null,
  exercised boolean,
  breakfast boolean not null default false,
  lunch_or_dinner boolean not null default false,
  paused boolean not null default false,
  primary key (player_id, day)
);

create table public.exercise_entries (
  id bigint generated always as identity primary key,
  player_id text not null,
  day date not null,
  sport text not null check (char_length(sport) between 1 and 60),
  minutes int not null check (minutes between 1 and 1440),
  foreign key (player_id, day) references public.daily_logs(player_id, day)
);
create index on public.exercise_entries (player_id, day);

create table public.tasks (
  player_id text not null,
  day date not null,
  position smallint not null check (position between 1 and 3),
  title text not null default '' check (char_length(title) <= 80),
  done boolean not null default false,
  primary key (player_id, day, position),
  foreign key (player_id, day) references public.daily_logs(player_id, day)
);

create table public.questions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('trivia','math')),
  topic text not null,
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  prompt text not null,
  answer text,            -- trivia
  options text[],         -- math
  correct_option smallint, -- math, counted from 1
  explanation text,
  source text,
  check (
    (kind = 'trivia' and answer is not null and options is null and correct_option is null)
    or (kind = 'math' and options is not null and correct_option is not null
        and correct_option between 1 and cardinality(options))
  )
);

create table public.daily_questions (
  player_id text not null references public.players(id),
  day date not null,
  kind text not null check (kind in ('trivia','math')),
  position smallint not null check (position between 1 and 5),
  question_id bigint not null references public.questions(id),
  primary key (player_id, day, kind, position),
  unique (player_id, day, question_id)
);
create index on public.daily_questions (question_id);

create table public.quiz_attempts (
  player_id text not null references public.players(id),
  day date not null,
  kind text not null check (kind in ('trivia','math')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_seconds int generated always as (extract(epoch from finished_at - started_at)::int) stored,
  primary key (player_id, day, kind),
  foreign key (player_id, day) references public.daily_logs(player_id, day)
);

create table public.quiz_answers (
  player_id text not null,
  day date not null,
  kind text not null,
  position smallint not null check (position between 1 and 5),
  chosen_option smallint,
  correct boolean,        -- null while a trivia answer is revealed but not marked
  primary key (player_id, day, kind, position),
  foreign key (player_id, day, kind) references public.quiz_attempts(player_id, day, kind)
);

-- ---------- helpers ----------
create function private.today() returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'America/New_York')::date $$;

create function private.me() returns text language sql stable security definer set search_path = ''
as $$ select id from public.players where user_id = auth.uid() $$;

-- Open through the Monday after the week, and never past the 1st of the next month.
create function private.can_edit(d date) returns boolean language sql stable set search_path = ''
as $$
  select d <= private.today() and private.today() <= least(
    date_trunc('week', d::timestamp)::date + 7,
    (date_trunc('month', d::timestamp) + interval '1 month')::date)
$$;

create function private.question_is_past(q bigint) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(max(day) < private.today(), false) from public.daily_questions where question_id = q
$$;

create function private.check_pause_limit() returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.paused then
    perform pg_advisory_xact_lock(hashtext('pause' || new.player_id));
    if (select count(*) from public.daily_logs
        where player_id = new.player_id and paused and day <> new.day
          and date_trunc('month', day::timestamp) = date_trunc('month', new.day::timestamp)) >= 3 then
      raise exception 'Only 3 pause days a month';
    end if;
  end if;
  return new;
end $$;
create trigger pause_limit before insert or update on public.daily_logs
  for each row execute function private.check_pause_limit();

create function private.check_question_slot() returns trigger language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from public.questions q where q.id = new.question_id and q.kind = new.kind
      and q.difficulty = (array['easy','easy','medium','medium','hard'])[new.position]) then
    raise exception 'Question % does not fit % slot %', new.question_id, new.kind, new.position;
  end if;
  return new;
end $$;
create trigger question_slot before insert or update on public.daily_questions
  for each row execute function private.check_question_slot();

-- ---------- permissions ----------
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.today(), private.me(), private.can_edit(date), private.question_is_past(bigint) to authenticated;

grant select on all tables in schema public to authenticated;
grant insert, update on public.daily_logs, public.tasks to authenticated;
grant insert, update, delete on public.exercise_entries to authenticated;

alter table public.players enable row level security;
alter table public.daily_logs enable row level security;
alter table public.exercise_entries enable row level security;
alter table public.tasks enable row level security;
alter table public.questions enable row level security;
alter table public.daily_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_answers enable row level security;

create policy "players see all" on public.players for select to authenticated using ((select private.me()) is not null);
create policy "players see all" on public.daily_logs for select to authenticated using ((select private.me()) is not null);
create policy "players see all" on public.exercise_entries for select to authenticated using ((select private.me()) is not null);
create policy "players see all" on public.tasks for select to authenticated using ((select private.me()) is not null);
create policy "players see all" on public.quiz_attempts for select to authenticated using ((select private.me()) is not null);
create policy "players see all" on public.quiz_answers for select to authenticated using ((select private.me()) is not null);
create policy "no future days" on public.daily_questions for select to authenticated
  using ((select private.me()) is not null and day <= private.today());
-- Today's questions come only through start_quiz, without their answers.
create policy "past questions" on public.questions for select to authenticated
  using ((select private.me()) is not null and private.question_is_past(id));

create policy "add own" on public.daily_logs for insert to authenticated
  with check (player_id = (select private.me()) and private.can_edit(day));
create policy "edit own" on public.daily_logs for update to authenticated
  using (player_id = (select private.me()) and private.can_edit(day))
  with check (player_id = (select private.me()) and private.can_edit(day));
create policy "add own" on public.tasks for insert to authenticated
  with check (player_id = (select private.me()) and private.can_edit(day));
create policy "edit own" on public.tasks for update to authenticated
  using (player_id = (select private.me()) and private.can_edit(day))
  with check (player_id = (select private.me()) and private.can_edit(day));
create policy "add own" on public.exercise_entries for insert to authenticated
  with check (player_id = (select private.me()) and private.can_edit(day));
create policy "edit own" on public.exercise_entries for update to authenticated
  using (player_id = (select private.me()) and private.can_edit(day))
  with check (player_id = (select private.me()) and private.can_edit(day));
create policy "delete own" on public.exercise_entries for delete to authenticated
  using (player_id = (select private.me()) and private.can_edit(day));

-- ---------- quizzes: the server sets the time and grades math ----------
create function public.start_quiz(p_kind text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare me text := private.me(); d date := private.today(); a public.quiz_attempts;
begin
  if me is null then raise exception 'Not a player'; end if;
  if (select count(*) from public.daily_questions where player_id = me and day = d and kind = p_kind) <> 5 then
    raise exception 'No quiz today';
  end if;
  insert into public.daily_logs (player_id, day) values (me, d) on conflict do nothing;
  if (select paused from public.daily_logs where player_id = me and day = d) then
    raise exception 'Today is paused';
  end if;
  insert into public.quiz_attempts (player_id, day, kind) values (me, d, p_kind) on conflict do nothing;
  select * into a from public.quiz_attempts where player_id = me and day = d and kind = p_kind;
  return jsonb_build_object('started_at', a.started_at, 'finished_at', a.finished_at, 'questions',
    (select jsonb_agg(jsonb_build_object('position', dq.position, 'topic', q.topic, 'difficulty', q.difficulty,
        'prompt', q.prompt, 'options', q.options, 'correct', qa.correct) order by dq.position)
     from public.daily_questions dq join public.questions q on q.id = dq.question_id
     left join public.quiz_answers qa on (qa.player_id, qa.day, qa.kind, qa.position) = (dq.player_id, dq.day, dq.kind, dq.position)
     where dq.player_id = me and dq.day = d and dq.kind = p_kind));
end $$;

-- Locks today's open attempt and checks that p_position is the next question.
create function private.next_question(p_kind text, p_position int) returns public.questions
language plpgsql security definer set search_path = ''
as $$
declare me text := private.me(); d date := private.today(); q public.questions;
begin
  if me is null then raise exception 'Not a player'; end if;
  perform 1 from public.quiz_attempts
    where player_id = me and day = d and kind = p_kind and finished_at is null for update;
  if not found then raise exception 'No open quiz today'; end if;
  if (select paused from public.daily_logs where player_id = me and day = d) then
    raise exception 'Today is paused';
  end if;
  if p_position is distinct from 1 + (select count(*) from public.quiz_answers
      where player_id = me and day = d and kind = p_kind and correct is not null) then
    raise exception 'Not the next question';
  end if;
  select qq.* into q from public.daily_questions dq join public.questions qq on qq.id = dq.question_id
    where dq.player_id = me and dq.day = d and dq.kind = p_kind and dq.position = p_position;
  return q;
end $$;

create function public.reveal_trivia(p_position int) returns text
language plpgsql security definer set search_path = ''
as $$
declare q public.questions := private.next_question('trivia', p_position);
begin
  insert into public.quiz_answers (player_id, day, kind, position)
    values (private.me(), private.today(), 'trivia', p_position) on conflict do nothing;
  return q.answer;
end $$;

create function public.mark_trivia(p_position int, p_correct boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_correct is null then raise exception 'Mark it right or wrong'; end if;
  perform private.next_question('trivia', p_position);
  update public.quiz_answers set correct = p_correct
    where player_id = private.me() and day = private.today() and kind = 'trivia' and position = p_position;
  if not found then raise exception 'Reveal the answer first'; end if;
  if p_position = 5 then
    update public.quiz_attempts set finished_at = now()
      where player_id = private.me() and day = private.today() and kind = 'trivia';
  end if;
end $$;

create function public.answer_math(p_position int, p_option int) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare q public.questions := private.next_question('math', p_position);
begin
  if p_option is null or p_option not between 1 and cardinality(q.options) then raise exception 'Not an option'; end if;
  insert into public.quiz_answers (player_id, day, kind, position, chosen_option, correct)
    values (private.me(), private.today(), 'math', p_position, p_option, p_option = q.correct_option);
  if p_position = 5 then
    update public.quiz_attempts set finished_at = now()
      where player_id = private.me() and day = private.today() and kind = 'math';
  end if;
  return jsonb_build_object('correct', p_option = q.correct_option,
    'correct_option', q.correct_option, 'explanation', q.explanation);
end $$;

revoke all on function private.next_question(text, int) from public, anon, authenticated;
revoke all on function public.start_quiz(text), public.reveal_trivia(int), public.mark_trivia(int, boolean), public.answer_math(int, int) from public, anon;
grant execute on function public.start_quiz(text), public.reveal_trivia(int), public.mark_trivia(int, boolean), public.answer_math(int, int) to authenticated;

-- ---------- scores ----------
-- A quiz counts only when finished.
create view public.daily_scores with (security_invoker = true) as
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
    case when l.paused then 0 else l.breakfast::int * 8 + l.lunch_or_dinner::int * 12 end as meals,
    case when k.all_done and not l.paused then 15 else 0 end as tasks,
    case when l.paused then 0 else coalesce(l.exercised, false)::int + (t.day is not null)::int + (m.day is not null)::int
      + (l.breakfast or l.lunch_or_dinner)::int + coalesce(k.all_done, false)::int end as activities
  from public.daily_logs l
  left join quiz t on t.player_id = l.player_id and t.day = l.day and t.kind = 'trivia'
  left join quiz m on m.player_id = l.player_id and m.day = l.day and m.kind = 'math'
  left join task k on k.player_id = l.player_id and k.day = l.day
)
select *, exercise + trivia + early_trivia + math + meals + tasks as total from p;

-- Days with no entry count as not done. Bonuses appear once the week is over.
create view public.weekly_scores with (security_invoker = true) as
with weeks as (
  select p.id as player_id, w::date as week_start
  from public.players p cross join generate_series(
    (select date_trunc('week', min(day)::timestamp) from public.daily_logs),
    date_trunc('week', private.today()::timestamp), interval '7 days') w
), s as (
  select w.player_id, w.week_start,
    coalesce(sum(d.total), 0)::int as daily_points,
    count(*) filter (where d.exercise > 0)::int as exercise_days,
    count(*) filter (where d.paused)::int as pause_days,
    coalesce(sum(d.activities), 0)::int as activities,
    (7 - count(*) filter (where d.paused))::int * 5 as possible
  from weeks w left join public.daily_scores d
    on d.player_id = w.player_id and d.day between w.week_start and w.week_start + 6
  group by w.player_id, w.week_start
), prev as (
  select *, lag(activities) over x as prev_activities, lag(possible) over x as prev_possible,
    week_start + 6 < private.today() as ended
  from s window x as (partition by player_id order by week_start)
)
select player_id, week_start, week_start + 6 as week_end, daily_points, exercise_days, pause_days, activities, possible, ended,
  case when ended and exercise_days >= 5 - pause_days then 5 else 0 end as consistency_bonus,
  case when ended and possible > 0 and (activities * 10 >= possible * 9
    or activities * prev_possible > prev_activities * possible) then 5 else 0 end as improvement_bonus
from prev;

-- The winner appears on the 2nd of the next month. In a tie both win.
create view public.monthly_scores with (security_invoker = true) as
with months as (
  select p.id as player_id, m::date as month
  from public.players p cross join generate_series(
    (select date_trunc('month', min(day)::timestamp) from public.daily_logs),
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

revoke all on public.daily_scores, public.weekly_scores, public.monthly_scores from public, anon, authenticated;
grant select on public.daily_scores, public.weekly_scores, public.monthly_scores to authenticated;
