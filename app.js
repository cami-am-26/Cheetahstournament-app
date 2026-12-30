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
const blank = () => ({ ex: null, bf: false, ml: false, pause: false, sp: [], tk: [0, 1, 2].map(() => ({ title: '', done: false })), quiz: 0 });
let me = null, tab = 'log', day = today(), week = monday(day), seen = day, days = {}, status = '', loadId = 0;
const D = d => days[d] || (days[d] = blank());
const parts = d => d.pause ? { ex: 0, me: 0, ta: 0, quiz: 0 } : { ex: d.ex ? 30 : 0, me: d.bf * 8 + d.ml * 12, ta: d.tk.every(t => t.done && t.title.trim()) ? 15 : 0, quiz: d.quiz };
const total = d => Object.values(parts(d)).reduce((a, b) => a + b, 0);
const minutes = d => d.sp.reduce((a, s) => a + (+s.minutes || 0), 0);

/* ---------- load ---------- */
const must = r => { if (r.error) throw r.error; return r.data; };
async function load() {
  const id = ++loadId, t = today(), from = [addDays(monday(t), -7), monthStart(addDays(monday(t), -7))].sort()[0];
  const get = (table, cols) => db.from(table).select(cols).eq('player_id', me).gte('day', from).then(must);
  const [logs, sports, tasks, scores] = await Promise.all([
    get('daily_logs', 'day,exercised,breakfast,lunch_or_dinner,paused'), get('exercise_entries', 'id,day,sport,minutes'),
    get('tasks', 'day,position,title,done'), get('daily_scores', 'day,trivia,early_trivia,math')]);
  if (id !== loadId || dirty.size || saving) return;
  days = {};
  logs.forEach(r => Object.assign(D(r.day), { ex: r.exercised, bf: r.breakfast, ml: r.lunch_or_dinner, pause: r.paused }));
  sports.sort((a, b) => a.id - b.id).forEach(r => D(r.day).sp.push({ id: r.id, sport: r.sport, minutes: String(r.minutes) }));
  tasks.forEach(r => D(r.day).tk[r.position - 1] = { title: r.title, done: r.done });
  scores.forEach(r => D(r.day).quiz = r.trivia + r.early_trivia + r.math);
}

