# Cheetah's tournament

A playful monthly competition for two partners with opposite energy cycles. Each player earns points for exercise, quizzes, cooking for the household and finishing personal tasks. The app should motivate, never punish: nothing takes points away.

**Status:** launched on January 1, 2027 with all five tabs: Daily log, Quizzes, Metrics, Summary and Instructions.

| Player | Color |
|---|---|
| C | Red |
| M | Blue |

- **Style:** Apple Fitness (black background, progress rings, rounded cards)
- **Device:** phone first
- **Language:** English
- **Time zone:** New York (`America/New_York`)

## Files

- `index.html`, `app.js`, `styles.css`: the app. `stats.js` draws Metrics and Summary. `vendor/` holds the Supabase library.
- `supabase/migrations/`: the database tables, permissions and point rules.
- `mockup.html`: the approved clickable mockup. Open it in a browser. All data is invented, "today" is fixed at December 30, 2026, and changes stay in that browser.
- `README.md`: this file, the source of truth for the build.

## Planned stack

| Tool | Use |
|---|---|
| Claude Code | Build the app |
| GitHub | Store the code |
| Supabase | Logins and database |
| Vercel | Put the app online |

## Points

Up to 100 a day, plus up to 10 bonus points a week.

| Activity | Points | Rule |
|---|---|---|
| Exercise | 20 | 30 or more minutes in the day |
| Trivia | 15 | 5 questions |
| Math | 15 | 5 questions |
| Tasks | 15 | All 3 completed, otherwise 0 |
| Lunch | 11 | Cooked for your household |
| Dinner | 11 | Cooked for your household |
| Breakfast | 8 | Cooked for your household |
| Early trivia | 5 | All 5 trivia questions finished before noon |

Each quiz has 2 easy (2 points), 2 medium (3 points) and 1 hard (5 points) question. Only correct answers earn points.

Before January 2, 2027, lunch and dinner were one entry. Those entries count as lunch (`lunch_or_dinner` in the database).

**Weekly bonuses**

- **Consistency, +5:** exercise on 5 of 7 days.
- **Improvement, +5:** complete more activities than your own previous week, or reach 90% or more.

## Tabs

1. **Daily log:** exercise yes/no with sports and minutes, breakfast, lunch, dinner, 3 tasks, up to 5 optional tasks without points, pause day. Blank means not done.
2. **Quizzes**
   - **Trivia:** say the answer aloud, reveal it, then mark yourself right or wrong.
   - **Math:** multiple choice, graded by the app. 4 high school questions and 1 GMAT style.
   - Both are timed, with no time limit.
   - A back button shows earlier questions. Answers can't be changed.
   - After finishing math, the player can review every question with its explanation.
3. **Metrics:** by day, week, month and history. Percentages appear beside or instead of totals where useful.
   - Competition: total points, wins, where points came from (points or %)
   - Engagement: activities completed, active days, tasks and quiz questions completed, own improvement
   - Exercise: days and minutes, minutes by sport (minutes or %)
   - Quizzes: time spent on each, correct answers by difficulty and topic, time trivia is finished
   - Home: meals cooked for the household
4. **Summary:** monthly leader, today, this week, leader by category, past winners.
5. **Instructions:** all the rules. Update this tab when a rule changes.

## Rules

- A day ends at midnight, New York time. Weeks run Monday to Sunday.
- Quizzes can only be played on their own day.
- Daily log entries can be corrected through the Monday after the week ends.
- Entries for a month close at the end of the 1st of the next month. The winner is announced on the 2nd. In a tie, both win. Scores restart from 0 each month.
- A weekly bonus counts in the month when that week ends.
- Scores start on January 1, 2027. The December 2026 test days stay in the database but never count. January 1-3 is not a full week, so it has no weekly bonuses, and the next week's improvement is compared only with those days.
- What was logged on a paused day is left out of Metrics.
- Each player has 3 pause days a month. A pause day earns no points and lowers that week's exercise target by one (5 of 7 becomes 4 of 6). Improvement uses the average per day that wasn't paused.
- Engagement counts 5 activities a day: exercise, trivia, math, at least one meal, all 3 tasks. Quizzes count when finished, even with wrong answers. Paused days are left out.
- Entries rely on honesty. Both players can see everything.

## Questions

- About 155 trivia and 155 math questions a month, each checked against a source before the month starts.
- Trivia topics: pop culture, US and world, history, current events, arts, business.
- Questions a player missed return for that player the next month. New ones fill the rest.
- Every day keeps the same 2 easy, 2 medium, 1 hard mix.

## Success after one month (each player)

- Weekly engagement of at least 70%
- At least 80% of quiz questions answered
- At least 70% of tasks completed
- Trivia finished before noon at least 4 days a week

## Next steps

- [x] Define the app
- [x] Clickable mockup
- [x] Plan the data and test the point rules
- [x] Set up GitHub, Supabase and Vercel
- [x] Build logins, Daily log and Quizzes
- [x] Build Summary and Metrics
- [x] Write and check the first month of questions
- [x] Run a 2-day trial and launch
- [ ] Review after one month

## Later

- Prizes tab, such as a spa day for winning 3 months in a row
- Custom goals, such as training for a half triathlon
