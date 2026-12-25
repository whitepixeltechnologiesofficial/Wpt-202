// src/domain/report.ts - which sentence the morning report shows (FR-MR-03) and when an ad may show (9.12).

import { addDays, daysBetween } from './timeBridge';
import type { StarResult } from './calcTypes';

export type ScoreBand = 'great' | 'good' | 'okay' | 'rough';

export function scoreBand(score: number): ScoreBand {
  if (score >= 85) return 'great';
  if (score >= 70) return 'good';
  if (score >= 50) return 'okay';
  return 'rough';
}

export interface ScoreParts {
  duration: number;
  regularity: number;
  phoneFree: number;
  wakeUp: number;
  /** True when no alarm was involved, so the wake-up part was not scored. */
  noAlarmInvolved: boolean;
}

export type LowestPart = 'duration' | 'regularity' | 'phoneFree' | 'wakeUp' | null;

/** The part furthest from its maximum. Null when every part is full. Ties: the order below. */
export function lowestPart(
  parts: ScoreParts,
  max: { duration: number; regularity: number; phoneFree: number; wakeUp: number },
): LowestPart {
  const shares: [Exclude<LowestPart, null>, number][] = [
    ['duration', parts.duration / max.duration],
    ['phoneFree', parts.phoneFree / max.phoneFree],
    ['regularity', parts.regularity / max.regularity],
  ];
  if (!parts.noAlarmInvolved) shares.push(['wakeUp', parts.wakeUp / max.wakeUp]);
  let lowest: [LowestPart, number] = [null, 1];
  for (const [name, share] of shares) if (share < lowest[1]) lowest = [name, share];
  return lowest[0];
}

export interface AdInput {
  today: string;
  installDate: string | null;
  lastAdDate: string | null;
  unlocked: boolean;
  /** Only the morning report of the latest night: never history, naps or questions (FR-AD-05). */
  isLatestNightReport: boolean;
  adFreeStart: boolean;
  adFreeDaysAfterInstall: number;
}

export function mayShowAd(input: AdInput): boolean {
  if (!input.unlocked || !input.isLatestNightReport) return false;
  if (input.lastAdDate === input.today) return false;
  if (input.adFreeStart && input.installDate !== null) {
    return daysBetween(addDays(input.installDate, input.adFreeDaysAfterInstall), input.today) > 0;
  }
  return true;
}

/** FR-SU-03: ask once, the morning after the 7th star. */
export function mayAskForRating(starsTotal: number, alreadyAsked: boolean, star: StarResult): boolean {
  return !alreadyAsked && star === 'star' && starsTotal >= 7;
}
