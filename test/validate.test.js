import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { validate } from '../src/validate.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../examples/${path}`, import.meta.url), 'utf8'));
const readAll = (dir) => readdirSync(new URL(`../examples/${dir}`, import.meta.url)).map((file) => read(`${dir}/${file}`));

const strength = () => read('workouts/strength-a.json');
const plan = () => read('plans/hybrid-base-4wk.json');
const bundle = () => read('bundles/hybrid-base-4wk.json');
const squat = (workout) => workout.blocks[1].steps[0];

function assertError(doc, path, message, options) {
  const { valid, errors } = validate(doc, options);
  assert.equal(valid, false, 'expected the document to be invalid');
  assert.ok(
    errors.some((e) => e.path === path && message.test(e.message)),
    `no error at ${path} matching ${message}; got ${JSON.stringify(errors, null, 2)}`,
  );
}

test('all examples are valid with no warnings', () => {
  const workouts = readAll('workouts');
  for (const doc of [...workouts, ...readAll('plans'), ...readAll('bundles')]) {
    assert.deepEqual(validate(doc, { workouts }), { valid: true, errors: [], warnings: [] }, doc.id ?? doc.format);
  }
});

test('the example bundle matches the standalone files', () => {
  const { plan: bundledPlan, workouts } = bundle();
  assert.deepEqual(bundledPlan, plan());
  for (const workout of workouts) assert.deepEqual(workout, read(`workouts/${workout.id}.json`));
});

test('rejects documents without a known format', () => {
  for (const doc of [null, [], {}, 'text', { format: 'constructor' }]) assertError(doc, '/format', /must be one of/);
});

const workoutCases = {
  'a volume written as a string': [(w) => { squat(w).volume = '3x8-10'; }, '/blocks/1/steps/0/volume', /object/],
  'an unknown volume type': [(w) => { squat(w).volume = { type: 'miles', value: 3 }; }, '/blocks/1/steps/0/volume', /known type/],
  'a target with no amount': [(w) => { squat(w).volume = { type: 'reps' }; }, '/blocks/1/steps/0/volume', /required property/],
  'value combined with a range': [(w) => { squat(w).volume.value = 7; }, '/blocks/1/steps/0/volume/min', /cannot be combined/],
  'min above max': [(w) => { squat(w).volume = { type: 'reps', min: 10, max: 8 }; }, '/blocks/1/steps/0/volume', /greater than max/],
  'a load without a unit': [(w) => { squat(w).intensity = [{ type: 'load', value: 60 }]; }, '/blocks/1/steps/0/intensity/0', /unit/],
  'a percentage written as a fraction': [(w) => { squat(w).intensity = [{ type: 'percent-1rm', value: 0.8 }]; }, '/blocks/1/steps/0/intensity/0/value', />= 1/],
  'RPE above 10': [(w) => { squat(w).intensity = [{ type: 'rpe', value: 11 }]; }, '/blocks/1/steps/0/intensity/0/value', /<= 10/],
  'an undefined exercise': [(w) => { squat(w).exercise = 'barbell-squat'; }, '/blocks/1/steps/0/exercise', /not defined/],
  'an undefined alternative': [(w) => { w.exercises['back-squat'].alternatives = ['leg-press']; }, '/exercises/back-squat/alternatives/0', /not defined/],
  'a repeated step ID': [(w) => { squat(w).id = 'press'; }, '/blocks/2/steps/0/id', /more than once/],
  'progression inside a workout': [(w) => { squat(w).progression = {}; }, '/blocks/1/steps/0', /unknown property "progression"/],
};
for (const [name, [change, path, message]] of Object.entries(workoutCases)) {
  test(`workout: rejects ${name}`, () => {
    const doc = strength();
    change(doc);
    assertError(doc, path, message);
  });
}

