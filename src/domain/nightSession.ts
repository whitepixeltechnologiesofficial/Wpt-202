// src/domain/nightSession.ts - PRD 9.5, state machine 10.2 and Tech Architecture 16 (I-1, I-8 to I-16).

import type { EndReason, NightKind, Platform } from './calcTypes';
import { buildSegments, passSpan, sortEvents, spansWhere, unknownSpans } from './session';
import type { PhoneState, SessionEvent, Span } from './session';
import { isInLateStartPeriod, isInNightWindow } from './time';
import type { NightRules } from './time';

const MIN = 60_000;
const HOUR = 60 * MIN;

// ---------------------------------------------------------------------------
// Starting (FR-NI-01, FR-NI-02)
// ---------------------------------------------------------------------------

export type NightStartChoice = 'start' | 'late' | 'nap_only';

/** Inside the window: start at once. Up to 6 hours after it: late start allowed. Otherwise nap only. */
export function nightStartChoice(
  now: number,
  offsetMinutes: number,
  bedtimeMin: number,
  rules: NightRules,
): NightStartChoice {
  if (isInNightWindow(now, offsetMinutes, bedtimeMin, rules)) return 'start';
  if (isInLateStartPeriod(now, offsetMinutes, bedtimeMin, rules)) return 'late';
  return 'nap_only';
}

// ---------------------------------------------------------------------------
// The night itself
// ---------------------------------------------------------------------------

export interface NightRuleSet {
  passMs: number;
  pickupMs: number;
  gapLimitMin: number;
  nightLimitHours: number;
  napLimitHours: number;
  endingAlarmMinHours: number;
}

/** One time an alarm rang while the night was running. */
export interface RingFact {
  at: number;
  /** Mission completed. */
  doneAt: number | null;
  /** [iPhone, SW-02 off] Stop pressed without the mission. */
  stoppedAt: number | null;
  snoozes: number;
}

export interface NightInput {
  kind: NightKind;
  platform: Platform;
  /** [iPhone] SW-01: locking can be told apart from switching apps. */
  lockDetection: boolean;
  startAt: number;
  now: number;
  events: readonly SessionEvent[];
  monitored: boolean;
  rings: readonly RingFact[];
  /** An enabled alarm is still due that would end this night (I-1). */
  hasEndingAlarm: boolean;
  /** Only used when there is no ending alarm. Null for naps. */
  wakePoint: number | null;
  awakeAt: number | null;
  rules: NightRuleSet;
}

export interface NightOutcome {
  ended: boolean;
  endAt: number | null;
  endReason: EndReason | null;
  countingEndAt: number;
  endingRing: RingFact | null;
  /** Phone use that counts against the star. */
  pickups: Span[];
  /** All phone use, for the sleep estimate. */
  use: Span[];
  unknown: Span[];
  questionNeeded: boolean;
  passUsed: boolean;
  passEndsAt: number | null;
}

/** The ring that ends this night: the first at least 3 h after the start (any ring for a nap). */
export function findEndingRing(
  kind: NightKind,
  startAt: number,
  rings: readonly RingFact[],
  endingAlarmMinHours: number,
): RingFact | null {
  const earliest = kind === 'nap' ? startAt : startAt + endingAlarmMinHours * HOUR;
  return [...rings].sort((a, b) => a.at - b.at).find((r) => r.at >= earliest) ?? null;
}

const usingPhone = (s: PhoneState): boolean => s.screenOn && !s.locked && !s.off;

function firstUseAfter(input: NightInput, wakePoint: number, limit: number): number | null {
  const end = Math.max(input.startAt, Math.min(input.now, limit));
  const segments = buildSegments(input.startAt, end, input.events, input.rules.passMs);
  const inUse =
    input.platform === 'android'
      ? usingPhone
      : (s: PhoneState) => s.front === 'own' && !s.locked && !s.off;
  const span = spansWhere(segments, inUse).find((s) => s.to > wakePoint);
  if (span) return Math.max(span.from, wakePoint);
  if (end < input.now) return null;
  // Opened at this very moment: the state changed at `now` and has no length yet.
  const opened = sortEvents(input.events).filter(
    (e) =>
      e.at >= wakePoint &&
      e.at <= input.now &&
      (e.type === 'return' || e.type === 'cold_start' || e.type === 'unlock'),
  );
  return opened[0]?.at ?? null;
}

