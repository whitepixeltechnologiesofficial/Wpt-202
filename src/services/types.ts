// What screens can see. Screens import only from src/services (Tech Architecture 2).
import type { EndReason, NightKind, Platform, StarResult } from '../domain/calcTypes';
import type { FocusStatus } from '../domain/focusSession';
import type { NightStartChoice } from '../domain/nightSession';
import type { Alarm } from '../data/repos/alarms';
import type { AppSettings } from '../data/repos/settings';
import type { NightRow, PhoneUse, StoredScore } from '../data/repos/sessions';
import type { BlockListName, BlockLists, RingRow } from '../data/repos/state';
import type { AlarmStatus, BlockingStatus, LauncherApp } from '../native/types';

export type {
  Alarm, AlarmStatus, AppSettings, BlockingStatus, BlockListName, BlockLists, EndReason, FocusStatus,
  LauncherApp, NightKind, NightRow, NightStartChoice, PhoneUse, Platform, RingRow, StarResult, StoredScore,
};

export type ConstellationName = 'sprout' | 'lantern' | 'great';

export interface SceneData {
  flowers: { seed: number; plannedMin: number; bud: boolean }[];
  stars: { seed: number; faint: boolean }[];
  constellations: ConstellationName[];
}

export interface FocusView {
  id: string;
  plannedMin: number;
  seed: number;
  status: FocusStatus;
  progress: number;
  remainingMs: number;
  graceEndsAt: number | null;
  passEndsAt: number | null;
  passUsed: boolean;
}

export interface FocusResultView {
  id: string;
  plannedMin: number;
  seed: number;
  bloom: boolean;
  rare: boolean;
  sizeClass: string;
}

export interface NightView {
  id: string;
  kind: NightKind;
  startAt: number;
  passUsed: boolean;
  passEndsAt: number | null;
  /** The night has ended and S-42 must be answered first. */
  needsAnswer: boolean;
  /** Under 3 hours so far: S-22 warns first (never for naps). */
  tooShortForStar: boolean;
  earlyAlarmDone: boolean;
  noAlarmSoon: boolean;
}

export interface HomeView {
  focusTodayMin: number;
  nextAlarmAt: number | null;
  nightStreak: number;
  lastNight: { id: string; score: number; sleepMin: number; star: StarResult } | null;
  showNoNight: boolean;
  scene: SceneData;
  showBlockingCard: boolean;
  showPhoneSetupCard: boolean;
}

export interface Snapshot {
  ready: boolean;
  now: number;
  platform: Platform;
  /** Night theme on Home, tabs and settings (FR-HM-06). */
  nightTime: boolean;
  startChoice: NightStartChoice;
  settings: AppSettings;
  alarms: Alarm[];
  /** An alarm that still needs its mission. */
  ring: RingRow | null;
  focus: FocusView | null;
  focusResult: FocusResultView | null;
  night: NightView | null;
  /** A finished report that has not been opened yet. */
  pendingReportId: string | null;
  /** Constellations to celebrate once (S-70). */
  celebrate: ConstellationName | null;
  home: HomeView;
  /** One-off message, such as "End your nap to start your night." */
  notice: 'reminderDuringFocus' | 'reminderDuringNap' | 'blockingLost' | null;
}

export interface HistoryNight {
  id: string;
  kind: NightKind;
  minutes: number;
  score: number | null;
  star: StarResult | null;
}
export interface HistoryDay {
  day: string;
  focusMin: number;
  flowers: number;
  buds: number;
  nights: HistoryNight[];
}
export interface HistoryView {
  days: HistoryDay[];
  nightStreak: { current: number; best: number };
  focusStreak: { current: number; best: number };
}

export interface ReportView {
  night: NightRow;
  use: PhoneUse[];
  wakeAt: number;
  nightStreak: number;
  isLatest: boolean;
  scene: SceneData;
  band: 'great' | 'good' | 'okay' | 'rough' | null;
  lowest: 'duration' | 'regularity' | 'phoneFree' | 'wakeUp' | null;
  scoringPickups: number;
  sleepGoalMin: number;
  partMax: { duration: number; regularity: number; phoneFree: number; wakeUp: number };
}

export interface AlbumMonth extends SceneData {
  month: string;
  bloomCount: number;
  starCount: number;
}

export type SaveAlarmResult = 'saved' | 'mission_needed' | 'duplicate' | 'limit' | 'locked' | 'failed';
