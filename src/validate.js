import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { catalogue, findExerciseId, nameKey, namesOf } from './catalogue.js';

const loadSchema = (name) =>
  JSON.parse(readFileSync(new URL(`../schema/v0.1/${name}.schema.json`, import.meta.url), 'utf8'));

const ajv = new Ajv2020({ allErrors: true, discriminator: true, strict: true, strictRequired: false, strictTypes: false });
ajv.addSchema(loadSchema('common'));

// Workout comes first because later schemas refer to it.
const schemas = {};
for (const [format, name] of [
  ['open-workout', 'workout'],
  ['open-training-plan', 'plan'],
  ['open-training-bundle', 'bundle'],
  ['open-exercise-catalogue', 'catalogue'],
]) {
  schemas[format] = ajv.compile(loadSchema(name));
}

/**
 * Validate a parsed workout, plan, bundle or exercise catalogue.
 *
 * Pass `workouts` (parsed workout documents) with a plan to also check that
 * its references and step IDs exist. Bundles always get those checks.
 *
 * @returns {{ valid: boolean, errors: Issue[], warnings: Issue[] }}
 * @typedef {{ path: string, message: string }} Issue `path` is a JSON Pointer.
 */
export function validate(doc, { workouts } = {}) {
  const errors = [];
  const warnings = [];
  const report = {
    error: (path, message) => errors.push({ path, message }),
    warn: (path, message) => warnings.push({ path, message }),
  };

  const format = doc?.format;
  if (typeof format !== 'string' || !Object.hasOwn(schemas, format)) {
    report.error('/format', `must be one of: ${Object.keys(schemas).join(', ')}`);
    return { valid: false, errors, warnings };
  }

  const checkSchema = schemas[format];
  if (!checkSchema(doc)) {
    for (const e of checkSchema.errors) report.error(e.instancePath || '/', describe(e));
    // The checks below rely on the document having the right shape.
    return { valid: false, errors, warnings };
  }

  checkRanges(doc, '', report);
  if (format === 'open-workout') checkWorkout(doc, '', report);
  if (format === 'open-training-plan') {
    checkPlan(doc, '', report);
    if (workouts) checkPlanAgainstWorkouts(doc, workouts, '', report);
  }
  if (format === 'open-training-bundle') checkBundle(doc, report);
  if (format === 'open-exercise-catalogue') checkCatalogue(doc, report);

  return { valid: errors.length === 0, errors, warnings };
}

function describe({ keyword, message, params }) {
  if (keyword === 'additionalProperties') return `unknown property "${params.additionalProperty}"`;
  if (keyword === 'enum') return `must be one of: ${params.allowedValues.join(', ')}`;
  if (keyword === 'const') return `must be ${JSON.stringify(params.allowedValue)}`;
  if (keyword === 'discriminator') return `"${params.tag}" is missing or not a known type: ${JSON.stringify(params.tagValue)}`;
  if (keyword === 'false schema') return 'cannot be combined with "value"';
  return message;
}

function checkRanges(node, path, report) {
  if (node === null || typeof node !== 'object') return;
  if (typeof node.min === 'number' && typeof node.max === 'number' && node.min > node.max) {
    report.error(path, `min (${node.min}) is greater than max (${node.max})`);
  }
  for (const [key, child] of Object.entries(node)) {
    if (key !== 'extensions') checkRanges(child, `${path}/${key}`, report);
  }
}

function checkAlternatives(exercises, path, report) {
  for (const [id, exercise] of Object.entries(exercises)) {
    exercise.alternatives?.forEach((alternative, i) => {
      const at = `${path}/${id}/alternatives/${i}`;
      if (alternative === id) report.error(at, `"${id}" lists itself as an alternative`);
      else if (!Object.hasOwn(exercises, alternative)) report.error(at, `"${alternative}" is not defined in exercises`);
    });
  }
}

function checkCatalogue({ exercises }, report) {
  checkAlternatives(exercises, '/exercises', report);

  const owners = new Map();
  for (const [id, exercise] of Object.entries(exercises)) {
    for (const name of namesOf(id, exercise)) {
      const key = nameKey(name);
      const owner = owners.get(key) ?? id;
      if (owner !== id) report.error(`/exercises/${id}`, `the name "${name}" already belongs to "${owner}"`);
      owners.set(key, owner);
    }
  }
}

/** Custom exercises are allowed, so these are warnings. */
function checkAgainstCatalogue(exercises, path, report) {
  for (const [id, exercise] of Object.entries(exercises)) {
    const at = `${path}/${id}`;
    if (Object.hasOwn(catalogue.exercises, id)) {
      const { category } = catalogue.exercises[id];
      if (exercise.category !== category) {
        report.warn(`${at}/category`, `the catalogue lists "${id}" as ${category}, not ${exercise.category}`);
      }
      const named = findExerciseId(exercise.name);
      if (named && named !== id) report.warn(`${at}/name`, `"${exercise.name}" is the catalogue exercise "${named}", not "${id}"`);
      continue;
    }
    const canonical = findExerciseId(id) ?? findExerciseId(exercise.name);
    if (canonical) report.warn(at, `use the catalogue ID "${canonical}" instead of "${id}"`);
  }
}

