/** Android and iPhone. The web preview uses platform.web.ts. */
import { createAudioPlayer } from 'expo-audio';
import type { AudioPlayer } from 'expo-audio';
import * as Application from 'expo-application';
import * as Brightness from 'expo-brightness';
import * as Clipboard from 'expo-clipboard';
import * as Device from 'expo-device';
import * as Haptics from 'expo-haptics';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { AndroidImportance } from 'expo-notifications';
import * as Notifications from 'expo-notifications';
import * as StoreReview from 'expo-store-review';
import { Linking, Platform } from 'react-native';

import { rules } from '../../config/rules';
import { t } from '../text';
import type { SessionEvent } from '../domain/session';
import { soundFiles } from './sounds';
import type {
  AlarmFact, AlarmFix, AlarmPort, DevicePort, LauncherApp, NativePorts, NotifyPort, SessionPort,
} from './types';

const PREVIEW_SECONDS = 6;
let previewPlayer: AudioPlayer | null = null;

async function previewSound(sound: string): Promise<void> {
  previewPlayer?.remove();
  const file = soundFiles[sound];
  if (file === undefined) return;
  const player = createAudioPlayer(file);
  previewPlayer = player;
  player.play();
  setTimeout(() => {
    if (previewPlayer === player) {
      player.remove();
      previewPlayer = null;
    }
  }, PREVIEW_SECONDS * 1000);
}

// ---------------------------------------------------------------------------
// Android
// ---------------------------------------------------------------------------

interface AlarmEngineModule {
  configure(texts: Record<string, string>, values: Record<string, number>): void;
  sync(alarms: string): void;
  facts(): string;
  acknowledge(seq: number): void;
  stop(): void;
  snooze(alarmId: string, until: number): void;
  missionInput(): void;
  status(): { exact: boolean; fullScreen: boolean; volumePercent: number };
  request(kind: string): void;
  clear(): void;
  isUnlocked(): boolean;
}

interface SessionMonitorModule {
  setTexts(texts: Record<string, string>): void;
  start(session: string): void;
  update(plan: string): void;
  stop(): void;
  pass(start: boolean): void;
  ensureRunning(): void;
  events(sessionId: string): string;
  clear(): void;
  steadyClock(): { mono: number; boot: string };
  callActive(): boolean;
  blockingStatus(): { usageAccess: boolean; overlay: boolean };
  openUsageAccess(): void;
  openOverlayAccess(): void;
  neverBlockable(): Promise<string[]>;
}

function need<T>(name: string): T {
  const module = requireOptionalNativeModule<T>(name);
  if (!module) throw new Error(`The ${name} module is missing. Rebuild the app (npx expo prebuild).`);
  return module;
}

