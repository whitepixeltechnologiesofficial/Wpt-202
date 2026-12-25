/** Keeps the right screen open: a ringing alarm, a running session, a question or a new report. */
import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { resolveRoute } from '../../services';
import { useSnapshot } from '../hooks/useApp';

/** Screens that only make sense while something is going on. */
const MOMENTS = ['/onboarding', '/focus/running', '/focus/question', '/focus/result', '/night/running', '/night/question', '/alarm/ringing'];

const isAt = (path: string, target: string) => path === target || path.startsWith(`${target}/`);

export function Gate() {
  const snapshot = useSnapshot();
  const path = usePathname();
  const router = useRouter();
  const required = snapshot ? resolveRoute(snapshot, Platform.OS === 'web') : null;
  const target = required?.path ?? null;
  const also = required?.also.join('|') ?? '';

  useEffect(() => {
    if (!snapshot) return;
    if (target !== null) {
      const allowed = path === target || also.split('|').some((p) => p !== '' && isAt(path, p));
      if (!allowed) router.dismissTo(target as never);
    } else if (MOMENTS.some((p) => isAt(path, p))) {
      router.dismissTo('/');
    }
    // Only a new destination or a new place may move the user, not every tick of the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, also, path, snapshot === null]);
  return null;
}
