/**
 * Web preview only: a real SQLite database running in the browser, kept in this browser.
 * Phones never use this file.
 */
import initSqlJs from 'sql.js/dist/sql-asm.js';
import type { DatabaseAdapter, SqlValue } from './adapter';

const STORE = 'wpt202a-preview';

function idb<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(STORE, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('db');
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const request = work(open.result.transaction('db', mode).objectStore('db'));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
      };
    } catch {
      resolve(undefined); // private browsing: the preview still works, it just forgets
    }
  });
}

export async function openDatabase(): Promise<DatabaseAdapter> {
  const SQL = await initSqlJs();
  const saved = await idb<Uint8Array>('readonly', (s) => s.get('main') as IDBRequest<Uint8Array>);
  const db = new SQL.Database(saved);
  db.run('PRAGMA foreign_keys = ON;');
  let inTransaction = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const persist = () => {
    if (inTransaction || timer) return;
    timer = setTimeout(() => {
      timer = null;
      const bytes = db.export();
      db.run('PRAGMA foreign_keys = ON;');
      void idb('readwrite', (s) => s.put(bytes, 'main'));
    }, 250);
  };

  const adapter: DatabaseAdapter = {
    async exec(sql) {
      db.exec(sql);
      persist();
    },
    async run(sql, params: SqlValue[] = []) {
      db.run(sql, params);
      persist();
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      const statement = db.prepare(sql);
      const rows: T[] = [];
      try {
        statement.bind(params);
        while (statement.step()) rows.push(statement.getAsObject() as T);
      } finally {
        statement.free();
      }
      return rows;
    },
    async transaction(work) {
      db.run('BEGIN');
      inTransaction = true;
      try {
        const result = await work(adapter);
        db.run('COMMIT');
        return result;
      } catch (error) {
        db.run('ROLLBACK');
        throw error;
      } finally {
        inTransaction = false;
        persist();
      }
    },
  };
  return adapter;
}