function androidPorts(): Pick<NativePorts, 'alarm' | 'session'> & { unlocked: () => boolean } {
  const engine = need<AlarmEngineModule>('AlarmEngine');
  const monitor = need<SessionMonitorModule>('SessionMonitor');
  const appList = requireOptionalNativeModule<{ getLauncherApps(): Promise<LauncherApp[]> }>('AppList');

  engine.configure(
    {
      title: t('alarmRinging.title'),
      startMission: t('alarmRinging.startMission'),
      snooze: t('alarmRinging.snooze', { count: '%d' }),
      channel: t('notifications.channelAlarms'),
    },
    {
      rampStart: rules.alarms.volumeRampStartPercent,
      rampEnd: rules.alarms.volumeRampEndPercent,
      rampSeconds: rules.alarms.volumeRampDurationSeconds,
      missionVolume: rules.alarms.missionVolumePercent,
      noInputSeconds: rules.alarms.noInputReturnToFullVolumeSeconds,
      volumeFloor: rules.alarms.ringingVolumeFloorPercent,
      snoozeMinutes: rules.alarms.snoozeDurationMinutes,
      snoozeCount: rules.alarms.snoozeCount,
    },
  );
  monitor.setTexts({
    focus: t('notifications.n06Focus'),
    night: t('notifications.n06Night'),
    nap: t('notifications.n06Nap'),
    leave: t('notifications.n01'),
    bloom: t('notifications.n02'),
    channelStatus: t('notifications.channelStatus'),
    channelSessions: t('notifications.channelSessions'),
    restingFocus: t('blockedApp.bodyFocus'),
    restingNight: t('blockedApp.bodyNight'),
    goBack: t('blockedApp.goBack'),
    usePass: t('blockedApp.usePass'),
  });

  const alarm: AlarmPort = {
    mode: 'native',
    sync: async (alarms) => engine.sync(JSON.stringify(alarms)),
    facts: async () => JSON.parse(engine.facts()) as AlarmFact[],
    acknowledge: async (seq) => engine.acknowledge(seq),
    ringingIds: async () => [],
    startSound: () => undefined,
    stop: async () => engine.stop(),
    snooze: async (item, until) => engine.snooze(item.id, until),
    missionInput: () => engine.missionInput(),
    status: async () => ({ allowed: true, ...engine.status() }),
    request: async (fix: AlarmFix) => engine.request(fix),
    previewSound,
    clear: async () => engine.clear(),
  };
  const session: SessionPort = {
    platform: 'android',
    monitored: true,
    steadyClock: () => monitor.steadyClock(),
    start: async (plan) =>
      monitor.start(
        JSON.stringify({
          ...plan,
          pickupMs: rules.detection.pickupAfterSeconds * 1000,
          heartbeatMs: (plan.kind === 'focus' ? rules.detection.focusHeartbeatMinutes : rules.detection.nightHeartbeatMinutes) * 60_000,
        }),
      ),
    update: async (plan) => monitor.update(JSON.stringify(plan)),
    stop: async () => monitor.stop(),
    pass: async (start) => monitor.pass(start),
    ensureRunning: async () => monitor.ensureRunning(),
    events: async (id) => JSON.parse(monitor.events(id)) as SessionEvent[],
    isCallActive: () => monitor.callActive(),
    blockingSupported: true,
    blockingStatus: () => monitor.blockingStatus(),
    openUsageAccess: () => monitor.openUsageAccess(),
    openOverlayAccess: () => monitor.openOverlayAccess(),
    launcherApps: async () => (appList ? appList.getLauncherApps() : []),
    neverBlockable: () => monitor.neverBlockable(),
    setDimmed,
    clear: async () => monitor.clear(),
  };
  return { alarm, session, unlocked: () => engine.isUnlocked() };
}

// ---------------------------------------------------------------------------
// iPhone
// ---------------------------------------------------------------------------

interface AlarmKitModule {
  requestPermission(): Promise<boolean>;
  allowed(): boolean;
  sync(alarms: string, texts: Record<string, string>): Promise<void>;
  facts(): string;
  acknowledge(seq: number): void;
  ringingIds(): string[];
  stop(alarmId: string): Promise<void>;
  snooze(alarm: string, until: number, texts: Record<string, string>): Promise<void>;
  clear(): Promise<void>;
}
interface LifecycleModule {
  steadyClock(): number;
  callActive(): boolean;
}

function iphonePorts(): Pick<NativePorts, 'alarm' | 'session'> {
  const kit = requireOptionalNativeModule<AlarmKitModule>('WPT202AlarmKit');
  const lifecycle = requireOptionalNativeModule<LifecycleModule>('LifecycleState');
  const texts = {
    title: t('alarmRinging.title'),
    stop: t('alarmRinging.iosStop'),
    open: t('alarmRinging.iosOpen'),
  };
  const alarm: AlarmPort = {
    mode: 'system',
    sync: async (alarms) => {
      if (kit?.allowed()) await kit.sync(JSON.stringify(alarms), texts);
    },
    facts: async () => (kit ? (JSON.parse(kit.facts()) as AlarmFact[]) : []),
    acknowledge: async (seq) => kit?.acknowledge(seq),
    ringingIds: async () => kit?.ringingIds() ?? [],
    startSound: () => undefined,
    stop: async (id) => { await kit?.stop(id); },
    snooze: async (item, until) => kit?.snooze(JSON.stringify(item), until, texts),
    missionInput: () => undefined,
    status: async () => ({ allowed: kit?.allowed() ?? false, exact: true, fullScreen: true, volumePercent: null }),
    request: async (fix) => {
      if (fix !== 'alarms') return;
      // iOS asks only once. After a refusal the choice lives in the Settings app.
      if (!(await kit?.requestPermission())) await Linking.openSettings();
    },
    previewSound,
    clear: async () => { await kit?.clear(); },
  };
  const session: SessionPort = {
    platform: 'iphone',
    monitored: false,
    steadyClock: () => ({ mono: lifecycle?.steadyClock() ?? null, boot: 'iphone' }),
    start: async () => undefined,
    update: async () => undefined,
    stop: async () => undefined,
    pass: async () => undefined,
    ensureRunning: async () => undefined,
    events: async () => [],
    isCallActive: () => lifecycle?.callActive() ?? false,
    blockingSupported: false,
    blockingStatus: () => ({ usageAccess: false, overlay: false }),
    openUsageAccess: () => undefined,
    openOverlayAccess: () => undefined,
    launcherApps: async () => [],
    neverBlockable: async () => [],
    setDimmed,
    clear: async () => undefined,
  };
  return { alarm, session };
}

