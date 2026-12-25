// Turns config/rules.ts into the shapes the domain functions expect.
import { rules } from '../../config/rules';
import type { MilestoneRules, ScoreRules, SleepRules, StarRules, StreakRules } from '../domain/calcTypes';
import type { FocusRules } from '../domain/focusSession';
import type { NightRuleSet } from '../domain/nightSession';

const [durationMax, regularityMax, phoneFreeMax, wakeUpMax] = rules.score.parts;

export const partMax = {
  duration: durationMax,
  regularity: regularityMax,
  phoneFree: phoneFreeMax,
  wakeUp: wakeUpMax,
};

export const focusRules: FocusRules = {
  graceMs: rules.focus.graceSeconds * 1000,
  passMs: rules.focus.passMinutes * 60_000,
  gapLimitMin: rules.detection.focusGapLimitMinutes,
};

export const nightRules: NightRuleSet = {
  passMs: rules.night.passMinutes * 60_000,
  pickupMs: rules.detection.pickupAfterSeconds * 1000,
  gapLimitMin: rules.detection.nightGapLimitMinutes,
  nightLimitHours: rules.night.autoEndHours,
  napLimitHours: rules.night.napLimitHours,
  endingAlarmMinHours: rules.night.endingAlarmMinimumAfterStartHours,
};

export const sleepRules: SleepRules = {
  settlingWindowMin: rules.detection.settlingPeriodHours * 60,
  minUseSec: rules.detection.pickupAfterSeconds,
  wakePointMinAfterStartMin: rules.night.wakePointMinimumHours * 60,
  wakePointMaxAfterStartMin: rules.night.wakePointMaximumHours * 60,
  iphoneWakeCapMin: rules.night.iphoneWakeCapHours * 60,
};

export const scoreRules: ScoreRules = {
  durationMaxPoints: durationMax,
  regularityBands: rules.score.regularityStepsMinutes.map((maxGapMin, i) => ({
    maxGapMin,
    points: rules.score.regularityPoints[i] ?? 0,
  })),
  regularityBeyondPoints: rules.score.regularityPoints[rules.score.regularityStepsMinutes.length] ?? 0,
  phoneFreePoints: [phoneFreeMax, phoneFreeMax / 2, 0],
  wakeMissionPoints: wakeUpMax,
  wakeMissionSnoozedPoints: wakeUpMax / 2,
  wakeNoMissionPoints: 0,
  totalMaxPoints: 100,
  missionAfterStopWindowMin: rules.alarms.thirtyMinuteRuleMinutes,
  usualBedtimeNights: 7,
};

export const starRules: StarRules = { minNightMin: rules.night.endingAlarmMinimumAfterStartHours * 60 };
export const streakRules: StreakRules = {
  maxRestNights: rules.other.restNights,
  restWindowDays: rules.other.restPeriodSleepDays,
};
export const milestoneRules: MilestoneRules = { thresholds: [...rules.other.constellationStarMilestones] };
