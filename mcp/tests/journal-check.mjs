import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as j from '../journal.mjs';
import {journalFixture} from './fixtures.mjs';

const data = journalFixture();
test('lists workouts newest first and leaves out deleted ones', () => {
  const rows = j.listWorkouts(data.sessions);
  assert.deepEqual(rows.map(r => r.date), ['2026-03-02', '2026-03-01', '2026-02-23']);
  assert.equal(rows[0].status, 'in progress');
  assert.equal(rows[1].sets_done, 3);
  // 200 lb × 9 reps in kg, plus 10 kg × 10.
  assert.equal(rows[1].volume_kg, Math.round(200 * 0.45359237 * 9 + 100));
  assert.equal(j.listWorkouts(data.sessions, {includeDeleted: true}).length, 4);
  assert.deepEqual(j.listWorkouts(data.sessions, {from: '2026-02-24', to: '2026-03-01'}).map(r => r.date), ['2026-03-01']);
});
test('finds one workout with every set', () => {
  const d = j.workoutDetail(j.findWorkout(data.sessions, {date: '2026-03-01'}));
  assert.equal(d.exercises[0].name, 'Back Squat');
  assert.deepEqual(d.exercises[0].sets[1], {set: 2, done: true, skipped: false, parts: [{weight: 200, reps: 4}]});
  assert.equal(j.findWorkout(data.sessions, {date: '2026-02-26'}), null);
});
test('tracks one exercise over finished sessions only', () => {
  assert.deepEqual(j.matchExercise(data.sessions, 'squat'), ['Back Squat']);
  const h = j.exerciseHistory(data.sessions, 'Back Squat');
  assert.deepEqual(h.map(r => r.top_weight), [185, 200]);
  assert.equal(h[1].est_1rm, 233.3);
  assert.equal(h[1].best_set, '200 lb × 5');
  assert.deepEqual(j.listExercises(data.sessions).map(e => [e.name, e.sessions]), [['Back Squat', 2], ['Dumbbell Curl', 2]]);
});
test('reports where the program stands and upcoming plans', () => {
  const p = j.programStatus(data.settings, data.sessions, '2026-03-02');
  assert.equal(p.next_workout, 'Upper body 1');
  assert.deepEqual(p.plans.map(x => x.date), ['2026-03-03']);
  assert.equal(j.programWeek(1).length, 6);
});
test('summarises food without deleted entries', () => {
  const log = j.foodLog(data.days, {from: '2026-02-28', to: '2026-03-01'});
  assert.deepEqual(log.map(d => [d.date, d.totals.kcal]), [['2026-02-28', 350], ['2026-03-01', 116]]);
  const s = j.nutritionSummary(data.days, {from: '2026-02-01', to: '2026-03-01'});
  assert.equal(s.days_logged, 2);
  assert.equal(s.daily_average.kcal, 233);
});
test('reads body metrics and sleep', () => {
  const b = j.bodyMetrics(data.body, {from: '2026-02-01', to: '2026-03-01'});
  assert.equal(b.readings.length, 3);
  assert.equal(b.average_sleep_hours, 6.8);
  assert.equal(j.sleepHours('23:30', '07:00'), 7.5);
});
test('builds a food entry in the app\'s shape', () => {
  const e = j.foodEntry('2026-03-01', 'Lunch', ' dosa ', [{name: 'Dosa', quantity: '2', kcal: 240, protein: 6, carbs: 40, fat: -3, fiber: 2}], new Date('2026-03-02T10:00:00'));
  assert.match(e.id, /^food-/);
  assert.equal(e.text, 'dosa');
  assert.equal(e.items[0].fat, 0);
  assert.equal(j.dateKey(new Date(e.at)), '2026-03-01');
  assert.equal(e.source, 'ai');
});

test('settings saved by older versions do not lock weekly targets', async () => {
  const {programWorkout: workout} = await import('../journal.mjs');
  const {default: rows} = await import('../../src/program.json', {with: {type: 'json'}});
  const squat = rows[0].exercises[0];
  const settings = {overrides: {[squat.id]: {...squat, sets: squat.sets + 1}}};
  const targets = s => rows.flatMap((t, i) => workout(i, s).exercises.filter(e => e.name === squat.name).map(e => e.target));
  assert.deepEqual(targets(settings), targets({}).map(x => x.replace(/^\d+/, String(squat.sets + 1))));
  assert.ok(new Set(targets(settings)).size > 1);
});
