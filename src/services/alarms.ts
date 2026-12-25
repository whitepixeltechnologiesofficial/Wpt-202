// Alarms: saving, protected changes, ringing and pushing them to the phone (PRD 9.7).
import { isOn, rules, switches } from '../../config/rules';
import { deleteAlarm, listAlarms, saveAlarm } from '../data/repos/alarms';
import type { Alarm } from '../data/repos/alarms';
import { addRing, getFlags, openRings, recentRings, setFlag, updateRing } from '../data/repos/state';
import type { RingRow } from '../data/repos/state';
import { isProtectedChange, nextRing, ringsBetween } from '../domain/alarmSchedule';
import type { AlarmRule, MissionType } from '../domain/alarmSchedule';
import type { NativeAlarm } from '../native/types';
import { t } from '../text';
import { clock } from './clock';
import { iso, ms, newId } from './context';
import type { Context } from './context';
import type { SaveAlarmResult } from './types';

const HOUR = 3_600_000;

export function toRule(alarm: Alarm): AlarmRule {
  const missionType: MissionType = alarm.mission_type === 'shake' ? 'shake' : 'maths';
  return {
    time: alarm.time,
    repeatDays: alarm.repeat_days,
    enabled: alarm.enabled,
    skipUntil: alarm.skip_until ? ms(alarm.skip_until) : null,
    missionType,
    level: alarm.level ?? rules.alarms.defaultMathsLevel,
    count: alarm.count ?? rules.alarms.defaultMathsProblems,
    snoozeOn: alarm.snooze_on,
  };
}

/** FR-AL-03: a new alarm with the default wake-up time and settings. */
export function newAlarm(time: string): Alarm {
  return {
    id: newId('alarm'),
    time,
    repeat_days: [...rules.alarms.defaultRepeatDays],
    label: '',
    enabled: true,
    mission_type: 'maths',
    level: rules.alarms.defaultMathsLevel,
    count: rules.alarms.defaultMathsProblems,
    sound: rules.alarms.defaultSound,
    vibration: rules.alarms.defaultVibration,
    snooze_on: rules.alarms.defaultSnooze,
    snoozes_used: 0,
    next_trigger_at: null,
    skip_next: false,
    skip_until: null,
  };
}

export function toNative(alarm: Alarm, nextAt: number): NativeAlarm {
  const rule = toRule(alarm);
  return {
    id: alarm.id,
    time: alarm.time,
    repeatDays: alarm.repeat_days,
    skipUntil: rule.skipUntil,
    nextAt,
    label: alarm.label,
    sound: alarm.sound ?? rules.alarms.defaultSound,
    vibration: alarm.vibration,
    snoozeOn: alarm.snooze_on && !(clockPlatform === 'iphone' && switches['SW-03'] === 'C'),
    missionText:
      rule.missionType === 'shake'
        ? t('alarmRinging.missionShake', { count: rule.level })
        : t('alarmRinging.missionMaths', { count: rule.count }),
  };
}

let clockPlatform: 'android' | 'iphone' = 'android';
export const setAlarmPlatform = (platform: 'android' | 'iphone'): void => {
  clockPlatform = platform;
};

/** Works out every next ring again and hands the full list to the phone (architecture 7.2). */
export async function pushAlarms({ db, ports }: Context): Promise<Alarm[]> {
  const now = clock.now();
  const alarms = await listAlarms(db);
  const native: NativeAlarm[] = [];
  for (const alarm of alarms) {
    const next = nextRing(toRule(alarm), now);
    const nextIso = next === null ? null : iso(next);
    const skipOver = alarm.skip_until != null && ms(alarm.skip_until) <= now;
    if (nextIso !== alarm.next_trigger_at || skipOver) {
      alarm.next_trigger_at = nextIso;
      if (skipOver) {
        alarm.skip_until = null;
        alarm.skip_next = false;
      }
      await saveAlarm(alarm, db);
    }
    if (next !== null) native.push(toNative(alarm, next));
  }
  await ports.alarm.sync(native);
  return alarms;
}

// ---------------------------------------------------------------------------
// Changes (FR-AL-13)
// ---------------------------------------------------------------------------

