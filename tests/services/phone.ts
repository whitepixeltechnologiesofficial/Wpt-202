// A pretend phone for the service tests. It records facts exactly as the native code does.
import { clock } from '../../src/services/clock';
import { iso } from '../../src/services/context';
import { useAdapterForTests } from '../../src/data/db/adapter';
import { TestSQLiteAdapter } from '../../src/data/db/testAdapter';
import { runMigrations } from '../../src/data/db';
import { setPortsForTests } from '../../src/native';
import type { AlarmFact, NativeAlarm, NativePorts, SessionStart } from '../../src/native/types';
import type { SessionEvent, SessionEventType, AppClass } from '../../src/domain/session';
import * as app from '../../src/services';
import { resetForTests } from '../../src/services/engine';

let time = 0;
clock.now = () => time;

export const at = (text: string): number => new Date(text).getTime();

export class Phone {
  alarms: NativeAlarm[] = [];
  ringing: { alarm: NativeAlarm; ringAt: number } | null = null;
  snoozed: { alarm: NativeAlarm; ringAt: number; until: number } | null = null;
  facts: AlarmFact[] = [];
  session: SessionStart | null = null;
  events: SessionEvent[] = [];
  serviceAlive = true;
  shown = new Map<string, { body: string; at: number | null }>();
  reminderTapped = false;
  call = false;
  /** [iPhone] records Stop presses (FC-1). */
  recordsStop = true;
  private seq = 0;
  private lastBeat = 0;

  constructor(
    readonly platform: 'android' | 'iphone',
    readonly db: TestSQLiteAdapter,
  ) {}

  ports(): NativePorts {
    const android = this.platform === 'android';
    return {
      alarm: {
        mode: android ? 'native' : 'system',
        sync: async (list) => void (this.alarms = list),
        facts: async () => [...this.facts],
        acknowledge: async (seq) => void (this.facts = this.facts.filter((f) => f.seq > seq)),
        ringingIds: async () => (this.ringing ? [this.ringing.alarm.id] : []),
        startSound: () => undefined,
        stop: async () => {
          this.ringing = null;
          this.snoozed = null;
        },
        snooze: async (alarm, until) => {
          this.snoozed = { alarm, ringAt: this.ringing?.ringAt ?? time, until };
          this.ringing = null;
        },
        missionInput: () => undefined,
        status: async () => ({ allowed: true, exact: true, fullScreen: true, volumePercent: 80 }),
        request: async () => undefined,
        previewSound: async () => undefined,
        clear: async () => {
          this.alarms = [];
          this.ringing = null;
          this.snoozed = null;
        },
      },
      session: {
        platform: this.platform,
        monitored: android,
        steadyClock: () => ({ mono: time - 1_000_000, boot: 'a' }),
        start: async (s) => {
          this.session = s;
          this.events = [];
          this.serviceAlive = true;
          this.lastBeat = time;
        },
        update: async (u) => void (this.session = this.session && { ...this.session, ...u }),
        stop: async () => void (this.session = null),
        pass: async (start) => this.note(start ? 'pass_start' : 'pass_end'),
        ensureRunning: async () => {
          if (android && this.session && !this.serviceAlive) {
            this.serviceAlive = true;
            this.events.push({ at: time, type: 'service_missing' });
          }
        },
        events: async () => (android ? [...this.events] : []),
        isCallActive: () => this.call,
        blockingSupported: android,
        blockingStatus: () => ({ usageAccess: android, overlay: android }),
        openUsageAccess: () => undefined,
        openOverlayAccess: () => undefined,
        launcherApps: async () => [
          { packageName: 'com.chat', label: 'Chat', icon: '' },
          { packageName: 'com.dialer', label: 'Phone', icon: '' },
        ],
        neverBlockable: async () => ['com.dialer'],
        setDimmed: async () => undefined,
        clear: async () => void (this.events = []),
      },
      notify: {
        allowed: async () => true,
        request: async () => true,
        show: async (id, body, when) => void this.shown.set(id, { body, at: when }),
        cancel: async (id) => void this.shown.delete(id),
        openedByReminder: async () => {
          const tapped = this.reminderTapped;
          this.reminderTapped = false;
          return tapped;
        },
      },
      device: {
        brand: 'google', model: 'Test', os: 'Test 1', appVersion: '1.0.0',
        isUnlocked: () => true,
        openAppSettings: () => undefined,
        openEmail: async () => true,
        openUrl: async () => undefined,
        copy: async () => undefined,
        askForRating: async () => undefined,
        haptic: () => undefined,
      },
    };
  }

