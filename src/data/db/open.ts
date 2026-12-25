/** Opens the database on Android and iPhone. The web preview uses open.web.ts. */
import type { DatabaseAdapter } from './adapter';
import { ExpoSQLiteAdapter } from './adapter';

export async function openDatabase(): Promise<DatabaseAdapter> {
  const SQLite = await import('expo-sqlite');
  const directory = await privateDirectory();
  const db = directory
    ? await SQLite.openDatabaseAsync('wpt-data.db', undefined, directory)
    : await SQLite.openDatabaseAsync('wpt-data.db');
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  return new ExpoSQLiteAdapter(db);
}

/** [iPhone] A folder that is left out of iCloud and computer backups (FR-PR-08). */
async function privateDirectory(): Promise<string | undefined> {
  if (process.env.EXPO_OS !== 'ios') return undefined;
  const { requireOptionalNativeModule } = await import('expo-modules-core');
  const lifecycle = requireOptionalNativeModule<{ dataDirectory(): string }>('LifecycleState');
  return lifecycle?.dataDirectory();
}
