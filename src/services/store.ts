// The one shared state screens read. A tiny store, so no extra package is needed.
import type { Snapshot } from './types';

type Listener = () => void;
let current: Snapshot | null = null;
const listeners = new Set<Listener>();

export const store = {
  get: (): Snapshot | null => current,
  set(next: Snapshot | null): void {
    current = next;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

let queue: Promise<unknown> = Promise.resolve();

/** Runs jobs strictly one after another, so two taps can never write over each other. */
export function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}
