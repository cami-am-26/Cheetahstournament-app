'use strict';
// The publishable key is meant to be public. The database permissions protect the data.
const db = supabase.createClient('https://cwdtzsetdetjbypsddxo.supabase.co', 'sb_publishable_zJrhSaKwuOlhdVhyUcQjag_de0RtSaE');

/* ---------- dates: plain 'YYYY-MM-DD' strings, New York time ---------- */
const DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const today = () => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
};
const utc = d => new Date(d + 'T00:00:00Z');
const addDays = (d, n) => new Date(utc(d).getTime() + n * 864e5).toISOString().slice(0, 10);
const monday = d => addDays(d, -((utc(d).getUTCDay() + 6) % 7));
const monthStart = d => d.slice(0, 8) + '01';
const nextMonth = d => monthStart(addDays(monthStart(d), 31));
const fmt = (d, o) => utc(d).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
// Same rule as private.can_edit in the database.
const canEdit = d => { const t = today(), a = addDays(monday(d), 7), b = nextMonth(d); return d <= t && t <= (a < b ? a : b); };

/* ---------- state ---------- */
const SPORTS = 'Running,Treadmill,Trail running,Track running,Walking,Hiking,Cycling,Indoor cycling,Mountain biking,Pool swimming,Open water swimming,Triathlon,Strength,HIIT,Cardio,Yoga,Pilates,Elliptical,Stair stepper,Indoor rowing,Rowing,Tennis,Pickleball,Padel,Badminton,Squash,Racquetball,Table tennis,Basketball,Soccer,Volleyball,Golf,Boxing,Climbing,Bouldering,Skiing,Snowboarding,Ice skating,Kayaking,Surfing,Jump rope,Mobility'.split(',');
const el = id => document.getElementById(id), app = el('app');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const blank = () => ({ ex: null, bf: false, ml: false, dn: false, pause: false, sp: [], xt: [], tk: [0, 1, 2].map(() => ({ title: '', done: false })), tr: 0, early: 0, ma: 0 });
let played = { ready: () => false }, qz = null, busy = false, quizMsg = '', review = null, statsError = false;
const MAX = 100; // most points in one day
let me = null, tab = 'log', day = today(), week = monday(day), seen = day, days = {}, status = '', loadId = 0;
const D = d => days[d] || (days[d] = blank());
const parts = d => d.pause ? { ex: 0, me: 0, ta: 0, quiz: 0 } : { ex: d.ex ? 20 : 0, me: d.bf * 8 + d.ml * 11 + d.dn * 11, ta: d.tk.every(t => t.done && t.title.trim()) ? 15 : 0, quiz: d.tr + d.early + d.ma };
const total = d => Object.values(parts(d)).reduce((a, b) => a + b, 0);
const minutes = d => d.sp.reduce((a, s) => a + (+s.minutes || 0), 0);

/* ---------- load ---------- */
const must = r => { if (r.error) throw r.error; return r.data; };
async function load() {
  const id = ++loadId, t = today(), from = [addDays(monday(t), -7), monthStart(addDays(monday(t), -7))].sort()[0];
  const get = (table, cols) => db.from(table).select(cols).eq('player_id', me).gte('day', from).then(must);
  const [logs, sports, tasks, extras, scores] = await Promise.all([
    get('daily_logs', 'day,exercised,breakfast,lunch_or_dinner,dinner,paused'), get('exercise_entries', 'id,day,sport,minutes'),
    get('tasks', 'day,position,title,done'), get('extra_tasks', 'day,position,title,done'), get('daily_scores', 'day,trivia,early_trivia,math')]);
  const day0 = (table, cols) => db.from(table).select(cols).eq('day', t).then(must);
  const [tries, answers, points, mine] = await Promise.all([
    day0('quiz_attempts', 'player_id,kind,finished_at,duration_seconds'), day0('quiz_answers', 'player_id,kind,position,correct'),
    day0('daily_scores', 'player_id,trivia,early_trivia,math'), day0('daily_questions', 'player_id,kind')]);
  played = { ready: k => mine.filter(x => x.player_id === me && x.kind === k).length === 5 };
  tries.forEach(a => {
    const p = points.find(x => x.player_id === a.player_id) || {};
    played[a.player_id + a.kind] = { ...a, early: p.early_trivia > 0, points: a.kind === 'trivia' ? p.trivia + p.early_trivia : p.math,
      marks: answers.filter(x => x.player_id === a.player_id && x.kind === a.kind).sort((x, y) => x.position - y.position).map(x => x.correct) };
  });
  if (id !== loadId || dirty.size || saving) return;
  days = {};
  logs.forEach(r => Object.assign(D(r.day), { ex: r.exercised, bf: r.breakfast, ml: r.lunch_or_dinner, dn: r.dinner, pause: r.paused }));
  sports.sort((a, b) => a.id - b.id).forEach(r => D(r.day).sp.push({ id: r.id, sport: r.sport, minutes: String(r.minutes) }));
  tasks.forEach(r => D(r.day).tk[r.position - 1] = { title: r.title, done: r.done });
  extras.filter(r => r.title).sort((a, b) => a.position - b.position).forEach(r => D(r.day).xt.push({ position: r.position, title: r.title, done: r.done }));
  scores.forEach(r => Object.assign(D(r.day), { tr: r.trivia, early: r.early_trivia, ma: r.math }));
}

