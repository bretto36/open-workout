# Open Workout

An open JSON format for workouts and training plans, covering strength and cardio. It is designed so AI agents can write it reliably and apps can read it without guessing.

**Status: v0.1 draft.** Expect breaking changes.

## Documents

| Document | `format` | Purpose |
|---|---|---|
| [Workout](schema/v0.1/workout.schema.json) | `open-workout` | One session, complete on its own |
| [Plan](schema/v0.1/plan.schema.json) | `open-training-plan` | Which workouts, when, and how they change over time |
| [Bundle](schema/v0.1/bundle.schema.json) | `open-training-bundle` | A plan plus its workouts, for sharing as one file |
| [Log](schema/v0.1/log.schema.json) | `open-workout-log` | What one person actually did in one session |

An agent returns a **bundle** when it writes a plan from scratch, or a **plan** when it picks from an existing workout library.

See [examples](examples) for complete files. Exercise IDs come from the [exercise catalogue](catalogue/exercises.json).

## Validate

```bash
npm install
```

```bash
npm run validate -- examples/plans/*.json examples/workouts/*.json
```

Pass a plan's workouts along with it to check the links between them. For a log, pass its workout and plan, or the bundle that holds both. From JavaScript:

```js
import { validate } from 'open-workout';

const { valid, errors, warnings } = validate(document);
```

Each error has a `path` (JSON Pointer) and a `message`, so it can be sent straight back to an agent to fix. The validator also catches problems JSON Schema cannot, such as undefined exercises, `min` above `max`, and weeks beyond the end of the plan.

## Workouts

A workout contains blocks, and blocks contain steps. Each work step has a **volume** (how much) and usually an **intensity** (how hard).

**Volume:** `reps`, `duration`, `distance`, `calories`, `to-failure`, `open`

**Intensity:** `load`, `percent-1rm`, `rir`, `rpe`, `bodyweight`, `heart-rate`, `heart-rate-percent-max`, `pace`, `power`, `percent-ftp`

**Block structure:** `rounds`, `amrap`, `emom`, `for-time`

- Use `value` for an exact target, or `min` and/or `max` for a range. Never both.
- Time is in seconds, distance in metres, pace in seconds per kilometre, power in watts.
- Load needs a `unit` of `kg` or `lb`. It means the total lifted unless `basis` is `per-implement`.
- Percentages are whole numbers: `80`, not `0.8`.
- `intensity` lists **alternatives**: the first is the main target, the rest are fallbacks.
- `conditions` (`incline`, `cadence`) **all apply at once**, alongside the intensity.
- A superset is several work steps in one block with multiple rounds.
- A pyramid is consecutive steps with different targets.
- `sets` counts sets per round. `restSeconds` applies after every set, including the last.

## Exercises

The [catalogue](catalogue/exercises.json) gives each exercise one canonical ID, so workout history still lines up when workouts come from different agents. It also lists equipment, main muscles, alternatives and other common names.

```js
import { findExerciseId } from 'open-workout';

findExerciseId('DB Bench Press'); // 'dumbbell-bench-press'
findExerciseId('squat');          // undefined: could be several exercises
```

- Workouts still define the exercises they use, so each file is complete on its own. Copy the catalogue entry without its `aliases`, and list only alternatives the workout also defines.
- Custom exercises are allowed. Start their ID with your app or author name, such as `acme-rope-climb`, so they never clash with later catalogue additions.
- The validator **warns** when a workout uses another name for a catalogue exercise.
- Different equipment means a different ID when loads are not comparable, such as `barbell-bench-press` and `dumbbell-bench-press`.
- Once published, an ID is never removed or given a new meaning.

## Plans

- Plans reference an exact workout `id` and `version`. They never embed workouts.
- Day 1 is whichever day the person starts. Days with nothing scheduled are rest days.
- Workouts on the same day are done in schedule order.
- `adjustments` replace a step's `sets`, `volume`, `intensity` or `restSeconds` for one schedule entry. Any other change needs a new workout.
- `progressions` build up across the plan. When an entry also adjusts the same field, the adjustment wins for that entry.
- A `load` progression adds to the load the person last used, so a plan can progress without knowing their lifts in advance.

## Logs

A log records one finished session. Apps write logs; agents can read them to review progress or write the next plan. See the [strength](examples/logs/strength-a-week-2.json) and [conditioning](examples/logs/conditioning-mix.json) examples.

- `sets` is a flat list of what was done, in order. Each cardio interval is also a set.
- `step`, `round` and `set` link each set to the workout. Leave them out for extra work.
- Sets that are missing were not attempted. `reps: 0` is a failed attempt.
- `exercise` is what was actually done, so a substitute has a different ID from the step's exercise.
- `targets` records what the app asked for when adjustments or progressions changed it. Other steps used the workout as written.
- `blockResults` holds AMRAP and for-time scores, so nobody has to log every round.
- Rest steps are not logged.
- Omit `load` for plain bodyweight. Use the basis `added` for extra weight, or `assistance` for weight taken off.
- `plan.startedOn` identifies one run of a plan, so repeating a plan starts fresh.

Logs are personal data. Keep them private unless the person chooses to share them.

### Applying progressions from logs

1. Use logs with the same plan `id`, `version` and `startedOn`.
2. Skip sessions whose schedule entry adjusts the step, so a deload never changes later targets.
3. Count only sets of the step's own exercise, not substitutes or warm-ups.
4. For `all-sets-at-max-volume`, every prescribed set in every round must reach `max`, or `value` if there is no range. Use the log's `targets` first, then the workout.
5. For a `load` change, add to the lowest load used across those sets.

`sessionTargets` does this, and applies the entry's adjustments. It returns only the targets that differ from the workout, ready for the log's `targets`:

```js
import { sessionTargets, whatProgressed } from 'open-workout';

sessionTargets({ plan, workouts, logs, startedOn: '2026-12-14', scheduleEntry: 'strength-base', week: 2 });
// { 'squat-work': { intensity: [{ type: 'load', value: 62.5, unit: 'kg' }, ...] } }

whatProgressed({ plan, workouts, logs, log }); // what a finished session changes about the next one
```

It also settles what the rules above leave open:

- If the last session did not earn an increase, there is no load target, so apps start from the load last used.
- `volume` and `sets` changes build up once for each session or week that earned them.
- `week-completed` counts only weeks before the one being planned.
- Loads stay in the unit the person used. Barbell loads round to 2.5 kg or 5 lb, or to a smaller plate when the plan adds less than that.

## Versioning

- `formatVersion` is the version of this format. `version` is the version of the document.
- Publishing changed content means increasing `version`. Never edit a published version in place.
- Keep step IDs stable between versions, because plans and workout logs refer to them.

## Guidance for agents

- Use catalogue exercise IDs, and fix any catalogue warnings.
- Do not invent loads. Use `rir`, `rpe` or a percentage unless you know the person's actual lifts.
- Give cardio an `rpe` fallback for people without a heart-rate monitor or power meter.
- Record what you assumed about the person in `assumptions`.
- Do not put personal or health data in these documents. Plans are meant to be shareable.
- Validate your output and fix every error before returning it.

## Custom data

Put it in `extensions`, under a key specific to your app. Apps must preserve extensions they do not recognise. Unknown properties anywhere else are errors.

## Not covered yet

- Athlete profiles
- Prescribing added weight or assistance on bodyweight exercises (logs can record both)
- Several logs in one file, for exporting a history
- Lifting tempo
- A permanent home for the schemas: their `$id` URLs use `example.com` as a placeholder
