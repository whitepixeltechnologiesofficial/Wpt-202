/**
 * The engine: keeps focus sessions, nights, alarms and reports right, whatever happened while the
 * app was closed. Every public function runs through `serial`, then publishes a new snapshot.
 */
import { AppState } from 'react-native';
import { TIME_RULES, isOn, rules, switches } from '../../config/rules';
import { listAlarms } from '../data/repos/alarms';
import type { Alarm } from '../data/repos/alarms';
import { getSettings, saveSettings } from '../data/repos/settings';
import type { AppSettings } from '../data/repos/settings';
import {
  activeFocus, activeNight, deleteFocus, deleteNight, finishedFocus, finishedNights, getFocus, getNight,
  saveFocus, saveNight, savePhoneUse,
} from '../data/repos/sessions';
import type { FocusRow, NightRow, PhoneUse, SessionPlan } from '../data/repos/sessions';
import {
  getBlockLists, getFlags, getStarsTotal, getStreaks, openRings, recentRings, saveMilestones, saveStreaks,
  setFlag,
} from '../data/repos/state';
import type { RingRow } from '../data/repos/state';
import { generateFlower } from '../domain/flowers';
import { needsBrandGuide } from '../domain/brandGuide';
import { evaluateFocus } from '../domain/focusSession';
import type { FocusOutcome } from '../domain/focusSession';
import { countLifetimeStars, milestonesReached, newlyReachedMilestones } from '../domain/milestones';
import { evaluateNight, findEndingRing, nightStartChoice } from '../domain/nightSession';
import type { NightOutcome, RingFact } from '../domain/nightSession';
import { resolveWakeResultAfterStop, scoreNight, usualBedtimeMin } from '../domain/score';
import type { SessionEvent, SessionEventType } from '../domain/session';
import { computeWakePoint, estimateSleep, nightLengthMin, resolveWakeTime } from '../domain/sleep';
import { decideStar, sleepDayAlreadyDecided } from '../domain/stars';
import { catchUpNightStreak, computeFocusStreak, evaluateSleepDay } from '../domain/streaks';
import { addDays, sleepDayOf } from '../domain/timeBridge';
import type { WakeResult, StarResult, MorningAnswer } from '../domain/calcTypes';
import { t } from '../text';
import * as alarmService from './alarms';
import { clock, offsetMinutesAt } from './clock';
import { context, dayOf, iso, ms, newId, newSeed, timeToMinutes, today } from './context';
import type { Context } from './context';
import { focusRules, milestoneRules, nightRules, scoreRules, sleepRules, starRules, streakRules } from './ruleSets';
import { sceneFor } from './scenes';
import { serial, store } from './store';
import type { ConstellationName, FocusView, NightView, Snapshot } from './types';

const HOUR = 3_600_000;
const CONSTELLATION: Record<number, ConstellationName> = { 7: 'sprout', 30: 'lantern', 100: 'great' };

/** What is running right now, kept in memory so the once-a-second tick needs no database. */
interface Live {
  focus: FocusRow | null;
  night: NightRow | null;
  rings: RingRow[];
  nightRings: RingFact[];
  alarms: Alarm[];
  settings: AppSettings;
}
let live: Live | null = null;
let notice: Snapshot['notice'] = null;
let started = false;
let missedRingSoundFor: number | null = null;

const lockDetection = (platform: 'android' | 'iphone'): boolean => platform === 'android' || isOn('SW-01');

// ---------------------------------------------------------------------------
// Session time
// ---------------------------------------------------------------------------

/** Focus uses a steady clock, so changing the phone's time or time zone never moves it (PRD 9.3). */
function sessionNow(ctx: Context, startAt: number, plan: SessionPlan): number {
  const steady = ctx.ports.session.steadyClock();
  if (plan.mono === null || steady.mono === null || steady.boot !== plan.boot || steady.mono < plan.mono) {
    return clock.now();
  }
  return startAt + (steady.mono - plan.mono);
}

function newPlan(ctx: Context): SessionPlan {
  const steady = ctx.ports.session.steadyClock();
  return {
    platform: ctx.ports.session.platform,
    monitored: ctx.ports.session.monitored,
    lockDetection: lockDetection(ctx.ports.session.platform),
    mono: steady.mono,
    boot: steady.boot,
  };
}

function focusOutcome(ctx: Context, row: FocusRow, answer: MorningAnswer | null = row.answer): FocusOutcome {
  const startAt = ms(row.startAt);
  return evaluateFocus({
    platform: row.plan.platform,
    monitored: row.plan.monitored,
    startAt,
    plannedMin: row.plannedMin,
    events: row.events,
    now: sessionNow(ctx, startAt, row.plan),
    answer,
    gaveUpAt: row.plan.gaveUpAt ?? null,
    rules: focusRules,
  });
}

