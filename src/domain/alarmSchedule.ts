// src/domain/alarmSchedule.ts - next ring, skip next, and protected changes (PRD 9.7).

import type { StarResult } from './calcTypes';

export type MissionType = 'maths' | 'shake';

/** The parts of an alarm that decide when it rings and how hard it is to stop. */
export interface AlarmRule {
  /** "HH:mm", local time. */
  time: string;
  /** 0 = Sunday ... 6 = Saturday. Empty = rings once. */
  repeatDays: readonly number[];
  enabled: boolean;
  /** Rings up to and including this moment are skipped ("Skip next alarm"). */
  skipUntil: number | null;
  missionType: MissionType;
  /** Maths: 1 easy, 2 medium, 3 hard. Shake: number of shakes. */
  level: number;
  /** Maths problems. */
  count: number;
  snoozeOn: boolean;
}

function parseTime(time: string): [number, number] {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) throw new Error(`Invalid alarm time "${time}"`);
  return [Number(match[1]), Number(match[2])];
}

/** The first moment after `after` at which the clock shows the alarm's time on one of its days. */
function nextOccurrence(alarm: Pick<AlarmRule, 'time' | 'repeatDays'>, after: number): number {
  const [hour, minute] = parseTime(alarm.time);
  const base = new Date(after);
  for (let day = 0; day <= 8; day += 1) {
    // Built from local parts, so it stays right across clock changes (FR-AL-07, NFR-13).
    const at = new Date(base.getFullYear(), base.getMonth(), base.getDate() + day, hour, minute);
    if (at.getTime() <= after) continue;
    if (alarm.repeatDays.length === 0 || alarm.repeatDays.includes(at.getDay())) return at.getTime();
  }
  throw new Error('Alarm has no valid day');
}

/** When the alarm rings next, or null if it is off. */
export function nextRing(alarm: AlarmRule, now: number): number | null {
  if (!alarm.enabled) return null;
  return nextOccurrence(alarm, Math.max(now, alarm.skipUntil ?? 0));
}

/** All rings of one alarm in (from, to]. Used to find alarms that ring during a night. */
export function ringsBetween(alarm: AlarmRule, from: number, to: number): number[] {
  const rings: number[] = [];
  if (!alarm.enabled) return rings;
  let at = nextOccurrence(alarm, Math.max(from, alarm.skipUntil ?? 0));
  while (at <= to) {
    rings.push(at);
    if (alarm.repeatDays.length === 0) break;
    at = nextOccurrence(alarm, at);
  }
  return rings;
}

function missionIsEasier(before: AlarmRule, after: AlarmRule): boolean {
  if (before.missionType !== after.missionType) return true;
  if (after.level < before.level) return true;
  return after.missionType === 'maths' && after.count < before.count;
}

/**
 * FR-AL-13: a change needs the alarm's current mission first when it rings within the next 12 hours
 * and the change removes or delays that ring, makes the mission easier, or turns snooze on.
 * `after` is null when the alarm is being deleted.
 */
export function isProtectedChange(
  before: AlarmRule,
  after: AlarmRule | null,
  now: number,
  windowHours: number,
): boolean {
  const oldRing = nextRing(before, now);
  if (oldRing === null || oldRing - now > windowHours * 3_600_000) return false;
  if (after === null) return true;
  const newRing = nextRing(after, now);
  if (newRing === null || newRing > oldRing) return true;
  return missionIsEasier(before, after) || (!before.snoozeOn && after.snoozeOn);
}

/** Star type wording is shared by Home, History and the report. */
export type { StarResult };
