#!/usr/bin/env node
// Form journal MCP server: lets Claude, Gemini or any MCP client answer
// questions about your workouts, food, sleep and measurements, and log food,
// sleep and measurements for you. Runs locally over stdio.
import {pathToFileURL} from 'node:url';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import * as journal from './journal.mjs';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const clock = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM');
const read = {readOnlyHint: true, openWorldHint: false};
const reply = value => ({content: [{type: 'text', text: JSON.stringify(value, null, 1)}]});
const fail = text => ({isError: true, content: [{type: 'text', text}]});
// Default range: the last `days` days up to today.
const range = (from, to, days, today) => ({from: from || journal.dayOffset(to || today, -(days - 1)), to: to || today});

export function createServer(source, {readOnly = false, now = () => new Date()} = {}) {
  const server = new McpServer({name: 'form-journal', version: '1.0.0'}, {
    instructions: 'Tools for the user\'s Form journal: strength workouts (upper/lower program), food log with calorie and macro estimates, sleep, body weight and waist. Dates are YYYY-MM-DD in the user\'s local time. Start with journal_overview for context. Weights are in the unit stored on each exercise (lb or kg); volume_kg is converted. When logging food, estimate realistic portions and macros yourself and confirm what you logged.',
  });
  const today = () => journal.dateKey(now());

  server.registerTool('journal_overview', {
    title: 'Journal overview',
    description: 'Today\'s date, where the program stands (next workout, plans), workout counts, open sessions, recent workouts, 7-day food averages, latest weight and recent sleep. Call this first.',
    inputSchema: {}, annotations: read,
  }, async () => reply(journal.overview(await source.load(), today())));

  server.registerTool('list_workouts', {
    title: 'List workouts',
    description: 'Workout sessions, newest first, with sets completed, volume and duration. Filter by date range.',
    inputSchema: {from: date.optional().describe('First date, inclusive'), to: date.optional().describe('Last date, inclusive'), limit: z.number().int().min(1).max(500).default(30), include_deleted: z.boolean().default(false)},
    annotations: read,
  }, async ({from, to, limit, include_deleted}) => reply(journal.listWorkouts((await source.load()).sessions, {from, to, limit, includeDeleted: include_deleted})));

  server.registerTool('get_workout', {
    title: 'Get a workout',
    description: 'Every exercise and set (weight × reps, done or skipped) of one workout, by date or id.',
    inputSchema: {date: date.optional(), id: z.string().optional()}, annotations: read,
  }, async ({date: day, id}) => {
    if (!day && !id) return fail('Give a date or an id.');
    const s = journal.findWorkout((await source.load()).sessions, {date: day, id});
    return s ? reply(journal.workoutDetail(s)) : fail(`No workout found for ${id || day}.`);
  });

  server.registerTool('list_exercises', {
    title: 'List trained exercises',
    description: 'Every exercise with completed sets, how many sessions it appears in, and its first and last dates.',
    inputSchema: {}, annotations: read,
  }, async () => reply(journal.listExercises((await source.load()).sessions)));

  server.registerTool('exercise_history', {
    title: 'Exercise history',
    description: 'Progress for one exercise across finished sessions: sets, best set, estimated 1RM (Epley), top weight, reps and volume. The name can be part of the exercise name.',
    inputSchema: {exercise: z.string().min(2), from: date.optional(), to: date.optional()}, annotations: read,
  }, async ({exercise, from, to}) => {
    const {sessions} = await source.load(), names = journal.matchExercise(sessions, exercise);
    if (!names.length) return fail(`No trained exercise matches "${exercise}". Use list_exercises to see names.`);
    if (names.length > 1) return fail(`"${exercise}" matches several exercises: ${names.join('; ')}. Use one of these names.`);
    return reply({exercise: names[0], sessions: journal.exerciseHistory(sessions, names[0], {from, to})});
  });

  server.registerTool('program_week', {
    title: 'Program week',
    description: 'The planned workouts of one program week (1-9) with exercises, targets, effort, rest and notes, including the user\'s own exercise changes.',
    inputSchema: {week: z.number().int().min(1).max(9)}, annotations: read,
  }, async ({week}) => reply(journal.programWeek(week, (await source.load()).settings)));

  server.registerTool('food_log', {
    title: 'Food log',
    description: 'Food entries by day with each item\'s calories, protein, carbs, fat and fibre, plus day totals. Defaults to the last 7 days.',
    inputSchema: {from: date.optional(), to: date.optional()}, annotations: read,
  }, async ({from, to}) => reply(journal.foodLog((await source.load()).days, range(from, to, 7, today()))));

  server.registerTool('nutrition_summary', {
    title: 'Nutrition summary',
    description: 'Daily calorie and macro totals over a date range with averages over logged days. Defaults to the last 30 days.',
    inputSchema: {from: date.optional(), to: date.optional()}, annotations: read,
  }, async ({from, to}) => reply(journal.nutritionSummary((await source.load()).days, range(from, to, 30, today()))));

  server.registerTool('body_metrics', {
    title: 'Body metrics and sleep',
    description: 'Body weight (kg), waist (cm) and sleep (hours, bed and wake times) by date, with profile details. Sleep is filed under the morning the user woke. Defaults to the last 90 days.',
    inputSchema: {from: date.optional(), to: date.optional()}, annotations: read,
  }, async ({from, to}) => reply(journal.bodyMetrics((await source.load()).body, range(from, to, 90, today()))));

  if (readOnly) return server;
  const notFuture = day => day <= today() && journal.validDate(day);

  server.registerTool('log_food', {
    title: 'Log food',
    description: 'Add a food entry to the log, with your own estimate of each item\'s calories and macros (grams). It appears in the Form app straight away and stays editable there.',
    inputSchema: {
      date: date.optional().describe('Defaults to today'),
      meal: z.enum(journal.meals),
      text: z.string().min(1).max(600).describe('What the user said they ate, in their words'),
      items: z.array(z.object({name: z.string().min(1), quantity: z.string().describe('Amount as the user described it'), grams: z.number().min(0).optional(), kcal: z.number().min(0), protein: z.number().min(0), carbs: z.number().min(0), fat: z.number().min(0), fiber: z.number().min(0)})).min(1).max(30),
    },
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false},
  }, async ({date: day = today(), meal, text, items}) => {
    if (!notFuture(day)) return fail('Choose today or an earlier date.');
    const entry = journal.foodEntry(day, meal, text, items, now());
    await source.addFood(day, entry);
    return reply({logged: {date: day, meal, id: entry.id, totals: journal.sum(entry.items)}});
  });

  server.registerTool('log_sleep', {
    title: 'Log sleep',
    description: 'Record a night\'s sleep under the date the user woke up: bed and wake times (24-hour HH:MM), or just the hours. Replaces that date\'s sleep entry.',
    inputSchema: {date: date.optional().describe('The morning the user woke; defaults to today'), bed: clock.optional(), wake: clock.optional(), hours: z.number().gt(0).max(24).optional()},
    annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false},
  }, async ({date: day = today(), bed, wake, hours}) => {
    if (!notFuture(day)) return fail('Choose today or an earlier date.');
    const fromTimes = bed && wake ? journal.sleepHours(bed, wake) : null;
    const total = fromTimes ?? (hours ? Math.round(hours * 100) / 100 : null);
    if (total === null) return fail('Give both bed and wake times, or the hours slept.');
    const sleep = {bed: fromTimes ? bed : null, wake: fromTimes ? wake : null, hours: total};
    await source.saveSleep(day, sleep);
    return reply({logged: {date: day, ...sleep}});
  });

  server.registerTool('log_measurement', {
    title: 'Log body measurement',
    description: 'Record body weight (kg) and/or waist (cm) for a date. A value left out keeps that date\'s existing reading.',
    inputSchema: {date: date.optional().describe('Defaults to today'), weight_kg: z.number().min(20).max(400).optional(), waist_cm: z.number().min(30).max(250).optional()},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false},
  }, async ({date: day = today(), weight_kg, waist_cm}) => {
    if (!notFuture(day)) return fail('Choose today or an earlier date.');
    if (weight_kg === undefined && waist_cm === undefined) return fail('Give weight_kg, waist_cm or both.');
    const old = (await source.load()).body.measurements?.[day] || {};
    const m = {weightKg: weight_kg ?? old.weightKg ?? null, waistCm: waist_cm ?? old.waistCm ?? null};
    await source.saveMeasurement(day, m);
    return reply({logged: {date: day, ...m}});
  });
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const {firestoreSource} = await import('./firestore-source.mjs');
  try {
    const source = await firestoreSource();
    await createServer(source, {readOnly: process.env.FORM_MCP_READ_ONLY === '1'}).connect(new StdioServerTransport());
  } catch (e) {
    console.error(`form-journal MCP server could not start: ${e.message}`);
    process.exit(1);
  }
}