function nightOutcome(row: NightRow, rings: RingFact[], alarms: Alarm[]): NightOutcome {
  const startAt = ms(row.startAt);
  const now = clock.now();
  return evaluateNight({
    kind: row.kind,
    platform: row.plan.platform,
    lockDetection: row.plan.lockDetection,
    monitored: row.plan.monitored,
    startAt,
    now,
    events: row.events,
    rings,
    hasEndingAlarm: alarmService.hasEndingAlarm(alarms, startAt, row.kind, now),
    wakePoint: row.kind === 'night' ? (row.plan.wakePoint ?? null) : null,
    awakeAt: row.plan.awakeAt ?? null,
    rules: nightRules,
  });
}

/** Rings that happened since the night began. */
async function ringsSince(ctx: Context, startAt: number): Promise<RingFact[]> {
  return (await recentRings(ctx.db))
    .filter((ring) => ms(ring.at) >= startAt)
    .map((ring) => ({
      at: ms(ring.at),
      doneAt: ring.doneAt ? ms(ring.doneAt) : null,
      stoppedAt: ring.stoppedAt && (ring.state === 'owed' || ring.state === 'done' || ring.state === 'stopped') ? ms(ring.stoppedAt) : null,
      snoozes: ring.snoozes,
    }));
}

// ---------------------------------------------------------------------------
// Bringing everything up to date (Tech Architecture 10.1)
// ---------------------------------------------------------------------------

async function pullEvents(ctx: Context, row: FocusRow | NightRow): Promise<boolean> {
  const native = await ctx.ports.session.events(row.id);
  if (native.length === 0) return false;
  const known = new Set(row.events.map((e) => `${e.type}|${e.at}|${e.cls ?? ''}`));
  const added = native.filter((e) => !known.has(`${e.type}|${e.at}|${e.cls ?? ''}`));
  if (added.length === 0) return false;
  row.events.push(...added);
  return true;
}

async function reconcile(): Promise<void> {
  const ctx = await context();
  const { db, ports } = ctx;
  alarmService.setAlarmPlatform(ports.session.platform);
  let settings = await getSettings(db);
  if (settings.install_date === null) settings = await saveSettings({ install_date: today() }, db);

  // Focus
  let focus = await activeFocus(db);
  if (focus) {
    if (await pullEvents(ctx, focus)) await saveFocus(db, focus);
    const outcome = focusOutcome(ctx, focus);
    if (outcome.status === 'completed' || outcome.status === 'interrupted') {
      await finishFocus(ctx, focus, outcome);
      focus = null;
    }
  }

  // Alarms, then the night they may have ended
  let night = await activeNight(db);
  const nightStart = night ? ms(night.startAt) : null;
  const kind = night?.kind ?? 'night';
  await alarmService.importRings(ctx, (at) => {
    if (nightStart === null) return false;
    const ring = { at, doneAt: null, stoppedAt: null, snoozes: 0 };
    return findEndingRing(kind, nightStart, [ring], rules.night.endingAlarmMinimumAfterStartHours) !== null;
  });
  const alarms = await alarmService.pushAlarms(ctx);
  let rings = await openRings(db);
  let nightRings: RingFact[] = [];

  if (night) {
    if (await pullEvents(ctx, night)) await saveNight(db, night);
    nightRings = await ringsSince(ctx, ms(night.startAt));
    const outcome = nightOutcome(night, nightRings, alarms);
    const missionOwed = rings.some((ring) => ring.state === 'owed');
    const mustAsk = outcome.questionNeeded && night.answer === null;
    if (outcome.ended && !missionOwed && !mustAsk) {
      await finishNight(ctx, night, outcome, settings);
      if (outcome.endReason === 'auto' && rings.length > 0) await alarmService.finishRings(ctx, false);
      night = null;
      nightRings = [];
      rings = await openRings(db);
    } else if (outcome.ended) {
      await ports.session.stop();
    }
  } else {
    await catchUpStreaks(ctx);
  }

  live = { focus, night, rings, nightRings, alarms, settings };
  if (focus || night) await ports.session.ensureRunning();
  await scheduleReminders(ctx, settings, night);
  await publish(ctx);
}

async function finishFocus(ctx: Context, row: FocusRow, outcome: FocusOutcome): Promise<void> {
  const { db, ports } = ctx;
  const bloom = outcome.status === 'completed';
  const endAt = outcome.endAt ?? clock.now();
  await ports.session.stop();
  await ports.session.setDimmed(false);
  await ports.notify.cancel('n02');
  const finished: FocusRow = {
    ...row,
    endAt: iso(endAt),
    result: bloom ? 'bloom' : 'bud',
    passUsed: outcome.passUsed,
    unknown: outcome.unknown,
  };
  await db.transaction(async (tx) => {
    await saveFocus(tx, finished);
    await setFlag(tx, 'focusResult', row.id);
  });
  if (bloom && AppState.currentState === 'active') {
    ports.device.haptic('success');
    // FR-FO-06: a gentle sound; the phone's silent switch still wins.
    if ((await getSettings(db)).session_sound_on) await ports.alarm.previewSound('soft-chimes');
  }
  await saveFocusStreak(ctx);
}

