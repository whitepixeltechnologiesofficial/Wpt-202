# WPT 202 - A

Put your phone down: focus by day grows flowers, phone-free nights collect stars, and a mission alarm
gets you up. Everything stays on the phone. There is no server, no account and no Supabase.

## Start

- Node.js 24 (`.nvmrc`), then `npm ci`
- `npm run build:preview` makes the playable web preview in `dist-preview/`
- `npm run ios` builds on an iPhone (Mac with Xcode 26, iOS 26 or newer)
- `npm run android` builds on an Android phone (Android Studio, Android 10 or newer)

Expo Go cannot run this app, because it has its own phone code (`modules/`).
On Windows, `npm ci` builds `better-sqlite3`: install Visual Studio Build Tools with **Desktop development with C++** first.

## Where things are

| Folder | What |
| --- | --- |
| `config/rules.ts` | Every number and on/off switch from the PRD |
| `config/app.ts` | App name, app IDs, support email |
| `src/text/en.ts` | Every word the user sees |
| `src/domain` | The rules: focus, night, score, streaks, alarms, missions |
| `src/data` | The database on the phone |
| `src/services` | Joins rules, data and phone |
| `src/app`, `src/ui` | Screens and the garden drawing |
| `modules` | Android (Kotlin) and iPhone (Swift) code |
| `site` | Landing page, privacy policy, terms |

## Not connected yet

- **Ads:** the rules are built and tested, the ad slot stays hidden until there is an AdMob account.
- **Crash reports:** need a Sentry account.
- **To tune on real phones:** `shakeStrengthThreshold` and the low-volume limits in `config/rules.ts`.

## Checks

Run these commands locally:

- `npm run typecheck` checks TypeScript without emitting files.
- `npm run lint` runs ESLint and fails on warnings or errors.
- `npm test` runs the Jest test suite.
- `npm run test:garden`, `npm run test:text` and `npm run check:text` check the drawing and the words.

Native changes: run **Android Debug Build** and **iPhone Build Check** on your branch before merging.

The **PR CI** workflow runs for pull requests targeting `main` when they are opened, synchronized, reopened, or marked ready for review. Typecheck, lint, and tests must all pass before merging. Merge queue (`merge_group`) is not used because it is unavailable for private repositories on the GitHub Free plan.

The **Android Debug Build** workflow runs on pushes to `main` and can also be started manually. It uses Java 17, runs Expo prebuild, and builds the debug APK with Gradle using the development application ID `in.whitepixeltechnologies.wpt202a.dev`.

ESLint enforces these layer boundaries:

- `src/domain/**` must not import React, React Native, Expo packages, `src/data/**`, `src/native/**`, or `src/services/**`.
- `src/data/**` must not import `src/ui/**`, `src/app/**`, `src/state/**`, or `src/native/**`.
- `src/native/**` must not import `src/ui/**`, `src/app/**`, `src/state/**`, or `src/data/**`.
- `src/services/**` must not import `src/ui/**`, `src/app/**`, or `src/state/**`.
- `src/state/**`, `src/ui/**`, and `src/app/**` must not import `src/data/**` or `src/native/**`.
- Production code must not import from `**/dev/**`.

Use the [pull request template](.github/pull_request_template.md) for the Planka card, PRD and Tech Architecture references, change summary, and required reviews.

The **Direct Push Alarm** workflow checks pushes to `main` for an associated merged pull request. If none is found, it creates a high-priority issue titled `Direct push to main` with the pusher, commit link, and message, then fails the workflow. Branch protection is unavailable for private repositories on the GitHub Free plan, so this alarm detects direct pushes after they happen; it cannot block them.

Team rules:

- Never merge a pull request with a red check.
- Never push straight to `main`.
