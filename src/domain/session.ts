// src/domain/session.ts - turns recorded facts (events) into stretches of phone state.
// Native code and the app only RECORD events. Everything that decides what they mean is here
// and in focusSession.ts / nightSession.ts (Tech Architecture, ground rule 3).

import type { Platform } from './calcTypes';

/** Apps are only ever recorded as a class, never by name (Tech Architecture 6). */
export type AppClass = 'own' | 'allowed' | 'blocked' | 'home' | 'never' | 'other';

export type SessionEventType =
  | 'leave' // our app left the front (iPhone / fallback mode)
  | 'return' // our app came back to the front
  | 'front' // [Android] another app came to the front, see `cls`
  | 'lock'
  | 'unlock'
  | 'screen_off'
  | 'screen_on'
  | 'call_on'
  | 'call_off'
  | 'pass_start'
  | 'pass_end'
  | 'overlay_on' // [Android] S-14 is covering a blocked app
  | 'overlay_off'
  | 'heartbeat' // [Android] "monitoring is alive"
  | 'service_missing' // [Android] the monitor had stopped and was restarted
  | 'shutdown'
  | 'boot'
  | 'cold_start' // [iPhone] the app had been closed during the session
  | 'session_end'; // [Android] the service recorded the planned end

export interface SessionEvent {
  /** Milliseconds since 1970, on the session clock. */
  at: number;
  type: SessionEventType;
  cls?: AppClass;
}

export interface Span {
  from: number;
  to: number;
}

export interface PhoneState {
  front: AppClass;
  screenOn: boolean;
  locked: boolean;
  call: boolean;
  overlay: boolean;
  off: boolean;
  pass: boolean;
}

export interface Segment extends Span {
  state: PhoneState;
}

const INITIAL: PhoneState = {
  front: 'own',
  screenOn: true,
  locked: false,
  call: false,
  overlay: false,
  off: false,
  pass: false,
};

/** Oldest first. Events with the same time keep the order they were recorded in. */
export function sortEvents(events: readonly SessionEvent[]): SessionEvent[] {
  return events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => a.event.at - b.event.at || a.index - b.index)
    .map(({ event }) => event);
}

function applyEvent(state: PhoneState, event: SessionEvent): PhoneState {
  switch (event.type) {
    case 'leave':
      return { ...state, front: 'other' };
    case 'return':
    case 'cold_start':
      return { ...state, front: 'own', locked: false, screenOn: true, off: false, overlay: false };
    case 'front':
      return { ...state, front: event.cls ?? 'other' };
    case 'lock':
      return { ...state, locked: true };
    case 'unlock':
      return { ...state, locked: false, screenOn: true };
    case 'screen_off':
      return { ...state, screenOn: false, locked: true, overlay: false };
    case 'screen_on':
      return { ...state, screenOn: true };
    case 'call_on':
      return { ...state, call: true };
    case 'call_off':
      return { ...state, call: false };
    case 'overlay_on':
      return { ...state, overlay: true };
    case 'overlay_off':
      return { ...state, overlay: false };
    case 'shutdown':
      return { ...state, off: true, call: false, overlay: false };
    case 'boot':
      return { ...INITIAL, front: 'home', screenOn: false, locked: true };
    default:
      return state;
  }
}

/** The one pass of a session, or null. It ends early on "Back", or after its time limit. */
export function passSpan(events: readonly SessionEvent[], passMs: number): Span | null {
  const sorted = sortEvents(events);
  const start = sorted.find((e) => e.type === 'pass_start');
  if (!start) return null;
  const end = sorted.find((e) => e.type === 'pass_end' && e.at >= start.at);
  return { from: start.at, to: Math.min(start.at + passMs, end?.at ?? Infinity) };
}

/** Cuts the time from `start` to `end` into stretches in which the phone's state did not change. */
export function buildSegments(
  start: number,
  end: number,
  events: readonly SessionEvent[],
  passMs: number,
): Segment[] {
  const pass = passSpan(events, passMs);
  const sorted = sortEvents(events);
  const cuts = new Set<number>([start, end]);
  for (const event of sorted) if (event.at > start && event.at < end) cuts.add(event.at);
  if (pass) for (const at of [pass.from, pass.to]) if (at > start && at < end) cuts.add(at);
  const times = [...cuts].sort((a, b) => a - b);

  const segments: Segment[] = [];
  let state = INITIAL;
  let next = 0;
  for (let i = 0; i < times.length - 1; i += 1) {
    const from = times[i] as number;
    const to = times[i + 1] as number;
    while (next < sorted.length && (sorted[next] as SessionEvent).at <= from) {
      state = applyEvent(state, sorted[next] as SessionEvent);
      next += 1;
    }
    const inPass = pass !== null && from >= pass.from && from < pass.to;
    segments.push({ from, to, state: { ...state, pass: inPass } });
  }
  return segments;
}

/** The phone's state at one moment, including events recorded at that very moment. */
export function stateAt(events: readonly SessionEvent[], at: number): PhoneState {
  return sortEvents(events)
    .filter((event) => event.at <= at)
    .reduce(applyEvent, INITIAL);
}

/** Joins neighbouring segments that match, e.g. "using another app", into whole stretches. */
export function spansWhere(
  segments: readonly Segment[],
  matches: (state: PhoneState) => boolean,
): Span[] {
  const spans: Span[] = [];
  for (const segment of segments) {
    if (!matches(segment.state)) continue;
    const last = spans[spans.length - 1];
    if (last && last.to === segment.from) last.to = segment.to;
    else spans.push({ from: segment.from, to: segment.to });
  }
  return spans;
}

export interface UnknownInput {
  platform: Platform;
  start: number;
  end: number;
  events: readonly SessionEvent[];
  gapLimitMin: number;
  /** [Android] false when monitoring never ran (nothing to compare with). */
  monitored: boolean;
}

/**
 * Stretches in which phone use could not be seen (PRD 9.5.1 "Unknown period", FR-FO-19).
 *  - iPhone: the app had been closed, so nothing was recorded until the cold start.
 *  - Android: a long gap, a monitor found missing, or a restart with no recorded shutdown.
 * Time between a recorded shutdown and the next start-up is never unknown.
 */
export function unknownSpans(input: UnknownInput): Span[] {
  const sorted = sortEvents(input.events).filter((e) => e.at >= input.start);
  const spans: Span[] = [];
  let previousAt = input.start;
  let shutDown = false;

  for (const event of sorted) {
    if (event.at > input.end) break;
    if (input.platform === 'iphone') {
      if (event.type === 'cold_start') spans.push({ from: previousAt, to: event.at });
    } else if (input.monitored) {
      const gapTooLong = event.at - previousAt > input.gapLimitMin * 60_000;
      const suddenRestart = event.type === 'boot' && !shutDown;
      if (!shutDown && (gapTooLong || suddenRestart || event.type === 'service_missing')) {
        spans.push({ from: previousAt, to: event.at });
      }
      if (event.type === 'shutdown') shutDown = true;
      if (event.type === 'boot') shutDown = false;
    }
    previousAt = Math.max(previousAt, event.at);
  }

  if (
    input.platform === 'android' &&
    input.monitored &&
    !shutDown &&
    input.end - previousAt > input.gapLimitMin * 60_000
  ) {
    spans.push({ from: previousAt, to: input.end });
  }
  return spans;
}
