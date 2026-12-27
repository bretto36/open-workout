# Instructions for AI agents

This repo defines a JSON format for workouts and training plans. These steps are for writing a plan. The [README](README.md) has the full rules.

## Write a training plan

1. **Know the person.** You need their goal, experience, days per week, session length, equipment and any injuries. Ask about whatever is missing and would change the plan. Record other assumptions in the plan's `assumptions`, but never personal or health data.

2. **Read the format.** Read the [README](README.md), then the [example bundle](examples/bundles/hybrid-base-4wk.json). Check the [schemas](schema/v0.1) for exact fields.

3. **Choose exercises** from the [catalogue](catalogue/exercises.json). It has one exercise per line, so you can search it by name, muscle or equipment:

   ```bash
   grep '"chest"' catalogue/exercises.json | grep '"dumbbell"'
   ```

   Check that the person has everything in `equipment`. Use the catalogue ID exactly.

4. **Write a bundle**: one file holding the plan and all its workouts. Save it where the user asked, or in `plans/<plan-id>.json`.

   ```json
   {
     "format": "open-training-bundle",
     "formatVersion": "0.1.0",
     "plan": {
       "format": "open-training-plan",
       "formatVersion": "0.1.0",
       "id": "push-basics",
       "version": 1,
       "title": "Push Basics",
       "assumptions": ["Has dumbbells and a bench"],
       "durationWeeks": 2,
       "workouts": { "push": { "id": "push-a", "version": 1 } },
       "schedule": [{ "id": "push-day", "weeks": [1, 2], "day": 1, "workout": "push" }]
     },
     "workouts": [
       {
         "format": "open-workout",
         "formatVersion": "0.1.0",
         "id": "push-a",
         "version": 1,
         "title": "Push A",
         "exercises": {
           "dumbbell-bench-press": {
             "name": "Dumbbell Bench Press",
             "category": "strength",
             "equipment": ["dumbbell", "bench"]
           }
         },
         "blocks": [
           {
             "role": "main",
             "structure": { "type": "rounds", "count": 1 },
             "steps": [
               {
                 "id": "bench",
                 "type": "work",
                 "exercise": "dumbbell-bench-press",
                 "sets": 3,
                 "volume": { "type": "reps", "min": 8, "max": 12 },
                 "intensity": [{ "type": "rir", "value": 2 }],
                 "restSeconds": 90
               }
             ]
           }
         ]
       }
     ]
   }
   ```

5. **Validate**, then fix every error and warning and run it again until it is clean:

   ```bash
   npm install
   npm run validate -- plans/<plan-id>.json
   ```

6. **Review the training itself.** The validator checks the file, not whether the plan is sensible. Check that it fits the person's goal, time and equipment, and that difficulty builds gradually.

7. **Report back** with the file path, a short summary of the plan and the assumptions you made.

## Common mistakes

- **Inventing loads.** Use `rir`, `rpe` or a percentage unless you know the person's actual lifts.
- **Copying catalogue entries whole.** Leave out `aliases`, and keep only `alternatives` that the workout also defines.
- **Wrong units.** Use seconds, metres, seconds per kilometre and whole percentages (`80`, not `0.8`).
- **Mixing `value` with `min` or `max`.** Use an exact value or a range, never both.
- **Treating `intensity` as a list of requirements.** It lists alternatives, with the main target first.
- **Relying on heart rate or power alone.** Give cardio an `rpe` fallback.
- **Adding your own fields.** Unknown properties are errors, so put custom data in `extensions`.
- **Changing the schemas, validator or catalogue to make a plan pass.** Fix the plan instead.