function checkWorkout(workout, path, report) {
  const hasExercise = (id) => Object.hasOwn(workout.exercises, id);
  checkAlternatives(workout.exercises, `${path}/exercises`, report);
  checkAgainstCatalogue(workout.exercises, `${path}/exercises`, report);

  const stepIds = new Set();
  workout.blocks.forEach((block, b) => {
    block.steps.forEach((step, s) => {
      const at = `${path}/blocks/${b}/steps/${s}`;
      if (stepIds.has(step.id)) report.error(`${at}/id`, `step ID "${step.id}" is used more than once`);
      stepIds.add(step.id);
      if (step.exercise !== undefined && !hasExercise(step.exercise)) {
        report.error(`${at}/exercise`, `"${step.exercise}" is not defined in exercises`);
      }
    });
  });
}

function checkPlan(plan, path, report) {
  const hasWorkout = (key) => Object.hasOwn(plan.workouts, key);
  const entryIds = new Set();
  const slots = new Set();
  const used = new Set();

  plan.schedule.forEach((entry, i) => {
    const at = `${path}/schedule/${i}`;
    if (entryIds.has(entry.id)) report.error(`${at}/id`, `schedule ID "${entry.id}" is used more than once`);
    entryIds.add(entry.id);

    if (!hasWorkout(entry.workout)) report.error(`${at}/workout`, `"${entry.workout}" is not defined in workouts`);
    used.add(entry.workout);

    entry.weeks.forEach((week, w) => {
      if (week > plan.durationWeeks) {
        report.error(`${at}/weeks/${w}`, `week ${week} is beyond durationWeeks (${plan.durationWeeks})`);
      }
      const slot = `${week}/${entry.day}/${entry.workout}`;
      if (slots.has(slot)) {
        report.warn(at, `"${entry.workout}" is already scheduled in week ${week} on day ${entry.day}`);
      }
      slots.add(slot);
    });
  });

  plan.progressions?.forEach((progression, i) => {
    if (!hasWorkout(progression.workout)) {
      report.error(`${path}/progressions/${i}/workout`, `"${progression.workout}" is not defined in workouts`);
    }
  });

  for (const key of Object.keys(plan.workouts)) {
    if (!used.has(key)) report.warn(`${path}/workouts/${key}`, 'is never scheduled');
  }
}

const versionKey = ({ id, version }) => `${id}@${version}`;

function checkPlanAgainstWorkouts(plan, workouts, path, report) {
  const library = new Map(workouts.map((workout) => [versionKey(workout), workout]));
  const stepsByKey = new Map();

  for (const [key, reference] of Object.entries(plan.workouts)) {
    const workout = library.get(versionKey(reference));
    if (!workout) {
      report.error(`${path}/workouts/${key}`, `workout "${reference.id}" version ${reference.version} was not provided`);
      continue;
    }
    stepsByKey.set(key, new Map(workout.blocks.flatMap((block) => block.steps).map((step) => [step.id, step])));
  }

  // Missing workouts are already reported, so their steps are skipped.
  const findStep = (key, stepId, at) => {
    const steps = stepsByKey.get(key);
    if (!steps) return undefined;
    if (!steps.has(stepId)) report.error(at, `step "${stepId}" does not exist in workout "${key}"`);
    return steps.get(stepId);
  };

  plan.schedule.forEach((entry, i) => {
    entry.adjustments?.forEach((adjustment, a) => {
      const at = `${path}/schedule/${i}/adjustments/${a}`;
      const step = findStep(entry.workout, adjustment.step, `${at}/step`);
      if (step?.type !== 'rest') return;
      for (const field of ['sets', 'restSeconds']) {
        if (field in adjustment.set) report.error(`${at}/set/${field}`, `cannot be set on rest step "${step.id}"`);
      }
    });
  });

  plan.progressions?.forEach((progression, i) => {
    const at = `${path}/progressions/${i}`;
    const step = findStep(progression.workout, progression.step, `${at}/step`);
    if (!step) return;
    if (step.type === 'rest') {
      report.error(`${at}/step`, `"${step.id}" is a rest step and cannot progress`);
      return;
    }
    const { volume } = step;
    if (progression.when === 'all-sets-at-max-volume' && volume.max === undefined && volume.value === undefined) {
      report.error(`${at}/when`, `step "${step.id}" has no maximum volume to reach`);
    }
    if (progression.change.type === 'volume' && ['to-failure', 'open'].includes(volume.type)) {
      report.error(`${at}/change`, `step "${step.id}" has no volume target to increase`);
    }
  });
}

function checkBundle(bundle, report) {
  const referenced = new Set(Object.values(bundle.plan.workouts).map(versionKey));
  const seen = new Set();

  checkPlan(bundle.plan, '/plan', report);
  bundle.workouts.forEach((workout, i) => {
    const at = `/workouts/${i}`;
    const key = versionKey(workout);
    if (seen.has(key)) report.error(at, `workout "${workout.id}" version ${workout.version} is included more than once`);
    seen.add(key);
    if (!referenced.has(key)) report.warn(at, `workout "${workout.id}" version ${workout.version} is not used by the plan`);
    checkWorkout(workout, at, report);
  });
  checkPlanAgainstWorkouts(bundle.plan, bundle.workouts, '/plan', report);
}