async function saveFocusStreak({ db }: Context): Promise<void> {
  const streaks = await getStreaks(db);
  const blooms = (await finishedFocus(db)).filter((f) => f.result === 'bloom' && f.endAt);
  const focus = computeFocusStreak({
    bloomDays: blooms.map((f) => (f.endAt as string).slice(0, 10)),
    today: today(),
    bestSoFar: streaks.focusBest,
  });
  await saveStreaks(db, { night: streaks.night, focusBest: focus.best, focusCurrent: focus.current });
}

/** Days without a night use a rest night or reset the streak, as if the app had been open (11.4). */
async function catchUpStreaks(ctx: Context): Promise<void> {
  const { db } = ctx;
  const streaks = await getStreaks(db);
  const through = addDays(today(), -1);
  if (streaks.night.lastEvaluatedDay !== null && streaks.night.lastEvaluatedDay < through) {
    const night = catchUpNightStreak(streaks.night, {
      throughDay: through,
      outcomesByDay: await outcomesByDay(ctx, streaks.night.lastEvaluatedDay),
      rules: streakRules,
    });
    await saveStreaks(db, { night, focusBest: streaks.focusBest, focusCurrent: 0 });
  }
  await saveFocusStreak(ctx);
}

async function outcomesByDay({ db }: Context, fromDay: string): Promise<Record<string, StarResult>> {
  const result: Record<string, StarResult> = {};
  for (const night of await finishedNights(db, fromDay)) {
    if (night.countedForStar && night.sleepDay && night.star) result[night.sleepDay] = night.star;
  }
  return result;
}

function wakeResultOf(outcome: NightOutcome): WakeResult {
  const ring = outcome.endingRing;
  if (outcome.endReason === 'alarm' && ring) return ring.snoozes > 0 ? 'mission_snoozed' : 'mission';
  if (outcome.endReason === 'alarm_stop_no_mission' && ring?.stoppedAt != null) {
    return resolveWakeResultAfterStop({
      stopAt: iso(ring.stoppedAt),
      missionDoneAt: ring.doneAt === null ? null : iso(ring.doneAt),
      snoozesUsed: ring.snoozes,
      windowMin: scoreRules.missionAfterStopWindowMin,
    });
  }
  return 'none';
}

/** PRD 11: onset, estimated sleep, score, star, streak and milestones, written in one go. */
async function finishNight(ctx: Context, row: NightRow, outcome: NightOutcome, settings: AppSettings): Promise<void> {
  const { db, ports } = ctx;
  const endAt = outcome.endAt ?? clock.now();
  const endIso = iso(endAt);
  const sleepDay = sleepDayOf(endIso);
  await ports.session.stop();
  await ports.session.setDimmed(false);

  const base: NightRow = {
    ...row,
    endAt: endIso,
    endReason: outcome.endReason,
    sleepDay,
    passUsed: outcome.passUsed,
    pickups: outcome.pickups.length,
    unknown: outcome.unknown,
    questionNeeded: outcome.questionNeeded,
    snoozeCount: outcome.endingRing?.snoozes ?? 0,
    missionDoneAt: outcome.endingRing?.doneAt ? iso(outcome.endingRing.doneAt) : null,
  };
  const use: PhoneUse[] = outcome.use.map((span) => ({
    start: iso(span.from),
    end: iso(span.to),
    kind: row.plan.platform === 'android' ? 'use' : 'away',
    pickup: outcome.pickups.some((p) => p.from <= span.to && p.to >= span.from),
  }));

  if (row.kind === 'nap') {
    await db.transaction(async (tx) => {
      await saveNight(tx, { ...base, star: 'none', wakeResult: 'none' });
      await savePhoneUse(tx, row.id, use);
      await setFlag(tx, 'report', row.id);
    });
    return;
  }

  const wakeMs = resolveWakeTime({
    platform: row.plan.platform,
    endReason: outcome.endReason ?? 'auto',
    endAt: endIso,
    wakePoint: row.plan.wakePoint ? iso(row.plan.wakePoint) : undefined,
    iphoneWakeCapMin: sleepRules.iphoneWakeCapMin,
  });
  const estimate = estimateSleep({
    nightStart: row.startAt,
    wakeTime: iso(wakeMs),
    usePeriods: use.map((u) => ({ start: u.start, end: u.end })),
    allowanceMin: row.plan.allowanceMin ?? settings.allowance_min,
    iphoneSw01Off: row.plan.platform === 'iphone' && !row.plan.lockDetection,
    rules: sleepRules,
  });
  const earlier = await finishedNights(db);
  const wakeResult = wakeResultOf(outcome);
  const scored = scoreNight({
    estSleepMin: estimate.estSleepMin,
    sleepGoalMin: row.plan.sleepGoalMin ?? settings.sleep_goal_min,
    nightStart: row.startAt,
    usualBedtimeMin: usualBedtimeMin({
      settingsBedtimeMin: row.plan.bedtimeMin ?? timeToMinutes(settings.bedtime),
      bedtimeChangedAt: settings.bedtime_changed_at,
      previousNights: earlier.map((n) => ({ start: n.startAt, kind: n.kind, lateStart: n.lateStart })),
      rules: scoreRules,
    }),
    detectedPickups: outcome.pickups.length,
    morningAnswer: row.answer,
    endReason: outcome.endReason ?? 'auto',
    wakeResult,
    rules: scoreRules,
  });
  const sameDay = earlier
    .filter((n) => n.sleepDay === sleepDay)
    .map((n) => ({ kind: n.kind, star: n.star ?? ('none' as const), countedForStar: n.countedForStar }));
  const decision = decideStar({
    kind: 'night',
    nightLengthMin: nightLengthMin(row.startAt, endIso),
    pickupsUsed: scored.pickupsUsed,
    sleepDayAlreadyDecided: sleepDayAlreadyDecided(sameDay),
    rules: starRules,
  });

  const streaks = await getStreaks(db);
  let nightStreak = streaks.night;
  if (nightStreak.lastEvaluatedDay !== null) {
    nightStreak = catchUpNightStreak(nightStreak, {
      throughDay: addDays(sleepDay, -1),
      outcomesByDay: await outcomesByDay(ctx, nightStreak.lastEvaluatedDay),
      rules: streakRules,
    });
  }
  // A night under 3 hours leaves the day open: a longer night can still decide it.
  if (decision.countedForStar) nightStreak = evaluateSleepDay(nightStreak, sleepDay, decision.star, streakRules);

  const starsBefore = await getStarsTotal(db);
  const starsAfter = countLifetimeStars([
    ...earlier.filter((n) => n.countedForStar).map((n) => n.star ?? ('none' as const)),
    decision.countedForStar ? decision.star : 'none',
  ]);
  const fresh = newlyReachedMilestones(starsBefore, starsAfter, milestoneRules);

  const finished: NightRow = {
    ...base,
    wakeResult,
    onsetAt: iso(estimate.onsetMs),
    estSleepMin: estimate.estSleepMin,
    parts: {
      duration: scored.duration,
      regularity: scored.regularity,
      phoneFree: scored.phoneFree,
      wakeUp: scored.wakeUp,
      noAlarmInvolved: scored.noAlarmInvolved,
    },
    score: scored.score,
    star: decision.star,
    countedForStar: decision.countedForStar,
    plan: { ...row.plan, wakeAt: estimate.wakeMs, sleepGoalMin: row.plan.sleepGoalMin ?? settings.sleep_goal_min },
  };
  const focusStreak = computeFocusStreak({ bloomDays: [], today: today(), bestSoFar: streaks.focusBest });
  await db.transaction(async (tx) => {
    await saveNight(tx, finished);
    await savePhoneUse(tx, row.id, use);
    await saveStreaks(tx, { night: nightStreak, focusBest: focusStreak.best, focusCurrent: 0 });
    await saveMilestones(tx, starsAfter, milestonesReached(starsAfter, milestoneRules));
    await setFlag(tx, 'report', row.id);
    const newest = fresh[fresh.length - 1];
    if (newest !== undefined && isOn('SW-09')) await setFlag(tx, 'celebrate', CONSTELLATION[newest] ?? null);
  });
  await saveFocusStreak(ctx);
}

