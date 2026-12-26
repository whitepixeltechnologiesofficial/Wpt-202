# Phone code

Everything here is WPT's own native code. The rule for all of it: **the phone code writes down facts,
the app's rules (`src/domain`) decide what they mean.** All of it is called from one file,
`src/native/platform.ts`. `tests/native/contract.test.ts` checks that both sides match.

| Module | Phone | Job |
| --- | --- | --- |
| `alarm-engine` | Android | Exact alarms, ringing over the lock screen (S-30), snooze, rising volume, restart recovery |
| `session-monitor` | Android | Runs only during a focus, night or nap: screen, unlock, open app, calls, resting screen (S-14), N-01, N-02, N-06 |
| `app-list` | Android | Installed apps for the block and allow lists |
| `alarmkit-bridge` | iPhone (iOS 26+) | Alarms through Apple's AlarmKit, records when Stop was pressed |
| `lifecycle-state` | iPhone | Steady clock, call state, data folder that is left out of backups |

**How to test it:** only on real phones, with a development build (`npm run android` or `npm run ios`).
Expo Go does not include this code.
