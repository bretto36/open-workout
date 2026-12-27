import { readFileSync } from 'node:fs';

export const catalogue = JSON.parse(
  readFileSync(new URL('../catalogue/exercises.json', import.meta.url), 'utf8'),
);

const ABBREVIATIONS = new Map([
  ['bb', 'barbell'],
  ['db', 'dumbbell'],
  ['kb', 'kettlebell'],
]);

/** Reduce a name to a key that ignores case, punctuation, spacing, plurals and common abbreviations. */
export function nameKey(name) {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .map((word) => ABBREVIATIONS.get(word) ?? word)
    .map((word) => word.replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1'))
    .join('');
}

/** Every name an exercise is known by: its ID, display name and aliases. */
export const namesOf = (id, exercise) => [id, exercise.name, ...(exercise.aliases ?? [])];

const idsByName = new Map(
  Object.entries(catalogue.exercises).flatMap(([id, exercise]) =>
    namesOf(id, exercise).map((name) => [nameKey(name), id]),
  ),
);

/**
 * Find the canonical exercise for an ID or everyday name, e.g. "DB bench press".
 * Only exact names match; it never guesses.
 *
 * @returns {string | undefined} the canonical ID
 */
export function findExerciseId(name) {
  return idsByName.get(nameKey(name));
}