/* ---------- save: one request at a time, only what changed ---------- */
const dirty = new Map(); // key -> function that saves it
let saving = false, timer;
const COL = { ex: 'exercised', bf: 'breakfast', ml: 'lunch_or_dinner', pause: 'paused' };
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
  return head('Daily log') + `<div class="strip ${me}" role="group" aria-label="Day">${DN.map((n, k) => { const j = addDays(week, k); return `<button data-a="day" data-v="${j}" aria-pressed="${j === day}" ${j > t ? 'disabled' : ''} aria-label="${fmt(j, { weekday: 'long', month: 'long', day: 'numeric' })}">${n}${ring(j > t ? 0 : total(D(j)) / 100)}</button>`; }).join('')}</div>
  ${week === last ? '<button class="link" data-a="week" data-v="0">Back to this week</button>' : lastOpen ? '<button class="link" data-a="week" data-v="1">Correct last week, open until midnight</button>' : ''}
  <div class="status" id="st" role="status">${statusHtml()}</div>
  <div class="card row ${me}"><div class="grow"><h3>${day === t ? 'Today' : fmt(day, { weekday: 'long' })}, ${fmt(day, { month: 'short', day: 'numeric' })}</h3><p class="mut">${!open ? 'This day is closed.' : d.pause ? 'Paused. No points, and your weekly bonuses are protected.' : 'Points for ' + me}</p></div><span class="num" style="font-size:36px;color:var(--pc)" id="dp">${total(d)}</span><span class="mut">/ 100</span></div>
  ${d.pause ? '' : `<div class="card"><div class="row"><h3 class="grow">Did you exercise 30 or more minutes ${day === t ? 'today' : 'this day'}?</h3>${pt(p.ex, 30)}</div>
   <div class="seg" style="margin-top:12px"><button class="yes" data-a="ex" data-v="1" aria-pressed="${d.ex === true}" ${off}>Yes</button><button data-a="ex" data-v="0" aria-pressed="${d.ex === false}" ${off}>No</button></div>
   ${d.ex ? d.sp.map((s, k) => `<div class="sport"><input id="sp${k}" data-sp="${k}" value="${esc(s.sport)}" maxlength="60" placeholder="Search a sport" autocomplete="off" aria-label="Sport ${k + 1}" ${off}><input id="mn${k}" data-mn="${k}" value="${esc(s.minutes)}" inputmode="numeric" placeholder="Min" aria-label="Minutes for sport ${k + 1}" ${off}><button class="x" data-a="rm" data-v="${k}" aria-label="Remove sport ${k + 1}" ${off}>×</button><div class="list" id="ls${k}" hidden></div></div>`).join('') + `<div class="row"><button class="link grow" style="text-align:left" data-a="add" ${off}>Add a sport</button><span class="mut" id="mt">${minutes(d)} min total</span></div><p class="mut">A sport is saved once it has a name and minutes.</p>` : ''}</div>
  <div class="card"><div class="row"><div class="grow"><h3>Did you cook breakfast for your partner?</h3></div>${pt(d.bf * 8, 8)}<button class="sw" role="switch" data-a="bf" aria-checked="${d.bf}" aria-label="Cooked breakfast" ${off}></button></div>
   <div class="row" style="border-top:1px solid var(--line);margin-top:12px;padding-top:12px"><div class="grow"><h3>Did you cook lunch or dinner for your partner?</h3></div>${pt(d.ml * 12, 12)}<button class="sw" role="switch" data-a="ml" aria-checked="${d.ml}" aria-label="Cooked lunch or dinner" ${off}></button></div></div>
  <div class="card"><div class="row"><h3 class="grow">Your 3 tasks</h3><span id="tp">${pt(p.ta, 15)}</span></div><p class="mut">Name and complete all 3 to earn the points.</p>
   ${d.tk.map((t, k) => `<div class="task"><input id="tk${k}" data-tk="${k}" value="${esc(t.title)}" placeholder="Task ${k + 1}" maxlength="80" aria-label="Task ${k + 1}" ${off}><button class="chk" role="checkbox" data-a="tk" data-v="${k}" aria-checked="${t.done}" aria-label="Task ${k + 1} completed" ${off}><i>${tick}</i>Completed</button></div>`).join('')}</div>`}
  <div class="card row"><div class="grow"><h3>Use a pause day</h3><p class="mut">For busy or sick days. ${3 - used} of 3 left ${monthStart(day) === monthStart(t) ? 'this month' : 'in ' + fmt(day, { month: 'long' })}.</p></div><button class="sw" role="switch" data-a="pause" aria-checked="${d.pause}" ${!open || (!d.pause && used >= 3) ? 'disabled' : ''} aria-label="Pause this day"></button></div>`;
}
const soon = t => () => head(t) + '<div class="card"><h3>Coming soon</h3><p class="mut">This tab is not built yet. Your Daily log is already counting.</p></div>';
const SCREENS = { log, quizzes: soon('Quizzes'), metrics: soon('Metrics'), summary: soon('Summary') };
const IC = { log: '<path d="M5 4h14v17H5zM9 2.5h6v3H9zM8.5 13l2.5 2.5 4.500-5"/>', quizzes: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9.5a3 3 0 1 1 4.3 2.7c-.9.5-1.3 1-1.3 2M12 17v.2"/>', metrics: '<path d="M4 20V11M10 20V4M16 20v-7M21 20V8"/>', summary: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5"/>' };
function draw() {
  if (!me) return;
  app.innerHTML = SCREENS[tab]();
  document.querySelector('nav').hidden = false;
  el('nav').innerHTML = [['log', 'Daily log'], ['quizzes', 'Quizzes'], ['metrics', 'Metrics'], ['summary', 'Summary']].map(([k, t]) => `<button data-a="tab" data-v="${k}" ${tab === k ? 'aria-current="page"' : ''}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>${t}</button>`).join('');
}
async function reload() {
  try { await load(); draw(); } catch (e) {
    console.error(e);
    app.innerHTML = head('Daily log') + '<div class="card"><h3>Could not load your log</h3><p class="mut" style="margin:6px 0 14px">Check your connection and try again.</p><button class="big" data-a="reload">Try again</button></div>';
  }
}

/* ---------- events ---------- */
const go = {
  tab(v) { tab = v; draw(); scrollTo(0, 0); return 1; },
  day(v) { day = v; },
  week(v) { week = addDays(monday(today()), -7 * v); day = +v ? addDays(week, 6) : today(); },
  ex(v) { const d = D(day); d.ex = v === '1'; if (d.ex && !d.sp.length) d.sp.push({ sport: '', minutes: '' }); saveLog(day, 'ex'); },
  add() { D(day).sp.push({ sport: '', minutes: '' }); },
  rm(v) { removeSport(day, D(day).sp.splice(+v, 1)[0]); },
  bf() { D(day).bf = !D(day).bf; saveLog(day, 'bf'); },
  ml() { D(day).ml = !D(day).ml; saveLog(day, 'ml'); },
  tk(v) { const t = D(day).tk[v]; t.done = !t.done; saveTask(day, +v); },
  pause() { D(day).pause = !D(day).pause; saveLog(day, 'pause'); },
  pick(v, b) { const k = +b.dataset.k, s = D(day).sp[k]; s.sport = v; saveSport(day, s); draw(); if (!s.minutes) el('mn' + k).focus(); return 1; },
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
  if (t !== seen) { if (day === seen) day = t; week = monday(day); seen = t; } else if (app.contains(document.activeElement) && document.activeElement.matches('input')) return;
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
db.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && me) { me = null; days = {}; dirty.clear(); status = ''; tab = 'log'; login(); } });
start();
