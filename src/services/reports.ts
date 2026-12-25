// The morning report, corrections, history, ads and the seasons album.
import { isOn, rules } from '../../config/rules';
import { finishedFocus, finishedNights, getNight, phoneUse, saveNight } from '../data/repos/sessions';
import type { NightRow } from '../data/repos/sessions';
import { getLastAdDate, getStarsTotal, getStreaks, setLastAdDate } from '../data/repos/state';
import { getSettings, saveSettings } from '../data/repos/settings';
import { lowestPart, mayAskForRating, mayShowAd, scoreBand } from '../domain/report';
import { durationPoints, pickupsUsedForScoring } from '../domain/score';
import { computeFocusStreak } from '../domain/streaks';
import { addDays } from '../domain/timeBridge';
import { context, iso, ms, today } from './context';
import { runAction } from './engine';
import { partMax, scoreRules } from './ruleSets';
import { album, sceneFor } from './scenes';
import type { AlbumMonth, HistoryDay, HistoryView, ReportView } from './types';

export async function getReport(id: string): Promise<ReportView | null> {
  const { db } = await context();
  const night = await getNight(db, id);
  if (!night?.endAt) return null;
  const nights = (await finishedNights(db)).filter((n) => n.kind === 'night');
  const settings = await getSettings(db);
  const parts = night.parts;
  return {
    night,
    use: await phoneUse(db, id),
    wakeAt: night.plan.wakeAt ?? ms(night.endAt),
    nightStreak: (await getStreaks(db)).night.current,
    isLatest: nights[nights.length - 1]?.id === id,
    scene: await sceneFor(db, (night.sleepDay ?? today()).slice(0, 7)),
    band: night.score === null ? null : scoreBand(night.score),
    lowest: parts ? lowestPart(parts, partMax) : null,
    scoringPickups: pickupsUsedForScoring(night.pickups, night.answer),
    sleepGoalMin: night.plan.sleepGoalMin ?? settings.sleep_goal_min,
    partMax,
  };
}

/** FR-SL-06, I-3: a correction changes the duration part and the score, never the star. */
export function correctTimes(id: string, onsetAt: number, wakeAt: number): Promise<boolean> {
  return runAction(async ({ db }) => {
    const night = await getNight(db, id);
    if (!night?.parts || !night.endAt || wakeAt <= onsetAt) return false;
    const use = await phoneUse(db, id);
    const usedMs = use.reduce((sum, u) => sum + Math.max(0, Math.min(ms(u.end), wakeAt) - Math.max(ms(u.start), onsetAt)), 0);
    const estSleepMin = Math.max(0, Math.round((wakeAt - onsetAt - usedMs) / 60_000));
    const goal = night.plan.sleepGoalMin ?? (await getSettings(db)).sleep_goal_min;
    const duration = durationPoints(estSleepMin, goal, scoreRules);
    const sum = duration + night.parts.regularity + night.parts.phoneFree;
    const withoutAlarmMax = partMax.duration + partMax.regularity + partMax.phoneFree;
    const next: NightRow = {
      ...night,
      onsetAt: iso(onsetAt),
      estSleepMin,
      parts: { ...night.parts, duration },
      score: night.parts.noAlarmInvolved ? Math.round((sum * 100) / withoutAlarmMax) : sum + night.parts.wakeUp,
      manualEdit: true,
      plan: { ...night.plan, wakeAt },
    };
    await saveNight(db, next);
    return true;
  });
}

/** S-50: the last 7 days, newest first. */
export async function getHistory(): Promise<HistoryView> {
  const { db } = await context();
  const last = today();
  const first = addDays(last, -6);
  const focus = await finishedFocus(db, first);
  const nights = await finishedNights(db, first);
  const days: HistoryDay[] = [];
  for (let day = last; day >= first; day = addDays(day, -1)) {
    const dayFocus = focus.filter((f) => f.endAt?.startsWith(day));
    const dayNights = nights.filter((n) => n.sleepDay === day);
    if (dayFocus.length === 0 && dayNights.length === 0) continue;
    const blooms = dayFocus.filter((f) => f.result === 'bloom');
    days.push({
      day,
      focusMin: blooms.reduce((sum, f) => sum + f.plannedMin, 0),
      flowers: blooms.length,
      buds: dayFocus.length - blooms.length,
      nights: dayNights.map((n) => ({
        id: n.id,
        kind: n.kind,
        minutes: n.kind === 'nap' ? Math.round((ms(n.endAt as string) - ms(n.startAt)) / 60_000) : (n.estSleepMin ?? 0),
        score: n.score,
        star: n.star,
      })),
    });
  }
  const streaks = await getStreaks(db);
  const blooms = (await finishedFocus(db)).filter((f) => f.result === 'bloom');
  return {
    days,
    nightStreak: { current: streaks.night.current, best: streaks.night.best },
    focusStreak: computeFocusStreak({ bloomDays: blooms.map((f) => (f.endAt ?? '').slice(0, 10)), today: last, bestSoFar: streaks.focusBest }),
  };
}

export const getAlbum = async (): Promise<AlbumMonth[]> => album((await context()).db);

/** FR-AD-02, 04, 05, 07: may this report show today's one ad? */
export async function adAllowed(reportId: string): Promise<boolean> {
  const { db, ports } = await context();
  const report = await getReport(reportId);
  if (!report || report.night.kind === 'nap') return false;
  const settings = await getSettings(db);
  return mayShowAd({
    today: today(),
    installDate: settings.install_date,
    lastAdDate: await getLastAdDate(db),
    unlocked: ports.device.isUnlocked(),
    isLatestNightReport: report.isLatest,
    adFreeStart: isOn('SW-17'),
    adFreeDaysAfterInstall: rules.other.adFreeInstallDayOffset,
  });
}

export const adWasShown = async (): Promise<void> => setLastAdDate((await context()).db, today());

/** FR-SU-03: the store's own rating prompt, once, the morning after the 7th star. */
export async function maybeAskForRating(reportId: string): Promise<void> {
  if (!isOn('SW-18')) return;
  const { db, ports } = await context();
  const settings = await getSettings(db);
  const night = await getNight(db, reportId);
  if (!mayAskForRating(await getStarsTotal(db), settings.rating_asked, night?.star ?? 'none')) return;
  await saveSettings({ rating_asked: true }, db);
  await ports.device.askForRating();
}
