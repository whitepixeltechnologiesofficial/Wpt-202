// Streaks, milestones, block lists, ad state, alarm rings and small flags.
import type { DatabaseAdapter } from '../db/adapter';
import type { NightStreakState } from '../../domain/streaks';

export interface Streaks {
  night: NightStreakState;
  focusBest: number;
}

export async function getStreaks(db: DatabaseAdapter): Promise<Streaks> {
  const rows = await db.all<{
    night_current: number;
    night_best: number;
    focus_best: number;
    rest_nights_used: string;
    last_evaluated_day: string | null;
  }>('SELECT * FROM streaks WHERE id = 1');
  const row = rows[0];
  return {
    night: {
      current: row?.night_current ?? 0,
      best: row?.night_best ?? 0,
      restSleepDaysUsed: row ? (JSON.parse(row.rest_nights_used) as string[]) : [],
      lastEvaluatedDay: row?.last_evaluated_day ?? null,
    },
    focusBest: row?.focus_best ?? 0,
  };
}

export async function saveStreaks(
  db: DatabaseAdapter,
  streaks: Streaks & { focusCurrent: number },
): Promise<void> {
  await db.run(
    `INSERT OR REPLACE INTO streaks (id, night_current, night_best, focus_current, focus_best,
       rest_nights_used, last_evaluated_day) VALUES (1, ?, ?, ?, ?, ?, ?)`,
    [
      streaks.night.current, streaks.night.best, streaks.focusCurrent, streaks.focusBest,
      JSON.stringify(streaks.night.restSleepDaysUsed), streaks.night.lastEvaluatedDay,
    ],
  );
}

export async function getStarsTotal(db: DatabaseAdapter): Promise<number> {
  const rows = await db.all<{ stars_total: number }>('SELECT stars_total FROM milestones WHERE id = 1');
  return rows[0]?.stars_total ?? 0;
}

export async function saveMilestones(db: DatabaseAdapter, total: number, unlocked: number[]): Promise<void> {
  await db.run('INSERT OR REPLACE INTO milestones (id, stars_total, constellations_unlocked) VALUES (1, ?, ?)', [
    total,
    JSON.stringify(unlocked),
  ]);
}

export type BlockListName = 'focus' | 'night' | 'allowed';
export type BlockLists = Record<BlockListName, string[]>;

export async function getBlockLists(db: DatabaseAdapter): Promise<BlockLists> {
  const lists: BlockLists = { focus: [], night: [], allowed: [] };
  const rows = await db.all<{ list: BlockListName; package_name: string }>('SELECT * FROM block_lists');
  for (const row of rows) lists[row.list].push(row.package_name);
  return lists;
}

export async function setBlockList(db: DatabaseAdapter, list: BlockListName, packages: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM block_lists WHERE list = ?', [list]);
    for (const name of new Set(packages)) {
      await tx.run('INSERT INTO block_lists (list, package_name) VALUES (?, ?)', [list, name]);
    }
  });
}

export async function getLastAdDate(db: DatabaseAdapter): Promise<string | null> {
  const rows = await db.all<{ last_ad_shown_date: string | null }>('SELECT last_ad_shown_date FROM ad_state WHERE id = 1');
  return rows[0]?.last_ad_shown_date ?? null;
}

export async function setLastAdDate(db: DatabaseAdapter, day: string): Promise<void> {
  await db.run(
    `INSERT INTO ad_state (id, last_ad_shown_date) VALUES (1, ?)
     ON CONFLICT(id) DO UPDATE SET last_ad_shown_date = excluded.last_ad_shown_date`,
    [day],
  );
}

export type RingState = 'ringing' | 'snoozed' | 'owed' | 'done' | 'stopped';

export interface RingRow {
  id: number;
  alarmId: string;
  at: string;
  state: RingState;
  snoozes: number;
  snoozeUntil: string | null;
  stoppedAt: string | null;
  doneAt: string | null;
  missionType: 'maths' | 'shake';
  level: number;
  count: number;
  label: string;
  snoozeOn: boolean;
}

interface RingDbRow {
  id: number;
  alarm_id: string;
  at: string;
  state: RingState;
  snoozes: number;
  snooze_until: string | null;
  stopped_at: string | null;
  done_at: string | null;
  mission_type: 'maths' | 'shake';
  level: number;
  count: number;
  label: string;
  snooze_on: number;
}

const toRing = (r: RingDbRow): RingRow => ({
  id: r.id,
  alarmId: r.alarm_id,
  at: r.at,
  state: r.state,
  snoozes: r.snoozes,
  snoozeUntil: r.snooze_until,
  stoppedAt: r.stopped_at,
  doneAt: r.done_at,
  missionType: r.mission_type,
  level: r.level,
  count: r.count,
  label: r.label,
  snoozeOn: r.snooze_on === 1,
});

export async function addRing(db: DatabaseAdapter, r: Omit<RingRow, 'id'>): Promise<void> {
  await db.run(
    `INSERT OR IGNORE INTO alarm_rings (alarm_id, at, state, snoozes, snooze_until, stopped_at, done_at,
       mission_type, level, count, label, snooze_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      r.alarmId, r.at, r.state, r.snoozes, r.snoozeUntil, r.stoppedAt, r.doneAt, r.missionType, r.level,
      r.count, r.label, Number(r.snoozeOn),
    ],
  );
}

export async function updateRing(db: DatabaseAdapter, r: RingRow): Promise<void> {
  await db.run(
    'UPDATE alarm_rings SET state = ?, snoozes = ?, snooze_until = ?, stopped_at = ?, done_at = ? WHERE id = ?',
    [r.state, r.snoozes, r.snoozeUntil, r.stoppedAt, r.doneAt, r.id],
  );
}

/** The ring that still needs its mission, oldest first. */
export async function openRings(db: DatabaseAdapter): Promise<RingRow[]> {
  const rows = await db.all<RingDbRow>(
    "SELECT * FROM alarm_rings WHERE state IN ('ringing', 'snoozed', 'owed') ORDER BY id",
  );
  return rows.map(toRing);
}

export async function recentRings(db: DatabaseAdapter, limit = 40): Promise<RingRow[]> {
  const rows = await db.all<RingDbRow>('SELECT * FROM alarm_rings ORDER BY id DESC LIMIT ?', [limit]);
  return rows.map(toRing).reverse();
}

export async function getFlags(db: DatabaseAdapter): Promise<Record<string, string>> {
  const rows = await db.all<{ name: string; value: string }>('SELECT * FROM app_flags');
  return Object.fromEntries(rows.map((r) => [r.name, r.value]));
}

export async function setFlag(db: DatabaseAdapter, name: string, value: string | null): Promise<void> {
  if (value === null) await db.run('DELETE FROM app_flags WHERE name = ?', [name]);
  else await db.run('INSERT OR REPLACE INTO app_flags (name, value) VALUES (?, ?)', [name, value]);
}