// ---------------------------------------------------------------------------
// Bedtime reminder (N-03)
// ---------------------------------------------------------------------------

let reminderKey = '';

async function scheduleReminders(ctx: Context, settings: AppSettings, night: NightRow | null): Promise<void> {
  const on = settings.reminder_on && settings.onboarding_done && isOn('SW-14');
  const key = [on, settings.bedtime, settings.reminder_offset_min, night?.id ?? '', today()].join('|');
  if (key === reminderKey) return;
  reminderKey = key;
  const now = clock.now();
  const minutes = timeToMinutes(settings.bedtime) - settings.reminder_offset_min;
  for (let day = 0; day < rules.other.reminderDaysAhead; day += 1) {
    const id = `n03-${day}`;
    await ctx.ports.notify.cancel(id);
    if (!on) continue;
    const base = new Date(now);
    const at = new Date(base.getFullYear(), base.getMonth(), base.getDate() + day, 0, minutes).getTime();
    // Never during a running night (FR-NO-03).
    const duringNight = night !== null && at < ms(night.startAt) + rules.night.autoEndHours * HOUR;
    if (at > now && !duringNight) await ctx.ports.notify.show(id, t('notifications.n03'), at, 'reminders');
  }
}

// ---------------------------------------------------------------------------
// The snapshot
// ---------------------------------------------------------------------------

function focusView(ctx: Context, row: FocusRow): FocusView {
  const outcome = focusOutcome(ctx, row);
  return {
    id: row.id,
    plannedMin: row.plannedMin,
    seed: row.seed,
    status: outcome.status,
    progress: Math.min(1, outcome.elapsedMs / (row.plannedMin * 60_000)),
    remainingMs: outcome.remainingMs,
    graceEndsAt: outcome.graceEndsAt,
    passEndsAt: outcome.passEndsAt === null ? null : outcome.passEndsAt + (clock.now() - sessionNow(ctx, ms(row.startAt), row.plan)),
    passUsed: outcome.passUsed,
  };
}

