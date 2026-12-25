// src/domain/focusSession.ts - PRD 9.3 and state machine 10.1.
// Works out where a focus session stands from its start time and its recorded events.

import type { MorningAnswer, Platform } from './calcTypes';
import { buildSegments, passSpan, stateAt, unknownSpans } from './session';
import type { PhoneState, SessionEvent, Span } from './session';

export interface FocusRules {
  graceMs: number;
  passMs: number;
  gapLimitMin: number;
}

export type FocusStatus =
  | 'running'
  | 'grace'
  | 'pass'
  | 'question'
  | 'completed'
  | 'interrupted';

export interface FocusInput {
  platform: Platform;
  startAt: number;
  plannedMin: number;
  events: readonly SessionEvent[];
  now: number;
  /** [Android] the native monitor ran for this session. */
  monitored: boolean;
  /** Answer to S-16, if it was asked. */
  answer: MorningAnswer | null;
  /** Time "Give up" was confirmed. */
  gaveUpAt: number | null;
  rules: FocusRules;
}

export interface FocusOutcome {
  status: FocusStatus;
  /** Focus time done, without pass time. */
  elapsedMs: number;
  remainingMs: number;
  /** When the session finished (completed or interrupted). */
  endAt: number | null;
  graceEndsAt: number | null;
  passEndsAt: number | null;
  passUsed: boolean;
  unknown: Span[];
}

/** PRD 9.3.1: the stretches in which the session counts as uninterrupted. */
export function isInFocus(state: PhoneState): boolean {
  return (
    state.off ||
    !state.screenOn ||
    state.locked ||
    state.call ||
    state.overlay ||
    state.pass ||
    state.front === 'own' ||
    state.front === 'allowed'
  );
}

function replay(input: FocusInput): Omit<FocusOutcome, 'unknown' | 'passUsed'> {
  const { rules, startAt, now } = input;
  const plannedMs = input.plannedMin * 60_000;
  const pass = passSpan(input.events, rules.passMs);
  const segments = buildSegments(startAt, Math.max(startAt, now), input.events, rules.passMs);

  let elapsed = 0;
  let awaySince: number | null = null;

  for (const segment of segments) {
    if (input.gaveUpAt !== null && segment.from >= input.gaveUpAt) break;
    if (segment.state.pass) {
      awaySince = null; // the user may leave freely; the timer is paused (FR-FO-11)
      continue;
    }
    if (isInFocus(segment.state)) awaySince = null;
    else if (awaySince === null) awaySince = segment.from;

    const finishAt = segment.from + (plannedMs - elapsed);
    const graceEnd = awaySince === null ? Infinity : awaySince + rules.graceMs;

    if (finishAt <= segment.to && finishAt <= graceEnd) {
      return done('completed', plannedMs, plannedMs, finishAt);
    }
    if (graceEnd <= segment.to) {
      return done('interrupted', elapsed + (graceEnd - segment.from), plannedMs, graceEnd);
    }
    elapsed += segment.to - segment.from;
  }

  if (input.gaveUpAt !== null) return done('interrupted', elapsed, plannedMs, input.gaveUpAt);

  const inPass = pass !== null && now >= pass.from && now < pass.to;
  // An event recorded at this very moment has no length yet, but it already counts.
  if (inPass || isInFocus({ ...stateAt(input.events, now), pass: false })) awaySince = null;
  else awaySince ??= now;
  return {
    status: inPass ? 'pass' : awaySince !== null ? 'grace' : 'running',
    elapsedMs: elapsed,
    remainingMs: Math.max(0, plannedMs - elapsed),
    endAt: null,
    graceEndsAt: awaySince === null ? null : awaySince + rules.graceMs,
    passEndsAt: inPass && pass ? pass.to : null,
  };
}

function done(
  status: 'completed' | 'interrupted',
  elapsedMs: number,
  plannedMs: number,
  endAt: number,
): Omit<FocusOutcome, 'unknown' | 'passUsed'> {
  return {
    status,
    elapsedMs,
    remainingMs: Math.max(0, plannedMs - elapsedMs),
    endAt,
    graceEndsAt: null,
    passEndsAt: null,
  };
}

export function evaluateFocus(input: FocusInput): FocusOutcome {
  const result = replay(input);
  const passUsed = input.events.some((e) => e.type === 'pass_start');
  const until = result.endAt ?? input.now;
  const unknown = unknownSpans({
    platform: input.platform,
    start: input.startAt,
    // [iPhone] The cold start is only recorded when the app is opened, often after the planned end.
    end: input.platform === 'iphone' ? Math.max(until, input.now) : until,
    events: input.events,
    gapLimitMin: input.rules.gapLimitMin,
    monitored: input.monitored,
  });

  // FR-FO-19 [Android]: the time is up but the service never recorded the end of the session.
  if (
    input.platform === 'android' &&
    input.monitored &&
    result.status === 'completed' &&
    result.endAt !== null &&
    unknown.length === 0 &&
    !input.events.some((e) => e.type === 'session_end') &&
    input.now - result.endAt > 60_000 &&
    !phoneWasOffAt(input.events, result.endAt)
  ) {
    unknown.push({ from: lastEventBefore(input.events, result.endAt) ?? input.startAt, to: result.endAt });
  }

  const first = unknown[0];
  const alreadyOver =
    result.status === 'interrupted' && first !== undefined && (result.endAt ?? 0) <= first.from;

  if (first && !alreadyOver && input.gaveUpAt === null) {
    if (input.answer === null) return { ...result, status: 'question', endAt: null, passUsed, unknown };
    if (input.answer === 'yes') {
      return { ...result, status: 'interrupted', endAt: first.from, passUsed, unknown };
    }
  }
  return { ...result, passUsed, unknown };
}

function lastEventBefore(events: readonly SessionEvent[], at: number): number | null {
  return events.reduce<number | null>(
    (latest, e) => (e.at <= at && (latest === null || e.at > latest) ? e.at : latest),
    null,
  );
}

function phoneWasOffAt(events: readonly SessionEvent[], at: number): boolean {
  let off = false;
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    if (event.at > at) break;
    if (event.type === 'shutdown') off = true;
    if (event.type === 'boot') off = false;
  }
  return off;
}
