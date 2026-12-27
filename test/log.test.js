import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../src/validate.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../examples/${path}`, import.meta.url), 'utf8'));
const strengthLog = () => read('logs/strength-a-week-2.json');
const conditioningLog = () => read('logs/conditioning-mix.json');
const workouts = ['strength-a', 'conditioning-mix', 'intervals-a'].map((id) => read(`workouts/${id}.json`));
const plans = [read('plans/hybrid-base-4wk.json')];
const context = { workouts, plans };

const clean = { valid: true, errors: [], warnings: [] };
// Index 2 is the first working squat set.
const squat = (log) => log.sets[2];

test('example logs are valid alone and with their workout and plan', () => {
  for (const log of [strengthLog(), conditioningLog()]) {
    assert.deepEqual(validate(log), clean);
    assert.deepEqual(validate(log, context), clean);
  }
});

test('log: accepts a session with no workout or plan', () => {
  const log = {
    format: 'open-workout-log',
    formatVersion: '0.1.0',
    id: 'quick-run',
    startedAt: '2026-12-26T07:00:00Z',
    completed: true,
    exercises: { run: { name: 'Run', category: 'cardio' } },
    sets: [{ exercise: 'run', distanceMetres: 5000, durationSeconds: 1650 }],
  };
  assert.deepEqual(validate(log, context), clean);
});

test('log: accepts extra sets, failed reps, and left and right logged separately', () => {
  const log = strengthLog();
  log.sets.push(
    { step: 'squat-work', set: 4, exercise: 'back-squat', reps: 0, load: { value: 70, unit: 'kg' } },
    { step: 'row', round: 3, set: 2, side: 'left', exercise: 'one-arm-dumbbell-row', reps: 8 },
    { step: 'row', round: 3, set: 2, side: 'right', exercise: 'one-arm-dumbbell-row', reps: 7 },
  );
  assert.deepEqual(validate(log, context), clean);
});

const cases = {
  'a set with no result': [(l) => { delete squat(l).reps; }, '/sets/2', /required property/],
  'a load without a unit': [(l) => { delete squat(l).load.unit; }, '/sets/2/load', /unit/],
  'an undefined exercise': [(l) => { squat(l).exercise = 'front-squat'; }, '/sets/2/exercise', /not defined/],
  'the same set twice': [(l) => { l.sets.push({ ...squat(l) }); }, '/sets/12', /more than once/],
  'a start time without a UTC offset': [(l) => { l.startedAt = '2026-12-21T06:30:00'; }, '/startedAt', /pattern/],
  'a date that does not exist': [(l) => { l.plan.startedOn = '2026-02-30'; }, '/plan/startedOn', /not a real date/],
  'an end before the start': [(l) => { l.endedAt = '2026-12-21T06:00:00+10:00'; }, '/endedAt', /before startedAt/],
  'a plan without a workout': [(l) => { delete l.workout; }, '/', /workout/],
  'a step without a workout': [(l) => { for (const key of ['workout', 'plan', 'targets']) delete l[key]; }, '/sets/0/step', /needs a workout/],
  'a workout that was not provided': [(l) => { l.workout.version = 2; }, '/workout', /was not provided/],
  'an unknown step': [(l) => { squat(l).step = 'squats'; }, '/sets/2/step', /does not exist/],
  'a round beyond the block': [(l) => { l.sets[5].round = 4; }, '/sets/5/round', /beyond the block's 3/],
  'targets for an unknown step': [(l) => { l.targets = { squats: { sets: 2 } }; }, '/targets/squats', /does not exist/],
  'a result for a block that does not exist': [(l) => { l.blockResults = [{ block: 4, rounds: 1 }]; }, '/blockResults/0/block', /only 3 blocks/],
  'two results for one block': [(l) => { l.blockResults = [{ block: 3, rounds: 1 }, { block: 3, rounds: 2 }]; }, '/blockResults/1/block', /more than one/],
  'a plan that was not provided': [(l) => { l.plan.version = 2; }, '/plan', /was not provided/],
  'an unknown schedule entry': [(l) => { l.plan.scheduleEntry = 'legs'; }, '/plan/scheduleEntry', /does not exist/],
  'a week the entry does not cover': [(l) => { l.plan.week = 4; }, '/plan/week', /not scheduled in week 4/],
  'a different workout from the one scheduled': [(l) => { l.plan.scheduleEntry = 'intervals-base'; }, '/workout', /uses workout "intervals-a"/],
};
for (const [name, [change, path, message]] of Object.entries(cases)) {
  test(`log: rejects ${name}`, () => {
    const log = strengthLog();
    change(log);
    const { valid, errors } = validate(log, context);
    assert.equal(valid, false);
    assert.ok(errors.some((e) => e.path === path && message.test(e.message)), JSON.stringify(errors, null, 2));
  });
}

test('log: rejects a rest step', () => {
  const log = conditioningLog();
  log.sets.push({ step: 'reset', exercise: 'kettlebell-swing', durationSeconds: 180 });
  assert.match(validate(log, context).errors[0].message, /rest step/);
});

test('log: any round is allowed in an AMRAP', () => {
  const log = conditioningLog();
  log.exercises.burpee = { name: 'Burpee', category: 'plyometric' };
  log.sets.push({ step: 'burpees', round: 25, exercise: 'burpee', reps: 5 });
  assert.equal(validate(log, context).valid, true);
});