/* ---------- save: one request at a time, only what changed ---------- */
const dirty = new Map(); // key -> function that saves it
let saving = false, timer;
const COL = { ex: 'exercised', bf: 'breakfast', ml: 'lunch_or_dinner', dn: 'dinner', pause: 'paused' };
const base = d => db.from('daily_logs').upsert({ player_id: me, day: d }, { onConflict: 'player_id,day', ignoreDuplicates: true }).then(must);
const setStatus = s => { status = s; const e = el('st'); if (e) e.innerHTML = statusHtml(); };
const statusHtml = () => `<span>${status}</span>${status.startsWith("Couldn't") ? '<button class="link" data-a="retry">Try again</button>' : ''}`;
function queue(key, fn, wait = 0) {
  loadId++; dirty.set(key, fn); setStatus('Saving…'); clearTimeout(timer); timer = setTimeout(flush, wait);
}
async function flush() {
  clearTimeout(timer);
  if (saving) return;
  saving = true;
  let failed = null;
  while (dirty.size && !failed) {
    const [key, fn] = dirty.entries().next().value;
    dirty.delete(key);
    try { await fn(); } catch (e) { failed = e; if (!dirty.has(key)) dirty.set(key, fn); }
  }
  saving = false;
  if (!me) return;
  if (!failed) return setStatus('Saved');
  console.error(failed);
  if (failed.code === '42501' || failed.code === 'P0001') { // closed day or pause limit: the server's version wins
    dirty.clear();
    await reload();
    return setStatus(failed.code === '42501' ? 'That day is closed, so the change was not saved.' : esc(failed.message));
  }
  setStatus("Couldn't save. Check your connection.");
}
const saveLog = (d, k) => queue(`${d} ${k}`, () => db.from('daily_logs').upsert({ player_id: me, day: d, [COL[k]]: D(d)[k] }, { onConflict: 'player_id,day' }).then(must));
const saveTask = (d, i, wait) => queue(`${d} task${i}`, async () => {
  const t = D(d).tk[i]; await base(d);
  must(await db.from('tasks').upsert({ player_id: me, day: d, position: i + 1, title: t.title, done: t.done }, { onConflict: 'player_id,day,position' }));
}, wait);
const saveExtra = (d, t, wait) => queue(`${d} extra${t.position}`, async () => {
  await base(d);
  must(await db.from('extra_tasks').upsert({ player_id: me, day: d, position: t.position, title: t.title, done: t.done }, { onConflict: 'player_id,day,position' }));
}, wait);
const okSport = s => s.sport.trim() && +s.minutes >= 1;
let keyId = 0;
const saveSport = (d, s, wait) => {
  s.key = s.key || ++keyId;
  if (!okSport(s)) return;
  queue(`${d} sport${s.key}`, async () => {
    if (s.gone || !okSport(s)) return;
    const row = { sport: s.sport.trim(), minutes: +s.minutes };
    if (s.id) return must(await db.from('exercise_entries').update(row).eq('id', s.id));
    await base(d);
    s.id = must(await db.from('exercise_entries').insert({ player_id: me, day: d, ...row }).select('id').single()).id;
  }, wait);
};
const removeSport = (d, s) => {
  s.gone = true; s.key = s.key || ++keyId;
  queue(`${d} sport${s.key}`, async () => { if (s.id) must(await db.from('exercise_entries').delete().eq('id', s.id)); });
};