interface PendingChange {
  before: Alarm;
  after: Alarm | null;
}
let pending: PendingChange | null = null;

export const pendingChange = (): Alarm | null => pending?.before ?? null;
export const cancelPendingChange = (): void => {
  pending = null;
};

async function write({ db }: Context, id: string, after: Alarm | null): Promise<void> {
  if (after === null) await deleteAlarm(id, db);
  else await saveAlarm(after, db);
}

/** Saves a change, or keeps it waiting for the alarm's current mission. */
export async function changeAlarm(ctx: Context, id: string, after: Alarm | null): Promise<SaveAlarmResult> {
  if ((await openRings(ctx.db)).some((ring) => ring.state !== 'owed')) return 'locked';
  const before = (await listAlarms(ctx.db)).find((alarm) => alarm.id === id) ?? null;
  if (
    before &&
    isProtectedChange(toRule(before), after ? toRule(after) : null, clock.now(), rules.alarms.protectedChangeWindowHours)
  ) {
    pending = { before, after };
    return 'mission_needed';
  }
  try {
    await write(ctx, id, after);
    return 'saved';
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('Duplicate')) return 'duplicate';
    if (message.startsWith('Alarm limit')) return 'limit';
    return 'failed';
  }
}

/** The mission for a protected change is done: save it now. */
export async function applyPendingChange(ctx: Context): Promise<SaveAlarmResult> {
  if (!pending) return 'failed';
  const { before, after } = pending;
  pending = null;
  try {
    await write(ctx, before.id, after);
    return 'saved';
  } catch {
    return 'duplicate';
  }
}

/** "Skip next alarm": the alarm stays on and only its next ring is left out. */
export function withNextSkipped(alarm: Alarm, skip: boolean): Alarm {
  if (!skip) return { ...alarm, skip_next: false, skip_until: null };
  const next = nextRing({ ...toRule(alarm), skipUntil: null }, clock.now());
  return next === null ? alarm : { ...alarm, skip_next: true, skip_until: iso(next) };
}

// ---------------------------------------------------------------------------
// Ringing
// ---------------------------------------------------------------------------

const LAST_CHECK = 'alarmsCheckedAt';

async function recordRing(ctx: Context, alarm: Alarm, at: number): Promise<void> {
  const rule = toRule(alarm);
  await addRing(ctx.db, {
    alarmId: alarm.id,
    at: iso(at),
    state: 'ringing',
    snoozes: 0,
    snoozeUntil: null,
    stoppedAt: null,
    doneAt: null,
    missionType: rule.missionType === 'shake' && !isOn('SW-06') ? 'maths' : rule.missionType,
    level: rule.missionType === 'shake' && !isOn('SW-06') ? rules.alarms.defaultMathsLevel : rule.level,
    count: rule.count,
    label: alarm.label,
    snoozeOn: alarm.snooze_on,
  });
  if (alarm.repeat_days.length === 0) await saveAlarm({ ...alarm, enabled: false }, ctx.db);
}

/**
 * Brings the ring records up to date with what the phone did while the app was away.
 * `isEnding` says whether a ring at that time ends the running night (FR-AL-17, FR-AL-30).
 * Returns true when something changed.
 */
