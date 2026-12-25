// Permissions, app blocking, feedback and "Delete all data".
import { appConfig } from '../../config/app';
import { rules } from '../../config/rules';
import { deleteAllData } from '../data/db/reset';
import { getBlockLists, setBlockList } from '../data/repos/state';
import { needsBrandGuide } from '../domain/brandGuide';
import { t } from '../text';
import type { AlarmFix } from '../native/types';
import { context } from './context';
import { dropRunningSession, runAction } from './engine';
import type { AlarmStatus, BlockingStatus, BlockListName, BlockLists, LauncherApp } from './types';

export interface PermissionState {
  notifications: boolean;
  alarm: AlarmStatus;
  blocking: BlockingStatus;
  lowVolume: boolean;
}

export async function permissionState(): Promise<PermissionState> {
  const { ports } = await context();
  const alarm = await ports.alarm.status();
  return {
    notifications: await ports.notify.allowed(),
    alarm,
    blocking: ports.session.blockingStatus(),
    lowVolume: alarm.volumePercent !== null && alarm.volumePercent <= rules.alarms.lowVolumeLevelPercent,
  };
}

export type PermissionKind = 'notifications' | 'alarmsIphone' | 'exactAlarms' | 'fullScreenAlarm' | 'usageAccess' | 'overlay';

/** The permissions S-03 still needs, in order (PRD 9.1.1). */
export async function permissionsNeeded(): Promise<PermissionKind[]> {
  const { ports } = await context();
  const state = await permissionState();
  const needed: PermissionKind[] = [];
  if (!state.notifications) needed.push('notifications');
  if (ports.session.platform === 'iphone') {
    if (!state.alarm.allowed) needed.push('alarmsIphone');
  } else {
    if (!state.alarm.exact) needed.push('exactAlarms');
    if (!state.alarm.fullScreen) needed.push('fullScreenAlarm');
  }
  return needed;
}

export async function requestPermission(kind: PermissionKind): Promise<void> {
  const { ports } = await context();
  const fixes: Partial<Record<PermissionKind, AlarmFix>> = {
    alarmsIphone: 'alarms',
    exactAlarms: 'exact',
    fullScreenAlarm: 'fullScreen',
  };
  const fix = fixes[kind];
  if (kind === 'notifications') {
    if (!(await ports.notify.request())) return;
  } else if (kind === 'usageAccess') ports.session.openUsageAccess();
  else if (kind === 'overlay') ports.session.openOverlayAccess();
  else if (fix) await ports.alarm.request(fix);
}

export const openVolume = async (): Promise<void> => (await context()).ports.alarm.request('volume');
export const openAppSettings = async (): Promise<void> => (await context()).ports.device.openAppSettings();
export const previewSound = async (sound: string): Promise<void> => (await context()).ports.alarm.previewSound(sound);
export const haptic = async (kind: 'success' | 'light' | 'error'): Promise<void> => (await context()).ports.device.haptic(kind);

export async function phoneBrand(): Promise<{ brand: string; needsGuide: boolean }> {
  const { ports } = await context();
  const { brand } = ports.device;
  return { brand, needsGuide: ports.session.platform === 'android' && needsBrandGuide(brand) };
}

export interface BlockingData {
  apps: LauncherApp[];
  lists: BlockLists;
}

/** Launcher apps, without the ones that can never be blocked (FR-BL-01, FR-BL-03). */
export async function getBlockingData(): Promise<BlockingData> {
  const { db, ports } = await context();
  const never = new Set(await ports.session.neverBlockable());
  const apps = (await ports.session.launcherApps()).filter((app) => !never.has(app.packageName));
  return { apps, lists: await getBlockLists(db) };
}

export const saveBlockList = (list: BlockListName, packages: string[]): Promise<void> =>
  runAction((ctx) => setBlockList(ctx.db, list, packages));

/** Opens the email app with the details filled in; false when there is no email app (FR-SU-02). */
export async function sendFeedback(): Promise<boolean> {
  const { ports } = await context();
  const { appVersion, os, brand, model } = ports.device;
  return ports.device.openEmail(
    appConfig.supportEmail,
    t('help.feedbackSubject', { appName: appConfig.appName }),
    t('help.feedbackBody', { version: appVersion, os, model: `${brand} ${model}`.trim() }),
  );
}
export const copyEmail = async (): Promise<void> => (await context()).ports.device.copy(appConfig.supportEmail);
export const openWebsite = async (path = ''): Promise<void> => (await context()).ports.device.openUrl(`https://${appConfig.website}${path}`);
export const appVersion = async (): Promise<string> => (await context()).ports.device.appVersion;

/** FR-PR-04 and Tech Architecture 10.4. The order matters: nothing may ring or record afterwards. */
export const deleteEverything = (): Promise<void> =>
  runAction(async (ctx) => {
    await dropRunningSession(ctx);
    await ctx.ports.alarm.clear();
    await ctx.ports.session.clear();
    for (const id of ['n01', 'n02', 'n04', ...Array.from({ length: rules.other.reminderDaysAhead }, (_, i) => `n03-${i}`)]) {
      await ctx.ports.notify.cancel(id);
    }
    await deleteAllData(ctx.db);
  });
