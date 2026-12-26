/**
 * Remembers how far a wake-up mission is. If Android rebuilds the screen while the alarm rings, the
 * same sum and the same shakes are still there. Only the newest mission is kept, and only in memory.
 */
interface Saved {
  key: string;
  values: Map<string, unknown>;
}

let saved: Saved | null = null;

/** `key` is null for missions that always start fresh, such as saving a protected change. */
export function recall<T>(key: string | null, name: string, start: () => T): T {
  if (key === null) return start();
  if (saved?.key !== key) saved = { key, values: new Map() };
  if (!saved.values.has(name)) saved.values.set(name, start());
  return saved.values.get(name) as T;
}

export function remember(key: string | null, name: string, value: unknown): void {
  if (key !== null && saved?.key === key) saved.values.set(name, value);
}
