import type { DatabaseAdapter } from '../adapter';

/**
 * Version 3: what a running session needs to survive the app being closed.
 *  - focus_sessions.plan / nights.plan: the settings the session started with (FR-SE-02)
 *  - nights.events: recorded facts of the night (focus already has leave_events)
 *  - alarms.skip_until: "Skip next alarm" without changing the alarm
 *  - alarm_rings: every ring, with its snoozes and how it was stopped
 *  - app_flags: small things to remember, such as a report that has not been opened yet
 */
export async function migrate003Sessions(db: DatabaseAdapter): Promise<void> {
  await db.exec(`
    ALTER TABLE focus_sessions ADD COLUMN plan TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE nights ADD COLUMN plan TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE nights ADD COLUMN events TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE alarms ADD COLUMN skip_until TEXT;

    CREATE TABLE IF NOT EXISTS alarm_rings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alarm_id TEXT NOT NULL,
      at TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('ringing', 'snoozed', 'owed', 'done', 'stopped')),
      snoozes INTEGER NOT NULL DEFAULT 0,
      snooze_until TEXT,
      stopped_at TEXT,
      done_at TEXT,
      mission_type TEXT NOT NULL,
      level INTEGER NOT NULL,
      count INTEGER NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      snooze_on INTEGER NOT NULL DEFAULT 0,
      UNIQUE (alarm_id, at)
    );

    CREATE TABLE IF NOT EXISTS app_flags (
      name TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    UPDATE settings SET allowance_min = 15 WHERE allowance_min = 60 AND onboarding_done = 0;
    UPDATE settings SET focus_goal_min = 0 WHERE focus_goal_min = 60 AND onboarding_done = 0;
  `);
}