/* ---------- pieces ---------- */
const tick = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#000" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.4 3.3L13 4.5"/></svg>';
const logo = '<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="7" cy="8" r="5" fill="#d98a1f"/><circle cx="27" cy="8" r="5" fill="#d98a1f"/><circle cx="7" cy="8" r="2.4" fill="#2a1a08"/><circle cx="27" cy="8" r="2.4" fill="#2a1a08"/><path d="M17 4c9 0 13 6 13 13 0 8-6 14-13 14S4 25 4 17C4 10 8 4 17 4z" fill="#f4ae3d"/><ellipse cx="17" cy="24.5" rx="6.5" ry="5" fill="#fff1d6"/><g fill="#2a1a08"><circle cx="11.5" cy="15.5" r="2"/><circle cx="22.5" cy="15.5" r="2"/><path d="M14.5 20.5h5L17 23.500z"/><circle cx="17" cy="7.5" r="1.2"/><circle cx="13" cy="9.5" r="1.2"/><circle cx="21" cy="9.5" r="1.2"/><circle cx="7" cy="19" r="1.1"/><circle cx="27" cy="19" r="1.1"/></g><path d="M12.5 17.5c.3 3 0 5-1.5 7.5M21.5 17.5c-.3 3 0 5 1.5 7.5" fill="none" stroke="#2a1a08" stroke-width="1.5" stroke-linecap="round"/></svg>';
const ring = v => { const c = 2 * Math.PI * 15.5, x = Math.min(1, v); return `<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><g fill="none" stroke-width="5" transform="rotate(-90 18 18)"><circle cx="18" cy="18" r="15.5" stroke="var(--pd)"/>${x > 0 ? `<circle cx="18" cy="18" r="15.5" stroke="var(--pc)" stroke-linecap="round" stroke-dasharray="${x * c} ${c}"/>` : ''}</g></svg>`; };
const head = t => `<header>${logo}<b>Cheetah's tournament</b><span class="badge ${me}" aria-label="Playing as ${me}">${me}</span><button class="mut" data-a="out">Sign out</button></header><h1>${t}</h1>`;
const pt = (n, max) => `<span class="pts ${n ? 'on' : ''}">${n ? '+' + n : max + ' pts'}</span>`;