function nightView(row: NightRow, state: Live): NightView {
  const outcome = nightOutcome(row, state.nightRings, state.alarms);
  const startAt = ms(row.startAt);
  const now = clock.now();
  return {
    id: row.id,
    kind: row.kind,
    startAt,
    passUsed: outcome.passUsed,
    passEndsAt: outcome.passEndsAt,
    needsAnswer: outcome.ended && outcome.questionNeeded && row.answer === null,
    tooShortForStar: row.kind === 'night' && now - startAt < starRules.minNightMin * 60_000,
    earlyAlarmDone: row.kind === 'night' && outcome.endingRing === null && state.nightRings.some((r) => r.doneAt !== null || r.stoppedAt !== null),
    noAlarmSoon: row.kind === 'night' && !alarmService.hasEndingAlarm(state.alarms, startAt - 3 * HOUR, 'night', now),
  };
}

const EMPTY_HOME: Snapshot['home'] = {
  focusTodayMin: 0,
  nextAlarmAt: null,
  nightStreak: 0,
  lastNight: null,
  showNoNight: false,
  scene: { flowers: [], stars: [], constellations: [] },
  showBlockingCard: false,
  showPhoneSetupCard: false,
};

async function publish(ctx: Context): Promise<void> {
  if (!live) return;
  const { db, ports } = ctx;
  const { settings, alarms } = live;
  const now = clock.now();
  const flags = await getFlags(db);
  const day = today();

  const todaysFocus = (await finishedFocus(db, day)).filter((f) => f.endAt?.startsWith(day) && f.result === 'bloom');
  const nights = (await finishedNights(db)).filter((n) => n.kind === 'night');
  const latest = nights[nights.length - 1] ?? null;
  const nexts = alarms.flatMap((a) => (a.next_trigger_at ? [ms(a.next_trigger_at)] : []));
  const streaks = await getStreaks(db);
  const lastNightIsToday = latest?.sleepDay === day;
  const blocking = ports.session.blockingStatus();
  const lists = await getBlockLists(db);

  const resultRow = flags.focusResult ? await getFocus(db, flags.focusResult) : null;
  const spec = resultRow ? generateFlower(resultRow.seed, resultRow.plannedMin) : null;
  const report = flags.report ? await getNight(db, flags.report) : null;

  store.set({
    ...liveParts(ctx, live, now),
    alarms,
    settings,
    focusResult: resultRow?.result
      ? {
          id: resultRow.id,
          plannedMin: resultRow.plannedMin,
          seed: resultRow.seed,
          bloom: resultRow.result === 'bloom',
          rare: spec?.rare ?? false,
          sizeClass: resultRow.sizeClass,
        }
      : null,
    pendingReportId: report?.endAt ? report.id : null,
    celebrate: (flags.celebrate as ConstellationName | undefined) ?? null,
    home: {
      ...EMPTY_HOME,
      focusTodayMin: todaysFocus.reduce((sum, f) => sum + f.plannedMin, 0),
      nextAlarmAt: nexts.length > 0 ? Math.min(...nexts) : null,
      nightStreak: streaks.night.current,
      lastNight:
        latest && lastNightIsToday
          ? { id: latest.id, score: latest.score ?? 0, sleepMin: latest.estSleepMin ?? 0, star: latest.star ?? 'none' }
          : null,
      showNoNight: !lastNightIsToday && settings.install_date !== null && settings.install_date < day,
      scene: await sceneFor(db, day.slice(0, 7)),
      showBlockingCard:
        ports.session.blockingSupported &&
        isOn('SW-05') &&
        flags.hideBlockingCard === undefined &&
        (!blocking.usageAccess || !blocking.overlay || lists.focus.length + lists.night.length === 0),
      showPhoneSetupCard:
        ports.session.platform === 'android' && needsBrandGuide(ports.device.brand) && flags.phoneSetupDone === undefined,
    },
  });
}

/** The fast-changing part, worked out from memory every second. */
function liveParts(ctx: Context, state: Live, now: number): Omit<Snapshot, 'alarms' | 'settings' | 'focusResult' | 'pendingReportId' | 'celebrate' | 'home'> {
  const choice = nightStartChoice(now, offsetMinutesAt(now), timeToMinutes(state.settings.bedtime), TIME_RULES);
  return {
    ready: true,
    now,
    platform: ctx.ports.session.platform,
    nightTime: choice !== 'nap_only' || state.night !== null,
    startChoice: choice,
    ring: state.rings[0] ?? null,
    focus: state.focus ? focusView(ctx, state.focus) : null,
    night: state.night ? nightView(state.night, state) : null,
    notice,
  };
}

let tickCount = 0;