export async function importRings(ctx: Context, isEnding: (at: number) => boolean): Promise<boolean> {
  const { db, ports } = ctx;
  const now = clock.now();
  const alarms = await listAlarms(db);
  let changed = false;

  if (ports.alarm.mode === 'native') {
    const facts = await ports.alarm.facts();
    for (const fact of facts) {
      const alarm = alarms.find((a) => a.id === fact.alarmId);
      if (fact.type === 'ring' && alarm) await recordRing(ctx, alarm, fact.ringAt);
      if (fact.type === 'snooze') {
        const ring = (await recentRings(db)).find((r) => r.alarmId === fact.alarmId && ms(r.at) === fact.ringAt);
        if (ring && ring.state === 'ringing') {
          await updateRing(db, {
            ...ring,
            state: 'snoozed',
            snoozes: ring.snoozes + 1,
            snoozeUntil: iso(fact.at + rules.alarms.snoozeDurationMinutes * 60_000),
          });
        }
      }
      changed = true;
    }
    const last = facts[facts.length - 1];
    if (last) await ports.alarm.acknowledge(last.seq);
  } else {
    const flags = await getFlags(db);
    const from = Number(flags[LAST_CHECK] ?? now);
    for (const alarm of alarms) {
      for (const at of ringsBetween(toRule(alarm), from, now)) {
        await recordRing(ctx, alarm, at);
        changed = true;
      }
    }
    if (changed || now - from > 60_000 || flags[LAST_CHECK] === undefined) await setFlag(db, LAST_CHECK, String(now));
  }

  for (const ring of await openRings(db)) {
    if (ring.state === 'snoozed' && ring.snoozeUntil && ms(ring.snoozeUntil) <= now) {
      await updateRing(db, { ...ring, state: 'ringing', snoozeUntil: null });
      changed = true;
    }
  }

  if (ports.alarm.mode === 'system') changed = (await importStops(ctx, isEnding)) || changed;
  return changed;
}

/**
 * [iPhone] Apple's Stop button cannot be taken away. With SW-02 off, Stop ends the alarm: the ending
 * alarm's mission is then owed (FR-AL-30), and an earlier alarm is simply over (FR-AL-17).
 */
async function importStops(ctx: Context, isEnding: (at: number) => boolean): Promise<boolean> {
  const { db, ports } = ctx;
  const stops = (await ports.alarm.facts()).filter((fact) => fact.type === 'stop');
  const ringing = await ports.alarm.ringingIds();
  let changed = false;
  for (const ring of await openRings(db)) {
    if (ring.state !== 'ringing' || ringing.includes(ring.alarmId)) continue;
    const at = ms(ring.at);
    const stop = stops.find((fact) => fact.alarmId === ring.alarmId && fact.at >= at);
    // I-14: if Stop could not be recorded, its time is the scheduled ring time.
    const stoppedAt = iso(stop?.at ?? at);
    await updateRing(db, { ...ring, stoppedAt, state: isEnding(at) ? 'owed' : 'stopped' });
    changed = true;
  }
  const last = stops[stops.length - 1];
  if (last) await ports.alarm.acknowledge(last.seq);
  return changed;
}

export const canSnooze = (ring: RingRow): boolean =>
  ring.state === 'ringing' && ring.snoozeOn && ring.snoozes < rules.alarms.snoozeCount;

export async function snoozeRing(ctx: Context, ring: RingRow): Promise<void> {
  if (!canSnooze(ring)) return;
  const until = clock.now() + rules.alarms.snoozeDurationMinutes * 60_000;
  const alarm = (await listAlarms(ctx.db)).find((a) => a.id === ring.alarmId);
  if (alarm) await ctx.ports.alarm.snooze(toNative(alarm, until), until);
  await updateRing(ctx.db, { ...ring, state: 'snoozed', snoozes: ring.snoozes + 1, snoozeUntil: iso(until) });
}

/** FR-AL-23: silence first, then the records. Every open ring is finished by one mission. */
export async function finishRings(ctx: Context, missionDone: boolean): Promise<void> {
  const rings = await openRings(ctx.db);
  for (const ring of rings) await ctx.ports.alarm.stop(ring.alarmId);
  const now = iso(clock.now());
  for (const ring of rings) {
    await updateRing(ctx.db, {
      ...ring,
      state: missionDone ? 'done' : 'stopped',
      doneAt: missionDone ? now : null,
      snoozeUntil: null,
    });
  }
}

/** True when an enabled alarm is still due that would end this night. */
export function hasEndingAlarm(alarms: Alarm[], startAt: number, kind: 'night' | 'nap', now: number): boolean {
  const earliest = kind === 'nap' ? startAt : startAt + rules.night.endingAlarmMinimumAfterStartHours * HOUR;
  const limit = startAt + (kind === 'nap' ? rules.night.napLimitHours : rules.night.autoEndHours) * HOUR;
  return alarms.some((alarm) => ringsBetween(toRule(alarm), Math.max(now, earliest - 1), limit).length > 0);
}
