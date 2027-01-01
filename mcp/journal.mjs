// Plain functions over the Form journal: no Firebase here, so they can be
// tested with fixtures. Record shapes match src/model.ts and src/nutrition.ts.
import program from '../src/program.json' with {type: 'json'};

export const meals = ['Breakfast', 'Lunch', 'Smoothie', 'Snack', 'Dinner', 'Before bed'];
const perKg = {kg: 1, lb: 0.45359237};
const round1 = n => Math.round(n * 10) / 10;
const toKg = (weight, unit) => (weight || 0) * (perKg[unit] || 1);

export const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function dayOffset(date, amount) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + amount);
  return dateKey(d);
}
export const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && dateKey(new Date(`${date}T12:00:00`)) === date;
export const label = s => s.label?.trim() || s.name.replace(' #', ' body ');
export const status = s => s.deletedAt ? 'deleted' : s.finishedAt ? 'completed' : s.status === 'paused' ? 'paused' : 'in progress';
const inRange = (date, from, to) => (!from || date >= from) && (!to || date <= to);
const doneSets = entry => entry.sets.filter(x => x && x.done && !x.skipped);

// ---------- Workouts ----------
export function workoutSummary(s) {
  const sets = s.exercises.flatMap(e => e.sets.filter(Boolean));
  const volumeKg = Math.round(s.exercises.reduce((n, e) => n + doneSets(e).reduce((m, x) => m + x.segments.reduce((k, v) => k + toKg(v.weight, e.exercise.unit) * (v.reps || 0), 0), 0), 0));
  return {
    id: s.id, date: s.date, workout: label(s), program: s.name, week: s.week, cycle: s.cycle, status: status(s),
    sets_done: sets.filter(x => x.done && !x.skipped).length, sets_total: sets.length, volume_kg: volumeKg,
    minutes: s.finishedAt ? Math.round((s.finishedAt - s.startedAt) / 60000) : null,
  };
}
export function listWorkouts(sessions, {from, to, limit = 30, includeDeleted = false} = {}) {
  return sessions.filter(s => (includeDeleted || !s.deletedAt) && inRange(s.date, from, to))
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt).slice(0, limit).map(workoutSummary);
}
export function workoutDetail(s) {
  return {
    ...workoutSummary(s),
    exercises: s.exercises.map(({exercise: e, sets}) => ({
      name: e.name, target: `${e.sets} × ${e.reps}${e.timed ? ' sec' : ''}`, effort: e.effort, rest: e.rest, note: e.note,
      unit: e.unit, load: e.mode, weight_means: e.convention,
      sets: sets.filter(Boolean).map((x, i) => ({set: i + 1, done: !!x.done, skipped: !!x.skipped, parts: x.segments.map(v => ({weight: v.weight, reps: v.reps}))})),
    })),
  };
}
export function findWorkout(sessions, {id, date}) {
  if (id) return sessions.find(s => s.id === id) || null;
  return sessions.filter(s => !s.deletedAt && s.date === date).sort((a, b) => Number(!!b.finishedAt) - Number(!!a.finishedAt) || b.startedAt - a.startedAt)[0] || null;
}
const finished = sessions => sessions.filter(s => s.finishedAt && !s.deletedAt).sort((a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt);

// Exercises with at least one completed set, most-trained first.
export function listExercises(sessions) {
  const seen = new Map();
  finished(sessions).forEach(s => s.exercises.forEach(entry => {
    if (!doneSets(entry).length) return;
    const row = seen.get(entry.exercise.name) || {name: entry.exercise.name, sessions: 0, first: s.date, last: s.date};
    row.sessions++; row.last = s.date; seen.set(entry.exercise.name, row);
  }));
  return [...seen.values()].sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
}
// Exercise names containing the query, case-insensitive; an exact name wins.
export function matchExercise(sessions, query) {
  const names = listExercises(sessions).map(e => e.name), q = query.trim().toLowerCase();
  const exact = names.filter(n => n.toLowerCase() === q);
  return exact.length ? exact : names.filter(n => n.toLowerCase().includes(q));
}
// One row per finished session: the sets, best set, Epley 1RM, top weight, volume.
export function exerciseHistory(sessions, name, {from, to} = {}) {
  return finished(sessions).filter(s => inRange(s.date, from, to)).flatMap(s => s.exercises.filter(e => e.exercise.name === name).map(entry => {
    const unit = entry.exercise.unit, parts = doneSets(entry).flatMap(x => x.segments.map(v => ({weight: v.weight || 0, reps: v.reps || 0})));
    if (!parts.length) return null;
    const e1rm = Math.max(0, ...parts.filter(p => p.weight > 0 && p.reps > 0).map(p => p.reps === 1 ? p.weight : p.weight * (1 + p.reps / 30)));
    const best = parts.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
    return {
      date: s.date, workout: label(s), unit, sets: doneSets(entry).map(x => x.segments.map(v => `${v.weight ?? 0}×${v.reps ?? 0}`).join(' + ')),
      best_set: `${best.weight} ${unit} × ${best.reps}`, est_1rm: round1(e1rm), top_weight: Math.max(...parts.map(p => p.weight)),
      total_reps: parts.reduce((n, p) => n + p.reps, 0), volume: round1(parts.reduce((n, p) => n + p.weight * p.reps, 0)),
    };
  }).filter(Boolean));
}

// ---------- Program ----------
// Mirrors ownSettings in src/model.ts: older overrides hold the whole exercise,
// so keep only what differs from the program row they were saved from.
const programRows = new Map(program.flatMap(t => t.exercises).map(e => [`${e.id}:${e.sourceRow}`, e]));
const swapFields = ['name', 'referenceId', 'note', 'mode', 'timed', 'convention', 'step'];
function ownSettings(id, o = {}) {
  const row = programRows.get(`${id}:${o.sourceRow}`);
  if (!row) return o;
  const swapped = !!o.referenceId && o.referenceId !== id;
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => !['id', 'sourceName', 'sourceRow'].includes(k) && ((swapped && swapFields.includes(k)) || (v !== row[k] && (swapped || k !== 'referenceId')))));
}
const effective = (e, settings) => ({...e, ...ownSettings(e.id, settings?.overrides?.[e.id]), id: e.id});
export function programWorkout(position, settings) {
  const t = program[position];
  if (!t) return null;
  const ids = settings?.orders?.[t.id];
  const exercises = t.exercises.map(e => effective(e, settings)).sort((a, b) => ids ? ids.indexOf(a.id) - ids.indexOf(b.id) : 0).filter(e => e.sets > 0);
  return {position, week: t.week, workout: t.name.replace(' #', ' body '), kind: t.kind, exercises: exercises.map(e => ({name: e.name, target: `${e.sets} × ${e.reps}${e.timed ? ' sec' : ''}`, effort: e.effort, rest: e.rest, note: e.note, optional: !!e.optional}))};
}
export const programWeek = (week, settings) => program.map((_, i) => i).filter(i => program[i].week === week).map(i => programWorkout(i, settings));
// Where the program stands: the next workout after the latest finished one,
// unless a starting point was chosen later; plus plans made for coming days.
export function programStatus(settings = {}, sessions = [], today = dateKey()) {
  const latest = finished(sessions).sort((a, b) => b.finishedAt - a.finishedAt)[0];
  let position = settings.position || 0, cycle = settings.cycle || 1;
  if (latest && (settings.sequenceChosenAt || 0) < latest.finishedAt) {
    position = (latest.index + 1) % program.length;
    cycle = latest.cycle + (latest.index === program.length - 1 ? 1 : 0);
  }
  const plans = Object.entries(settings.plans || {}).filter(([d, p]) => d >= today && program[p]).sort().map(([date, p]) => ({date, workout: program[p].name.replace(' #', ' body '), week: program[p].week}));
  return {cycle, week: program[position].week, next_workout: program[position].name.replace(' #', ' body '), sessions_in_program: program.length, plans};
}

