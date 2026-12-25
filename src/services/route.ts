// Which screen must be open right now (Tech Architecture 10.1, step 8). Pure, so it can be tested.
import type { Snapshot } from './types';

export interface RequiredRoute {
  /** Where to go. */
  path: string;
  /** Paths the user may also be on, for example Alarms and Settings during a night (FR-NI-03). */
  also: string[];
}

export function resolveRoute(s: Snapshot, showsOwnRingScreen: boolean): RequiredRoute | null {
  if (!s.settings.onboarding_done) return { path: '/onboarding', also: [] };
  if (s.ring) {
    if (s.ring.state === 'ringing' && showsOwnRingScreen) return { path: '/alarm/ringing', also: ['/alarm/mission'] };
    return { path: '/alarm/mission', also: [] };
  }
  if (s.focus) {
    if (s.focus.status === 'question') return { path: '/focus/question', also: [] };
    return { path: '/focus/running', also: [] };
  }
  if (s.night) {
    if (s.night.needsAnswer) return { path: '/night/question', also: [] };
    return { path: '/night/running', also: ['/alarms', '/alarm/edit', '/alarm/mission', '/settings'] };
  }
  if (s.focusResult) return { path: '/focus/result', also: [] };
  if (s.pendingReportId) return { path: `/report/${s.pendingReportId}`, also: ['/report'] };
  return null;
}