/* ---------- screens ---------- */
function login(msg = '') {
  document.querySelector('nav').hidden = true;
  app.innerHTML = `<div class="login"><header>${logo}<b>Cheetah's tournament</b></header><h1>Sign in</h1><form id="lf"><label>Email<input id="em" type="email" autocomplete="username" required></label><label>Password<input id="pw" type="password" autocomplete="current-password" required></label><p class="err" id="le" role="alert">${esc(msg)}</p><button class="big">Sign in</button></form></div>`;
}
function log() {
  const t = today(), d = D(day), p = parts(d), open = canEdit(day), off = open ? '' : 'disabled';
  const used = Object.entries(days).filter(([k, v]) => v.pause && monthStart(k) === monthStart(day)).length;
  const last = addDays(monday(t), -7), lastOpen = canEdit(addDays(last, 6));
  return head('Daily log') + `<div class="strip ${me}" role="group" aria-label="Day">${DN.map((n, k) => { const j = addDays(week, k); return `<button data-a="day" data-v="${j}" aria-pressed="${j === day}" ${j > t ? 'disabled' : ''} aria-label="${fmt(j, { weekday: 'long', month: 'long', day: 'numeric' })}">${n}${ring(j > t ? 0 : total(D(j)) / MAX)}</button>`; }).join('')}</div>
  ${week === last ? '<button class="link" data-a="week" data-v="0">Back to this week</button>' : lastOpen ? '<button class="link" data-a="week" data-v="1">Correct last week, open until midnight</button>' : ''}
  <div class="status" id="st" role="status">${statusHtml()}</div>
  <div class="card row ${me}"><div class="grow"><h3>${day === t ? 'Today' : fmt(day, { weekday: 'long' })}, ${fmt(day, { month: 'short', day: 'numeric' })}</h3><p class="mut">${!open ? 'This day is closed.' : d.pause ? 'Paused. No points, and your weekly bonuses are protected.' : 'Points for ' + me}</p></div><span class="num" style="font-size:36px;color:var(--pc)" id="dp">${total(d)}</span><span class="mut">/ ${MAX}</span></div>
  ${d.pause ? '' : `<div class="card"><div class="row"><h3 class="grow">Did you exercise 30 or more minutes ${day === t ? 'today' : 'this day'}?</h3>${pt(p.ex, 20)}</div>
   <div class="seg" style="margin-top:12px"><button class="yes" data-a="ex" data-v="1" aria-pressed="${d.ex === true}" ${off}>Yes</button><button data-a="ex" data-v="0" aria-pressed="${d.ex === false}" ${off}>No</button></div>
   ${d.ex ? d.sp.map((s, k) => `<div class="sport"><input id="sp${k}" data-sp="${k}" value="${esc(s.sport)}" maxlength="60" placeholder="Search a sport" autocomplete="off" aria-label="Sport ${k + 1}" ${off}><input id="mn${k}" data-mn="${k}" value="${esc(s.minutes)}" inputmode="numeric" placeholder="Min" aria-label="Minutes for sport ${k + 1}" ${off}><button class="x" data-a="rm" data-v="${k}" aria-label="Remove sport ${k + 1}" ${off}>×</button><div class="list" id="ls${k}" hidden></div></div>`).join('') + `<div class="row"><button class="link grow" style="text-align:left" data-a="add" ${off}>Add a sport</button><span class="mut" id="mt">${minutes(d)} min total</span></div><p class="mut">A sport is saved once it has a name and minutes.</p>` : ''}</div>
  <div class="card"><h3>Did you cook any of these meals for your household ${day === t ? 'today' : 'this day'}?</h3>${[['bf', 'Breakfast', 8], ['ml', 'Lunch', 11], ['dn', 'Dinner', 11]].map(([k, n, v]) => `<div class="row meal"><span class="grow">${n}</span>${pt(d[k] * v, v)}<button class="sw" role="switch" data-a="${k}" aria-checked="${d[k]}" aria-label="Cooked ${n.toLowerCase()}" ${off}></button></div>`).join('')}</div>
  <div class="card"><div class="row"><h3 class="grow">Your 3 tasks</h3><span id="tp">${pt(p.ta, 15)}</span></div><p class="mut">Name and complete all 3 to earn the points.</p>
   ${d.tk.map((t, k) => `<div class="task"><input id="tk${k}" data-tk="${k}" value="${esc(t.title)}" placeholder="Task ${k + 1}" maxlength="80" aria-label="Task ${k + 1}" ${off}><button class="chk" role="checkbox" data-a="tk" data-v="${k}" aria-checked="${t.done}" aria-label="Task ${k + 1} completed" ${off}><i>${tick}</i>Completed</button></div>`).join('')}
   <div class="extra"><h3>Optional tasks</h3><p class="mut">Extra things you want to do. They earn no points.</p>
   ${d.xt.map((t, k) => `<div class="task opt3"><input id="xt${k}" data-xt="${k}" value="${esc(t.title)}" placeholder="Optional task" maxlength="80" aria-label="Optional task ${k + 1}" ${off}><button class="chk" role="checkbox" data-a="xt" data-v="${k}" aria-checked="${t.done}" aria-label="Optional task ${k + 1} done" ${off}><i>${tick}</i>Done</button><button class="x" data-a="xrm" data-v="${k}" aria-label="Remove optional task ${k + 1}" ${off}>×</button></div>`).join('')}
   ${open && d.xt.length < 5 ? '<button class="link" data-a="xadd">Add an optional task</button>' : ''}</div></div>`}
  ${d.pause ? '' : `<div class="card"><h3>Quizzes</h3><p class="mut">Filled in for you when you finish them.</p>${[['Trivia', d.tr, 15], ['Trivia finished before noon', d.early, 5], ['Math', d.ma, 15]].map(([n, v, max]) => `<div class="row meal"><span class="grow">${n}</span>${pt(v, max)}</div>`).join('')}</div>`}
  <div class="card row"><div class="grow"><h3>Use a pause day</h3><p class="mut">For busy or sick days. ${3 - used} of 3 left ${monthStart(day) === monthStart(t) ? 'this month' : 'in ' + fmt(day, { month: 'long' })}.</p></div><button class="sw" role="switch" data-a="pause" aria-checked="${d.pause}" ${!open || (!d.pause && used >= 3) ? 'disabled' : ''} aria-label="Pause this day"></button></div>`;
}
const chart = t => () => Stats.ready() ? Stats[t.toLowerCase()]() : head(t) + (statsError ? '<div class="card"><h3>Could not load this tab</h3><p class="mut" style="margin:6px 0 14px">Check your connection and try again.</p><button class="big" data-a="stats">Try again</button></div>' : '<p class="mut">Loading…</p>');