export function evaluateNight(input: NightInput): NightOutcome {
  const { rules, startAt, now } = input;
  const limit = startAt + (input.kind === 'nap' ? rules.napLimitHours : rules.nightLimitHours) * HOUR;
  const endingRing = findEndingRing(input.kind, startAt, input.rings, rules.endingAlarmMinHours);
  const wakePointApplies =
    input.kind === 'night' && input.wakePoint !== null && endingRing === null && !input.hasEndingAlarm;

  const ends: { at: number; reason: EndReason }[] = [];
  if (endingRing?.doneAt != null && endingRing.stoppedAt === null) {
    ends.push({ at: endingRing.doneAt, reason: 'alarm' });
  }
  if (endingRing?.stoppedAt != null) {
    ends.push({ at: endingRing.stoppedAt, reason: 'alarm_stop_no_mission' });
  }
  if (input.awakeAt !== null) ends.push({ at: input.awakeAt, reason: 'awake' });
  if (now >= limit) ends.push({ at: limit, reason: 'auto' });
  if (wakePointApplies && input.wakePoint !== null && now >= input.wakePoint) {
    const use = firstUseAfter(input, input.wakePoint, limit);
    if (use !== null) ends.push({ at: use, reason: 'wake_point' });
    // I-11: an iPhone app first opened after the 14-hour mark still ended by the wake point.
    else if (input.platform === 'iphone' && now >= limit) {
      ends.splice(ends.findIndex((e) => e.reason === 'auto'), 1, { at: limit, reason: 'wake_point' });
    }
  }
  ends.sort((a, b) => a.at - b.at);
  const end = ends[0] ?? null;

  const countingEndAt = Math.min(
    end?.at ?? Infinity,
    endingRing?.at ?? Infinity,
    input.awakeAt ?? Infinity,
    wakePointApplies ? (input.wakePoint ?? Infinity) : Infinity,
    limit,
    Math.max(now, startAt),
  );
  const observedUntil = Math.max(startAt, end?.at ?? Math.min(now, limit));

  const segments = buildSegments(startAt, observedUntil, input.events, rules.passMs);
  const counted = buildSegments(startAt, Math.max(startAt, countingEndAt), input.events, rules.passMs);
  const isPickup = (s: PhoneState) =>
    usingPhone(s) && !s.call && !s.pass && !s.overlay && s.front !== 'own' && s.front !== 'allowed';
  // Our own app counts as use only when the monitor also reports the screen turning off. Without it,
  // a phone lying still with the app open would look like a whole night of use.
  const seesScreen = input.platform === 'android' && input.monitored;
  const isUse = (s: PhoneState) => usingPhone(s) && !s.overlay && (seesScreen || s.front !== 'own');
  const long = (s: Span) => s.to - s.from > rules.pickupMs;

  let pickups = spansWhere(counted, isPickup).filter(long);
  let use = spansWhere(segments, isUse).filter(long);
  const unknown = unknownSpans({
    platform: input.platform,
    start: startAt,
    // [iPhone] A cold start is only seen when the app is opened, often after the alarm rang.
    end: input.platform === 'iphone' ? Math.max(countingEndAt, now) : Math.max(startAt, countingEndAt),
    events: input.events,
    gapLimitMin: rules.gapLimitMin,
    monitored: input.monitored,
  })
    .filter((span) => span.from < countingEndAt)
    .map((span) => ({ from: span.from, to: Math.min(span.to, countingEndAt) }));

  if (input.platform === 'iphone') {
    if (!input.lockDetection) {
      pickups = []; // SW-01 off: leaving cannot be told from locking, so S-42 asks instead
      use = [];
    } else {
      // A leave with no return before the counting period ended is unknown, not a pickup.
      const open = pickups.filter((s) => s.to >= countingEndAt);
      unknown.push(...open);
      pickups = pickups.filter((s) => s.to < countingEndAt);
      use = use.filter((s) => s.to < observedUntil);
    }
  }

  const pass = passSpan(input.events, rules.passMs);
  return {
    ended: end !== null,
    endAt: end?.at ?? null,
    endReason: end?.reason ?? null,
    countingEndAt,
    endingRing,
    pickups,
    use,
    unknown,
    questionNeeded:
      input.kind === 'night' &&
      ((input.platform === 'iphone' && !input.lockDetection) || unknown.length > 0),
    passUsed: pass !== null,
    passEndsAt: pass && now >= pass.from && now < pass.to ? pass.to : null,
  };
}
