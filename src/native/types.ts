/**
 * What the app needs from the phone. Each platform has its own version of these:
 * platform.android.ts, platform.ios.ts, platform.web.ts (preview) and a fake one in tests.
 */
import type { Platform } from '../domain/calcTypes';
import type { SessionEvent } from '../domain/session';

export interface NativeAlarm {
  id: string;
  time: string;
  repeatDays: number[];
  skipUntil: number | null;
  nextAt: number;
  label: string;
  sound: string;
  vibration: boolean;
  snoozeOn: boolean;
  missionText: string;
}

/** Something an alarm did while the app may have been asleep. */
export interface AlarmFact {
  seq: number;
  alarmId: string;
  type: 'ring' | 'snooze' | 'stop';
  at: number;
  /** The ring this belongs to. */
  ringAt: number;
}

export interface AlarmStatus {
  /** False where the phone cannot ring alarms at all, or permission was refused. */
  allowed: boolean;
  exact: boolean;
  fullScreen: boolean;
  /** 0 to 100, or null when the phone does not say. */
  volumePercent: number | null;
}

export type AlarmFix = 'alarms' | 'exact' | 'fullScreen' | 'volume';

export interface AlarmPort {
  /**
   * native: the phone reports every ring and the app's own ring screen shows (Android).
   * system: Apple's alarm screen rings; rings are worked out from the schedule (iPhone).
   * app: the open app rings by itself (web preview and tests).
   */
  mode: 'native' | 'system' | 'app';
  sync(alarms: NativeAlarm[]): Promise<void>;
  facts(): Promise<AlarmFact[]>;
  acknowledge(seq: number): Promise<void>;
  /** [system] ids that are ringing right now. */
  ringingIds(): Promise<string[]>;
  /** App mode only: start the sound for a ring. */
  startSound(sound: string): void;
  /** The mission is done (or the ring ended): silence, now. */
  stop(alarmId: string): Promise<void>;
  snooze(alarm: NativeAlarm, until: number): Promise<void>;
  /** The user is typing or shaking: lower the volume to 30% for a while (FR-AL-12). */
  missionInput(): void;
  status(): Promise<AlarmStatus>;
  request(fix: AlarmFix): Promise<void>;
  previewSound(sound: string): Promise<void>;
  clear(): Promise<void>;
}

export interface SessionStart {
  id: string;
  kind: 'focus' | 'night' | 'nap';
  startAt: number;
  /** Focus: planned end. Night and nap: the automatic end. */
  endAt: number;
  passMs: number;
  graceMs: number;
  wakePoint: number | null;
  hasEndingAlarm: boolean;
  blocked: string[];
  allowed: string[];
  sessionSound: boolean;
}

export interface BlockingStatus {
  usageAccess: boolean;
  overlay: boolean;
}

export interface LauncherApp {
  packageName: string;
  label: string;
  icon: string;
}

export interface SessionPort {
  platform: Platform;
  /** A native monitor watches the session even when the app is closed (Android). */
  monitored: boolean;
  /** Steady clock that phone clock changes cannot move, plus an id that changes on restart. */
  steadyClock(): { mono: number | null; boot: string };
  start(session: SessionStart): Promise<void>;
  /** Keeps the plan right after an alarm is edited during a night (FR-SE-02). */
  update(session: Pick<SessionStart, 'wakePoint' | 'hasEndingAlarm'>): Promise<void>;
  stop(): Promise<void>;
  pass(start: boolean): Promise<void>;
  /** Restarts the monitor if the phone stopped it, and records that it was missing. */
  ensureRunning(): Promise<void>;
  events(sessionId: string): Promise<SessionEvent[]>;
  isCallActive(): boolean;
  blockingSupported: boolean;
  blockingStatus(): BlockingStatus;
  openUsageAccess(): void;
  openOverlayAccess(): void;
  launcherApps(): Promise<LauncherApp[]>;
  neverBlockable(): Promise<string[]>;
  setDimmed(dimmed: boolean): Promise<void>;
  clear(): Promise<void>;
}

export interface NotifyPort {
  allowed(): Promise<boolean>;
  request(): Promise<boolean>;
  /** at = null shows it straight away. */
  show(id: string, body: string, at: number | null, channel: 'sessions' | 'reminders'): Promise<void>;
  cancel(id: string): Promise<void>;
  /** True once when the app was opened by tapping the bedtime reminder. */
  openedByReminder(): Promise<boolean>;
}

export interface DevicePort {
  brand: string;
  model: string;
  os: string;
  appVersion: string;
  isUnlocked(): boolean;
  openAppSettings(): void;
  openEmail(to: string, subject: string, body: string): Promise<boolean>;
  openUrl(url: string): Promise<void>;
  copy(text: string): Promise<void>;
  askForRating(): Promise<void>;
  haptic(kind: 'success' | 'light' | 'error'): void;
}

export interface NativePorts {
  alarm: AlarmPort;
  session: SessionPort;
  notify: NotifyPort;
  device: DevicePort;
}