/** Once a second while the app is open. Goes to the database only when something has changed. */
export async function tick(): Promise<void> {
  const snapshot = store.get();
  if (!live || !snapshot) return;
  const ctx = await context();
  const now = clock.now();
  tickCount += 1;

  if (ctx.ports.alarm.mode === 'app') {
    const ringing = live.rings.find((r) => r.state === 'ringing') ?? null;
    if (ringing && missedRingSoundFor !== ringing.id + ringing.snoozes * 1e6) {
      missedRingSoundFor = ringing.id + ringing.snoozes * 1e6;
      ctx.ports.alarm.startSound(live.alarms.find((a) => a.id === ringing.alarmId)?.sound ?? rules.alarms.defaultSound);
    }
  }

  const parts = liveParts(ctx, live, now);
  const alarmDue = live.alarms.some((a) => a.next_trigger_at !== null && ms(a.next_trigger_at) <= now);
  const snoozeOver = live.rings.some((r) => r.snoozeUntil !== null && ms(r.snoozeUntil) <= now);
  const focusOver = parts.focus !== null && ['completed', 'interrupted', 'question'].includes(parts.focus.status) && parts.focus.status !== snapshot.focus?.status;
  const nightOver = live.night !== null && !parts.night?.needsAnswer && live.rings.every((r) => r.state !== 'owed') && nightOutcome(live.night, live.nightRings, live.alarms).ended;
  const newDay = dayOf(now) !== dayOf(snapshot.now);
  const nativeCheck = tickCount % 5 === 0 && ctx.ports.session.monitored && (live.focus !== null || live.night !== null);
  const ringCheck = tickCount % 3 === 0 && ctx.ports.alarm.mode !== 'app' && live.night !== null;

  if (alarmDue || snoozeOver || focusOver || nightOver || newDay || nativeCheck || ringCheck) await refresh();
  else store.set({ ...snapshot, ...parts });
}

export const refresh = (): Promise<void> => serial(reconcile);

/** Runs an action, then brings everything up to date and publishes it. */
function act<T>(work: (ctx: Context) => Promise<T>): Promise<T> {
  return serial(async () => {
    const result = await work(await context());
    await reconcile();
    return result;
  });
}

// ---------------------------------------------------------------------------
// Start-up and app state
// ---------------------------------------------------------------------------

export async function init(): Promise<void> {
  await serial(async () => {
    const ctx = await context();
    if (!started) {
      started = true;
      // [iPhone] A session was running, but this is a fresh launch: the app had been closed (FC-8).
      if (ctx.ports.session.platform === 'iphone') {
        const row = (await activeFocus(ctx.db)) ?? (await activeNight(ctx.db));
        if (row) await append(ctx, row, 'cold_start');
      }
    }
    await reconcile();
  });
  await openedByReminder();
}

export function resetForTests(): void {
  live = null;
  notice = null;
  started = false;
  reminderKey = '';
  missedRingSoundFor = null;
  store.set(null);
}

const isFocus = (row: FocusRow | NightRow): row is FocusRow => 'plannedMin' in row;

async function append(ctx: Context, row: FocusRow | NightRow, ...types: SessionEventType[]): Promise<void> {
  const at = isFocus(row) ? sessionNow(ctx, ms(row.startAt), row.plan) : clock.now();
  row.events.push(...types.map((type): SessionEvent => ({ at, type })));
  if (isFocus(row)) await saveFocus(ctx.db, row);
  else await saveNight(ctx.db, row);
}

/** The app left the front, or came back. On Android the native monitor records this instead. */
export function appStateChanged(front: boolean): Promise<void> {
  return serial(async () => {
    const ctx = await context();
    if (!ctx.ports.session.monitored) {
      const row = (await activeFocus(ctx.db)) ?? (await activeNight(ctx.db));
      if (row) {
        const last = [...row.events].reverse().find((e) => e.type === 'leave' || e.type === 'return' || e.type === 'cold_start');
        const away = last?.type === 'leave';
        if (!front && !away) {
          const onCall = ctx.ports.session.isCallActive();
          await append(ctx, row, ...(onCall ? (['call_on', 'leave'] as const) : (['leave'] as const)));
          if (!onCall) await leaveMessage(ctx, row);
        } else if (front && away) {
          await append(ctx, row, 'return', 'call_off');
          if (isFocus(row)) await scheduleBloomMessage(ctx, row);
        }
      }
    }
    if (front) await reconcile();
  }).then(() => (front ? openedByReminder() : undefined));
}

/** N-01 and N-04: once per session, never for naps, never during a pass (FR-FO-08, FR-NO-02). */
async function leaveMessage(ctx: Context, row: FocusRow | NightRow): Promise<void> {
  const { notify } = ctx.ports;
  if (isFocus(row)) {
    await notify.cancel('n02');
    if (focusOutcome(ctx, row).status === 'pass' || row.plan.leaveNotified) return;
    await notify.show('n01', t('notifications.n01'), null, 'sessions');
  } else {
    if (row.kind === 'nap' || !row.plan.lockDetection || row.plan.leaveNotified) return;
    await notify.show('n04', t('notifications.n04'), null, 'sessions');
  }
  row.plan.leaveNotified = true;
  if (isFocus(row)) await saveFocus(ctx.db, row);
  else await saveNight(ctx.db, row);
}

/** [iPhone] N-02 is set ahead of time, because the app may be asleep when the flower blooms. */
async function scheduleBloomMessage(ctx: Context, row: FocusRow): Promise<void> {
  if (ctx.ports.session.monitored) return;
  const outcome = focusOutcome(ctx, row);
  if (outcome.status !== 'running') return;
  await ctx.ports.notify.show('n02', t('notifications.n02'), clock.now() + outcome.remainingMs, 'sessions');
}

