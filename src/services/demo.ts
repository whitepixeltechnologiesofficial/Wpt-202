// Web preview only: moves the preview's clock and fills it with sample data. Not in the phone app.
import { listAlarms } from '../data/repos/alarms';
import { saveSettings } from '../data/repos/settings';
import { deleteFocus, saveFocus, saveNight } from '../data/repos/sessions';
import type { SessionPlan } from '../data/repos/sessions';
import { saveMilestones, saveStreaks, setBlockList, setFlag } from '../data/repos/state';
import { generateFlower } from '../domain/flowers';
import { milestonesReached } from '../domain/milestones';
import { addDays } from '../domain/timeBridge';
import { clock } from './clock';
import { context, iso, ms, timeToMinutes, today } from './context';
import { refresh, runAction } from './engine';
import { milestoneRules } from './ruleSets';
import { store } from './store';

const MIN = 60_000;

async function jumpTo(at: number): Promise<void> {
  clock.setOffset(clock.offset() + Math.max(0, at - clock.now()));
  await refresh();
}

export const skip = (minutes: number): Promise<void> => jumpTo(clock.now() + minutes * MIN);

export async function skipToBedtime(): Promise<void> {
  const s = store.get();
  if (!s) return;
  const at = new Date(clock.now());
  at.setHours(0, timeToMinutes(s.settings.bedtime), 0, 0);
  const target = at.getTime() <= clock.now() ? at.getTime() + 24 * 60 * MIN : at.getTime();
  // Alarms in the skipped time are not rung afterwards.
  await setFlag((await context()).db, 'alarmsCheckedAt', String(target));
  await jumpTo(target);
}

export async function skipToAlarm(): Promise<void> {
  const at = store.get()?.home.nextAlarmAt;
  if (at) await jumpTo(at + 1000);
}

export async function finishFocusNow(): Promise<void> {
  const focus = store.get()?.focus;
  if (focus) await jumpTo(clock.now() + focus.remainingMs + 500);
}

/** Six weeks of believable days, so every screen has something to show. */
export const fillSample = (): Promise<void> =>
  runAction(async ({ db }) => {
    let seed = 20261226;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const plan: SessionPlan = { platform: 'android', monitored: false, lockDetection: true, mono: null, boot: '', sleepGoalMin: 480 };
    const last = today();
    let stars = 0;
    let streak = 0;
    let best = 0;
    await saveSettings({ onboarding_done: true, install_date: addDays(last, -43) }, db);
    for (let back = 42; back >= 1; back -= 1) {
      const day = addDays(last, -back);
      const sessions = Math.floor(random() * 3.2);
      for (let i = 0; i < sessions; i += 1) {
        const plannedMin = [25, 45, 60, 25][Math.floor(random() * 4)] ?? 25;
        const start = Date.parse(`${day}T09:00:00`) + (i * 150 + random() * 60) * MIN;
        const flower = 1 + Math.floor(random() * 2e9);
        const spec = generateFlower(flower, plannedMin);
        const bloom = random() > 0.14;
        await deleteFocus(db, `sample-${day}-${i}`);
        await saveFocus(db, {
          id: `sample-${day}-${i}`, startAt: iso(start), plannedMin, endAt: iso(start + (bloom ? plannedMin : 8) * MIN), result: bloom ? 'bloom' : 'bud',
          events: [], unknown: [], passUsed: false, answer: null, label: null, seed: flower, sizeClass: spec.sizeClass, rare: spec.rare, plan,
        });
      }
      const wake = addDays(day, 1);
      const pickups = random() > 0.16 ? 0 : 1;
      const start = Date.parse(`${day}T22:40:00`) + random() * 55 * MIN;
      const end = Date.parse(`${wake}T07:00:00`) + 2 * MIN;
      const asleep = Math.round((end - start) / MIN) - 15 - pickups * 9;
      const parts = { duration: Math.round(50 * Math.min(1, asleep / 480)), regularity: 20, phoneFree: pickups ? 10 : 20, wakeUp: 10, noAlarmInvolved: false };
      if (pickups === 0) {
        stars += 1;
        streak += 1;
        best = Math.max(best, streak);
      }
      await saveNight(db, {
        id: `sample-night-${day}`, kind: 'night', lateStart: false, startAt: iso(start), endAt: iso(end), endReason: 'alarm', wakeResult: 'mission', snoozeCount: 0,
        missionDoneAt: iso(end), sleepDay: wake, pickups, passUsed: false, unknown: [], questionNeeded: false, answer: null, onsetAt: iso(start + 15 * MIN), estSleepMin: asleep,
        parts, score: parts.duration + 20 + parts.phoneFree + 10, star: pickups ? 'faint' : 'star', countedForStar: true, manualEdit: false, events: [], plan: { ...plan, wakeAt: end },
      });
    }
    await saveStreaks(db, { night: { current: streak, best, restSleepDaysUsed: [], lastEvaluatedDay: last }, focusBest: 9, focusCurrent: 0 });
    await saveMilestones(db, stars, milestonesReached(stars, milestoneRules));
    await setBlockList(db, 'focus', ['preview.social', 'preview.video', 'preview.clips', 'preview.games']);
    if ((await listAlarms(db)).length === 0) return;
    // The sample's last night is this morning; keep the preview clock after it.
    const after = ms(`${last}T07:05:00`);
    if (clock.now() < after) {
      // Alarms in the skipped time are not rung afterwards.
      await setFlag(db, 'alarmsCheckedAt', String(after));
      clock.setOffset(clock.offset() + after - clock.now());
    }
  });
