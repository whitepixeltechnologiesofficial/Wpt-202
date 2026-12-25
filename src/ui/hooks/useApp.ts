import { useSyncExternalStore } from 'react';
import { store } from '../../services';
import type { Snapshot } from '../../services';

/** The current state of the app. Null only for the moment before the first load. */
export const useSnapshot = (): Snapshot | null => useSyncExternalStore(store.subscribe, store.get, store.get);

/** For screens, which are only shown once the app is ready. */
export function useApp(): Snapshot {
  const snapshot = useSnapshot();
  if (!snapshot) throw new Error('Screen opened before the app was ready');
  return snapshot;
}
