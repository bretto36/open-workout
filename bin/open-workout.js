#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { validate } from '../src/validate.js';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Usage: open-workout <file.json>...\n\nPass a plan together with its workouts to check the links between them.');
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

// Only structurally sound workouts can be used to check a plan.
const workouts = documents
  .map(({ doc }) => doc)
  .filter((doc) => doc?.format === 'open-workout' && validate(doc).valid);

for (const { file, doc } of documents) {
  const isPlan = doc?.format === 'open-training-plan';
  const linked = isPlan && workouts.length > 0;
  const { valid, errors, warnings } = validate(doc, linked ? { workouts } : {});
  if (!valid) failed = true;

  console.log(`${valid ? '✓' : '✗'} ${file}`);
  for (const { path, message } of errors) console.log(`    error    ${path}: ${message}`);
  for (const { path, message } of warnings) console.log(`    warning  ${path}: ${message}`);
  if (isPlan && !linked) console.log('    note     workout links not checked; pass the workout files too');
}

process.exit(failed ? 1 : 0);
