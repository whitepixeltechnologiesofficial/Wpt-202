
import { getDatabase } from './index';
import type { DatabaseAdapter } from './adapter';

const TABLES_TO_CLEAR = [
  'alarm_rings',
  'app_flags',
  'phone_use',
  'device_events',
  'focus_sessions',
  'nights',
  'alarms',
  'block_lists',
  'streaks',
  'milestones',
  'ad_state',
  'settings',
] as const;

export async function deleteAllData(
  database?: DatabaseAdapter,
): Promise<void> {
  const db = database ?? await getDatabase();

  await db.transaction(async (transaction) => {
    for (const table of TABLES_TO_CLEAR) {
      await transaction.exec(`DELETE FROM ${table};`);
    }
  });

  // Alarms, native stores and notifications are cleared by services/deleteAll.ts.
}
