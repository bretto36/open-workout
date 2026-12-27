#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { validate } from '../src/validate.js';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Usage: open-workout <file.json>...\n\nPass a plan or log together with what it refers to, to check the links between them.');
  process.exit(2);
}

let failed = false;
const documents = [];
for (const file of files) {
  try {
    documents.push({ file, doc: JSON.parse(readFileSync(file, 'utf8')) });
  } catch (error) {
    failed = true;
    console.log(`✗ ${file}\n    error    ${error.message}`);
  }
}

// Only valid workouts and plans can be used to check other documents.
const sound = documents.map(({ doc }) => doc).filter((doc) => validate(doc).valid);
const bundles = sound.filter((doc) => doc.format === 'open-training-bundle');
const workouts = [...sound.filter((doc) => doc.format === 'open-workout'), ...bundles.flatMap((doc) => doc.workouts)];
const plans = [...sound.filter((doc) => doc.format === 'open-training-plan'), ...bundles.map((doc) => doc.plan)];

for (const { file, doc } of documents) {
  const isPlan = doc?.format === 'open-training-plan';
  const { valid, errors, warnings } = validate(doc, {
    workouts: workouts.length > 0 ? workouts : undefined,
    plans: plans.length > 0 ? plans : undefined,
  });
  if (!valid) failed = true;

  console.log(`${valid ? '✓' : '✗'} ${file}`);
  for (const { path, message } of errors) console.log(`    error    ${path}: ${message}`);
  for (const { path, message } of warnings) console.log(`    warning  ${path}: ${message}`);
  if ((isPlan || doc?.workout) && workouts.length === 0) {
    console.log('    note     workout links not checked; pass the workout files too');
  }
  if (doc?.format === 'open-workout-log' && doc.plan && plans.length === 0) {
    console.log('    note     plan links not checked; pass the plan file too');
  }
}

process.exit(failed ? 1 : 0);