async function openedByReminder(): Promise<void> {
  const ctx = await context();
  if (!(await ctx.ports.notify.openedByReminder())) return;
  const snapshot = store.get();
  if (!snapshot?.settings.onboarding_done || snapshot.ring) return;
  if (snapshot.focus) notice = 'reminderDuringFocus';
  else if (snapshot.night?.kind === 'nap') notice = 'reminderDuringNap';
  else if (!snapshot.night && snapshot.startChoice === 'start') return void (await startNight('night'));
  await refresh();
}

export const clearNotice = (): Promise<void> =>
  act(async () => {
    notice = null;
  });

// ---------------------------------------------------------------------------
// Focus
// ---------------------------------------------------------------------------

export function startFocus(plannedMin: number, label: string | null = null): Promise<boolean> {
  return act(async (ctx) => {
    const { db, ports } = ctx;
    if (plannedMin < rules.focus.minimumMinutes || (await activeFocus(db)) || (await activeNight(db))) return false;
    const startAt = clock.now();
    const seed = newSeed();
    const spec = generateFlower(seed, plannedMin);
    const row: FocusRow = {
      id: newId('focus'),
      startAt: iso(startAt),
      plannedMin,
      endAt: null,
      result: null,
      events: [],
      unknown: [],
      passUsed: false,
      answer: null,
      label,
      seed,
      sizeClass: spec.sizeClass,
      rare: spec.rare,
      plan: newPlan(ctx),
    };
    await db.transaction(async (tx) => {
      await saveFocus(tx, row);
      await setFlag(tx, 'focusResult', null);
      await saveSettings({ default_focus_min: plannedMin }, tx);
    });
    const lists = await getBlockLists(db);
    const settings = await getSettings(db);
    await ports.session.start({
      id: row.id,
      kind: 'focus',
      startAt: ms(row.startAt),
      endAt: ms(row.startAt) + plannedMin * 60_000,
      passMs: focusRules.passMs,
      graceMs: focusRules.graceMs,
      wakePoint: null,
      hasEndingAlarm: false,
      blocked: isOn('SW-05') ? lists.focus : [],
      allowed: isOn('SW-13') ? lists.allowed : [],
      sessionSound: settings.session_sound_on,
    });
    if (ports.session.platform === 'iphone' && !isOn('SW-01')) await ports.session.setDimmed(true);
    await scheduleBloomMessage(ctx, row);
    return true;
  });
}

export const focusPass = (start: boolean): Promise<void> =>
  act(async (ctx) => {
    const row = await activeFocus(ctx.db);
    if (!row) return;
    if (start && row.events.some((e) => e.type === 'pass_start')) return;
    await append(ctx, row, start ? 'pass_start' : 'pass_end');
    await ctx.ports.session.pass(start);
    if (start) await ctx.ports.notify.cancel('n02');
    else await scheduleBloomMessage(ctx, row);
  });

export const giveUpFocus = (): Promise<void> =>
  act(async (ctx) => {
    const row = await activeFocus(ctx.db);
    if (!row) return;
    row.plan.gaveUpAt = sessionNow(ctx, ms(row.startAt), row.plan);
    await saveFocus(ctx.db, row);
  });

export const answerFocus = (answer: MorningAnswer): Promise<void> =>
  act(async (ctx) => {
    const row = await activeFocus(ctx.db);
    if (!row || row.answer !== null) return; // the answer cannot be changed
    row.answer = answer;
    await saveFocus(ctx.db, row);
  });

export const closeFocusResult = (): Promise<void> => act((ctx) => setFlag(ctx.db, 'focusResult', null));

// ---------------------------------------------------------------------------
// Night and nap
// ---------------------------------------------------------------------------

export function startNight(kind: 'night' | 'nap', lateStart = false): Promise<boolean> {
  return act(async (ctx) => {
    const { db, ports } = ctx;
    if ((await activeFocus(db)) || (await activeNight(db))) return false;
    const settings = await getSettings(db);
    const startAt = clock.now();
    const startIso = iso(startAt);
    const wakePoint =
      kind === 'night'
        ? computeWakePoint({ nightStart: startIso, defaultWakeMin: timeToMinutes(settings.default_wake_time), rules: sleepRules })
        : undefined;
    const row: NightRow = {
      id: newId(kind),
      kind,
      lateStart,
      startAt: startIso,
      endAt: null,
      endReason: null,
      wakeResult: null,
      snoozeCount: 0,
      missionDoneAt: null,
      sleepDay: null,
      pickups: 0,
      passUsed: false,
      unknown: [],
      questionNeeded: false,
      answer: null,
      onsetAt: null,
      estSleepMin: null,
      parts: null,
      score: null,
      star: null,
      countedForStar: false,
      manualEdit: false,
      events: [],
      plan: {
        ...newPlan(ctx),
        wakePoint,
        sleepGoalMin: settings.sleep_goal_min,
        allowanceMin: settings.allowance_min,
        bedtimeMin: timeToMinutes(settings.bedtime),
      },
    };
    await saveNight(db, row);
    const alarms = await listAlarms(db);
    const lists = await getBlockLists(db);
    const hours = kind === 'nap' ? rules.night.napLimitHours : rules.night.autoEndHours;
    await ports.session.start({
      id: row.id,
      kind,
      startAt: ms(startIso),
      endAt: ms(startIso) + hours * HOUR,
      passMs: nightRules.passMs,
      graceMs: 0,
      wakePoint: wakePoint ?? null,
      hasEndingAlarm: alarmService.hasEndingAlarm(alarms, startAt, kind, startAt),
      blocked: isOn('SW-05') ? (settings.same_block_list || !isOn('SW-10') ? lists.focus : lists.night) : [],
      allowed: isOn('SW-13') ? lists.allowed : [],
      sessionSound: false,
    });
    await ports.session.setDimmed(true);
    return true;
  });
}

