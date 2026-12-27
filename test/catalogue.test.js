import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogue, findExerciseId, validate } from 'open-workout';

const copy = () => structuredClone(catalogue);

test('the catalogue is valid', () => {
  assert.deepEqual(validate(catalogue), { valid: true, errors: [], warnings: [] });
});

test('finds exercises by everyday names', () => {
  const cases = {
    'back-squat': 'back-squat',
    'Barbell Squats': 'back-squat',
    'DB Bench Press': 'dumbbell-bench-press',
    pushups: 'push-up',
    'Push Ups': 'push-up',
    'bicep curl': 'dumbbell-curl',
    Crunches: 'crunch',
    RDL: 'romanian-deadlift',
    'KB swings': 'kettlebell-swing',
    'Farmer’s Walk': 'farmers-carry',
    'Assault Bike': 'air-bike',
    Jogging: 'run',
  };
  for (const [name, id] of Object.entries(cases)) assert.equal(findExerciseId(name), id, name);
});

test('does not guess at ambiguous or unknown names', () => {
  for (const name of ['squat', 'row', 'press', 'curl', 'lunge', 'constructor', '']) {
    assert.equal(findExerciseId(name), undefined, name);
  }
});

test('rejects a name shared by two exercises', () => {
  const doc = copy();
  doc.exercises['front-squat'].aliases = ['barbell squats'];
  assert.match(validate(doc).errors[0].message, /already belongs to "back-squat"/);
});

test('rejects an unknown alternative and unknown equipment', () => {
  const badAlternative = copy();
  badAlternative.exercises.run.alternatives = ['teleport'];
  assert.match(validate(badAlternative).errors[0].message, /"teleport" is not defined/);

  const badEquipment = copy();
  badEquipment.exercises.run.equipment = ['shoes'];
  assert.equal(validate(badEquipment).errors[0].path, '/exercises/run/equipment/0');
});