const ul = (...x) => `<ul class="rules">${x.map(t => `<li>${t}</li>`).join('')}</ul>`;
function guide() {
  const rows = [['Exercise, 30 minutes or more', 20], ['Trivia, 5 questions', 15], ['Finish trivia before noon', 5], ['Math, 5 questions', 15], ['Cook breakfast for your household', 8], ['Cook lunch for your household', 11], ['Cook dinner for your household', 11], ['Complete all 3 tasks', 15]];
  return head('Instructions') + `<div class="card"><h3>How to win</h3><p class="mut">Earn points every day. Whoever has the most at the end of the month wins. In a tie, you both win. Then the score goes back to 0. Nothing ever takes points away.</p></div>
  <div class="card"><h3>Daily points</h3>${rows.map(([n, v]) => `<div class="row meal"><span class="grow">${n}</span><span class="num">${v}</span></div>`).join('')}<div class="row meal"><b class="grow">Most you can earn in a day</b><b class="num" style="color:var(--go)">${MAX}</b></div></div>
  <div class="card"><h3>Quizzes</h3>${ul('Each quiz has 2 easy questions (2 points each), 2 medium (3 points each) and 1 hard (5 points).', 'Trivia: say your answer out loud, check it, and mark yourself honestly.', 'Math: pick an answer. When you finish, you can review every question.', 'You can go back to look at earlier questions, but not change your answers.', 'A quiz only counts if you finish it the same day, before midnight.', 'Questions you miss come back to you the next month.')}</div>
  <div class="card"><h3>Weekly bonuses</h3><p class="mut">Weeks run Monday to Sunday. You can earn up to 10 extra points a week.</p>${ul('<b>Consistency, +5:</b> exercise on 5 days of the week.', '<b>Improvement, +5:</b> complete more activities than you did the week before, or at least 90% of all the week\'s activities.')}<p class="mut">There are 5 activities a day: exercise, trivia, math, cooking at least one meal, and your 3 tasks. Bonuses appear when the week ends and count in the month when it ends.</p></div>
  <div class="card"><h3>Pause days</h3><p class="mut">For busy or sick days. You have 3 a month.</p>${ul('A paused day earns no points, even for things you already did that day.', 'Your bonuses are protected: each pause day lowers the exercise goal by 1 day, and the day is left out of the improvement bonus.', 'To use one, turn it on at the bottom of the Daily log.')}</div>
  <div class="card"><h3>Optional tasks</h3><p class="mut">Below your 3 tasks you can add up to 5 more each day. They earn no points.</p></div>
  <div class="card"><h3>Deadlines</h3>${ul('Each day ends at midnight, New York time.', 'You can correct your Daily log until the end of the Monday after that week.', 'A month closes at the end of the 1st of the next month. The winner is decided on the 2nd.')}</div>`;
}

/* ---------- quizzes: the server keeps the time and the answers ---------- */
const LEVEL = { easy: 2, medium: 3, hard: 5 }, NAME = { trivia: 'Trivia', math: 'Math' };
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const clock = ts => new Date(ts).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
const elapsed = () => Math.max(0, (Date.now() - Date.parse(qz.started)) / 1000);
const bars = m => [0, 1, 2, 3, 4].map(k => `<i class="${m[k] === true ? 'g' : m[k] === false ? 'b' : ''}"></i>`).join('');
const msg = () => quizMsg ? `<p class="err" role="alert" style="margin:0 4px 12px">${esc(quizMsg)}</p>` : '';
function quizzes() { return head('Quizzes') + msg() + (qz ? question() : review ? reviewList() : quizCard('trivia') + quizCard('math')); }
const about = q => `<p class="mut" style="margin-top:18px">${esc(q.topic)} · ${q.difficulty[0].toUpperCase() + q.difficulty.slice(1)} · ${LEVEL[q.difficulty]} points</p><p class="q" style="margin-top:6px">${esc(q.prompt)}</p>`;
// x = { chosen, correct_option, explanation } once the question is answered
const choices = (q, x, off = '') => q.options.map((o, k) => { const n = k + 1, ok = x && n === x.correct_option, no = x && n === x.chosen && !ok; return `<button class="opt ${ok ? 'ok' : no ? 'no' : ''}" data-a="opt" data-v="${n}" ${x ? 'disabled style="opacity:1"' : off}>${esc(o)}${ok ? `<span>${n === x.chosen ? 'Your answer, correct' : 'Correct answer'}</span>` : no ? '<span>Your answer</span>' : ''}</button>`; }).join('')
  + (x ? `<p class="mut" style="margin:10px 0 16px">${esc(x.explanation || '')}</p>` : '');