export const nightPass = (start: boolean): Promise<void> =>
  act(async (ctx) => {
    const row = await activeNight(ctx.db);
    if (!row || (start && row.events.some((e) => e.type === 'pass_start'))) return;
    await append(ctx, row, start ? 'pass_start' : 'pass_end');
    await ctx.ports.session.pass(start);
  });

export const imAwake = (): Promise<void> =>
  act(async (ctx) => {
    const row = await activeNight(ctx.db);
    if (!row) return;
    row.plan.awakeAt = clock.now();
    await saveNight(ctx.db, row);
  });

export const answerNight = (answer: MorningAnswer): Promise<void> =>
  act(async (ctx) => {
    const row = await activeNight(ctx.db);
    if (!row || row.answer !== null) return;
    row.answer = answer;
    await saveNight(ctx.db, row);
  });

export const closeReport = (): Promise<void> => act((ctx) => setFlag(ctx.db, 'report', null));
export const closeCelebration = (): Promise<void> => act((ctx) => setFlag(ctx.db, 'celebrate', null));

// ---------------------------------------------------------------------------
// Alarms
// ---------------------------------------------------------------------------

async function updateNightPlan(ctx: Context): Promise<void> {
  const night = await activeNight(ctx.db);
  if (!night) return;
  const alarms = await listAlarms(ctx.db);
  await ctx.ports.session.update({
    wakePoint: night.plan.wakePoint ?? null,
    hasEndingAlarm: alarmService.hasEndingAlarm(alarms, ms(night.startAt), night.kind, clock.now()),
  });
}

export const changeAlarm = (id: string, after: Alarm | null) =>
  act(async (ctx) => {
    const result = await alarmService.changeAlarm(ctx, id, after);
    if (result === 'saved') await updateNightPlan(ctx);
    return result;
  });

export const applyPendingChange = () =>
  act(async (ctx) => {
    const result = await alarmService.applyPendingChange(ctx);
    await updateNightPlan(ctx);
    return result;
  });

export const snoozeAlarm = (): Promise<void> =>
  act(async (ctx) => {
    const ring = (await openRings(ctx.db))[0];
    if (ring) await alarmService.snoozeRing(ctx, ring);
  });

/** The mission is complete. The sound stops before anything is written (FR-AL-23). */
export const completeMission = (): Promise<void> => act((ctx) => alarmService.finishRings(ctx, true));

/** [iPhone, SW-02 off] The mission is offered, not forced, after Stop (FR-AL-30). */
export const skipOwedMission = (): Promise<void> => act((ctx) => alarmService.finishRings(ctx, false));

export const missionInput = (): void => {
  void context().then((ctx) => ctx.ports.alarm.missionInput());
};

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const updateSettings = (patch: Partial<AppSettings>): Promise<void> =>
  act(async (ctx) => {
    await saveSettings(patch, ctx.db);
  });

/** S-03 "Save": times, the first alarm and the night window (FR-ON-05). */
export const saveFirstTimes = (bedtime: string, wake: string, reminder: boolean): Promise<void> =>
  act(async (ctx) => {
    await saveSettings({ bedtime, default_wake_time: wake, reminder_on: reminder }, ctx.db);
    const alarms = await listAlarms(ctx.db);
    const first = alarms[0];
    await alarmService.changeAlarm(ctx, first?.id ?? '', first ? { ...first, time: wake } : alarmService.newAlarm(wake));
  });

export const finishOnboarding = (): Promise<void> => updateSettings({ onboarding_done: true, bedtime_changed_at: null });

export const setAppFlag = (name: 'hideBlockingCard' | 'phoneSetupDone'): Promise<void> =>
  act((ctx) => setFlag(ctx.db, name, '1'));

export const snoozeMode = (): 'A' | 'B' | 'C' => switches['SW-03'];

/** Ends a running session without a flower or star, before "Delete all data" (FR-PR-04). */
export async function dropRunningSession(ctx: Context): Promise<void> {
  const focus = await activeFocus(ctx.db);
  const night = await activeNight(ctx.db);
  await ctx.ports.session.stop();
  await ctx.ports.session.setDimmed(false);
  if (focus) await deleteFocus(ctx.db, focus.id);
  if (night) await deleteNight(ctx.db, night.id);
}
export { act as runAction };