const planCases = {
  'an undefined workout': [(p) => { p.schedule[0].workout = 'legs'; }, '/schedule/0/workout', /not defined/],
  'a week beyond the plan': [(p) => { p.schedule[0].weeks = [1, 5]; }, '/schedule/0/weeks/1', /beyond durationWeeks/],
  'a repeated schedule ID': [(p) => { p.schedule[1].id = 'strength-base'; }, '/schedule/1/id', /more than once/],
  'an embedded workout': [(p) => { p.workouts.strength = strength(); }, '/workouts/strength', /unknown property/],
  'an adjustment that swaps the exercise': [(p) => { p.schedule[3].adjustments[0].set.exercise = 'goblet-squat'; }, '/schedule/3/adjustments/0/set', /unknown property/],
};
for (const [name, [change, path, message]] of Object.entries(planCases)) {
  test(`plan: rejects ${name}`, () => {
    const doc = plan();
    change(doc);
    assertError(doc, path, message);
  });
}

const bundleCases = {
  'a missing workout': [(b) => { b.workouts.shift(); }, '/plan/workouts/strength', /was not provided/],
  'a workout version mismatch': [(b) => { b.workouts[0].version = 2; }, '/plan/workouts/strength', /version 1 was not provided/],
  'a duplicate workout': [(b) => { b.workouts.push(b.workouts[0]); }, '/workouts/3', /more than once/],
  'an adjustment to an unknown step': [(b) => { b.plan.schedule[3].adjustments[0].step = 'squats'; }, '/plan/schedule/3/adjustments/0/step', /does not exist/],
  'sets on a rest step': [(b) => { b.plan.schedule[1].adjustments = [{ step: 'recovery', set: { sets: 2 } }]; }, '/plan/schedule/1/adjustments/0/set/sets', /rest step/],
  'a progression on an unknown step': [(b) => { b.plan.progressions[0].step = 'squats'; }, '/plan/progressions/0/step', /does not exist/],
  'a progression on a rest step': [(b) => { Object.assign(b.plan.progressions[0], { workout: 'intervals', step: 'recovery' }); }, '/plan/progressions/0/step', /cannot progress/],
  'an unreachable progression': [(b) => { squat(b.workouts[0]).volume = { type: 'to-failure' }; }, '/plan/progressions/0/when', /no maximum/],
  'a volume increase on an open target': [(b) => { b.workouts[2].blocks[0].steps[0].volume = { type: 'open' }; }, '/plan/progressions/1/change', /no volume target/],
  'an error inside a bundled workout': [(b) => { squat(b.workouts[0]).exercise = 'nope'; }, '/workouts/0/blocks/1/steps/0/exercise', /not defined/],
};
for (const [name, [change, path, message]] of Object.entries(bundleCases)) {
  test(`bundle: rejects ${name}`, () => {
    const doc = bundle();
    change(doc);
    assertError(doc, path, message);
  });
}

test('a plan is checked against supplied workouts', () => {
  assertError(plan(), '/workouts/strength', /was not provided/, { workouts: [] });
});

test('warns when a deload week overlaps the normal schedule', () => {
  const doc = plan();
  doc.schedule[0].weeks = [1, 2, 3, 4];
  const { valid, warnings } = validate(doc);
  assert.equal(valid, true);
  assert.match(warnings[0].message, /already scheduled in week 4 on day 1/);
});

test('workout: warns about a non-standard exercise ID', () => {
  const doc = strength();
  doc.exercises['barbell-squat'] = { name: 'Squat with a bar', category: 'strength', equipment: ['barbell'] };
  const { valid, warnings } = validate(doc);
  assert.equal(valid, true);
  assert.deepEqual(warnings, [
    { path: '/exercises/barbell-squat', message: 'use the catalogue ID "back-squat" instead of "barbell-squat"' },
  ]);
});

test('workout: warns when a catalogue ID is used for a different exercise', () => {
  const doc = strength();
  Object.assign(doc.exercises['back-squat'], { name: 'Leg Press', category: 'cardio' });
  assert.deepEqual(validate(doc).warnings.map((w) => w.path), ['/exercises/back-squat/category', '/exercises/back-squat/name']);
});

test('workout: accepts a custom exercise without warnings', () => {
  const doc = strength();
  doc.exercises['acme-rope-climb'] = { name: 'Acme Rope Climb', category: 'skill', equipment: ['climbing-rope'] };
  assert.deepEqual(validate(doc), { valid: true, errors: [], warnings: [] });
});

test('extensions accept any content', () => {
  const doc = strength();
  doc.extensions = { 'my-app': { min: 5, max: 1 } };
  assert.equal(validate(doc).valid, true);
});
