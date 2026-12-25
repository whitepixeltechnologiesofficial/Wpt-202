// Focus sessions, nights and phone use (PRD section 12).
import type { DatabaseAdapter } from '../db/adapter';
import type { EndReason, MorningAnswer, NightKind, StarResult, WakeResult } from '../../domain/calcTypes';
import type { SessionEvent, Span } from '../../domain/session';

function json<T>(text: string | null, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** Fixed when a session starts, so later settings changes wait for the next one (FR-SE-02). */
export interface SessionPlan {
  platform: 'android' | 'iphone';
  monitored: boolean;
  lockDetection: boolean;
  /** Steady clock at the start: phone clock changes cannot move the focus timer. */
  mono: number | null;
  boot: string;
  gaveUpAt?: number;
  awakeAt?: number;
  wakePoint?: number;
  sleepGoalMin?: number;
  allowanceMin?: number;
  bedtimeMin?: number;
  leaveNotified?: boolean;
}

export interface FocusRow {
  id: string;
  startAt: string;
  plannedMin: number;
  endAt: string | null;
  result: 'bloom' | 'bud' | null;
  events: SessionEvent[];
  unknown: Span[];
  passUsed: boolean;
  answer: MorningAnswer | null;
  label: string | null;
  seed: number;
  sizeClass: string;
  rare: boolean;
  plan: SessionPlan;
}

interface FocusDbRow {
  id: string;
  start_at: string;
  planned_min: number;
  end_at: string | null;
  result: 'bloom' | 'bud' | null;
  leave_events: string;
  unknown_periods: string;
  pass_used: number;
  question_answer: MorningAnswer | null;
  label: string | null;
  flower_seed: string;
  size_class: string;
  rare: number;
  plan: string;
}

const toFocus = (r: FocusDbRow): FocusRow => ({
  id: r.id,
  startAt: r.start_at,
  plannedMin: r.planned_min,
  endAt: r.end_at,
  result: r.result,
  events: json(r.leave_events, []),
  unknown: json(r.unknown_periods, []),
  passUsed: r.pass_used === 1,
  answer: r.question_answer,
  label: r.label,
  seed: Number(r.flower_seed),
  sizeClass: r.size_class,
  rare: r.rare === 1,
  plan: json(r.plan, {} as SessionPlan),
});

export async function saveFocus(db: DatabaseAdapter, f: FocusRow): Promise<void> {
  await db.run(
    `INSERT INTO focus_sessions (id, start_at, planned_min, end_at, result, pass_used, leave_events,
       unknown_periods, question_answer, label, flower_seed, size_class, rare, plan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET end_at = excluded.end_at, result = excluded.result,
       pass_used = excluded.pass_used, leave_events = excluded.leave_events,
       unknown_periods = excluded.unknown_periods, question_answer = excluded.question_answer,
       label = excluded.label, plan = excluded.plan`,
    [
      f.id, f.startAt, f.plannedMin, f.endAt, f.result, Number(f.passUsed), JSON.stringify(f.events),
      JSON.stringify(f.unknown), f.answer, f.label, String(f.seed), f.sizeClass, Number(f.rare),
      JSON.stringify(f.plan),
    ],
  );
}

export async function getFocus(db: DatabaseAdapter, id: string): Promise<FocusRow | null> {
  const rows = await db.all<FocusDbRow>('SELECT * FROM focus_sessions WHERE id = ?', [id]);
  return rows[0] ? toFocus(rows[0]) : null;
}

export async function activeFocus(db: DatabaseAdapter): Promise<FocusRow | null> {
  const rows = await db.all<FocusDbRow>(
    'SELECT * FROM focus_sessions WHERE end_at IS NULL ORDER BY start_at DESC LIMIT 1',
  );
  return rows[0] ? toFocus(rows[0]) : null;
}

/** Finished sessions, oldest first. A session counts on the local day it ended (FR-FO-16). */
export async function finishedFocus(db: DatabaseAdapter, fromDay?: string): Promise<FocusRow[]> {
  const rows = await db.all<FocusDbRow>(
    'SELECT * FROM focus_sessions WHERE end_at IS NOT NULL AND substr(end_at, 1, 10) >= ? ORDER BY end_at ASC',
    [fromDay ?? '0000-00-00'],
  );
  return rows.map(toFocus);
}

export async function deleteFocus(db: DatabaseAdapter, id: string): Promise<void> {
  await db.run('DELETE FROM focus_sessions WHERE id = ?', [id]);
}

export interface StoredScore {
  duration: number;
  regularity: number;
  phoneFree: number;
  wakeUp: number;
  noAlarmInvolved: boolean;
}

export interface NightRow {
  id: string;
  kind: NightKind;
  lateStart: boolean;
  startAt: string;
  endAt: string | null;
  endReason: EndReason | null;
  wakeResult: WakeResult | null;
  snoozeCount: number;
  missionDoneAt: string | null;
  sleepDay: string | null;
  pickups: number;
  passUsed: boolean;
  unknown: Span[];
  questionNeeded: boolean;
  answer: MorningAnswer | null;
  onsetAt: string | null;
  /** Estimated wake time; the same as `endAt` unless the 3-hour cap or a correction applies. */
  estSleepMin: number | null;
  parts: StoredScore | null;
  score: number | null;
  star: StarResult | null;
  countedForStar: boolean;
  manualEdit: boolean;
  events: SessionEvent[];
  plan: SessionPlan & { wakeAt?: number };
}

interface NightDbRow {
  id: string;
  kind: NightKind;
  late_start: number;
  start_at: string;
  end_at: string | null;
  end_reason: EndReason | null;
  wake_result: WakeResult | null;
  snooze_count: number;
  mission_done_at: string | null;
  sleep_day: string | null;
  pickups_count: number;
  pass_used: number;
  unknown_periods: string;
  question_needed: number;
  question_answer: MorningAnswer | null;
  onset_at: string | null;
  est_sleep_min: number | null;
  score_parts: string | null;
  score: number | null;
  star: StarResult | null;
  counted_for_star: number;
  manual_edit: number;
  events: string;
  plan: string;
}

const toNight = (r: NightDbRow): NightRow => ({
  id: r.id,
  kind: r.kind,
  lateStart: r.late_start === 1,
  startAt: r.start_at,
  endAt: r.end_at,
  endReason: r.end_reason,
  wakeResult: r.wake_result,
  snoozeCount: r.snooze_count,
  missionDoneAt: r.mission_done_at,
  sleepDay: r.sleep_day,
  pickups: r.pickups_count,
  passUsed: r.pass_used === 1,
  unknown: json(r.unknown_periods, []),
  questionNeeded: r.question_needed === 1,
  answer: r.question_answer,
  onsetAt: r.onset_at,
  estSleepMin: r.est_sleep_min,
  parts: json<StoredScore | null>(r.score_parts, null),
  score: r.score,
  star: r.star,
  countedForStar: r.counted_for_star === 1,
  manualEdit: r.manual_edit === 1,
  events: json(r.events, []),
  plan: json(r.plan, {} as SessionPlan),
});

export async function saveNight(db: DatabaseAdapter, n: NightRow): Promise<void> {
  await db.run(
    `INSERT INTO nights (id, kind, late_start, start_at, end_at, end_reason, wake_result, snooze_count,
       mission_done_at, sleep_day, pickups_count, pass_used, unknown_periods, question_needed,
       question_answer, onset_at, est_sleep_min, score_parts, score, star, counted_for_star,
       manual_edit, events, plan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET end_at = excluded.end_at, end_reason = excluded.end_reason,
       wake_result = excluded.wake_result, snooze_count = excluded.snooze_count,
       mission_done_at = excluded.mission_done_at, sleep_day = excluded.sleep_day,
       pickups_count = excluded.pickups_count, pass_used = excluded.pass_used,
       unknown_periods = excluded.unknown_periods, question_needed = excluded.question_needed,
       question_answer = excluded.question_answer, onset_at = excluded.onset_at,
       est_sleep_min = excluded.est_sleep_min, score_parts = excluded.score_parts,
       score = excluded.score, star = excluded.star, counted_for_star = excluded.counted_for_star,
       manual_edit = excluded.manual_edit, events = excluded.events, plan = excluded.plan`,
    [
      n.id, n.kind, Number(n.lateStart), n.startAt, n.endAt, n.endReason, n.wakeResult, n.snoozeCount,
      n.missionDoneAt, n.sleepDay, n.pickups, Number(n.passUsed), JSON.stringify(n.unknown),
      Number(n.questionNeeded), n.answer, n.onsetAt, n.estSleepMin,
      n.parts ? JSON.stringify(n.parts) : null, n.score, n.star, Number(n.countedForStar),
      Number(n.manualEdit), JSON.stringify(n.events), JSON.stringify(n.plan),
    ],
  );
}

export async function activeNight(db: DatabaseAdapter): Promise<NightRow | null> {
  const rows = await db.all<NightDbRow>(
    'SELECT * FROM nights WHERE end_at IS NULL ORDER BY start_at DESC LIMIT 1',
  );
  return rows[0] ? toNight(rows[0]) : null;
}

export async function getNight(db: DatabaseAdapter, id: string): Promise<NightRow | null> {
  const rows = await db.all<NightDbRow>('SELECT * FROM nights WHERE id = ?', [id]);
  return rows[0] ? toNight(rows[0]) : null;
}

/** Finished nights and naps, oldest first. */
export async function finishedNights(db: DatabaseAdapter, fromDay?: string): Promise<NightRow[]> {
  const rows = await db.all<NightDbRow>(
    'SELECT * FROM nights WHERE end_at IS NOT NULL AND sleep_day >= ? ORDER BY end_at ASC',
    [fromDay ?? '0000-00-00'],
  );
  return rows.map(toNight);
}

export async function deleteNight(db: DatabaseAdapter, id: string): Promise<void> {
  await db.run('DELETE FROM nights WHERE id = ?', [id]);
}

export interface PhoneUse {
  start: string;
  end: string;
  kind: 'use' | 'away';
  pickup: boolean;
}

export async function savePhoneUse(db: DatabaseAdapter, nightId: string, list: PhoneUse[]): Promise<void> {
  await db.run('DELETE FROM phone_use WHERE night_id = ?', [nightId]);
  for (const use of list) {
    await db.run(
      'INSERT OR REPLACE INTO phone_use (night_id, start_at, end_at, kind, counted_as_pickup) VALUES (?, ?, ?, ?, ?)',
      [nightId, use.start, use.end, use.kind, Number(use.pickup)],
    );
  }
}

export async function phoneUse(db: DatabaseAdapter, nightId: string): Promise<PhoneUse[]> {
  const rows = await db.all<{ start_at: string; end_at: string; kind: 'use' | 'away'; counted_as_pickup: number }>(
    'SELECT * FROM phone_use WHERE night_id = ? ORDER BY start_at',
    [nightId],
  );
  return rows.map((r) => ({ start: r.start_at, end: r.end_at, kind: r.kind, pickup: r.counted_as_pickup === 1 }));
}