  note(type: SessionEventType, cls?: AppClass): void {
    if (this.platform === 'android' && this.session && this.serviceAlive) {
      this.events.push(cls ? { at: time, type, cls } : { at: time, type });
    }
  }

  /** Time passes: heartbeats beat, alarms ring and sessions end, without the app being open. */
  passTo(target: number, options: { beating?: boolean } = {}): void {
    const beating = options.beating ?? true;
    for (;;) {
      const beatEvery = this.session?.kind === 'focus' ? 10 * 60_000 : 30 * 60_000;
      const beat = this.session && this.serviceAlive && beating ? this.lastBeat + beatEvery : Infinity;
      const alarm = [...this.alarms].sort((a, b) => a.nextAt - b.nextAt)[0];
      const ring = alarm && !this.ringing ? alarm.nextAt : Infinity;
      const snoozeEnd = this.snoozed?.until ?? Infinity;
      const focusEnd = this.platform === 'android' && this.serviceAlive && beating && this.session?.kind === 'focus' && !this.events.some((e) => e.type === 'session_end') ? this.session.endAt : Infinity;
      const next = Math.min(beat, ring, snoozeEnd, focusEnd);
      if (next > target) break;
      time = Math.max(time, next);
      if (next === snoozeEnd && this.snoozed) {
        this.ringing = { alarm: this.snoozed.alarm, ringAt: this.snoozed.ringAt };
        this.snoozed = null;
      } else if (next === ring && alarm) {
        this.ringing = { alarm, ringAt: next };
        if (this.platform === 'android') this.facts.push({ seq: ++this.seq, alarmId: alarm.id, type: 'ring', at: next, ringAt: next });
        this.alarms = this.alarms.map((a) => (a.id === alarm.id ? { ...a, nextAt: a.repeatDays.length ? next + 86_400_000 : Infinity } : a));
      } else if (next === focusEnd) this.note('session_end');
      else {
        this.note('heartbeat');
        this.lastBeat = next;
      }
    }
    time = target;
  }

  /** [iPhone] Stop pressed on Apple's alarm screen. */
  pressStop(): void {
    if (!this.ringing) throw new Error('nothing is ringing');
    if (this.recordsStop) {
      this.facts.push({ seq: ++this.seq, alarmId: this.ringing.alarm.id, type: 'stop', at: time, ringAt: this.ringing.ringAt });
    }
    this.ringing = null;
  }

  /** [Android] Locks the phone, as most nights begin. */
  lock(): void {
    this.note('screen_off');
  }
  unlockTo(cls: AppClass): void {
    this.note('screen_on');
    this.note('unlock');
    this.note('front', cls);
  }
}

export const now = (): number => time;
export const setNow = (value: number): void => {
  time = value;
};

let open: TestSQLiteAdapter | null = null;

/** A fresh install on the given day, set up with the default times (11 pm and 7 am). */
export async function freshPhone(platform: 'android' | 'iphone', start: string, setup = true): Promise<Phone> {
  open?.close();
  open = new TestSQLiteAdapter();
  await runMigrations(open);
  useAdapterForTests(open);
  time = at(start);
  const phone = new Phone(platform, open);
  setPortsForTests(phone.ports());
  resetForTests();
  await app.init();
  if (setup) {
    await app.saveFirstTimes('23:00', '07:00', true);
    await app.finishOnboarding();
  }
  return phone;
}

/** Closes the app completely and opens it again. */
export async function relaunch(phone: Phone): Promise<void> {
  setPortsForTests(phone.ports());
  resetForTests();
  await app.init();
}

export const snap = () => {
  const s = app.store.get();
  if (!s) throw new Error('no snapshot');
  return s;
};

export async function removeAlarms(): Promise<void> {
  for (const alarm of snap().alarms) {
    if ((await app.changeAlarm(alarm.id, null)) === 'mission_needed') await app.applyPendingChange();
  }
}

export async function report() {
  const id = snap().pendingReportId;
  if (!id) throw new Error('no report is waiting');
  const view = await app.getReport(id);
  if (!view) throw new Error('report missing');
  return view;
}

export const clockText = (value: string | null): string => (value ?? '').slice(11, 16);
export { app, iso };
