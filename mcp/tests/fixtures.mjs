// A small journal in the app's stored shapes (sessions already unpacked).
const set = (id, weight, reps, done = true) => ({id, segments: [{weight, reps}], done, skipped: !done});
const squat = {id: 'back-squat', name: 'Back Squat', sets: 2, reps: '5', effort: '8', rest: '3 min', note: 'Brace', mode: 'weight', timed: false, step: 5, unit: 'lb', convention: 'total weight'};
const curl = {id: 'curl', name: 'Dumbbell Curl', sets: 1, reps: '10', effort: '9', rest: '1 min', note: '', mode: 'weight', timed: false, step: 2.5, unit: 'kg', convention: 'per dumbbell'};
const session = (date, index, squatWeight, extra = {}) => {
  const startedAt = new Date(`${date}T18:00:00`).getTime();
  return {id: `session-${date}`, index, cycle: 1, week: 1, name: 'Lower #1', kind: 'lower', date, startedAt, finishedAt: startedAt + 3600000, status: 'completed',
    exercises: [{exercise: squat, sets: [set('back-squat-0', squatWeight, 5), set('back-squat-1', squatWeight, 4)]}, {exercise: curl, sets: [set('curl-0', 10, 10)]}], ...extra};
};
export function journalFixture() {
  return {
    settings: {position: 2, cycle: 1, overrides: {}, onboarded: true, sequenceChosenAt: 0, plans: {'2026-03-03': 7}},
    sessions: [
      session('2026-02-23', 0, 185),
      session('2026-03-01', 0, 200),
      session('2026-02-26', 0, 300, {deletedAt: 1}),
      {...session('2026-03-02', 1, 205), finishedAt: null, status: 'active'},
    ],
    days: {
      '2026-03-01': {date: '2026-03-01', entries: {
        a: {id: 'a', at: new Date('2026-03-01T08:00:00').getTime(), meal: 'Breakfast', text: '2 idli', source: 'ai', items: [{name: 'Idli', quantity: '2', grams: 80, kcal: 116, protein: 3.8, carbs: 24, fat: 0.4, fiber: 1.2}]},
        b: {id: 'b', at: new Date('2026-03-01T13:00:00').getTime(), meal: 'Lunch', text: 'gone', source: 'ai', deletedAt: 5, items: [{name: 'x', quantity: '1', kcal: 999, protein: 0, carbs: 0, fat: 0, fiber: 0}]},
      }},
      '2026-02-28': {date: '2026-02-28', entries: {c: {id: 'c', at: new Date('2026-02-28T20:00:00').getTime(), meal: 'Dinner', text: 'rice and dal', source: 'edited', items: [{name: 'Rice', quantity: '1 cup', kcal: 200, protein: 4, carbs: 45, fat: 0.5, fiber: 0.6}, {name: 'Dal', quantity: '1 katori', kcal: 150, protein: 9, carbs: 20, fat: 3, fiber: 5}]}}},
    },
    body: {heightCm: 175, age: 30, sex: 'male', activity: 'moderate', measurements: {'2026-02-20': {weightKg: 70.2, waistCm: 80}, '2026-03-01': {weightKg: 70.8, waistCm: null}}, sleep: {'2026-03-01': {bed: '23:30', wake: '07:00', hours: 7.5}, '2026-02-28': {hours: 6}}},
  };
}
// An in-memory source that records writes the way Firestore merges would.
export function memorySource(data = journalFixture()) {
  const writes = [];
  return {
    data, writes,
    load: async () => structuredClone(data),
    addFood: async (date, entry) => { writes.push(['food', date, entry]); data.days[date] = {date, entries: {...(data.days[date]?.entries || {}), [entry.id]: entry}}; },
    saveSleep: async (date, sleep) => { writes.push(['sleep', date, sleep]); data.body.sleep[date] = sleep; },
    saveMeasurement: async (date, m) => { writes.push(['measurement', date, m]); data.body.measurements[date] = m; },
  };
}
