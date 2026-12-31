# Form

A mobile-first workout journal for upper/lower training. Log your sets, adjust weights with a tap, and keep track of your progress without a spreadsheet.

[Open the app](https://form-workout-akn6.web.app)

## Features

- Per-set weight, reps, and completion tracking with large touch controls.
- Previous completed weights and reps prefilled when starting a workout, with program targets kept visible.
- Optional progression review and autofill after two successful matching workouts; completed and manually edited sets are preserved.
- Top-of-screen notifications and a separate floating rest timer, with a soft chime at each full minute and a longer one when the rest ends.
- Flag an exercise that causes pain in Exercise settings: it is greyed out in every unfinished workout and in Routine until you turn the flag off. Flags leave program targets unchanged.
- Configurable weight increments, pounds/kilograms, and load conventions.
- A nine-week, 54-session upper/lower sequence that advances when you finish a workout. Rest days leave the next session waiting.
- Sleep log for last night: bedtime and wake time typed as hours and minutes with an AM/PM switch, or total hours, with a weekly average and trend.
- Progress charts that draw estimated one-rep max, top weight, volume and reps per exercise (and weight, waist, sleep and intake) as coloured lines on one chart, each as percent change from its first point, with a legend underneath that shows each latest value and hides or shows a line.
- Exercise photos, movement guides, tempo notes, supersets, dropsets, and timed sets.
- Editable exercises, set counts, rep targets, and workout order. Changes made from a workout in progress apply to it immediately, adding or removing unfinished sets and refilling untouched ones; completed sets are never changed.
- Choose Upper 1/2/3 or Lower 1/2/3 before each workout, with an optional program-week selector and exercise preview. Choices stay local until you start; the next suggestion follows the workout you finish.
- Plan tomorrow or any later day from Today: browse to the date, pick a workout and preview its exercises. On the day it is preselected. Plans don't move the program sequence.
- Explicit Start, Pause, Resume, and Finish controls. Finishing never starts another workout.
- Swipeable day cards and a monthly calendar with one upper/lower color per date.
- Full history with view, set editing, date/name editing, and recoverable deletion.
- Five account-synced themes with individual palettes, corner shapes, and light/dark appearances.
- JSON export of your journal and device recovery copies.
- Google sign-in required for logging, private Firebase sync, and offline persistence for signed-in accounts.
- Automatic upload of older device-only workouts, with existing cloud records protected from overwrite.
- Logout waits for pending saves; separate device recovery backups remain available for export.
- Free-text food log with AI calorie and macro estimates, daily goals that follow your weight and waist, and a next-meal target.
- Home-screen installation with cached fonts and exercise references.

## Food log

The **Food** page takes free text ("3 eggs, 1 tbsp olive oil, 2 idli, 1 cup sambar") and logs calories, protein, carbs, fat and fibre. Days swipe back and forth like workout days; you can log as many entries a day as you eat, each tagged Breakfast, Lunch, Smoothie, Snack, Dinner or Before bed. Every number is editable and deleted entries can be restored. Daily calories appear on the training calendar and in session history.

Estimates come from Gemini through [Firebase AI Logic](https://firebase.google.com/docs/ai-logic) when it is enabled, and otherwise from a built-in table of about 100 common foods (`src/foods.json`, including South Indian staples). The table is also the offline fallback. Unrecognised foods are logged with empty numbers for you to fill in rather than guessed. Food text is sent to Google only when AI is enabled.

To enable AI estimates: in the Firebase console open **AI Logic**, choose **Get started** and pick the **Gemini Developer API** (no billing needed). If the setup enforces App Check, register the web app with reCAPTCHA and put the public site key in `src/ai-config.json` (`appCheckSiteKey`, and `appCheckProvider` set to `v3` or `enterprise`). The model name is set in the same file. Set `enabled` to `false` to use only the built-in table.

### Goals

Height, age, sex and activity are set once under **Settings → Body and food goals**; weight and waist (at the navel) are logged there as they change. Goals, what is left to eat today and a target for the next meal are shown on **Today** and **Food**.

- Energy: Mifflin-St Jeor resting energy × activity (1.375 / 1.55 / 1.725), plus a 10% surplus for lean gain.
- Protein 1.8 g/kg, fat 25% of calories, fibre 14 g per 1,000 kcal, carbs the remainder. All of these move with logged weight.
- Weight stalled (under 0.3 kg gained over 3+ weeks) with a steady waist: surplus rises to 15%.
- Waist up 1 cm or more over 2-10 weeks and growing faster than body weight: surplus drops to 5%, protein rises to 2.0 g/kg and fat to 30%, which lowers carbs.
- Waist up 2 cm or more, or waist at or above half of height: calories hold at maintenance with protein at 2.2 g/kg.
- The next-meal target splits what is left across the eating slots still ahead in the day and never asks one sitting for more than 40% of a day's goals.

These are planning estimates, not medical advice. Past days use the weight and waist readings in force on that day.

Food days are stored at `users/{uid}/food/{date}` and body readings at `users/{uid}/nutrition/settings`, covered by the existing owner-only rule. A device recovery copy is kept and included in **Export device backups**; **Export data** includes the food log and readings. Nothing in the food log touches workout sessions.

## Getting started

Requires Node.js 22 or later.

```sh
npm ci
npm run dev
```

The personal deployment is restricted to its owner's Google account. Sign in before logging. Workouts from the older device-only mode are uploaded automatically when signed in and online; original device copies are retained. Existing cloud records are never replaced by this import. Conflicting program slots are flagged for review and can be exported under **Routine → Export device backups**. In the app, choose a starting week and session under **Routine**, then enter your own weights as you train.

To use a separate Firebase project, register a web app and replace `src/firebase-config.json` with its web configuration. Update the owner email in `src/store.ts`, `firestore.rules`, and `tests/rules-check.mjs`, along with the Google provider settings in `firebase.json`. Deploy rules before using cloud storage.

## AI assistant connector

[`mcp/`](mcp/README.md) holds a local MCP server for Claude or Gemini CLI. It answers questions about your workouts, lifts, food, sleep and weight, and can log food, sleep and measurements. Setup needs a Firebase service-account key kept outside the repository.

## Stack

React, TypeScript, Vite, Firebase Authentication, Cloud Firestore, Lucide, Roboto, and vite-plugin-pwa.

User data is stored under `users/{uid}`. Sessions retain a snapshot of their exercise prescriptions, so later routine edits do not alter previous workouts. Individual sets are updated separately; simultaneous edits to the same set use last-write-wins behavior. Each new session gets a unique ID, retained for all subsequent writes. Repeating a program slot never replaces its previous log. Workout dates are stored as local calendar dates with the original start timestamp and timezone; editing a date changes only the calendar assignment. Deleted sessions retain their sets and can be restored from History. Completed sessions, including deleted ones, retain the sequence position; older unfinished sessions stay paused until explicitly resumed.

After an initial online visit, the app caches its shell, routine, fonts, and reference photos. Sign-in requires a connection; signed-in workout edits can be queued offline and synchronized later. **Saved to Firebase** is shown only once the listeners have server data and no writes are pending. Logout waits for acknowledgement and leaves the account signed in if saves fail or take too long. Local caches and recovery copies are not deleted on logout. Let one device finish syncing before starting a different session on another device.

## Tests

```sh
npm test
npm run build
```

The behavior tests cover program order, weekly changes, segmented sets, duration and AMRAP targets, validation, skipped sets, cycle rollover, previous weights and reps, unit changes, exercise ordering, progression eligibility, and protection of edited or completed sets.

Store integration tests use a simulated Firebase adapter to verify signed-out write protection, automatic device import, conflict and race handling, independent recovery backups, logout during pending or failed writes, date editing, deletion/restoration, explicit session lifecycle, and isolated theme updates. They never access production records.

## Progression suggestions

The optional button uses a conservative adaptation of the [AHA's 2-for-2 guideline](https://pmc.ncbi.nlm.nih.gov/articles/PMC11209834/). The last two occurrences of the same workout must have every prescribed set completed at least two reps above the target (or range maximum), at the same per-set weights. Exercise, units, load convention, reps, sets, effort and technique notes must match. Failed or skipped occurrences break eligibility. This is a practical guideline, not a guaranteed timetable; follow the program's effort target rather than forcing extra reps.

Autofill offers one configured weight step, capped at a 10% increase, and returns reps to the target or range minimum. Smaller configured steps are allowed. Percentage-based lifts, timed sets, AMRAP, segmented sets, assistance, bands and bodyweight remain manual. Changes are previewed and only apply to untouched, unfinished sets. Existing active sessions from older releases are preserved without backfilling or migration. Resuming any workout does not regenerate its values.

Firestore rule tests require Java 21:

```sh
npx firebase-tools emulators:exec --only firestore --project demo-form-workout --config firebase.test.json "node tests/rules-check.mjs"
```

They verify owner access and deny unauthenticated users, other accounts, unverified email addresses, and cross-user writes.

## In-app updates

The app checks its service worker on launch, when returning to the foreground or reconnecting, and every five minutes while visible. An inline banner offers Refresh and Later; Settings also contains Check for updates and an installed build timestamp. Worker registration bypasses the HTTP cache. The hosting entry page and worker use revalidation headers.

Updates wait for a user click. Refresh is blocked while Firebase is saving or unavailable, while an editor is open, and during a rest timer. Activation in another tab does not force this tab to reload. App updates never unregister the worker, clear browser storage, or modify workout records.

Older installed versions that lack the update prompt need to download the worker while online, then close all Form windows and reopen so the waiting worker can activate. Reinstalling or clearing website data is not needed.

## Deployment

```sh
npm run build
npx firebase-tools deploy --project form-workout-akn6
```

The Firebase web configuration identifies the project; it is not an administrator credential. Firestore rules enforce data access. Keep service-account keys, CLI tokens, and environment secrets out of the repository.

## Credits

Training prescriptions follow Jeff Nippard's Upper/Lower program. The unspecified Upper and Lower weak-point slots default to dumbbell lateral raises and reverse crunches, respectively, and can be changed in the app. Original spreadsheet weights and completion flags are not included.

Exercise photos and reference instructions come from [Free Exercise DB](https://github.com/yuhonas/free-exercise-db), distributed by that project under the Unlicense. All 77 exercise references have a human demonstration. Every exercise in program weeks 1-3 plays as a local looping clip with no YouTube player. Program notes specify tempo, assistance, grip and partial-rep variations; combination movements have separate selectable videos.

Thirty-one variations use 20 base-movement clips by Goulart via [wger](https://wger.de), licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Nine more variations use seven exercise videos by [Your Move](https://ymove.app/free-exercise-videos) under its free commercial app-use licence, which requires that credit and prohibits redistributing them as a standalone product or library. Nine movements with no licensed clip use a short loop that cross-fades the two Free Exercise DB reference photos (start and end position). These local clips are resized, converted to H.264 and muted, with pause, restart and half-speed controls. A base-movement clip can differ from the program variation in grip, equipment or bench; the program notes describe the variation. The wger adaptations remain CC BY-SA 4.0. Source URLs, attribution and adaptation details are in [media credits](public/motion/credits.txt).

The remaining 28 references, all first used in weeks 4-9, use original creators’ embedded YouTube players, loaded only after tapping Watch form video. These videos are not downloaded or redistributed. Embedded players have their own playback controls and an Open video link. Videos require an internet connection. Local playback pauses offscreen, in the background and behind the guide dialog; embedded players are removed and require another tap when returning. Reduced-motion preferences start local demonstrations paused.

Third-party program content and assets retain their respective rights and license terms.