// ---------------------------------------------------------------------------
// Both
// ---------------------------------------------------------------------------

const DIM_LEVEL = 0.08;
let brightnessBefore: number | null = null;

/** Lowers the brightness inside the app only, and puts it back afterwards (Tech Architecture 9.6). */
async function setDimmed(dimmed: boolean): Promise<void> {
  try {
    if (dimmed && brightnessBefore === null) {
      brightnessBefore = await Brightness.getBrightnessAsync();
      await Brightness.setBrightnessAsync(Math.min(DIM_LEVEL, brightnessBefore));
    } else if (!dimmed && brightnessBefore !== null) {
      const before = brightnessBefore;
      brightnessBefore = null;
      if (Platform.OS === 'android') await Brightness.restoreSystemBrightnessAsync();
      else await Brightness.setBrightnessAsync(before);
    }
  } catch {
    brightnessBefore = null; // brightness is a comfort, never a reason to fail
  }
}

const REMINDER = 'n03';

function notifyPort(): NotifyPort {
  Notifications.setNotificationHandler({
    // Our own screens already say it while the app is open.
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    void Notifications.setNotificationChannelAsync('sessions', { name: t('notifications.channelSessions'), importance: AndroidImportance.DEFAULT });
    void Notifications.setNotificationChannelAsync('reminders', { name: t('notifications.channelReminders'), importance: AndroidImportance.DEFAULT });
  }
  return {
    allowed: async () => (await Notifications.getPermissionsAsync()).granted,
    request: async () => {
      const before = await Notifications.getPermissionsAsync();
      if (before.granted) return true;
      if (!before.canAskAgain) {
        await Linking.openSettings();
        return false;
      }
      return (await Notifications.requestPermissionsAsync()).granted;
    },
    show: async (id, body, at, channelId) => {
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { title: body, sound: true },
        trigger:
          at === null
            ? Platform.OS === 'android' ? { channelId } : null
            : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId },
      });
    },
    cancel: async (id) => {
      await Notifications.cancelScheduledNotificationAsync(id);
      await Notifications.dismissNotificationAsync(id).catch(() => undefined);
    },
    openedByReminder: async () => {
      const response = Notifications.getLastNotificationResponse();
      if (!response?.notification.request.identifier.startsWith(REMINDER)) return false;
      Notifications.clearLastNotificationResponse();
      return true;
    },
  };
}

function devicePort(isUnlocked: () => boolean): DevicePort {
  return {
    brand: Device.brand ?? '',
    model: Device.modelName ?? '',
    os: `${Device.osName ?? ''} ${Device.osVersion ?? ''}`.trim(),
    appVersion: Application.nativeApplicationVersion ?? '',
    isUnlocked,
    openAppSettings: () => void Linking.openSettings(),
    openEmail: async (to, subject, body) => {
      const url = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      try {
        await Linking.openURL(url);
        return true;
      } catch {
        return false;
      }
    },
    openUrl: async (url) => {
      await Linking.openURL(url).catch(() => undefined);
    },
    copy: async (text) => {
      await Clipboard.setStringAsync(text);
    },
    askForRating: async () => {
      if (await StoreReview.isAvailableAsync()) await StoreReview.requestReview();
    },
    haptic: (kind) => {
      const type = Haptics.NotificationFeedbackType;
      const run =
        kind === 'light'
          ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
          : Haptics.notificationAsync(kind === 'success' ? type.Success : type.Error);
      run.catch(() => undefined);
    },
  };
}

export function createPorts(): NativePorts {
  if (Platform.OS === 'android') {
    const { alarm, session, unlocked } = androidPorts();
    return { alarm, session, notify: notifyPort(), device: devicePort(unlocked) };
  }
  return { ...iphonePorts(), notify: notifyPort(), device: devicePort(() => true) };
}