const answerBox = a => `<div class="ans"><span class="mut">Answer</span><b>${esc(a)}</b></div>`;
function question() {
  const old = qz.v != null, at = old ? qz.v : qz.i, q = old ? qz.past[at] : qz.list[at], tr = qz.kind === 'trivia', x = qz.result, off = busy ? 'disabled' : '';
  return `<div class="card"><div class="row"><b class="grow">${NAME[qz.kind]} · ${at + 1} of 5</b><span class="num mut" id="tm">${mmss(elapsed())}</span><button class="pill" data-a="quit">Close</button></div>
  <div class="steps">${qz.list.map((y, k) => `<i class="${y.correct === true ? 'g' : y.correct === false ? 'b' : k === at ? 'n' : ''}"></i>`).join('')}</div>${about(q)}
  ${old ? (tr ? answerBox(q.answer) + `<p class="mut" style="margin-bottom:16px">You marked this ${q.correct ? 'right' : 'wrong'}.</p>` : choices(q, q)) + `<p class="mut" style="margin-bottom:12px">Already answered, so it can't be changed.</p><button class="big" data-a="fwd">${at + 1 === qz.i ? 'Back to question ' + (qz.i + 1) : 'Next'}</button>`
    : tr ? (qz.answer != null ? answerBox(qz.answer) + `<p style="font-weight:600;margin-bottom:10px">Did you answer correctly?</p><div class="two"><button class="big alt" data-a="mark" data-v="0" ${off}>No</button><button class="big" data-a="mark" data-v="1" ${off}>Yes</button></div>`
      : `<p class="mut" style="margin-bottom:14px">Say your answer out loud, then check it.</p><button class="big" data-a="reveal" ${off}>Show the answer</button>`)
    : choices(q, x, off) + (x ? `<button class="big" data-a="next">${qz.i === 4 ? 'See your score' : 'Next question'}</button>` : '')}
  ${at > 0 ? `<button class="link back" data-a="back" ${off}>‹ Previous question</button>` : ''}</div>`;
}
const reviewList = () => '<button class="link" data-a="unreview">‹ Back to quizzes</button>' + review.map(q => `<div class="card"><b>Math · ${q.position} of 5</b>${about(q)}${choices(q, q)}</div>`).join('') + '<button class="big" data-a="unreview">Back to quizzes</button>';
function quizCard(k) {
  const a = played[me + k], done = a && a.finished_at, on = me === 'C' ? 'M' : 'C', o = played[on + k], right = done ? a.marks.filter(Boolean).length : 0;
  return `<div class="card"><div class="row"><div class="grow"><h2 style="margin:0">${NAME[k]}</h2><p class="mut">${k === 'trivia' ? '5 questions, answered out loud' : '4 high school and 1 GMAT style, multiple choice'}</p></div>${done ? `<span class="num" style="font-size:30px">${a.points}</span><span class="mut">pts</span>` : ''}</div>
  ${done ? `<div class="steps" style="margin:14px 0">${bars(a.marks)}</div><p>${right} of 5 correct in ${mmss(a.duration_seconds)}, finished at ${clock(a.finished_at)}.</p><p class="mut">${k === 'trivia' ? (a.early ? `<span class="pts on">${a.points - 5} for your answers + 5 for finishing before noon</span><br>` : 'Finished after noon, so no early bonus. ') : ''}${right < 5 ? 'Missed questions come back next month.' : 'A perfect round.'}</p>${k === 'math' ? `<button class="big alt" style="margin-top:14px" data-a="review" ${busy ? 'disabled' : ''}>Review my answers</button>` : ''}`
    : D(today()).pause ? '<p class="mut" style="margin-top:12px">Today is paused.</p>'
    : !played.ready(k) ? '<p class="mut" style="margin-top:12px">There are no questions for today yet.</p>'
    : `<ul class="mut" style="padding-left:18px;margin:12px 0 16px"><li>Up to 15 points</li><li>${k === 'trivia' ? '+5 if you finish before noon, New York time' : 'Any time today, aim for under 10 minutes'}</li><li>The timer keeps running if you close it. Finish before midnight to earn points.</li></ul><button class="big" data-a="start" data-v="${k}" ${busy ? 'disabled' : ''}>${a ? 'Continue' : 'Start'} ${k}</button>`}
  <p class="mut" style="margin-top:14px"><span class="${on}"><i class="dot"></i></span>${on} ${o && o.finished_at ? `scored ${o.points} points` : o ? 'is playing' : "hasn't played yet"}</p></div>`;
}
const rpc = (f, args) => db.rpc(f, args).then(must);
async function openQuiz(kind) {
  const r = await rpc('start_quiz', { p_kind: kind }), i = r.questions.findIndex(q => q.correct === null);
  qz = r.finished_at || i < 0 ? null : { kind, started: r.started_at, list: r.questions, i, answer: null, result: null, past: [], v: null };
  if (!qz) await load();
}
// One tap at a time. After an error, ask the server where the quiz stands.
async function act(fn) {
  if (busy) return;
  busy = true; quizMsg = ''; draw();
  try { await fn(); } catch (e) {
    console.error(e);
    quizMsg = e.code === 'P0001' ? e.message + '.' : 'Could not connect. Try again.';
    if (qz && e.code === 'P0001') { const k = qz.kind; qz = null; try { await openQuiz(k); quizMsg = ''; } catch (e2) { console.error(e2); } }
  }
  busy = false; draw();
}
async function advance() { if (qz.i === 4) { qz = null; await load(); } else { qz.i++; qz.answer = qz.result = qz.v = null; } }
setInterval(() => { const e = el('tm'); if (e && qz) e.textContent = mmss(elapsed()); }, 1000);
const SCREENS = { log, quizzes, metrics: chart('Metrics'), summary: chart('Summary'), guide };
const IC = { log: '<path d="M5 4h14v17H5zM9 2.5h6v3H9zM8.5 13l2.5 2.5 4.500-5"/>', quizzes: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9.5a3 3 0 1 1 4.3 2.7c-.9.5-1.3 1-1.3 2M12 17v.2"/>', metrics: '<path d="M4 20V11M10 20V4M16 20v-7M21 20V8"/>', summary: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5"/>', guide: '<path d="M12 6.500C10 4.800 7 4.500 3.500 4.500v14c3.500 0 6.500.3 8.500 2 2-1.700 5-2 8.500-2v-14c-3.500 0-6.500.3-8.500 2zM12 6.500v14"/>' };
function draw() {
  if (!me) return;
  el('tip').style.display = 'none';
  app.innerHTML = SCREENS[tab]();
  document.querySelector('nav').hidden = false;
  el('nav').innerHTML = [['log', 'Daily log'], ['quizzes', 'Quizzes'], ['metrics', 'Metrics'], ['summary', 'Summary'], ['guide', 'Instructions']].map(([k, t]) => `<button data-a="tab" data-v="${k}" ${tab === k ? 'aria-current="page"' : ''}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>${t}</button>`).join('');
}
// Metrics and Summary load when opened, after the Daily log has finished saving.
const usesStats = () => tab === 'metrics' || tab === 'summary';
async function loadStats() {
  statsError = false;
  try {
    for (let k = 0; k < 20 && (dirty.size || saving); k++) { flush(); await new Promise(r => setTimeout(r, 150)); }
    const who = me, x = await rpc('stats');
    if (me !== who) return;
    Stats.set(x);
  } catch (e) { console.error(e); statsError = !Stats.ready(); }
  if (usesStats()) draw();
}
async function reload() {
  if (usesStats()) loadStats();
  try { await load(); draw(); } catch (e) {
    console.error(e);
    app.innerHTML = head('Daily log') + '<div class="card"><h3>Could not load your log</h3><p class="mut" style="margin:6px 0 14px">Check your connection and try again.</p><button class="big" data-a="reload">Try again</button></div>';
  }
}

/* ---------- events ---------- */
const go = {
  tab(v) { tab = v; review = null; draw(); scrollTo(0, 0); if (usesStats()) loadStats(); return 1; },
  stats() { loadStats(); draw(); return 1; },
  per(v) { Stats.per(v); }, off(v) { Stats.off(v); }, pct(v) { Stats.pct(v); },
  day(v) { day = v; },
  week(v) { week = addDays(monday(today()), -7 * v); day = +v ? addDays(week, 6) : today(); },
  ex(v) { const d = D(day); d.ex = v === '1'; if (d.ex && !d.sp.length) d.sp.push({ sport: '', minutes: '' }); saveLog(day, 'ex'); },
  add() { D(day).sp.push({ sport: '', minutes: '' }); },
  rm(v) { removeSport(day, D(day).sp.splice(+v, 1)[0]); },
  bf() { D(day).bf = !D(day).bf; saveLog(day, 'bf'); },
  ml() { D(day).ml = !D(day).ml; saveLog(day, 'ml'); },
  dn() { D(day).dn = !D(day).dn; saveLog(day, 'dn'); },
  tk(v) { const t = D(day).tk[v]; t.done = !t.done; saveTask(day, +v); },
  xadd() { const l = D(day).xt; l.push({ position: [1, 2, 3, 4, 5].find(p => !l.some(t => t.position === p)), title: '', done: false }); draw(); el('xt' + (l.length - 1)).focus(); return 1; },
  xt(v) { const t = D(day).xt[v]; t.done = !t.done; if (t.title.trim()) saveExtra(day, t); },
  xrm(v) { const t = D(day).xt.splice(+v, 1)[0]; saveExtra(day, { ...t, title: '', done: false }); },
  pause() { D(day).pause = !D(day).pause; saveLog(day, 'pause'); },
  pick(v, b) { const k = +b.dataset.k, s = D(day).sp[k]; s.sport = v; saveSport(day, s); draw(); if (!s.minutes) el('mn' + k).focus(); return 1; },
  start(v) { act(() => openQuiz(v)); return 1; },
  quit() { qz = null; quizMsg = ''; reload(); return 1; },
  reveal() { act(async () => { qz.answer = await rpc('reveal_trivia', { p_position: qz.i + 1 }); }); return 1; },
  mark(v) { act(async () => { await rpc('mark_trivia', { p_position: qz.i + 1, p_correct: v === '1' }); qz.list[qz.i].correct = v === '1'; await advance(); }); return 1; },
  opt(v) { act(async () => { const r = await rpc('answer_math', { p_position: qz.i + 1, p_option: +v }); qz.result = { ...r, chosen: +v }; qz.list[qz.i].correct = r.correct; }); return 1; },
  next() { act(advance); return 1; },
  back() { act(async () => { if (qz.past.length < qz.i) qz.past = await rpc('review_quiz', { p_kind: qz.kind }); qz.v = (qz.v ?? qz.i) - 1; }); return 1; },
  fwd() { qz.v = qz.v + 1 < qz.i ? qz.v + 1 : null; draw(); return 1; },
  review() { act(async () => { review = await rpc('review_quiz', { p_kind: 'math' }); scrollTo(0, 0); }); return 1; },
  unreview() { review = null; draw(); scrollTo(0, 0); return 1; },
  retry() { setStatus('Saving…'); flush(); return 1; },
  reload() { reload(); return 1; },
  async out() { await flush(); if (dirty.size && !confirm('Some changes are not saved. Sign out anyway?')) return; dirty.clear(); await db.auth.signOut({ scope: 'local' }); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled) {
    const { a, v } = b.dataset;
    if (!go[a](v, b)) { draw(); document.querySelector(`[data-a="${a}"]${v != null ? `[data-v="${v}"]` : ''}`)?.focus({ preventScroll: true }); }
  }
  if (!e.target.closest('.sport')) document.querySelectorAll('.list').forEach(l => l.hidden = true);
});
const options = (k, q) => {
  const l = el('ls' + k), r = SPORTS.filter(s => s.toLowerCase().includes(q.trim().toLowerCase()));
  l.innerHTML = r.length ? r.map(s => `<button data-a="pick" data-k="${k}" data-v="${s}">${s}</button>`).join('') : '<p class="mut" style="padding:12px 14px">No match. Your own name will be saved.</p>';
  l.hidden = false;
};
app.addEventListener('focusin', e => {
  const k = e.target.dataset.sp;
  document.querySelectorAll('.list').forEach(l => { if (l.id !== 'ls' + k && !l.contains(e.target)) l.hidden = true; });
  if (k != null) { e.target.select(); options(k, ''); }
});
app.addEventListener('input', e => {
  const t = e.target, x = t.dataset, d = D(day);
  if (x.sp != null) { d.sp[x.sp].sport = t.value; options(x.sp, t.value); saveSport(day, d.sp[x.sp], 700); }
  if (x.mn != null) { t.value = t.value.replace(/\D/g, '').slice(0, 3); d.sp[x.mn].minutes = t.value; el('mt').textContent = minutes(d) + ' min total'; saveSport(day, d.sp[x.mn], 700); }
  if (x.xt != null) { const e = d.xt[x.xt]; e.title = t.value; saveExtra(day, e, 700); }
  if (x.tk != null) { d.tk[x.tk].title = t.value; el('dp').textContent = total(d); el('tp').innerHTML = pt(parts(d).ta, 15); saveTask(day, +x.tk, 700); }
});
app.addEventListener('submit', async e => {
  e.preventDefault();
  const b = e.target.querySelector('button'); b.disabled = true; el('le').textContent = '';
  const { error } = await db.auth.signInWithPassword({ email: el('em').value.trim(), password: el('pw').value });
  if (error) { b.disabled = false; el('le').textContent = error.code === 'invalid_credentials' ? 'Wrong email or password.' : 'Could not sign in. Check your connection and try again.'; return; }
  start();
});
// Coming back to the app: pick up a new day and changes made on another device.
function wake() {
  if (!me || dirty.size || saving) return;
  const t = today();
  if (busy) return;
  if (t !== seen) { qz = review = null; quizMsg = ''; if (day === seen) day = t; week = monday(day); seen = t; } else if (app.contains(document.activeElement) && document.activeElement.matches('input')) return;
  reload();
}
document.addEventListener('visibilitychange', () => document.hidden ? dirty.size && flush() : wake());
setInterval(() => { if (today() !== seen) wake(); }, 30000);
addEventListener('online', () => dirty.size && flush());
addEventListener('beforeunload', e => { if (dirty.size || saving) e.preventDefault(); });

/* ---------- start ---------- */
async function start() {
  try {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return login();
    const who = must(await db.from('players').select('id').eq('user_id', session.user.id).maybeSingle());
    if (!who) { await db.auth.signOut({ scope: 'local' }); return login('This account is not a player.'); }
    me = who.id;
  } catch (e) {
    console.error(e);
    app.innerHTML = '<div class="login"><h1>Could not connect</h1><button class="big" id="again">Try again</button></div>';
    el('again').onclick = start;
    return;
  }
  await reload();
}
db.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && me) { me = null; days = {}; dirty.clear(); status = ''; tab = 'log'; qz = review = null; quizMsg = ''; Stats.clear(); login(); } });
start();
