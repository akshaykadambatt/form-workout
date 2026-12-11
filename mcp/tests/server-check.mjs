import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createServer} from '../server.mjs';
import {memorySource} from './fixtures.mjs';

async function connect(options = {}) {
  const source = memorySource(), server = createServer(source, {now: () => new Date('2026-03-02T09:30:00'), ...options});
  const [a, b] = InMemoryTransport.createLinkedPair(), client = new Client({name: 'test', version: '1'});
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name, args = {}) => { const r = await client.callTool({name, arguments: args}); return {error: !!r.isError, text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text)}; };
  return {client, source, call};
}

test('offers read tools, and write tools unless read-only', async () => {
  const {client} = await connect();
  const names = (await client.listTools()).tools.map(t => t.name);
  assert.deepEqual(names, ['journal_overview', 'list_workouts', 'get_workout', 'list_exercises', 'exercise_history', 'program_week', 'food_log', 'nutrition_summary', 'body_metrics', 'log_food', 'log_sleep', 'log_measurement']);
  const ro = await connect({readOnly: true});
  assert.equal((await ro.client.listTools()).tools.some(t => t.name.startsWith('log_')), false);
});
test('answers questions about past workouts and food', async () => {
  const {call} = await connect();
  const o = (await call('journal_overview')).json;
  assert.equal(o.today, '2026-03-02');
  assert.equal(o.workouts.completed, 2);
  assert.equal(o.workouts.open.length, 1);
  assert.equal((await call('get_workout', {date: '2026-03-01'})).json.exercises.length, 2);
  assert.match((await call('exercise_history', {exercise: 'zzz'})).text, /No trained exercise/);
  assert.deepEqual((await call('exercise_history', {exercise: 'squat'})).json.sessions.map(s => s.top_weight), [185, 200]);
  assert.deepEqual((await call('food_log')).json.map(d => d.date), ['2026-02-28', '2026-03-01']);
  assert.equal((await call('get_workout')).error, true);
});
test('logs food, sleep and measurements in the app\'s format', async () => {
  const {call, source} = await connect();
  const r = await call('log_food', {meal: 'Lunch', text: '2 dosa', items: [{name: 'Dosa', quantity: '2', kcal: 240, protein: 6, carbs: 40, fat: 6, fiber: 2}]});
  assert.equal(r.json.logged.date, '2026-03-02');
  assert.equal(source.writes[0][0], 'food');
  assert.equal(source.writes[0][2].meal, 'Lunch');
  assert.equal((await call('log_food', {date: '2026-03-03', meal: 'Lunch', text: 'x', items: [{name: 'x', quantity: '1', kcal: 1, protein: 0, carbs: 0, fat: 0, fiber: 0}]})).error, true);
  assert.deepEqual((await call('log_sleep', {bed: '23:00', wake: '06:45'})).json.logged, {date: '2026-03-02', bed: '23:00', wake: '06:45', hours: 7.75});
  assert.equal((await call('log_sleep', {})).error, true);
  // A value left out keeps the day's existing reading.
  await call('log_measurement', {date: '2026-02-20', weight_kg: 70.5});
  assert.deepEqual(source.data.body.measurements['2026-02-20'], {weightKg: 70.5, waistCm: 80});
  assert.equal((await call('log_food', {meal: 'Brunch', text: 'x', items: []})).error, true);
});