// ---------- Food, sleep and body ----------
const macroKeys = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
export function sum(items) {
  const t = Object.fromEntries(macroKeys.map(k => [k, 0]));
  items.forEach(i => macroKeys.forEach(k => { t[k] += Number.isFinite(i[k]) ? i[k] : 0; }));
  return {kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat), fiber: round1(t.fiber)};
}
const entries = day => Object.values(day?.entries || {}).filter(e => !e.deletedAt).sort((a, b) => a.at - b.at);
const time = at => new Date(at).toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});
export function foodLog(days, {from, to}) {
  return Object.values(days).filter(d => inRange(d.date, from, to) && entries(d).length).sort((a, b) => a.date.localeCompare(b.date)).map(d => ({
    date: d.date, totals: sum(entries(d).flatMap(e => e.items)),
    entries: entries(d).map(e => ({id: e.id, time: time(e.at), meal: e.meal, text: e.text, estimate: e.source, totals: sum(e.items), items: e.items.map(i => ({name: i.name, quantity: i.quantity, grams: i.grams ?? null, kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat, fiber: i.fiber}))})),
  }));
}
export function nutritionSummary(days, {from, to}) {
  const daily = foodLog(days, {from, to}).map(d => ({date: d.date, ...d.totals, entries: d.entries.length}));
  const average = daily.length ? Object.fromEntries(macroKeys.map(k => [k, round1(daily.reduce((n, d) => n + d[k], 0) / daily.length)])) : null;
  return {from, to, days_logged: daily.length, daily_average: average, days: daily};
}
export function bodyMetrics(body = {}, {from, to}) {
  const dates = [...new Set([...Object.keys(body.measurements || {}), ...Object.keys(body.sleep || {})])].filter(d => inRange(d, from, to)).sort();
  const rows = dates.map(date => {
    const m = body.measurements?.[date] || {}, s = body.sleep?.[date] || {};
    return {date, weight_kg: m.weightKg ?? null, waist_cm: m.waistCm ?? null, sleep_hours: s.hours ?? null, bed: s.bed ?? null, wake: s.wake ?? null};
  }).filter(r => r.weight_kg !== null || r.waist_cm !== null || r.sleep_hours !== null);
  const slept = rows.filter(r => r.sleep_hours);
  return {
    profile: {height_cm: body.heightCm ?? null, age: body.age ?? null, sex: body.sex || null, activity: body.activity || null},
    average_sleep_hours: slept.length ? round1(slept.reduce((n, r) => n + r.sleep_hours, 0) / slept.length) : null,
    readings: rows,
  };
}
// Minutes between bed and wake times, a wake time earlier on the clock being the next morning.
export function sleepHours(bed, wake) {
  const minutes = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const a = minutes(bed), b = minutes(wake);
  if (a === null || b === null || a === b) return null;
  return Math.round(((b - a + 1440) % 1440) / 60 * 100) / 100;
}
// A food entry in the app's own shape, filed at the current clock time on `date`.
export function foodEntry(date, meal, text, items, now = new Date()) {
  const at = new Date(`${date}T12:00:00`);
  at.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0);
  const clean = items.map(i => ({name: String(i.name).slice(0, 80), quantity: String(i.quantity || '').slice(0, 40), grams: Number.isFinite(i.grams) ? Math.max(0, i.grams) : null, ...Object.fromEntries(macroKeys.map(k => [k, Math.max(0, Number(i[k]) || 0)]))}));
  return {id: `food-${crypto.randomUUID()}`, at: date === dateKey(now) ? now.getTime() : at.getTime(), meal, text: text.trim().slice(0, 600), items: clean, source: 'ai'};
}

export function overview({settings, sessions, days, body}, today = dateKey()) {
  const visible = sessions.filter(s => !s.deletedAt), done = finished(sessions), week = dayOffset(today, -6);
  const lastWeight = Object.entries(body?.measurements || {}).filter(([, m]) => m?.weightKg).sort().pop();
  return {
    today,
    program: programStatus(settings, sessions, today),
    workouts: {completed: done.length, first: done[0]?.date || null, last: done.at(-1)?.date || null, last_7_days: done.filter(s => s.date >= week).length, open: visible.filter(s => !s.finishedAt).map(workoutSummary), recent: listWorkouts(sessions, {limit: 5})},
    food: nutritionSummary(days, {from: week, to: today}).daily_average && {last_7_days: nutritionSummary(days, {from: week, to: today}).daily_average, days_logged_total: Object.values(days).filter(d => entries(d).length).length},
    body: {latest_weight_kg: lastWeight ? {date: lastWeight[0], value: lastWeight[1].weightKg} : null, average_sleep_last_7_days: bodyMetrics(body, {from: week, to: today}).average_sleep_hours},
  };
}
